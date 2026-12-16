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
