// Runs before the Map page loads. Gives the page one safe function to ask the
// main process for the map data (the page itself cannot read files).
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("codem", {
  getMapData: () => ipcRenderer.invoke("codem:get-map-data"),
});
