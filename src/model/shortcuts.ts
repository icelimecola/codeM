// Turns a list of shortcut records into per-key overlays for the map.
import { readFileSync } from "node:fs";
import { MODIFIER_ORDER, type MapData, type Modifier, type KeyboardLayout, type Overlay, type ShortcutFile } from "./types.js";

/** Canonical id for a set of modifiers, e.g. ["cmd","shift"] -> "shift+cmd". Empty set -> "". */
export function comboId(mods: Iterable<Modifier>): string {
  const set = new Set(mods);
  return MODIFIER_ORDER.filter((m) => set.has(m)).join("+");
}

export function loadShortcutFile(path: string): ShortcutFile {
  return JSON.parse(readFileSync(path, "utf8")) as ShortcutFile;
}

export function buildMapData(layout: KeyboardLayout, file: ShortcutFile): MapData {
  const overlays: MapData["overlays"] = {};
  for (const s of file.shortcuts) {
    const combo = comboId(s.modifiers);
    const perKey = (overlays[combo] ??= {});
    const existing: Overlay | undefined = perKey[s.key];
    if (existing) {
      existing.conflict = true;
      continue;
    }
    perKey[s.key] = {
      action: s.action,
      app: s.app,
      color: file.apps[s.app]?.color ?? "#999999",
      conflict: false,
    };
  }
  return { layout, apps: file.apps, overlays };
}
