import { test } from "node:test";
import assert from "node:assert/strict";
import { modifiersFromFlags } from "../model/modifier-state.js";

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
