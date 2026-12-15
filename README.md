**English** | [中文](README.zh-CN.md)

# codeM

codeM (M = map) shows your keyboard shortcuts on a picture of your keyboard. Hold a modifier key such as ⌘ and every key that has a shortcut lights up, with the shortcut's name written on it. A searchable list view is planned.

> **Early preview.** codeM runs on macOS. It does not read your real shortcuts yet: the map shows sample data so you can try the idea.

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

## Sample data

The shortcuts on the map are examples, stored in [`data/sample-shortcuts.json`](data/sample-shortcuts.json). You can edit that file and run `npm start` again to see your changes.

## For developers

- `src/model/`: data only. `layouts/us-ansi.ts` describes where each key sits and what is printed on it; `shortcuts.ts` turns shortcut records into what each key shows for a given modifier combination.
- `src/renderer/map.ts` and `static/`: drawing only. They receive ready-made data, so a real shortcut source can replace the sample file without changing them.
- `src/main.ts`: menu bar item, global shortcuts and windows.
