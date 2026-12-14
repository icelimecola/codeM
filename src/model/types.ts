// Data model for the keyboard map. No drawing code here.
// The renderer only receives a MapData object and draws it, so real shortcut
// data can replace the sample JSON later without touching the drawing code.

/** Modifier keys, in Apple's display order: ⌃ ⌥ ⇧ ⌘ */
export type Modifier = "ctrl" | "opt" | "shift" | "cmd";
export const MODIFIER_ORDER: Modifier[] = ["ctrl", "opt", "shift", "cmd"];
export const MODIFIER_SYMBOL: Record<Modifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };

/** Text in both languages. */
export interface Text {
  zh: string;
  en: string;
}

/** One physical key as it sits on the keyboard. Positions are in "key units" (1 = a letter key). */
export interface KeyDef {
  /** Physical key id, same as the browser's KeyboardEvent.code (e.g. "KeyA"). Empty for keys the OS does not report (fn, Touch ID). */
  code: string;
  /** What is printed on the key in this layout. */
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** If this key is itself a modifier, which one. */
  modifier?: Modifier;
}

export interface KeyboardLayout {
  id: string;
  name: Text;
  keys: KeyDef[];
  /** Overall size in key units. */
  width: number;
  height: number;
}

/** One shortcut record, as stored in the data file. */
export interface ShortcutRecord {
  app: string;
  modifiers: Modifier[];
  /** Physical key id (KeyboardEvent.code). */
  key: string;
  action: Text;
}

export interface AppInfo {
  name: Text;
  color: string;
}

export interface ShortcutFile {
  apps: Record<string, AppInfo>;
  shortcuts: ShortcutRecord[];
}

/** What one key shows while a given modifier combination is held. */
export interface Overlay {
  action: Text;
  app: string;
  color: string;
  /** More than one shortcut uses this exact combination. */
  conflict: boolean;
}

/** Everything the Map window needs to draw. */
export interface MapData {
  layout: KeyboardLayout;
  apps: Record<string, AppInfo>;
  /** combo id (e.g. "shift+cmd", see comboId) -> key code -> overlay */
  overlays: Record<string, Record<string, Overlay>>;
}
