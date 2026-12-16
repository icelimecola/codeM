// Converts the modifier flags carried by global keyboard events into codeM's
// ordered modifier list. Kept free of Electron/native imports so it can be tested.
import { MODIFIER_ORDER, type Modifier } from "./types.js";

export interface ModifierKeyFlags {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** e.g. { metaKey: true, shiftKey: true } -> ["shift", "cmd"] */
export function modifiersFromFlags(flags: ModifierKeyFlags): Modifier[] {
  return MODIFIER_ORDER.filter((m) => {
    switch (m) {
      case "ctrl":
        return flags.ctrlKey;
      case "opt":
        return flags.altKey;
      case "shift":
        return flags.shiftKey;
      case "cmd":
        return flags.metaKey;
    }
  });
}

// uiohook scan codes of the modifier keys themselves (left and right):
// Ctrl, CtrlRight, Alt, AltRight, Shift, ShiftRight, Meta, MetaRight.
const MODIFIER_KEYCODES = new Set([0x001d, 0x0e1d, 0x0038, 0x0e38, 0x002a, 0x0036, 0x0e5b, 0x0e5c]);

/** True when the key pressed or released is itself ⌃ ⌥ ⇧ or ⌘. */
export function isModifierKeycode(keycode: number): boolean {
  return MODIFIER_KEYCODES.has(keycode);
}
