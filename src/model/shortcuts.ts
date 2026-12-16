// Turns shortcut records into per-key overlays for the map.
import {
  MODIFIER_ORDER,
  type KeyboardLayout,
  type MapData,
  type Modifier,
  type Overlay,
  type OverlayEntry,
  type ShortcutRecord,
  type ShortcutScope,
  type ShortcutSet,
  type SourceInfo,
} from "./types.js";

/** Canonical id for a set of modifiers, e.g. ["cmd","shift"] -> "shift+cmd". Empty set -> "". */
export function comboId(mods: Iterable<Modifier>): string {
  const set = new Set(mods);
  return MODIFIER_ORDER.filter((m) => set.has(m)).join("+");
}

/** Put several sets together. If two sets define the same app id, the first one wins. */
export function mergeSets(sets: ShortcutSet[]): ShortcutSet {
  const out: ShortcutSet = { apps: {}, shortcuts: [] };
  for (const s of sets) {
    for (const [id, info] of Object.entries(s.apps)) out.apps[id] ??= info;
    for (const shortcut of s.shortcuts) out.shortcuts.push({ ...shortcut, scope: shortcut.scope ?? "app" });
  }
  return out;
}

/** Old records without a scope are app-scoped. */
export function scopeOf(record: ShortcutRecord): ShortcutScope {
  return record.scope ?? "app";
}

/**
 * Should two shortcuts sharing the same combination + key be marked as a conflict?
 * - App-scoped shortcuts of two different apps only apply one at a time: not a conflict.
 * - Within one app, or involving a global shortcut, the same keys really do clash.
 * - The exact same shortcut listed twice (e.g. by two sources) is a duplicate.
 */
export function entriesConflict(a: OverlayEntry, b: OverlayEntry): boolean {
  if (a.app === b.app && a.action.en === b.action.en && a.action.zh === b.action.zh) return false;
  if (a.scope === "app" && b.scope === "app" && a.app !== b.app) return false;
  return true;
}

export interface BuildMapDataOptions {
  /**
   * Show only this app's shortcuts plus global shortcuts. Omit to show every app.
   * The app list is still returned complete so the UI can offer all apps.
   */
  appFilter?: string;
}

export function buildMapData(
  layout: KeyboardLayout,
  set: ShortcutSet,
  sources: SourceInfo[] = [],
  options: BuildMapDataOptions = {},
): MapData {
  const onKeyboard = new Set(layout.keys.map((k) => k.code).filter(Boolean));
  const overlays: MapData["overlays"] = {};
  const filter = options.appFilter;
  let hidden = 0;
  for (const s of set.shortcuts) {
    if (s.enabled === false) continue;
    const scope = scopeOf(s);
    if (s.fn || !onKeyboard.has(s.key)) {
      hidden++;
      continue;
    }
    const combo = comboId(s.modifiers);
    // A bare key with no modifier is not something the map can overlay.
    if (!combo) {
      hidden++;
      continue;
    }
    if (filter !== undefined && scope !== "global" && s.app !== filter) continue;
    const perKey = (overlays[combo] ??= {});
    const overlay: Overlay = (perKey[s.key] ??= { entries: [], conflict: false });
    // The same shortcut listed twice (e.g. in two sources) is not a conflict.
    if (
      overlay.entries.some(
        (e) =>
          e.app === s.app &&
          e.scope === scope &&
          e.action.en === s.action.en &&
          e.action.zh === s.action.zh,
      )
    ) {
      continue;
    }
    const entry: OverlayEntry = {
      action: s.action,
      app: s.app,
      color: set.apps[s.app]?.color ?? "#999999",
      scope,
    };
    for (const existing of overlay.entries) {
      if (entriesConflict(existing, entry)) overlay.conflict = true;
    }
    overlay.entries.push(entry);
  }
  return { layout, apps: set.apps, overlays, sources, hidden };
}
