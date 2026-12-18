import { test } from "node:test";
import assert from "node:assert/strict";
import { buildListData, keyLabel, keysText, parseQuery, searchIndices, searchRows } from "../model/list.js";
import type { ShortcutSet } from "../model/types.js";

const set: ShortcutSet = {
  apps: {
    system: { name: { zh: "系统", en: "System" }, color: "#4C8DF6" },
    safari: { name: { zh: "Safari 浏览器", en: "Safari" }, color: "#F5A623" },
    notes: { name: { zh: "备忘录", en: "Notes" }, color: "#7ED321" },
  },
  shortcuts: [
    { app: "system", modifiers: ["cmd"], key: "KeyC", action: { zh: "拷贝", en: "Copy" }, group: { zh: "编辑", en: "Edit" } },
    { app: "system", modifiers: ["cmd"], key: "KeyC", action: { zh: "拷贝", en: "Copy" }, group: { zh: "编辑", en: "Edit" } },
    { app: "system", modifiers: ["shift", "cmd"], key: "Digit4", action: { zh: "截取所选区域", en: "Screenshot of selected area" }, scope: "global", group: { zh: "截屏", en: "Screenshots" } },
    { app: "safari", modifiers: ["cmd"], key: "KeyL", action: { zh: "打开地址栏", en: "Open location" } },
    { app: "notes", modifiers: ["cmd"], key: "KeyL", action: { zh: "清单", en: "Checklist" } },
    { app: "safari", modifiers: ["cmd", "shift"], key: "Digit4", action: { zh: "某个操作", en: "Some action" } },
    { app: "system", modifiers: ["ctrl"], key: "Space", action: { zh: "切换输入法", en: "Switch input source" }, scope: "global" },
    { app: "system", modifiers: ["ctrl", "cmd"], key: "KeyC", action: { zh: "拷贝颜色", en: "Copy color" } },
    { app: "system", modifiers: ["cmd"], key: "KeyQ", action: { zh: "退出", en: "Quit" }, enabled: false },
  ],
};

test("list: one row per shortcut, duplicates once, switched-off ones left out", () => {
  const { rows } = buildListData(set);
  assert.equal(rows.length, 7);
  assert.equal(rows[0].keys, "⌘C");
  assert.equal(rows[1].keys, "⇧⌘4");
  assert.deepEqual(rows[4].modifiers, ["shift", "cmd"]);
  assert.equal(keyLabel("Space"), "Space");
  assert.equal(keyLabel("ArrowLeft"), "←");
  assert.equal(keysText(["cmd", "ctrl"], "KeyF", true), "fn ⌃⌘F");
});

test("list: conflicts follow the Map's rule", () => {
  const { rows } = buildListData(set);
  const by = (en: string) => rows.find((r) => r.action.en === en)!;
  // Two apps both using ⌘L, each only active in its own app: no conflict.
  assert.equal(by("Open location").conflict, false);
  assert.equal(by("Checklist").conflict, false);
  // A global shortcut and an app shortcut on ⇧⌘4: conflict on both sides.
  assert.equal(by("Some action").conflict, true);
  assert.equal(by("Screenshot of selected area").conflict, true);
  assert.deepEqual(by("Some action").conflictsWith, [{ zh: "系统：截取所选区域", en: "System: Screenshot of selected area" }]);
  assert.equal(by("Copy").conflict, false);
});

test("search: modifier symbols, words and + all work", () => {
  assert.deepEqual(parseQuery("⌘⇧4"), { modifiers: ["cmd", "shift"], words: ["4"] });
  assert.deepEqual(parseQuery("Cmd+Shift+4"), parseQuery("⌘⇧4"));
  assert.deepEqual(parseQuery("  option  复制 "), { modifiers: ["opt"], words: ["复制"] });
});

test("search: finds by app, action, group, keys and scope in both languages", () => {
  const { rows } = buildListData(set);
  const actions = (q: string) => searchRows(rows, q).map((r) => r.action.en);
  assert.equal(searchRows(rows, "").length, rows.length);
  assert.deepEqual(actions("拷贝"), ["Copy", "Copy color"]);
  // People type 复制; Apple's Chinese says 拷贝. The exact action ranks first.
  assert.deepEqual(actions("复制"), ["Copy", "Copy color"]);
  assert.deepEqual(actions("copy"), ["Copy", "Copy color"]);
  assert.deepEqual(actions("safari"), ["Open location", "Some action"]);
  assert.deepEqual(actions("截屏"), ["Screenshot of selected area"]);
  assert.deepEqual(actions("⌘⇧4"), ["Screenshot of selected area", "Some action"]);
  assert.deepEqual(actions("全局"), ["Screenshot of selected area", "Switch input source"]);
  assert.deepEqual(actions("空格"), ["Switch input source"]);
  assert.deepEqual(actions("ctrl space"), ["Switch input source"]);
  // "shift" as a modifier must be held, not just appear in the text.
  assert.deepEqual(actions("shift location"), []);
  // The key itself ranks first: ⌘C before other rows that merely contain "c".
  assert.equal(actions("⌘c")[0], "Copy");
  assert.deepEqual(actions("nothing-like-this"), []);
});

test("search: indices point back into the row list", () => {
  const { rows } = buildListData(set);
  const result = searchIndices(rows, "notes");
  assert.deepEqual(result.indices.map((i) => rows[i].action.en), ["Checklist"]);
  assert.deepEqual(result.words, ["notes"]);
});

test("list: each row keeps the source it was read from", () => {
  const source = { kind: "import" as const, file: "thor.json", name: { zh: "导入：thor.json", en: "Imported: thor.json" } };
  const { rows } = buildListData({
    apps: { thor: { name: { zh: "Thor", en: "Thor" }, color: "#123456" } },
    shortcuts: [{ app: "thor", modifiers: ["ctrl", "opt"], key: "KeyS", action: { zh: "Safari", en: "Safari" }, source }],
  });
  assert.deepEqual(rows[0].source, source);
});
