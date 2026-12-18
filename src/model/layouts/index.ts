// Every keyboard layout codeM can draw, and how the Settings choice picks one.
// So far there is only one drawing (US ANSI MacBook). New layouts get added to
// LAYOUTS, and to INPUT_SOURCE_LAYOUTS if macOS should pick them automatically.
import type { KeyboardLayout } from "../types.js";
import { US_ANSI } from "./us-ansi.js";

export const LAYOUTS: KeyboardLayout[] = [US_ANSI];
export const DEFAULT_LAYOUT = US_ANSI;

/**
 * macOS keyboard input source id (com.apple.keylayout.*) -> layout id.
 * Chinese input methods (Pinyin etc.) type on the ABC / US layout underneath.
 */
const INPUT_SOURCE_LAYOUTS: Record<string, string> = {
  "com.apple.keylayout.ABC": "us-ansi",
  "com.apple.keylayout.US": "us-ansi",
};

/** Short readable name of a macOS input source id: "com.apple.keylayout.ABC" -> "ABC". */
export function inputSourceName(id: string): string {
  return id.replace(/^com\.apple\.(keylayout|inputmethod)\./, "").replace(/[._-]+/g, " ").trim() || id;
}

/** The layout for this Settings choice. `detected` is the macOS input source id, if known. */
export function resolveLayout(choice: string, detected?: string): { layout: KeyboardLayout; matched: boolean } {
  if (choice !== "auto") {
    const picked = LAYOUTS.find((l) => l.id === choice);
    if (picked) return { layout: picked, matched: true };
  }
  const id = detected ? INPUT_SOURCE_LAYOUTS[detected] : undefined;
  const layout = LAYOUTS.find((l) => l.id === id);
  return layout ? { layout, matched: true } : { layout: DEFAULT_LAYOUT, matched: false };
}
