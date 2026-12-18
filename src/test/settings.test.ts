import { test } from "node:test";
import assert from "node:assert/strict";
import { acceleratorLabel, DEFAULT_HOTKEYS, keyPressToAccelerator, parseAccelerator, sameHotkey } from "../model/hotkeys.js";
import { inputSourceName, resolveLayout } from "../model/layouts/index.js";
import { DEFAULT_SETTINGS, normalizeSettings } from "../model/settings.js";

const press = (code: string, mods: Partial<{ meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }> = {}) => ({
  code, meta: false, ctrl: false, alt: false, shift: false, ...mods,
});

test("hotkeys: a key press becomes an Electron accelerator", () => {
  assert.deepEqual(keyPressToAccelerator(press("KeyM", { meta: true, shift: true })), { ok: true, accelerator: "CommandOrControl+Shift+M" });
  assert.deepEqual(keyPressToAccelerator(press("KeyK", { ctrl: true, alt: true })), { ok: true, accelerator: "Control+Alt+K" });
  assert.deepEqual(keyPressToAccelerator(press("Digit1", { meta: true })), { ok: true, accelerator: "CommandOrControl+1" });
  assert.deepEqual(keyPressToAccelerator(press("Space", { alt: true })), { ok: true, accelerator: "Alt+Space" });
  assert.deepEqual(keyPressToAccelerator(press("F5")), { ok: true, accelerator: "F5" });
});

test("hotkeys: refuses modifier-only, shift-only and odd keys", () => {
  assert.deepEqual(keyPressToAccelerator(press("MetaLeft", { meta: true })), { ok: false, reason: "modifier-only" });
  assert.deepEqual(keyPressToAccelerator(press("KeyM")), { ok: false, reason: "needs-modifier" });
  assert.deepEqual(keyPressToAccelerator(press("KeyM", { shift: true })), { ok: false, reason: "needs-modifier" });
  assert.deepEqual(keyPressToAccelerator(press("IntlRo", { meta: true })), { ok: false, reason: "unsupported-key" });
});

test("hotkeys: labels and comparison", () => {
  assert.equal(acceleratorLabel(DEFAULT_HOTKEYS.map), "⇧⌘M");
  assert.equal(acceleratorLabel(DEFAULT_HOTKEYS.list), "⌥⇧⌘M");
  assert.equal(acceleratorLabel("Control+Alt+Space"), "⌃⌥Space");
  assert.equal(acceleratorLabel("CommandOrControl+,"), "⌘,");
  assert.ok(sameHotkey("CommandOrControl+Shift+M", "Shift+Cmd+m"));
  assert.ok(!sameHotkey("CommandOrControl+Shift+M", "CommandOrControl+M"));
  assert.equal(parseAccelerator("Hyper+M"), undefined);
});

test("settings: missing or broken values fall back to defaults", () => {
  assert.deepEqual(normalizeSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ appearance: "dark" }), { ...DEFAULT_SETTINGS, appearance: "dark" });
  const s = normalizeSettings({ appearance: "blue", hotkeys: { map: "Control+Alt+K", list: "nonsense+" }, layout: 3 });
  assert.equal(s.appearance, "system");
  assert.equal(s.hotkeys.map, "Control+Alt+K");
  assert.equal(s.hotkeys.list, DEFAULT_HOTKEYS.list);
  assert.equal(s.layout, "auto");
});

test("layout: automatic choice follows macOS, unknown layouts fall back to US ANSI", () => {
  assert.equal(inputSourceName("com.apple.keylayout.ABC"), "ABC");
  assert.deepEqual(resolveLayout("auto", "com.apple.keylayout.ABC").matched, true);
  const german = resolveLayout("auto", "com.apple.keylayout.German");
  assert.equal(german.layout.id, "us-ansi");
  assert.equal(german.matched, false);
  assert.equal(resolveLayout("us-ansi", "com.apple.keylayout.German").matched, true);
});
