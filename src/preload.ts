// Runs before the Map, List and Settings pages load. Gives the page safe functions to ask
// the main process for data (the page itself cannot read files).
import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("codem", {
  getMapData: (appFilter?: string) => ipcRenderer.invoke("codem:get-map-data", appFilter),
  /** List window: every shortcut as a row (re-read from disk each call). */
  getListData: () => ipcRenderer.invoke("codem:get-list-data"),
  /** List window: search the rows from the last getListData call. */
  searchList: (query: string) => ipcRenderer.invoke("codem:search-list", query),
  /** Called when the main process wants the page to fetch fresh data (window shown again). */
  onRefresh: (callback: () => void) => ipcRenderer.on("codem:refresh", () => callback()),

  /** Open the Settings window (the ⚙︎ button in the Map and List windows). */
  openSettings: () => ipcRenderer.invoke("codem:open-settings"),

  // Settings window (see renderer/settings.ts).
  getSettings: () => ipcRenderer.invoke("codem:get-settings"),
  /** Settings ▸ Data: every shortcut (re-read from disk each call). */
  getData: () => ipcRenderer.invoke("codem:get-data"),
  setAppearance: (value: string) => ipcRenderer.invoke("codem:set-appearance", value),
  setLayout: (value: string) => ipcRenderer.invoke("codem:set-layout", value),
  /** Stop the global hotkeys while the user presses a new one (so the old one does not fire). */
  pauseHotkeys: () => ipcRenderer.invoke("codem:pause-hotkeys"),
  resumeHotkeys: () => ipcRenderer.invoke("codem:resume-hotkeys"),
  recordHotkey: (mode: string, press: { code: string; meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }) =>
    ipcRenderer.invoke("codem:record-hotkey", mode, press),
  resetHotkey: (mode: string) => ipcRenderer.invoke("codem:reset-hotkey", mode),
  openImportsFolder: () => ipcRenderer.invoke("codem:open-imports-folder"),
  setLoginItem: (enabled: boolean) => ipcRenderer.invoke("codem:set-login-item", enabled),
});
