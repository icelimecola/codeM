// Shortcuts the user enters by hand in codeM (Settings ▸ Data ▸ "+ New", or
// right-click a key on the Map). Pure functions, no Electron, no files: main.ts
// reads and writes the file and calls these.
//
// They are kept in one file, custom-shortcuts.json in codeM's user data folder.
// That file is in the normal import format ("codem-shortcuts" v1), so it can be
// shared or backed up like any import file. Each shortcut also has an "id",
// so it can be edited or deleted later.
import { PALETTE, toText } from "./import-format.js";
import { KNOWN_CODES } from "./macos/keycodes.js";
import { MODIFIER_ORDER, type AppInfo, type Modifier, type ShortcutRecord, type ShortcutScope, type ShortcutSet, type SourceRef, type Text } from "./types.js";

export const CUSTOM_FILE = "custom-shortcuts.json";

/** App id for shortcuts that belong to no app (e.g. a global hotkey of a small tool). */
export const GLOBAL_APP = "global";
export const GLOBAL_APP_INFO: AppInfo = { name: { zh: "全局", en: "Global" }, color: "#8E8E93" };

export const CUSTOM_SOURCE: SourceRef = { kind: "custom", name: { zh: "我的快捷键", en: "My shortcuts" } };

export interface CustomApp {
  name: Text;
  color: string;
  /** Set for apps picked from the apps installed on this Mac. */
  bundleId?: string;
}

export interface CustomShortcut {
  id: string;
  app: string;
  key: string;
  modifiers: Modifier[];
  action: Text;
  scope: ShortcutScope;
}

export interface CustomData {
  apps: Record<string, CustomApp>;
  shortcuts: CustomShortcut[];
}

export const emptyCustom = (): CustomData => ({ apps: {}, shortcuts: [] });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MODIFIERS: ReadonlySet<string> = new Set(MODIFIER_ORDER);

/** Read the file's JSON. Anything broken is left out instead of failing the whole file. */
export function parseCustom(json: unknown): CustomData {
  const out = emptyCustom();
  if (!isObj(json)) return out;
  if (isObj(json.apps)) {
    for (const [id, raw] of Object.entries(json.apps)) {
      if (!isObj(raw) || !id) continue;
      const name = toText(raw.name);
      if (!name) continue;
      const app: CustomApp = { name, color: typeof raw.color === "string" && COLOR.test(raw.color) ? raw.color.toUpperCase() : PALETTE[0] };
      if (typeof raw.bundleId === "string" && raw.bundleId) app.bundleId = raw.bundleId;
      out.apps[id] = app;
    }
  }
  if (Array.isArray(json.shortcuts)) {
    const ids = new Set<string>();
    for (const raw of json.shortcuts) {
      if (!isObj(raw)) continue;
      const action = toText(raw.action);
      const { id, app, key, modifiers } = raw;
      if (typeof id !== "string" || !id || ids.has(id)) continue;
      if (typeof app !== "string" || !app || typeof key !== "string" || !KNOWN_CODES.has(key) || !action) continue;
      if (!Array.isArray(modifiers) || modifiers.some((m) => typeof m !== "string" || !MODIFIERS.has(m))) continue;
      ids.add(id);
      out.shortcuts.push({
        id,
        app,
        key,
        modifiers: sortModifiers(modifiers as Modifier[]),
        action,
        scope: raw.scope === "global" ? "global" : "app",
      });
    }
  }
  return out;
}

/** The JSON to write to the file (import format, plus ids). */
export function serializeCustom(data: CustomData): object {
  const sameText = (t: Text) => (t.zh === t.en ? t.zh : t);
  return {
    $schema: "https://raw.githubusercontent.com/icelimecola/codem/main/schema/codem-shortcuts.schema.json",
    format: "codem-shortcuts",
    version: 1,
    source: { name: "codeM: shortcuts entered by hand" },
    apps: Object.fromEntries(
      Object.entries(data.apps).map(([id, a]) => [id, { name: sameText(a.name), color: a.color, ...(a.bundleId ? { bundleId: a.bundleId } : {}) }]),
    ),
    shortcuts: data.shortcuts.map((s) => ({ id: s.id, app: s.app, key: s.key, modifiers: s.modifiers, action: sameText(s.action), scope: s.scope })),
  };
}

