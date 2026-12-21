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
  /** Settings ▸ Data: shortcuts the user enters by hand. */
  getInstalledApps: (reload?: boolean) => ipcRenderer.invoke("codem:get-installed-apps", reload),
  /** Pick an .app in a Finder panel. */
  chooseAppFile: () => ipcRenderer.invoke("codem:choose-app-file"),
  saveShortcut: (input: unknown) => ipcRenderer.invoke("codem:save-shortcut", input),
  deleteShortcut: (id: string) => ipcRenderer.invoke("codem:delete-shortcut", id),
  addApp: (choice: unknown) => ipcRenderer.invoke("codem:add-app", choice),
  deleteApp: (id: string) => ipcRenderer.invoke("codem:delete-app", id),
  /** While on, every key press in the Settings window is sent to onCapturedKey (and global hotkeys are paused). */
  captureKeys: (on: boolean) => ipcRenderer.invoke("codem:capture-keys", on),
  onCapturedKey: (callback: (press: unknown) => void) => ipcRenderer.on("codem:captured-key", (_e, press) => callback(press)),
  /** The Map asked for a new shortcut on a key: open the form with it filled in. */
  onNewShortcut: (callback: (prefill: unknown) => void) => ipcRenderer.on("codem:new-shortcut", (_e, prefill) => callback(prefill)),
  /** Map: right-click menu on a key ("Add shortcut here"). */
  keyMenu: (code: string, modifiers: string[], lang: string) => ipcRenderer.invoke("codem:key-menu", code, modifiers, lang),

  openImportsFolder: () => ipcRenderer.invoke("codem:open-imports-folder"),
  setLoginItem: (enabled: boolean) => ipcRenderer.invoke("codem:set-login-item", enabled),
});
