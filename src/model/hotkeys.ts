// Turning a key press from the Settings window into an Electron "accelerator"
// (the string globalShortcut.register expects, e.g. "CommandOrControl+Shift+M"),
// and back into symbols for display (⇧⌘M). Pure functions, no Electron.
import { keysText } from "./list.js";
import type { Modifier } from "./types.js";

export type HotkeyMode = "map" | "list";

export const DEFAULT_HOTKEYS: Record<HotkeyMode, string> = {
  map: "CommandOrControl+Shift+M",
  list: "CommandOrControl+Shift+Alt+M",
};

/** What the Settings page sends when the user presses a combination. */
export interface KeyPress {
  /** KeyboardEvent.code: the physical key, e.g. "KeyM". */
  code: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Physical key (KeyboardEvent.code) -> Electron accelerator key name. */
const NAMED_KEYS: Record<string, string> = {
  Space: "Space",
  Enter: "Return",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

const MODIFIER_CODES = /^(Meta|Control|Alt|Shift)(Left|Right)$|^(CapsLock|Fn)$/;

function acceleratorKey(code: string): string | undefined {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  return NAMED_KEYS[code];
}

export type RecordResult =
  | { ok: true; accelerator: string }
  /** "modifier-only": only modifiers held so far (still recording). */
  | { ok: false; reason: "modifier-only" | "needs-modifier" | "unsupported-key" };

/**
 * A key press -> accelerator. Needs at least one of ⌘ ⌃ ⌥ (⇧ alone is not
 * enough, it would block typing capital letters everywhere), except for the
 * function keys F1–F24, which may be used with any modifiers.
 */
export function keyPressToAccelerator(press: KeyPress): RecordResult {
  if (MODIFIER_CODES.test(press.code)) return { ok: false, reason: "modifier-only" };
  const key = acceleratorKey(press.code);
  if (!key) return { ok: false, reason: "unsupported-key" };
  const isFnKey = /^F\d+$/.test(key);
  if (!isFnKey && !press.meta && !press.ctrl && !press.alt) return { ok: false, reason: "needs-modifier" };
  const parts: string[] = [];
  // codeM is Mac first; on macOS "CommandOrControl" means ⌘. ⌃ is written as
  // "Control" so it stays ⌃ (and does not turn into ⌘).
  if (press.meta) parts.push("CommandOrControl");
  if (press.ctrl) parts.push("Control");
  if (press.alt) parts.push("Alt");
  if (press.shift) parts.push("Shift");
  parts.push(key);
  return { ok: true, accelerator: parts.join("+") };
}

const ACCEL_MODIFIERS: Record<string, Modifier> = {
  commandorcontrol: "cmd",
  cmdorctrl: "cmd",
  command: "cmd",
  cmd: "cmd",
  super: "cmd",
  meta: "cmd",
  control: "ctrl",
  ctrl: "ctrl",
  alt: "opt",
  option: "opt",
  shift: "shift",
};

const CODE_FOR_KEY: Record<string, string> = Object.fromEntries(Object.entries(NAMED_KEYS).map(([code, key]) => [key.toLowerCase(), code]));

/** Parse an accelerator we wrote (or a hand-edited one) into modifiers + physical key. */
export function parseAccelerator(accelerator: string): { modifiers: Modifier[]; code: string } | undefined {
  const parts = accelerator.split("+");
  // "CommandOrControl+Shift++" style: an empty last part means the key is "+".
  if (parts.length > 1 && parts[parts.length - 1] === "" && parts[parts.length - 2] === "") return undefined;
  const key = parts.pop();
  if (!key) return undefined;
  const modifiers: Modifier[] = [];
  for (const p of parts) {
    const m = ACCEL_MODIFIERS[p.toLowerCase()];
    if (!m) return undefined;
    if (!modifiers.includes(m)) modifiers.push(m);
  }
  let code: string | undefined;
  if (/^[A-Za-z]$/.test(key)) code = `Key${key.toUpperCase()}`;
  else if (/^\d$/.test(key)) code = `Digit${key}`;
  else if (/^F([1-9]|1\d|2[0-4])$/i.test(key)) code = key.toUpperCase();
  else code = CODE_FOR_KEY[key.toLowerCase()];
  return code ? { modifiers, code } : undefined;
}

/** "CommandOrControl+Shift+M" -> "⇧⌘M" (the same style as the List window). */
export function acceleratorLabel(accelerator: string): string {
  const parsed = parseAccelerator(accelerator);
  return parsed ? keysText(parsed.modifiers, parsed.code) : accelerator;
}

/** True if two accelerators mean the same key combination. */
export function sameHotkey(a: string, b: string): boolean {
  const pa = parseAccelerator(a);
  const pb = parseAccelerator(b);
  if (!pa || !pb) return a === b;
  return pa.code === pb.code && pa.modifiers.length === pb.modifiers.length && pa.modifiers.every((m) => pb.modifiers.includes(m));
}
