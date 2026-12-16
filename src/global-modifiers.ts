// Global modifier key state for the Map window.
// uiohook-napi (libuiohook) sees key events even while another app has focus, so
// the map can light up without being the active window. Only the modifier state
// is forwarded; the keys themselves are ignored.
import { uIOhook, type UiohookKeyboardEvent } from "uiohook-napi";
import { ModifierTracker } from "./model/modifier-state.js";
import type { Modifier } from "./model/types.js";

export type ModifierListener = (modifiers: Modifier[]) => void;

let listener: ModifierListener | null = null;
const tracker = new ModifierTracker();
let started = false;
let eventsAttached = false;

function onKeyDown(event: UiohookKeyboardEvent): void {
  if (tracker.handle(event.keycode, true)) listener?.(tracker.modifiers);
}

function onKeyUp(event: UiohookKeyboardEvent): void {
  if (tracker.handle(event.keycode, false)) listener?.(tracker.modifiers);
}

/** Start watching modifier keys globally. Safe to call again after stopping. */
export function startGlobalModifiers(onChange: ModifierListener): boolean {
  if (started) {
    listener = onChange;
    return true;
  }
  listener = onChange;
  try {
    if (!eventsAttached) {
      uIOhook.on("keydown", onKeyDown);
      uIOhook.on("keyup", onKeyUp);
      eventsAttached = true;
    }
    tracker.reset();
    uIOhook.start();
    started = true;
    onChange(tracker.modifiers);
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
  tracker.reset();
  listener = null;
}
