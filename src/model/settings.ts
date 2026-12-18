// The user's codeM settings, as saved in settings.json in the user data folder.
// Pure: reading and writing the file is done by the main process.
import { DEFAULT_HOTKEYS, parseAccelerator, type HotkeyMode } from "./hotkeys.js";

export type Appearance = "system" | "light" | "dark";
/** "auto" = follow the keyboard layout macOS is using; otherwise a layout id. */
export type LayoutChoice = "auto" | string;

export interface Settings {
  appearance: Appearance;
  hotkeys: Record<HotkeyMode, string>;
  layout: LayoutChoice;
}

export const DEFAULT_SETTINGS: Settings = {
  appearance: "system",
  hotkeys: { ...DEFAULT_HOTKEYS },
  layout: "auto",
};

function validHotkey(value: unknown, fallback: string): string {
  return typeof value === "string" && parseAccelerator(value) ? value : fallback;
}

/**
 * Whatever is in settings.json (maybe hand-edited, maybe from an older codeM)
 * -> complete settings. Anything missing or invalid falls back to the default.
 */
export function normalizeSettings(raw: unknown): Settings {
  const data = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const hotkeys = data.hotkeys && typeof data.hotkeys === "object" ? (data.hotkeys as Record<string, unknown>) : {};
  return {
    appearance: data.appearance === "light" || data.appearance === "dark" ? data.appearance : "system",
    hotkeys: {
      map: validHotkey(hotkeys.map, DEFAULT_HOTKEYS.map),
      list: validHotkey(hotkeys.list, DEFAULT_HOTKEYS.list),
    },
    layout: typeof data.layout === "string" && data.layout ? data.layout : "auto",
  };
}
