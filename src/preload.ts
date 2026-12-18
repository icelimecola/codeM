// Runs before the Map, List and Settings pages load. Gives the page safe functions to ask
// the main process for data and modifier state (the page itself cannot read files).
import { contextBridge, ipcRenderer } from "electron";
import type { Modifier } from "./model/types.js";

interface ModifierState {
  active: boolean;
  modifiers: Modifier[];
}

contextBridge.exposeInMainWorld("codem", {
  getMapData: (appFilter?: string) => ipcRenderer.invoke("codem:get-map-data", appFilter),
  /** List window: every shortcut as a row (re-read from disk each call). */
  getListData: () => ipcRenderer.invoke("codem:get-list-data"),
  /** List window: search the rows from the last getListData call. */
  searchList: (query: string) => ipcRenderer.invoke("codem:search-list", query),
  /** Called when the main process wants the page to fetch fresh data (window shown again). */
  onRefresh: (callback: () => void) => ipcRenderer.on("codem:refresh", () => callback()),
  /** Current modifier state, and whether it is being watched globally. */
  getModifierState: (): Promise<ModifierState> => ipcRenderer.invoke("codem:get-modifier-state"),
  onModifiers: (callback: (state: ModifierState) => void) =>
    ipcRenderer.on("codem:modifiers", (_event, state: ModifierState) => callback(state)),

  /** Open the Settings window (the ⚙︎ button in the Map and List windows). */
  openSettings: () => ipcRenderer.invoke("codem:open-settings"),

  // Settings window (see renderer/settings.ts).
  getSettings: () => ipcRenderer.invoke("codem:get-settings"),
  setAppearance: (value: string) => ipcRenderer.invoke("codem:set-appearance", value),
  setLayout: (value: string) => ipcRenderer.invoke("codem:set-layout", value),
  /** Stop the global hotkeys while the user presses a new one (so the old one does not fire). */
  pauseHotkeys: () => ipcRenderer.invoke("codem:pause-hotkeys"),
  resumeHotkeys: () => ipcRenderer.invoke("codem:resume-hotkeys"),
  recordHotkey: (mode: string, press: { code: string; meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }) =>
    ipcRenderer.invoke("codem:record-hotkey", mode, press),
  resetHotkey: (mode: string) => ipcRenderer.invoke("codem:reset-hotkey", mode),
  openImportsFolder: () => ipcRenderer.invoke("codem:open-imports-folder"),
  requestAccessibility: () => ipcRenderer.invoke("codem:request-accessibility"),
  setLoginItem: (enabled: boolean) => ipcRenderer.invoke("codem:set-login-item", enabled),
});
