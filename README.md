# Luna Chinese Translation

Simplified Chinese translation plugin for [TidaLuna](https://github.com/Inrixia/TidaLuna), focused on translating TIDAL's app chrome and settings while leaving music metadata, artist names, album names, track names, and user playlists untouched.

## Features

- Injects Simplified Chinese strings into Luna/TIDAL's locale bundle.
- Uses a DOM fallback for text that is not provided by the locale bundle.
- Protects music metadata and user content from accidental translation.
- Includes a DevTools helper for collecting missing framework text during testing.

## Install

After a GitHub release is published, add this store URL in Luna's Plugin Store:

```text
https://github.com/is-bee/luna-chinese-translation/releases/download/latest/store.json
```

Then install `Chinese Translation`.

## Development

```sh
pnpm install
pnpm run watch
```

After `pnpm run watch` starts, open Luna Settings in TIDAL and install the plugin from the DEV store.

## How It Works

- Injects Chinese strings into Luna/TIDAL's Redux locale bundle.
- Re-injects translations after locale switches and navigation.
- Uses a throttled `MutationObserver` as a fallback for text and common attributes that do not come from the locale bundle.
- Skips likely content data areas such as track, album, artist, and playlist links.

## Missing Translation Collection

Open DevTools and use:

```js
window.lunaChineseTranslation.clear()
window.lunaChineseTranslation.print()
await window.lunaChineseTranslation.copy()
```

The collector is only a helper. Review exported candidates before adding them to the translation table.

## Plugin

The plugin lives in `plugins/ChineseTranslation`.

## Release

Push to `main` to build and publish a `latest` GitHub release containing:

- `store.json`
- the compiled plugin `.mjs`
- source map files
