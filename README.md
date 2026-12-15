**中文** | [English](README.en.md)

# codeM

codeM（M 代表 map，地图）把你的键盘快捷键画在一张键盘图上。按住 ⌘ 这样的修饰键，所有有快捷键的键都会亮起来，并在键上写出快捷键的名称。可搜索的列表视图正在计划中。

> **早期预览版。** codeM 目前只支持 macOS。它会读取你在“系统设置 › 键盘 › 键盘快捷键”里的系统快捷键，再加上 ⌘C、⌘V、⌘Q 这类通用快捷键。其他 App 的快捷键可以用导入文件加进来。codeM 只看不改：它从不修改任何快捷键。

## 安装和运行

需要先安装 [Node.js](https://nodejs.org/)（当前的 LTS 长期支持版）和 Git。

```sh
git clone https://github.com/icelimecola/codeM.git
cd codeM
npm install
npm start
```

`npm install` 只需要第一次运行，之后每次运行 `npm start` 就够了。

codeM 住在菜单栏里：屏幕右上角会出现一个 **M**。它没有 Dock 图标。要退出，点 **M**，选 **Quit codeM**。

## 快捷键

| 快捷键 | 打开 |
| --- | --- |
| `⌘⇧M` | **Map 地图**：画着快捷键的键盘 |
| `⌘⇧⌥M` | **List 列表**：可搜索的快捷键列表（即将推出，目前是空的） |

窗口已经打开时，再按一次它的快捷键会把窗口调到最前面。

## 使用地图

1. 按 `⌘⇧M`。地图显示的是 MacBook 美式（US ANSI）键盘。
2. 先点一下窗口，然后**按住** `⌘`、`⌥`、`⇧` 或 `⌃`，单独按或几个一起按都行。
   在这个组合下有快捷键的键会上色。键上的字母保持不动，快捷键名称显示在字母下面。松开按键就会隐藏。
3. 不想一直按着？可以**点击**地图上的修饰键（command、option……）让它保持按下，再点一次取消。
4. 每种颜色代表一个应用，看窗口底部的图例就知道是哪个。虚线边框加 ⚠ 表示冲突：两个快捷键用了同一组按键。
5. 鼠标移到键上可以看到完整的快捷键名称。右上角的按钮可以在中文和 English 之间切换。

## 快捷键从哪里来

地图窗口底部有一行小字，写着每个来源读到了多少个快捷键。鼠标移到带 ⚠ 的来源上可以看到原因。

1. **macOS 系统设置**：用苹果自带的 `defaults export com.apple.symbolichotkeys` 命令读取（只读）。你没改过的项目按 macOS 出厂设置显示；你在系统设置里关掉的不会显示。
2. **macOS 通用快捷键**：⌘C、⌘V、⌘Q 等，写在 [`data/macos-standard.json`](data/macos-standard.json) 里。
3. **导入文件**：把符合 codeM 导入格式的 `.json` 文件放进 `~/Library/Application Support/codem/imports/`（第一次打开地图时会自动建好这个文件夹），再按一次 `⌘⇧M` 就会显示。格式说明见 [`schema/codem-shortcuts.schema.json`](schema/codem-shortcuts.schema.json)，示例见 [`examples/sample-import.json`](examples/sample-import.json)。

快捷键按**按键的位置**记录（W3C `KeyboardEvent.code` 名称，例如 `KeyK` 表示 K 所在的那个键），所以换键盘布局也不会错位。

需要按住 fn（🌐）的快捷键、不带修饰键的快捷键（比如 F11），以及 MacBook 键盘上没有的键（比如 Home），暂时画不到地图上，只在底部计数。

## 开发者说明

- `src/model/`：只放数据。`layouts/us-ansi.ts` 描述每个键的位置和键上印的字；`shortcuts.ts` 把快捷键记录整理成“在某组修饰键下，每个键显示什么”；`import-format.ts` 检查并读取导入文件；`macos/` 把 macOS 的设置文件转换成快捷键记录。
- `src/sources.ts`：把所有来源收集到一起（只读）。
- `npm test` 运行测试。
- `src/renderer/map.ts` 和 `static/`：只负责绘图。它们拿到的是整理好的数据，所以以后换成真实的快捷键来源时，不需要改这部分。
- `src/main.ts`：菜单栏图标、全局快捷键和窗口。
