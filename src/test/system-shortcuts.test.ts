import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePlist } from "../model/macos/plist.js";
import { KNOWN, symbolicHotkeysToShortcuts } from "../model/macos/symbolic-hotkeys.js";
import { SYMBOLIC_HOTKEYS_XML } from "./fixtures.js";

test("plist parser reads dicts, arrays, numbers, booleans and escaped text", () => {
  const v = parsePlist(SYMBOLIC_HOTKEYS_XML) as any;
  assert.equal(v.note, "A & B <C>");
  assert.deepEqual(v.empty, []);
  assert.equal(v.AppleSymbolicHotKeys["28"].enabled, false);
  assert.deepEqual(v.AppleSymbolicHotKeys["64"].value.parameters, [32, 49, 786432]);
  assert.throws(() => parsePlist("<plist><dict><key>a</key></plist>"));
});

test("user settings win over factory defaults; physical keys; fn handling", () => {
  const { shortcuts, warnings } = symbolicHotkeysToShortcuts(parsePlist(SYMBOLIC_HOTKEYS_XML));
  assert.deepEqual(warnings, []);
  const byAction = (en: string) => shortcuts.filter((s) => s.action.en === en);

  // Spotlight moved from ⌘Space to ⌃⌥Space by the user (786432 = ctrl|opt).
  const spotlight = byAction("Show Spotlight search");
  assert.equal(spotlight.length, 1);
  assert.deepEqual(spotlight[0], {
    app: "system",
    key: "Space",
    modifiers: ["ctrl", "opt"],
    action: KNOWN[64].action,
    group: KNOWN[64].group,
    scope: "global",
  });

  // Turned off in Settings: kept, but marked disabled.
  assert.equal(byAction("Save picture of screen as a file")[0].enabled, false);
  assert.deepEqual(byAction("Save picture of screen as a file")[0].modifiers, ["shift", "cmd"]);

  // Cleared shortcut (65535): no record at all, and the factory ⌃Space is NOT added back.
  assert.equal(byAction("Select the previous input source").length, 0);

  // F2 carries the fn bit automatically; that is not a real fn press.
  const menuBar = byAction("Move focus to the menu bar")[0];
  assert.equal(menuBar.key, "F2");
  assert.equal(menuBar.fn, undefined);

  // Unknown id still shows up, with a generic name. Keycode 40 = K position.
  const unknown = shortcuts.find((s) => s.action.en === "System shortcut #999")!;
  assert.equal(unknown.key, "KeyK");
  assert.deepEqual(unknown.modifiers, ["opt", "cmd"]);

  // Entry present without a value: treated as "no shortcut".
  assert.equal(byAction("Quick Note").length, 0);

  // Ids missing from the file fall back to their factory shortcut.
  const copyArea = byAction("Copy picture of selected area to the clipboard")[0];
  assert.deepEqual([copyArea.key, copyArea.modifiers], ["Digit4", ["ctrl", "shift", "cmd"]]);
});

test("unreadable settings fall back to factory defaults", () => {
  const { shortcuts } = symbolicHotkeysToShortcuts(null);
  const spotlight = shortcuts.find((s) => s.action.en === "Show Spotlight search")!;
  assert.deepEqual([spotlight.key, spotlight.modifiers], ["Space", ["cmd"]]);
  const quickNote = shortcuts.find((s) => s.action.en === "Quick Note")!;
  assert.equal(quickNote.fn, true);
  assert.ok(shortcuts.every((s) => s.app === "system"));
  assert.ok(shortcuts.every((s) => s.scope === "global"));
});
