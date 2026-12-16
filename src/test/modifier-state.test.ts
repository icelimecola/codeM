import { test } from "node:test";
import assert from "node:assert/strict";
import { isModifierKeycode, modifiersFromFlags } from "../model/modifier-state.js";

test("modifier flags become an ordered modifier list", () => {
  const none = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  assert.deepEqual(modifiersFromFlags(none), []);
  assert.deepEqual(modifiersFromFlags({ ...none, metaKey: true }), ["cmd"]);
  assert.deepEqual(
    modifiersFromFlags({ ...none, ctrlKey: true, altKey: true, shiftKey: true, metaKey: true }),
    ["ctrl", "opt", "shift", "cmd"],
  );
  assert.deepEqual(modifiersFromFlags({ ...none, shiftKey: true, metaKey: true }), ["shift", "cmd"]);
});

test("modifier keys are recognised by their uiohook keycode", () => {
  for (const code of [0x001d, 0x0e1d, 0x0038, 0x0e38, 0x002a, 0x0036, 0x0e5b, 0x0e5c]) {
    assert.equal(isModifierKeycode(code), true);
  }
  assert.equal(isModifierKeycode(0x001e), false); // A
  assert.equal(isModifierKeycode(0x000f), false); // Tab
});
