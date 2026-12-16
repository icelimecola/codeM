// Runs before the Map and List pages load. Gives the page safe functions to ask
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
});
