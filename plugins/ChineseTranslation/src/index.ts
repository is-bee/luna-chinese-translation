import { Tracer } from "@luna/core";
import type { LunaUnload } from "@luna/core";
import { redux } from "@luna/lib";
import { createMissingTranslationApi, rememberMissingTranslation } from "./missingTranslationCollector";
import { phraseTranslationRules, supplementalTranslations } from "./supplementalTranslations";
import { translations } from "./translations";

const { trace } = Tracer("[ChineseTranslation]");

declare global {
  interface Window {
    lunaChineseTranslation?: ReturnType<typeof createMissingTranslationApi>;
  }
}

export const unloads = new Set<LunaUnload>();

let isApplyingTranslation = false;
let mutationTimeout: ReturnType<typeof setTimeout> | null = null;

const TRANSLATABLE_ATTRIBUTES = ["placeholder", "title", "aria-label"];
const allTranslations: Record<string, string> = {
  ...translations,
  ...supplementalTranslations
};
const contentSensitiveTexts = new Set([
  "Album",
  "Albums",
  "Artist",
  "Artists",
  "Clear",
  "Favorite",
  "Line",
  "Normal",
  "Open",
  "Play",
  "Playlist",
  "Private",
  "Radio",
  "Search",
  "Syllable",
  "Track",
  "Tracks",
  "Word"
]);
const contentSensitivePatterns = [
  /^\d[\d,]*\s+(?:TRACKS|tracks|albums|playlists|items)$/i,
  /^(.+)\s+(?:followers|likes)$/i,
  /^(.+)\s+monthly listeners$/i,
  /^More by .+$/,
  /^Videos by .+$/,
  /^Top tracks by .+$/,
  /^Popular (?:tracks|albums) by .+$/
];
const translatedNodes = new WeakMap<Node, string>();

const normalizeText = (value: string) => value.replace(/\s+/g, " ").trim();

const getPhraseTranslation = (value: string) => {
  for (const rule of phraseTranslationRules) {
    const match = value.match(rule.pattern);
    if (match) {
      return rule.translate(...match);
    }
  }

  return undefined;
};

const getTranslation = (value: string) => {
  const trimmedValue = normalizeText(value);
  return allTranslations[trimmedValue] ?? getPhraseTranslation(trimmedValue);
};

const isContentSensitiveText = (value: string) => {
  const text = normalizeText(value);
  return contentSensitiveTexts.has(text) || contentSensitivePatterns.some((pattern) => pattern.test(text));
};

const injectTranslationsToRedux = () => {
  try {
    const state = redux.store.getState();
    const currentBundleName = state.locale?.currentBundleName;
    const bundle = state.locale?.bundles?.[currentBundleName];

    if (bundle?.i18n) {
      Object.assign(bundle.i18n, allTranslations);
    }
  } catch {
    trace.debug("Skipping Redux translation injection");
  }
};

redux.intercept("locale/LOAD_BUNDLE_SUCCESS", unloads, (payload: any) => {
  if (payload?.bundle?.i18n) {
    Object.assign(payload.bundle.i18n, allTranslations);
  }
});

redux.intercept(["locale/BUNDLE_SWITCH_SUCCESS", "router/NAVIGATED"], unloads, () => {
  setTimeout(() => {
    injectTranslationsToRedux();
    translateSubtree(document.body);
  }, 200);
});

const translateTextNode = (node: Node) => {
  const sourceText = node.textContent;
  const originalText = sourceText?.trim();
  if (!sourceText || !originalText || originalText.length <= 1) return;

  if (translatedNodes.get(node) === sourceText) return;

  const translatedText = getTranslation(originalText);
  if (!translatedText) {
    rememberMissingTranslation(originalText, node);
    return;
  }

  if (isContentSensitiveText(originalText) && !isFrameworkContext(node)) {
    return;
  }

  isApplyingTranslation = true;
  node.textContent = sourceText.replace(originalText, translatedText);
  translatedNodes.set(node, node.textContent ?? "");
  isApplyingTranslation = false;
};

