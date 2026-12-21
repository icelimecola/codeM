[中文](README.md) | **English**

# codeM

codeM (M = map) shows your keyboard shortcuts on a picture of your keyboard. Hold a modifier key such as ⌘ and every key that has a shortcut lights up, with the shortcut's name written on it. A list view lets you find any shortcut from one search box.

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

### Package it as a Mac app (put it in Applications)

To run codeM without a terminal, package it as a normal Mac app:

```sh
npm install
npm run dist
```

After a few minutes `dist/` contains `codeM-<version>-arm64.dmg` (for Apple silicon Macs). Open it, drag **codeM** into **Applications**, and start it from Applications or Spotlight. Then you can turn on "Start at login" in **Settings ▸ General**.

codeM is not signed with an Apple Developer ID yet. An app you package yourself on your own Mac usually opens straight away. If you downloaded codeM, macOS may say it "can't verify the developer" or that the app "is damaged" the first time: click **Done** (not "Move to Trash"), open **System Settings ▸ Privacy & Security**, scroll down, click **Open Anyway** next to codeM and confirm with your password. You only need to do this once.

The app and `npm start` share the same settings and shortcut data (`~/Library/Application Support/codem/`). Only one codeM runs at a time: opening it again doesn't start a second copy, it just shows the map of the one already running. So before trying a new version with `npm start`, quit the app first (**M** ▸ **Quit codeM**).

codeM lives in the menu bar: look for **M** at the top right of the screen. It has no Dock icon. To quit, click **M** and choose **Quit codeM**.

**Settings**: click **M** in the menu bar and choose **Settings… 设置…**, click ⚙︎ at the top right of the map or list window, or press `⌘,` in either window. A bar along the top has four categories: **General** (language; start at login, which only works in the packaged app), **Hotkeys** (the two hotkeys that open the map and the list: click one, then press the new combination), **Appearance** (System / Light / Dark; keyboard layout, automatic from macOS, only the US ANSI drawing exists so far) and **Data** (browse every shortcut codeM read, app by app, with where each came from; 🔒 marks ones read from macOS that can't be changed). Changes apply at once and are saved in `~/Library/Application Support/codem/settings.json`.

**Adding your own shortcuts**: in **Settings ▸ Data** click **+ New Shortcut**, enter a name, choose the app (the list shows the apps installed on this Mac; you can also type a name to make an entry that isn't an installed app, or choose Global), then click the shortcut box and press the keys, or switch to "Virtual keyboard" and click them. The **+** above the app list adds an app on its own. Your own entries (source "Mine") can be edited or deleted with ✎; system ones stay read-only. Another way in: on the map, hold (or click on) modifiers, right-click a key and choose "Add Shortcut Here"; the form opens with the keys filled in. They are saved in `~/Library/Application Support/codem/custom-shortcuts.json` (same format as import files).

## Shortcuts

| Shortcut | Opens |
| --- | --- |
| `⌘⇧M` | **Map**: your keyboard with shortcuts on it |
| `⌘⇧⌥M` | **List**: searchable shortcut list |

If a window is already open, its shortcut brings it to the front.

## Using the map

1. Press `⌘⇧M`. The map shows a MacBook keyboard with the US (ANSI) layout.
2. **Hold** `⌘`, `⌥`, `⇧` or `⌃`, alone or together.
   Keys with a shortcut for that combination are colored. The key's letter stays where it is, and the shortcut's name appears under it. Release the keys to hide them.
3. Like the list, the map has no title bar and floats above other windows. Clicking outside it, pressing `esc`, or pressing `⌘⇧M` again closes it. Drag the empty top or bottom area to move it.
4. Prefer not to hold keys? **Click** a modifier key on the map (command, option, …) to keep it on. Click it again to turn it off.
5. Each color stands for one app; the legend at the bottom tells you which. A dashed border with ⚠ means a conflict: two shortcuts in the same app, or involving a global shortcut, use the same keys. Two apps both binding ⌘C is not a conflict.
6. Hover over a key to see the full shortcut name; if several shortcuts share a key, all of them are listed. The dropdown at the top right can filter to one app (global shortcuts always stay visible). The button next to it switches between English and 中文.

## Using the list

1. Press `⌘⇧⌥M` and start typing. App names, action names, groups, keys and "global" are all searched, in English and Chinese.
   For example `copy`, `screenshot`, `safari`, `⌘⇧4` (or `cmd shift 4`, or `cmd+shift+4`). With several words, a shortcut must match every word.
2. The color square on the left is the app; the keys are on the right. Shortcuts tagged "Global" work in every app.
3. ⚠ marks a conflict (same rule as the map); hover it to see what it clashes with. Click **⚠ Conflicts only** to show only those.
4. The dropdown filters to one app (global shortcuts always stay visible). `EN` / `中` switches the language for both the map and the list.
5. Like Raycast, the list has no title bar and floats above other windows. Clicking anywhere outside it closes it, and so does pressing `⌘⇧⌥M` again. Drag the empty top area to move it.
6. `↑` `↓` move the selection; `esc` clears the search, and a second `esc` closes the window. The list is view-only; it never changes a shortcut.

## Where shortcuts come from

A line at the bottom of the Map window says how many shortcuts each source gave. Hover a source marked ⚠ to see why.

1. **macOS System Settings**: read with Apple's own `defaults export com.apple.symbolichotkeys` (read-only). Items you never changed show their macOS factory setting; items you switched off are not shown.
2. **macOS standard shortcuts**: ⌘C, ⌘V, ⌘Q and so on, in [`data/macos-standard.json`](data/macos-standard.json).
3. **Import files**: drop `.json` files in the codeM import format into `~/Library/Application Support/codem/imports/` (created the first time the map opens; you can also click **Open Folder** in Settings), then press `⌘⇧M` again. The format is described in [`schema/codem-shortcuts.schema.json`](schema/codem-shortcuts.schema.json); see [`examples/sample-import.json`](examples/sample-import.json). Imported shortcuts are app-scoped by default; add `"scope": "global"` to a file or to one shortcut for global hotkeys.

Shortcuts are stored by **key position** (W3C `KeyboardEvent.code` names, e.g. `KeyK` is the key where K sits), so they stay correct with any keyboard layout.

Shortcuts that need fn (🌐), shortcuts with no modifier (like F11), and keys a MacBook does not have (like Home) cannot be drawn yet; they are only counted at the bottom.

## For developers

- `src/model/`: data only. `layouts/us-ansi.ts` describes where each key sits and what is printed on it; `shortcuts.ts` turns shortcut records into what each key shows for a given modifier combination. `import-format.ts` checks and reads import files; `macos/` converts the macOS settings into shortcut records.
- Shortcuts have a `scope`: `global` (system-wide) or `app` (only while that app is active, the default). Only same-app shortcuts or ones involving a global shortcut are marked as conflicts.
- `src/sources.ts`: collects every source (read-only).
- `npm test` runs the tests.
- `src/renderer/map.ts` and `static/`: drawing only. They receive ready-made data and do not know where it came from.
- `src/main.ts`: menu bar item, global shortcuts and windows (including Settings). `src/model/settings.ts` and `src/model/hotkeys.ts`: the settings format, and recording and showing hotkeys.
