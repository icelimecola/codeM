# codeM

codeM（M = map）是一个快捷键查看器：在键盘地图上显示快捷键，也可以用列表搜索。先做 macOS 版。
codeM (M = map) is a keyboard shortcut viewer: a keyboard map with shortcuts overlaid, plus a searchable list. macOS first.

## 运行最小演示 / Run the demo

需要 Node.js（已装在你的 Mac 上）。在终端里进入 `repo` 文件夹，然后运行：
Requires Node.js. In Terminal, go to the `repo` folder and run:

```sh
npm install
npm start
```

`npm install` 只需第一次运行（会下载 Electron 到 `node_modules/`）。之后每次只要 `npm start`。
Run `npm install` once; after that, `npm start` is enough.

启动后，菜单栏右上角会出现一个 **M**，点它可以退出。程序没有 Dock 图标。
A **M** appears in the menu bar; click it to quit. There is no Dock icon.

- `⌘⇧M` 打开 **Map** 窗口（键盘地图）/ opens the **Map** window (keyboard map).
- `⌘⇧⌥M` 打开 **List** 窗口（搜索列表模式，目前是空的）/ opens the **List** window (searchable list mode, empty for now).

窗口已经打开时，再按快捷键会把它调到最前面。
If a window is already open, its shortcut brings it to the front.

## 看快捷键叠加 / See the shortcut overlay

1. `npm start`，然后按 `⌘⇧M` 打开 Map 窗口。它画的是 MacBook 美式（US ANSI）键盘。
   Run `npm start`, then press `⌘⇧M`. The window shows a MacBook US ANSI keyboard.
2. 先点一下窗口，让它在最前面。然后**按住** `⌘`（或 `⌥`、`⇧`、`⌃`，也可以几个一起按）。
   有快捷键的键会上色，键上的字母不变，快捷键名称显示在字母下面。松开就消失。
   Click the window so it is in front, then **hold** `⌘` (or `⌥`, `⇧`, `⌃`, or several together).
   Keys that have a shortcut get colored; the key letter stays, and the shortcut name appears under it. Release to hide.
3. 也可以**点击**键盘上的修饰键（command、option…）把它锁住，再点一次解锁。
   You can also **click** a modifier key on the drawn keyboard to lock it on; click again to unlock.
4. 颜色表示属于哪个应用（看窗口底部的图例）。虚线边框加 ⚠ 表示冲突：同一组合被多个快捷键使用。右上角按钮切换中文 / English。
   Colors show which app a shortcut belongs to (legend at the bottom). A dashed border with ⚠ marks a conflict. The top-right button switches 中文 / English.

现在的快捷键是**假的示例数据**，在 [`data/sample-shortcuts.json`](data/sample-shortcuts.json)，可以随手改着玩（改完重新 `npm start`）。
The shortcuts are **fake sample data** in `data/sample-shortcuts.json`; edit it and re-run `npm start` to see changes.

### 代码结构 / Code layout

- `src/model/`：数据模型，不含任何绘图代码。`layouts/us-ansi.ts` 是键盘布局（每个键的位置和字），`shortcuts.ts` 把快捷键记录整理成“每个键在某组修饰键下显示什么”。
  Data model only: the keyboard layout and the shortcut index.
- `src/renderer/map.ts` + `static/`：只负责把数据画出来。以后接入真实快捷键时，只需要换掉数据来源。
  Drawing only. Real shortcut data will plug in later without changing this.