const translateElementAttributes = (element: HTMLElement) => {
  for (const attr of TRANSLATABLE_ATTRIBUTES) {
    const value = element.getAttribute(attr);
    if (!value) continue;
    if (element.dataset[`zhTranslated${attr.replace(/-([a-z])/g, (_, char) => char.toUpperCase())}`] === value) continue;

    const translatedText = getTranslation(value);
    if (translatedText) {
      if (isContentSensitiveText(value) && !isFrameworkContext(element)) {
        continue;
      }

      isApplyingTranslation = true;
      element.setAttribute(attr, translatedText);
      element.dataset[`zhTranslated${attr.replace(/-([a-z])/g, (_, char) => char.toUpperCase())}`] = translatedText;
      isApplyingTranslation = false;
    } else {
      rememberMissingTranslation(value, element);
    }
  }
};

const shouldSkipElement = (element: HTMLElement) => {
  const tagName = element.tagName;
  return tagName === "SCRIPT" || tagName === "STYLE" || tagName === "TEXTAREA" || tagName === "INPUT";
};

const isFrameworkContext = (node: Node) => {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return false;

  return Boolean(
    element.closest(
      [
        "button",
        "[role='button']",
        "[role='tab']",
        "[role='menuitem']",
        "[role='dialog']",
        "[role='tooltip']",
        "nav",
        "aside",
        "header",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "label",
        "input",
        "select",
        "option"
      ].join(", ")
    )
  );
};

const isDataLinkContext = (node: Node) => {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return false;
  return Boolean(element.closest("a[role='group'], a[href*='album'], a[href*='artist'], a[href*='track'], a[href*='playlist']"));
};

const shouldSkipNode = (node: Node) => {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  return Boolean(element?.closest("script, style, textarea, input, [contenteditable]")) || isDataLinkContext(node);
};

const translateNode = (node: Node) => {
  if (shouldSkipNode(node)) return;

  if (node.nodeType === Node.TEXT_NODE) {
    translateTextNode(node);
    return;
  }

  if (node instanceof HTMLElement && !shouldSkipElement(node)) {
    translateElementAttributes(node);
  }
};

const translateSubtree = (root: Node) => {
  translateNode(root);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) => {
      if (shouldSkipNode(node) || (node instanceof HTMLElement && shouldSkipElement(node))) {
        return NodeFilter.FILTER_REJECT;
      }

      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let currentNode = walker.nextNode();
  while (currentNode) {
    translateNode(currentNode);
    currentNode = walker.nextNode();
  }
};

const pendingNodes = new Set<Node>();

const processPendingNodes = () => {
  const nodesToProcess = Array.from(pendingNodes);
  pendingNodes.clear();
  mutationTimeout = null;

  for (const node of nodesToProcess) {
    translateSubtree(node);
  }
};

const scheduleTranslation = (totalAddedNodes: number) => {
  const delay = pendingNodes.size < 30 && totalAddedNodes < 20 ? 16 : 150;

  if (mutationTimeout) {
    clearTimeout(mutationTimeout);
  }

  mutationTimeout = setTimeout(processPendingNodes, delay);
};

const observer = new MutationObserver((mutations) => {
  if (isApplyingTranslation) return;

  let totalAddedNodes = 0;
  for (const mutation of mutations) {
    if (mutation.type === "childList") {
      totalAddedNodes += mutation.addedNodes.length;
      mutation.addedNodes.forEach((node) => pendingNodes.add(node));
    } else {
      pendingNodes.add(mutation.target);
    }
  }

  if (pendingNodes.size > 0) {
    scheduleTranslation(totalAddedNodes);
  }
});

injectTranslationsToRedux();
translateSubtree(document.body);

window.lunaChineseTranslation = createMissingTranslationApi();

observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: TRANSLATABLE_ATTRIBUTES
});

unloads.add(() => {
  observer.disconnect();
  delete window.lunaChineseTranslation;

  if (mutationTimeout) {
    clearTimeout(mutationTimeout);
    mutationTimeout = null;
  }
});
