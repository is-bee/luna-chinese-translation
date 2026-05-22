type MissingTranslationEntry = {
  count: number;
  sources: Set<string>;
  examples: Set<string>;
};

export type MissingTranslationSnapshot = {
  text: string;
  count: number;
  sources: string[];
  examples: string[];
};

export type MissingTranslationApi = {
  clear: () => void;
  copy: () => Promise<MissingTranslationSnapshot[]>;
  get: () => MissingTranslationSnapshot[];
  print: () => MissingTranslationSnapshot[];
};

const missingTranslations = new Map<string, MissingTranslationEntry>();

const MAX_EXAMPLES = 3;
const MAX_TEXT_LENGTH = 120;

const likelyFrameworkWords = [
  "account",
  "album",
  "albums",
  "artist",
  "artists",
  "audio",
  "collection",
  "download",
  "downloads",
  "favorite",
  "favorites",
  "featured",
  "listen",
  "listening",
  "mix",
  "mixes",
  "playlist",
  "playlists",
  "popular",
  "queue",
  "radio",
  "recommended",
  "settings",
  "songs",
  "tracks",
  "updated",
  "uploads",
  "video",
  "videos"
];

const commonFrameworkPhrases = [
  "show options",
  "more options",
  "hide settings",
  "reload plugin",
  "collapse sidebar",
  "create...",
  "navigation sidebar",
  "skip to content",
  "skip to player",
  "sorting & filter",
  "keyboard shortcuts",
  "audio quality settings",
  "transfer your music",
  "get started",
  "page not found",
  "read more"
];

const ignoredExactTexts = new Set([
  "luna",
  "tidal"
]);

const normalizeText = (value: string) => value.replace(/\s+/g, " ").trim();

const containsCjk = (value: string) => /[\u3400-\u9fff]/.test(value);

const getSourceLabel = (node?: Node) => {
  if (!node) return "unknown";
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return "text";

  const tagName = element.tagName.toLowerCase();
  const role = element.getAttribute("role");
  const ariaLabel = element.getAttribute("aria-label");
  const sourceParts = [tagName];

  if (role) sourceParts.push(`role=${role}`);
  if (ariaLabel) sourceParts.push("aria-label");

  return sourceParts.join(" ");
};

const isLikelyHeadingOrControl = (node?: Node) => {
  if (!node) return false;
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return false;

  return Boolean(
    element.closest(
      "h1, h2, h3, h4, h5, h6, button, [role='button'], [role='tab'], [role='menuitem'], nav, aside, header"
    )
  );
};

const isLikelyContentData = (text: string, node?: Node) => {
  if (/^Loading\s+\/assets\//i.test(text)) return true;
  if (/^https?:\/\//i.test(text)) return true;
  if (containsCjk(text)) return true;
  if (ignoredExactTexts.has(text.toLowerCase())) return true;
  if (/^@[\w./-]+$/.test(text)) return true;
  if (/^my mix \d+$/i.test(text)) return true;
  if (/^my most listened$/i.test(text)) return true;
  if (/^[\p{L}\d .,'’&-]+ and more$/iu.test(text)) return true;
  if (/^\d+(?:\.\d+)?(?:-bit| kHz| Audio)?/i.test(text)) return true;
  if (/[()[\]{}]/.test(text) && !/\bsettings?\b|\bplaylist\b|\btracks?\b|\balbums?\b/i.test(text)) return true;

  const element = node instanceof HTMLElement ? node : node?.parentElement;
  if (!element) return false;

  const lowerText = text.toLowerCase();
  if (commonFrameworkPhrases.includes(lowerText)) return false;

  if (element.closest("[role='button']") && !element.closest("button, [aria-label]")) return true;
  if (element.closest("p") && text.length > 80) return true;
  if (element.closest("a[role='group'], a") && !element.closest("nav, aside, header")) return true;
  if (element.matches("span") && /^[\p{L}\d .,'’&-]{2,40}$/u.test(text) && !likelyFrameworkWords.some((word) => lowerText.includes(word))) {
    return true;
  }
  if (element.matches("h1, h2, h3, h4, h5, h6") && /^[A-Z][\p{L}.'-]+(?:\s+[A-Z][\p{L}.'-]+){0,3}$/u.test(text)) {
    return true;
  }

  return false;
};

const isLikelyFrameworkText = (text: string, node?: Node) => {
  const normalizedText = normalizeText(text);
  if (normalizedText.length <= 1 || normalizedText.length > MAX_TEXT_LENGTH) return false;
  if (!/[A-Za-z]/.test(normalizedText)) return false;
  if (isLikelyContentData(normalizedText, node)) return false;
  if (/^[\d\s:.,/%+-]+$/.test(normalizedText)) return false;

  if (isLikelyHeadingOrControl(node)) return true;

  const lowerText = normalizedText.toLowerCase();
  return likelyFrameworkWords.some((word) => lowerText.includes(word));
};

export const rememberMissingTranslation = (value: string, node?: Node) => {
  const text = normalizeText(value);
  if (!isLikelyFrameworkText(text, node)) return;

  const source = getSourceLabel(node);
  const entry = missingTranslations.get(text) ?? {
    count: 0,
    sources: new Set<string>(),
    examples: new Set<string>()
  };

  entry.count += 1;
  entry.sources.add(source);

  if (entry.examples.size < MAX_EXAMPLES) {
    entry.examples.add(text);
  }

  missingTranslations.set(text, entry);
};

export const getMissingTranslations = () =>
  Array.from(missingTranslations.entries())
    .map<MissingTranslationSnapshot>(([text, entry]) => ({
      text,
      count: entry.count,
      sources: Array.from(entry.sources),
      examples: Array.from(entry.examples)
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

export const clearMissingTranslations = () => {
  missingTranslations.clear();
};

export const createMissingTranslationApi = (): MissingTranslationApi => ({
  clear: () => {
    clearMissingTranslations();
  },
  copy: async () => {
    const snapshot = getMissingTranslations();
    await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
    return snapshot;
  },
  get: getMissingTranslations,
  print: () => {
    const snapshot = getMissingTranslations();
    console.table(snapshot.map(({ text, count, sources }) => ({ text, count, sources: sources.join(", ") })));
    return snapshot;
  }
});
