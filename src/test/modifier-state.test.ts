import { test } from "node:test";
import assert from "node:assert/strict";
import { ModifierTracker, modifierForKeycode, modifiersFromFlags } from "../model/modifier-state.js";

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
  assert.equal(modifierForKeycode(0x0e5b), "cmd");
  assert.equal(modifierForKeycode(0x0e5c), "cmd");
  assert.equal(modifierForKeycode(0x0036), "shift");
  assert.equal(modifierForKeycode(0x001e), undefined); // A
});

test("tracker follows modifier key presses and releases", () => {
  const t = new ModifierTracker();
  assert.equal(t.handle(0x0e5b, true), true); // ⌘ down
  assert.equal(t.handle(0x002a, true), true); // ⇧ down
  assert.deepEqual(t.modifiers, ["shift", "cmd"]);
  assert.equal(t.handle(0x001e, true), false); // A: not a modifier
  assert.equal(t.handle(0x0e5b, false), true); // ⌘ up
  assert.deepEqual(t.modifiers, ["shift"]);
});

test("a release seen without its press (watcher started while held) leaves nothing stuck", () => {
  const t = new ModifierTracker();
  assert.equal(t.handle(0x0e5b, false), false);
  assert.deepEqual(t.modifiers, []);
  // Left and right ⌘ are separate keys: releasing one keeps ⌘ held.
  t.handle(0x0e5b, true);
  t.handle(0x0e5c, true);
  t.handle(0x0e5b, false);
  assert.deepEqual(t.modifiers, ["cmd"]);
});
