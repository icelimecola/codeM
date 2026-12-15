import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { parseImport } from "../model/import-format.js";
import { KNOWN_CODES } from "../model/macos/keycodes.js";
import { US_ANSI } from "../model/layouts/us-ansi.js";
import { buildMapData, mergeSets } from "../model/shortcuts.js";
import type { ShortcutSet } from "../model/types.js";

const root = join(__dirname, "..", "..");
const readJson = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
const schema = readJson("schema/codem-shortcuts.schema.json");

test("JSON Schema is valid and accepts the bundled files", () => {
  const ajv = new Ajv2020({ allErrors: true, validateFormats: false });
  const validate = ajv.compile(schema);
  for (const f of ["data/macos-standard.json", "examples/sample-import.json"]) {
    assert.ok(validate(readJson(f)), `${f}: ${ajv.errorsText(validate.errors)}`);
  }
  assert.equal(validate({ format: "codem-shortcuts", version: 1, shortcuts: [{ app: "x", key: "K", modifiers: [], action: "a" }] }), false);
});

test("schema key list matches the keys codeM knows", () => {
  assert.deepEqual(new Set(schema.$defs.keyCode.enum), KNOWN_CODES);
});

test("import: normalises text, assigns colors, skips bad records", () => {
  const { set, warnings } = parseImport({
    format: "codem-shortcuts",
    version: 1,
    apps: { editor: { name: "Editor" } },
    shortcuts: [
      { app: "editor", key: "KeyK", modifiers: ["cmd", "cmd"], action: "Clear" },
      { app: "other", key: "KeyJ", modifiers: ["fn", "ctrl"], action: { zh: "跳转" } },
      { app: "editor", key: "k", modifiers: ["cmd"], action: "Bad key" },
      { app: "editor", key: "KeyL", modifiers: ["meta"], action: "Bad modifier" },
    ],
  });
  assert.equal(set.shortcuts.length, 2);
  assert.equal(warnings.length, 2);
  assert.deepEqual(set.shortcuts[0], { app: "editor", key: "KeyK", modifiers: ["cmd"], action: { zh: "Clear", en: "Clear" } });
  assert.deepEqual(set.shortcuts[1].action, { zh: "跳转", en: "跳转" });
  assert.equal(set.shortcuts[1].fn, true);
  assert.match(set.apps.editor.color, /^#[0-9A-F]{6}$/);
  assert.notEqual(set.apps.editor.color, set.apps.other.color);
  assert.throws(() => parseImport({ format: "something-else", version: 1, shortcuts: [] }), /format/);
  assert.throws(() => parseImport({ format: "codem-shortcuts", version: 2, shortcuts: [] }), /version/);
});

test("map: duplicates merge, real clashes are conflicts, undrawable ones are counted", () => {
  const sys: ShortcutSet = {
    apps: { system: { name: { zh: "系统", en: "System" }, color: "#4C8DF6" } },
    shortcuts: [
      { app: "system", key: "KeyC", modifiers: ["cmd"], action: { zh: "拷贝", en: "Copy" } },
      { app: "system", key: "Space", modifiers: ["cmd"], action: { zh: "聚焦", en: "Spotlight" } },
      { app: "system", key: "KeyQ", modifiers: [], fn: true, action: { zh: "快速备忘录", en: "Quick Note" } },
      { app: "system", key: "F11", modifiers: [], action: { zh: "显示桌面", en: "Show Desktop" } },
      { app: "system", key: "Home", modifiers: ["cmd"], action: { zh: "x", en: "x" } },
      { app: "system", key: "KeyZ", modifiers: ["cmd"], action: { zh: "z", en: "z" }, enabled: false },
    ],
  };
  const other: ShortcutSet = {
    apps: { system: { name: { zh: "x", en: "x" }, color: "#000000" }, raycast: { name: { zh: "R", en: "R" }, color: "#FF0000" } },
    shortcuts: [
      { app: "system", key: "KeyC", modifiers: ["cmd"], action: { zh: "拷贝", en: "Copy" } },
      { app: "raycast", key: "Space", modifiers: ["cmd"], action: { zh: "启动", en: "Launch" } },
    ],
  };
  const map = buildMapData(US_ANSI, mergeSets([sys, other]));
  assert.equal(map.apps.system.color, "#4C8DF6"); // first definition wins
  assert.equal(map.overlays.cmd.KeyC.conflict, false);
  assert.equal(map.overlays.cmd.Space.conflict, true);
  assert.equal(map.overlays.cmd.KeyZ, undefined);
  assert.equal(map.hidden, 3);
});

test("built-in standard list has ⌘C, ⌘V, ⌘Q in the system category", () => {
  const { set, warnings } = parseImport(readJson("data/macos-standard.json"));
  assert.deepEqual(warnings, []);
  for (const key of ["KeyC", "KeyV", "KeyQ"]) {
    assert.ok(set.shortcuts.some((s) => s.app === "system" && s.key === key && s.modifiers.join() === "cmd"));
  }
});
