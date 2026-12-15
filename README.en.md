[中文](README.md) | **English**

# codeM

codeM (M = map) shows your keyboard shortcuts on a picture of your keyboard. Hold a modifier key such as ⌘ and every key that has a shortcut lights up, with the shortcut's name written on it. A searchable list view is planned.

> **Early preview.** codeM runs on macOS. It reads your system shortcuts from System Settings › Keyboard › Keyboard Shortcuts, plus standard ones like ⌘C, ⌘V and ⌘Q. Other apps' shortcuts can be added with import files. codeM is view-only: it never changes any shortcut.

## Install and run

You need [Node.js](https://nodejs.org/) (a current LTS version) and Git.

```sh
git clone https://github.com/icelimecola/codeM.git
cd codeM
npm install
npm start
```

`npm install` is only needed the first time. After that, `npm start` is enough.

codeM lives in the menu bar: look for **M** at the top right of the screen. It has no Dock icon. To quit, click **M** and choose **Quit codeM**.

## Shortcuts

| Shortcut | Opens |
| --- | --- |
| `⌘⇧M` | **Map**: your keyboard with shortcuts on it |
| `⌘⇧⌥M` | **List**: searchable shortcut list (coming soon, empty for now) |

If a window is already open, its shortcut brings it to the front.

## Using the map

1. Press `⌘⇧M`. The map shows a MacBook keyboard with the US (ANSI) layout.
2. Click the window once, then **hold** `⌘`, `⌥`, `⇧` or `⌃`, alone or together.
   Keys with a shortcut for that combination are colored. The key's letter stays where it is, and the shortcut's name appears under it. Release the keys to hide them.
3. Prefer not to hold keys? **Click** a modifier key on the map (command, option, …) to keep it on. Click it again to turn it off.
4. Each color stands for one app; the legend at the bottom tells you which. A dashed border with ⚠ means a conflict: two shortcuts use the same keys.
5. Hover over a key to see the full shortcut name. The button at the top right switches between English and 中文.

## Where shortcuts come from

A line at the bottom of the Map window says how many shortcuts each source gave. Hover a source marked ⚠ to see why.

1. **macOS System Settings**: read with Apple's own `defaults export com.apple.symbolichotkeys` (read-only). Items you never changed show their macOS factory setting; items you switched off are not shown.
2. **macOS standard shortcuts**: ⌘C, ⌘V, ⌘Q and so on, in [`data/macos-standard.json`](data/macos-standard.json).
3. **Import files**: drop `.json` files in the codeM import format into `~/Library/Application Support/codem/imports/` (created the first time the map opens), then press `⌘⇧M` again. The format is described in [`schema/codem-shortcuts.schema.json`](schema/codem-shortcuts.schema.json); see [`examples/sample-import.json`](examples/sample-import.json).

Shortcuts are stored by **key position** (W3C `KeyboardEvent.code` names, e.g. `KeyK` is the key where K sits), so they stay correct with any keyboard layout.

Shortcuts that need fn (🌐), shortcuts with no modifier (like F11), and keys a MacBook does not have (like Home) cannot be drawn yet; they are only counted at the bottom.

## For developers

- `src/model/`: data only. `layouts/us-ansi.ts` describes where each key sits and what is printed on it; `shortcuts.ts` turns shortcut records into what each key shows for a given modifier combination. `import-format.ts` checks and reads import files; `macos/` converts the macOS settings into shortcut records.
- `src/sources.ts`: collects every source (read-only).
- `npm test` runs the tests.
- `src/renderer/map.ts` and `static/`: drawing only. They receive ready-made data and do not know where it came from.
- `src/main.ts`: menu bar item, global shortcuts and windows.