export function sortModifiers(mods: Iterable<Modifier>): Modifier[] {
  const set = new Set(mods);
  return MODIFIER_ORDER.filter((m) => set.has(m));
}

/** The custom shortcuts as a normal ShortcutSet, so the Map, List and Data page show them like any other. */
export function customToSet(data: CustomData): ShortcutSet {
  const apps: Record<string, AppInfo> = {};
  for (const [id, a] of Object.entries(data.apps)) apps[id] = { name: a.name, color: a.color, ...(a.bundleId ? { bundleId: a.bundleId } : {}) };
  if (data.shortcuts.some((s) => s.app === GLOBAL_APP) && !apps[GLOBAL_APP]) apps[GLOBAL_APP] = GLOBAL_APP_INFO;
  const shortcuts: ShortcutRecord[] = data.shortcuts.map((s) => ({
    id: s.id,
    app: s.app,
    key: s.key,
    modifiers: s.modifiers,
    action: s.action,
    scope: s.scope,
    source: CUSTOM_SOURCE,
  }));
  return { apps, shortcuts };
}

/** A color for a new app, one that no other app uses yet if possible. */
export function pickColor(used: Iterable<string>): string {
  const taken = new Set([...used].map((c) => c.toUpperCase()));
  return PALETTE.find((c) => !taken.has(c)) ?? PALETTE[taken.size % PALETTE.length];
}

// ---- Saving one shortcut --------------------------------------------------

/** Which app a new or edited shortcut belongs to, as chosen in the form. */
export type AppChoice =
  /** An app codeM already shows (from macOS, an import file, or made earlier). */
  | { kind: "existing"; id: string }
  /** An app installed on this Mac, not in codeM yet. */
  | { kind: "installed"; bundleId: string; name: Text }
  /** A name the user typed, for something that is not an installed app. */
  | { kind: "custom"; name: string; color?: string }
  | { kind: "global" };

/** What the form sends when the user presses Save. */
export interface ShortcutInput {
  /** Set when editing an existing custom shortcut. */
  id?: string;
  action: string;
  key: string;
  modifiers: string[];
  scope?: ShortcutScope;
  app: AppChoice;
}

export type SaveError = "no-action" | "no-key" | "unknown-key" | "needs-modifier" | "no-app" | "not-found";

/** What the rest of codeM already knows, needed to place a new shortcut. */
export interface KnownApps {
  /** Every app codeM shows right now (all sources merged). */
  apps: Record<string, AppInfo>;
}

/** Keys that are fine on their own, without ⌘ ⌥ ⌃ ⇧ (function keys). */
const BARE_OK = /^F\d+$/;

/**
 * Turn the form's input into a saved shortcut. Returns the new data (the input
 * data is not changed) and the shortcut's id, or a reason it can't be saved.
 */
export function saveShortcut(
  data: CustomData,
  input: ShortcutInput,
  known: KnownApps,
  newId: () => string,
): { ok: true; data: CustomData; id: string; app: string } | { ok: false; reason: SaveError } {
  const action = typeof input.action === "string" ? input.action.trim() : "";
  if (!action) return { ok: false, reason: "no-action" };
  if (!input.key) return { ok: false, reason: "no-key" };
  if (!KNOWN_CODES.has(input.key)) return { ok: false, reason: "unknown-key" };
  if (!Array.isArray(input.modifiers) || input.modifiers.some((m) => !MODIFIERS.has(m))) return { ok: false, reason: "unknown-key" };
  const modifiers = sortModifiers(input.modifiers as Modifier[]);
  if (!modifiers.length && !BARE_OK.test(input.key)) return { ok: false, reason: "needs-modifier" };
  if (input.id && !data.shortcuts.some((s) => s.id === input.id)) return { ok: false, reason: "not-found" };

  const next: CustomData = { apps: { ...data.apps }, shortcuts: [...data.shortcuts] };
  const placed = placeApp(next, input.app, known);
  if (!placed) return { ok: false, reason: "no-app" };

  const scope: ShortcutScope = placed === GLOBAL_APP ? "global" : input.scope === "global" ? "global" : "app";
  const id = input.id || newId();
  const record: CustomShortcut = { id, app: placed, key: input.key, modifiers, action: { zh: action, en: action }, scope };
  const at = next.shortcuts.findIndex((s) => s.id === id);
  if (at >= 0) next.shortcuts[at] = record;
  else next.shortcuts.push(record);
  return { ok: true, data: next, id, app: placed };
}

