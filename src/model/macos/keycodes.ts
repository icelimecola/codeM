// macOS virtual key codes (kVK_* in Carbon's Events.h) -> physical key id
// (W3C KeyboardEvent.code). A virtual key code names a key by its position on
// the keyboard, not by the letter printed on it, so this table is the same for
// every keyboard layout (QWERTY, AZERTY, Dvorak...).

export const MAC_KEYCODE_TO_CODE: Record<number, string> = {
  0: "KeyA", 1: "KeyS", 2: "KeyD", 3: "KeyF", 4: "KeyH", 5: "KeyG", 6: "KeyZ", 7: "KeyX",
  8: "KeyC", 9: "KeyV", 10: "IntlBackslash", 11: "KeyB", 12: "KeyQ", 13: "KeyW", 14: "KeyE", 15: "KeyR",
  16: "KeyY", 17: "KeyT", 18: "Digit1", 19: "Digit2", 20: "Digit3", 21: "Digit4", 22: "Digit6", 23: "Digit5",
  24: "Equal", 25: "Digit9", 26: "Digit7", 27: "Minus", 28: "Digit8", 29: "Digit0", 30: "BracketRight", 31: "KeyO",
  32: "KeyU", 33: "BracketLeft", 34: "KeyI", 35: "KeyP", 36: "Enter", 37: "KeyL", 38: "KeyJ", 39: "Quote",
  40: "KeyK", 41: "Semicolon", 42: "Backslash", 43: "Comma", 44: "Slash", 45: "KeyN", 46: "KeyM", 47: "Period",
  48: "Tab", 49: "Space", 50: "Backquote", 51: "Backspace", 53: "Escape",
  54: "MetaRight", 55: "MetaLeft", 56: "ShiftLeft", 57: "CapsLock", 58: "AltLeft", 59: "ControlLeft",
  60: "ShiftRight", 61: "AltRight", 62: "ControlRight", 63: "Fn",
  64: "F17", 65: "NumpadDecimal", 67: "NumpadMultiply", 69: "NumpadAdd", 71: "NumLock",
  72: "AudioVolumeUp", 73: "AudioVolumeDown", 74: "AudioVolumeMute",
  75: "NumpadDivide", 76: "NumpadEnter", 78: "NumpadSubtract", 79: "F18", 80: "F19", 81: "NumpadEqual",
  82: "Numpad0", 83: "Numpad1", 84: "Numpad2", 85: "Numpad3", 86: "Numpad4", 87: "Numpad5", 88: "Numpad6", 89: "Numpad7",
  90: "F20", 91: "Numpad8", 92: "Numpad9", 93: "IntlYen", 94: "IntlRo", 95: "NumpadComma",
  96: "F5", 97: "F6", 98: "F7", 99: "F3", 100: "F8", 101: "F9", 102: "Lang2", 103: "F11", 104: "Lang1",
  105: "F13", 106: "F16", 107: "F14", 109: "F10", 110: "ContextMenu", 111: "F12", 113: "F15",
  114: "Help", 115: "Home", 116: "PageUp", 117: "Delete", 118: "F4", 119: "End", 120: "F2",
  121: "PageDown", 122: "F1", 123: "ArrowLeft", 124: "ArrowRight", 125: "ArrowDown", 126: "ArrowUp",
};

/** Every physical key id codeM knows about. Imported files must use one of these. */
export const KNOWN_CODES: ReadonlySet<string> = new Set(Object.values(MAC_KEYCODE_TO_CODE));

/** Modifier bits in a macOS event modifier mask (NSEvent.ModifierFlags). */
export const MAC_FLAG = {
  shift: 1 << 17, // 0x020000
  ctrl: 1 << 18, // 0x040000
  opt: 1 << 19, // 0x080000
  cmd: 1 << 20, // 0x100000
  numericPad: 1 << 21, // 0x200000, set on arrow keys; not a key the user presses
  fn: 1 << 23, // 0x800000, the fn / 🌐 Globe key; also set on F-keys and arrows
} as const;

/** Keys for which macOS sets the fn bit by itself. For these, fn is not a real extra key press. */
export function fnIsImplicit(code: string): boolean {
  return /^F\d+$/.test(code) || code.startsWith("Arrow") || ["Home", "End", "PageUp", "PageDown", "Delete", "Help"].includes(code);
}
