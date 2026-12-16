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

// uiohook scan codes of the modifier keys themselves (left and right).
const MODIFIER_BY_KEYCODE = new Map<number, Modifier>([
  [0x001d, "ctrl"], [0x0e1d, "ctrl"],
  [0x0038, "opt"], [0x0e38, "opt"],
  [0x002a, "shift"], [0x0036, "shift"],
  [0x0e5b, "cmd"], [0x0e5c, "cmd"],
]);

/** Which modifier a key is, or undefined for ordinary keys. */
export function modifierForKeycode(keycode: number): Modifier | undefined {
  return MODIFIER_BY_KEYCODE.get(keycode);
}

/**
 * Tracks which modifier keys are held, from the modifier keys' own down/up
 * events. We do not use the modifier flags that uiohook attaches to events:
 * on macOS uiohook reads them once when it starts, so when it starts while ⌘
 * is still held (just after ⌘⇧M) and misses the release, it reports ⌘ as held
 * on every later key. Starting from "nothing held" can at worst miss a key
 * that was already down, which corrects itself on the next press.
 */
export class ModifierTracker {
  private down = new Set<number>();

  /** Feed a key event. Returns true when the held modifiers changed. */
  handle(keycode: number, pressed: boolean): boolean {
    if (!MODIFIER_BY_KEYCODE.has(keycode)) return false;
    const had = this.down.has(keycode);
    if (pressed) this.down.add(keycode);
    else this.down.delete(keycode);
    return had !== pressed;
  }

  /** Held modifiers in display order, e.g. ["shift", "cmd"]. */
  get modifiers(): Modifier[] {
    const held = new Set([...this.down].map((code) => MODIFIER_BY_KEYCODE.get(code)!));
    return MODIFIER_ORDER.filter((m) => held.has(m));
  }

  reset(): void {
    this.down.clear();
  }
}
