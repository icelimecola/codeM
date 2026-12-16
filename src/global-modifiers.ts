// Global modifier key state for the Map window.
// uiohook-napi (libuiohook) sees key events even while another app has focus, so
// the map can light up without being the active window. Only the modifier state
// is forwarded; the keys themselves are ignored.
import { uIOhook, type UiohookKeyboardEvent } from "uiohook-napi";
import { isModifierKeycode, modifiersFromFlags } from "./model/modifier-state.js";
import type { Modifier } from "./model/types.js";

export type ModifierListener = (modifiers: Modifier[]) => void;

let listener: ModifierListener | null = null;
let current: Modifier[] = [];
let started = false;
let eventsAttached = false;

function same(a: Modifier[], b: Modifier[]): boolean {
  return a.length === b.length && a.every((m, i) => m === b[i]);
}

function handleKey(event: UiohookKeyboardEvent): void {
  const next = modifiersFromFlags(event);
  // Always report when a modifier key itself goes down or up, even if nothing
  // seems to change here: the Map may have a stale picture (for example right
  // after the watcher restarts while ⌘ is still held from ⌘⇧M), and this is
  // the moment that corrects it.
  if (same(next, current) && !isModifierKeycode(event.keycode)) return;
  current = next;
  listener?.(current);
}

/** Start watching modifier keys globally. Call once per app run. */
export function startGlobalModifiers(onChange: ModifierListener): boolean {
  if (started) {
    listener = onChange;
    return true;
  }
  listener = onChange;
  try {
    if (!eventsAttached) {
      uIOhook.on("keydown", handleKey);
      uIOhook.on("keyup", handleKey);
      eventsAttached = true;
    }
    uIOhook.start();
    started = true;
    onChange(current);
    return true;
  } catch (error) {
    console.warn(`[codeM] Could not start the global modifier monitor: ${(error as Error).message}`);
    listener = null;
    return false;
  }
}

export function stopGlobalModifiers(): void {
  if (!started) return;
  uIOhook.stop();
  started = false;
  current = [];
  listener = null;
}
