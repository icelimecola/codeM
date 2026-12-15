// Turns shortcut records into per-key overlays for the map.
import { MODIFIER_ORDER, type KeyboardLayout, type MapData, type Modifier, type Overlay, type ShortcutSet, type SourceInfo } from "./types.js";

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
    out.shortcuts.push(...s.shortcuts);
  }
  return out;
}

export function buildMapData(layout: KeyboardLayout, set: ShortcutSet, sources: SourceInfo[] = []): MapData {
  const onKeyboard = new Set(layout.keys.map((k) => k.code).filter(Boolean));
  const overlays: MapData["overlays"] = {};
  let hidden = 0;
  for (const s of set.shortcuts) {
    if (s.enabled === false) continue;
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
    const perKey = (overlays[combo] ??= {});
    const existing: Overlay | undefined = perKey[s.key];
    if (existing) {
      // The same shortcut listed twice (e.g. in two sources) is not a conflict.
      if (existing.app !== s.app || existing.action.en !== s.action.en) existing.conflict = true;
      continue;
    }
    perKey[s.key] = {
      action: s.action,
      app: s.app,
      color: set.apps[s.app]?.color ?? "#999999",
      conflict: false,
    };
  }
  // Only list apps that actually show up on the map.
  const used = new Set(Object.values(overlays).flatMap((o) => Object.values(o).map((v) => v.app)));
  const apps = Object.fromEntries(Object.entries(set.apps).filter(([id]) => used.has(id)));
  return { layout, apps, overlays, sources, hidden };
}
