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

- `⌘⇧M` 打开 **Map** 窗口（键盘地图模式，目前是空的）/ opens the **Map** window (keyboard map mode, empty for now).
- `⌘⇧⌥M` 打开 **List** 窗口（搜索列表模式，目前是空的）/ opens the **List** window (searchable list mode, empty for now).

窗口已经打开时，再按快捷键会把它调到最前面。
If a window is already open, its shortcut brings it to the front.
