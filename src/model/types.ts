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

/**
 * "app" = only active while its app is frontmost (normal menu shortcuts).
 * "global" = active system-wide (System Settings shortcuts, global hotkeys).
 * App-scoped shortcuts of different apps never conflict; global ones always can.
 */
export type ShortcutScope = "app" | "global";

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

/** One shortcut, after loading (from macOS, the built-in list, or an imported file). */
export interface ShortcutRecord {
  /** Only for shortcuts the user entered in codeM: lets the Data page edit or delete them. */
  id?: string;
  /** Key into ShortcutSet.apps. System shortcuts use "system". */
  app: string;
  modifiers: Modifier[];
  /** Also needs the fn / 🌐 Globe key held. The map cannot show these yet. */
  fn?: boolean;
  /** Physical key id (KeyboardEvent.code). */
  key: string;
  action: Text;
  /** Optional sub-group inside the app, e.g. "Screenshots". */
  group?: Text;
  /** Defaults to "app". Needed to decide which overlapping shortcuts are real conflicts. */
  scope?: ShortcutScope;
  /** Where this record was read from (set when loading). */
  source?: SourceRef;
  /** false = the shortcut exists but is switched off. Treated as true when missing. */
  enabled?: boolean;
}

export interface AppInfo {
  name: Text;
  color: string;
  /** macOS bundle identifier (e.g. com.apple.Safari), when known. */
  bundleId?: string;
}

/** A batch of shortcuts plus the apps they belong to. */
export interface ShortcutSet {
  apps: Record<string, AppInfo>;
  shortcuts: ShortcutRecord[];
}

/**
 * Which source a shortcut was read from. "system" (the user's macOS settings)
 * and "builtin" (codeM's list of standard macOS shortcuts) can never be edited
 * in codeM; "import" (a file in the imports folder) could be, later.
 * "custom" = entered by the user in codeM; these can be edited and deleted.
 */
export interface SourceRef {
  kind: "system" | "builtin" | "import" | "custom";
  name: Text;
  /** File name, for imports. */
  file?: string;
}

/** Where shortcuts came from, shown in the Map window footer. */
export interface SourceInfo {
  name: Text;
  /** Number of shortcuts loaded from this source. */
  count: number;
  /** Set when the whole source could not be read. */
  error?: string;
  /** Problems with single records that were skipped. */
  warnings?: string[];
}

/** One shortcut that uses a particular modifier combination + key. */
export interface OverlayEntry {
  action: Text;
  app: string;
  color: string;
  scope: ShortcutScope;
}

/** What one key shows while a given modifier combination is held. */
export interface Overlay {
  /** Every shortcut for this exact combination + key, in source order. */
  entries: OverlayEntry[];
  /** True when two of the entries are real conflicts (see entriesConflict). */
  conflict: boolean;
}

/** Everything the Map window needs to draw. */
export interface MapData {
  layout: KeyboardLayout;
  apps: Record<string, AppInfo>;
  /** combo id (e.g. "shift+cmd", see comboId) -> key code -> overlay */
  overlays: Record<string, Record<string, Overlay>>;
  sources: SourceInfo[];
  /** Enabled shortcuts that cannot be drawn: key not on this keyboard, or needs fn. */
  hidden: number;
}