/** Find or create the app for a choice. Adds new apps to `data.apps`. Returns the app id. */
function placeApp(data: CustomData, choice: AppChoice, known: KnownApps): string | undefined {
  if (!isObj(choice)) return undefined;
  const allColors = () => [...Object.values(known.apps), ...Object.values(data.apps)].map((a) => a.color);
  switch (choice.kind) {
    case "global":
      data.apps[GLOBAL_APP] ??= { ...GLOBAL_APP_INFO };
      return GLOBAL_APP;
    case "existing":
      if (typeof choice.id !== "string") return undefined;
      if (choice.id === GLOBAL_APP) return placeApp(data, { kind: "global" }, known);
      return known.apps[choice.id] || data.apps[choice.id] ? choice.id : undefined;
    case "installed": {
      if (typeof choice.bundleId !== "string" || !choice.bundleId) return undefined;
      // Already known (e.g. from an import file that names the same bundle id)? Use that one.
      for (const [id, a] of [...Object.entries(data.apps), ...Object.entries(known.apps)]) {
        if (a.bundleId === choice.bundleId || id === choice.bundleId) return id;
      }
      const name = toText(choice.name) ?? { zh: choice.bundleId, en: choice.bundleId };
      data.apps[choice.bundleId] = { name, color: pickColor(allColors()), bundleId: choice.bundleId };
      return choice.bundleId;
    }
    case "custom": {
      const name = typeof choice.name === "string" ? choice.name.trim() : "";
      if (!name) return undefined;
      // Same name as an app that is already there: use it instead of making a twin.
      const lower = name.toLowerCase();
      for (const [id, a] of [...Object.entries(data.apps), ...Object.entries(known.apps)]) {
        if (a.name.zh.toLowerCase() === lower || a.name.en.toLowerCase() === lower) return id;
      }
      let id = "custom:" + name;
      for (let n = 2; data.apps[id] || known.apps[id]; n++) id = `custom:${name} ${n}`;
      const color = typeof choice.color === "string" && COLOR.test(choice.color) ? choice.color.toUpperCase() : pickColor(allColors());
      data.apps[id] = { name: { zh: name, en: name }, color };
      return id;
    }
    default:
      return undefined;
  }
}

/** Add an app with no shortcuts yet (the "+" above the app list). */
export function addApp(data: CustomData, choice: AppChoice, known: KnownApps): { data: CustomData; id: string } | undefined {
  const next: CustomData = { apps: { ...data.apps }, shortcuts: [...data.shortcuts] };
  const id = placeApp(next, choice, known);
  if (!id) return undefined;
  // An app that exists elsewhere (e.g. an import file) but has nothing of the user's yet:
  // remember it here too, so it stays in the list even with no shortcuts.
  if (!next.apps[id] && known.apps[id]) next.apps[id] = { name: known.apps[id].name, color: known.apps[id].color, ...(known.apps[id].bundleId ? { bundleId: known.apps[id].bundleId } : {}) };
  return { data: next, id };
}

export function deleteShortcut(data: CustomData, id: string): CustomData {
  return { apps: data.apps, shortcuts: data.shortcuts.filter((s) => s.id !== id) };
}

/** Remove an app the user added, together with the shortcuts they entered for it. */
export function deleteApp(data: CustomData, id: string): CustomData {
  const apps = { ...data.apps };
  delete apps[id];
  return { apps, shortcuts: data.shortcuts.filter((s) => s.app !== id) };
}
