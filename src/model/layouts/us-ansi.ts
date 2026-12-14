// Standard MacBook keyboard, US ANSI layout.
// Each row is a list of keys from left to right; widths are in key units.
// Later, other layouts (or one detected from macOS) only need to change the labels.
import type { KeyDef, KeyboardLayout, Modifier } from "../types.js";

interface K {
  code: string;
  label: string;
  w?: number;
  modifier?: Modifier;
}
type Item = K | { stack: [K, K] }; // two half-height keys on top of each other (↑ ↓)

const k = (code: string, label: string, w = 1, modifier?: Modifier): K => ({ code, label, w, modifier });
const letters = (codes: string) => codes.split("").map((c) => k(`Key${c}`, c));

const FN_ROW_HEIGHT = 0.6;

const rows: { h: number; items: Item[] }[] = [
  {
    h: FN_ROW_HEIGHT,
    items: [
      k("Escape", "esc", 1.5),
      ...Array.from({ length: 12 }, (_, i) => k(`F${i + 1}`, `F${i + 1}`)),
      k("", "Touch ID"),
    ],
  },
  {
    h: 1,
    items: [
      k("Backquote", "`"),
      ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((d) => k(`Digit${d}`, d)),
      k("Minus", "-"),
      k("Equal", "="),
      k("Backspace", "delete", 1.5),
    ],
  },
  {
    h: 1,
    items: [k("Tab", "tab", 1.5), ...letters("QWERTYUIOP"), k("BracketLeft", "["), k("BracketRight", "]"), k("Backslash", "\\")],
  },
  {
    h: 1,
    items: [k("CapsLock", "caps lock", 1.75), ...letters("ASDFGHJKL"), k("Semicolon", ";"), k("Quote", "'"), k("Enter", "return", 1.75)],
  },
  {
    h: 1,
    items: [
      k("ShiftLeft", "shift", 2.25, "shift"),
      ...letters("ZXCVBNM"),
      k("Comma", ","),
      k("Period", "."),
      k("Slash", "/"),
      k("ShiftRight", "shift", 2.25, "shift"),
    ],
  },
  {
    h: 1,
    items: [
      k("", "fn"),
      k("ControlLeft", "control", 1, "ctrl"),
      k("AltLeft", "option", 1, "opt"),
      k("MetaLeft", "command", 1.25, "cmd"),
      k("Space", "", 5),
      k("MetaRight", "command", 1.25, "cmd"),
      k("AltRight", "option", 1, "opt"),
      k("ArrowLeft", "←"),
      { stack: [k("ArrowUp", "↑"), k("ArrowDown", "↓")] },
      k("ArrowRight", "→"),
    ],
  },
];

const GAP = 0.1; // space between rows, in key units

function build(): KeyboardLayout {
  const keys: KeyDef[] = [];
  let y = 0;
  let width = 0;
  for (const row of rows) {
    let x = 0;
    for (const item of row.items) {
      if ("stack" in item) {
        const half = row.h / 2;
        item.stack.forEach((s, i) => keys.push({ code: s.code, label: s.label, x, y: y + i * half, w: s.w ?? 1, h: half }));
        x += item.stack[0].w ?? 1;
      } else {
        const w = item.w ?? 1;
        keys.push({ code: item.code, label: item.label, x, y, w, h: row.h, ...(item.modifier ? { modifier: item.modifier } : {}) });
        x += w;
      }
    }
    width = Math.max(width, x);
    y += row.h + GAP;
  }
  return { id: "us-ansi", name: { zh: "美式 ANSI（MacBook）", en: "US ANSI (MacBook)" }, keys, width, height: y - GAP };
}

export const US_ANSI: KeyboardLayout = build();
