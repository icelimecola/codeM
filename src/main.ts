// codeM minimal demo: a menu bar item plus two global shortcuts.
//   Cmd+Shift+M        -> "Map" window  (keyboard map with sample shortcuts)
//   Cmd+Shift+Option+M -> "List" window (searchable list mode, empty for now)
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, Tray } from "electron";
import { join } from "node:path";
import { US_ANSI } from "./model/layouts/us-ansi.js";
import { buildMapData, loadShortcutFile } from "./model/shortcuts.js";

type Mode = "Map" | "List";

const windows = new Map<Mode, BrowserWindow>();
let tray: Tray | null = null;

function pageFor(mode: Mode): string {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${mode}</title>
<style>body{font-family:-apple-system,sans-serif;color:#888;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}</style>
</head><body>${mode}</body></html>`;
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

// Show the window for this mode, creating it if needed, and bring it to the front.
function showWindow(mode: Mode): void {
  let win = windows.get(mode);
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      title: mode,
      width: mode === "Map" ? 900 : 600,
      height: mode === "Map" ? 480 : 500,
      useContentSize: true,
      show: false,
      webPreferences: mode === "Map" ? { preload: join(__dirname, "preload.js") } : {},
    });
    win.on("page-title-updated", (e) => e.preventDefault());
    win.on("closed", () => windows.delete(mode));
    if (mode === "Map") win.loadFile(join(app.getAppPath(), "static", "map.html"));
    else win.loadURL(pageFor(mode));
    win.once("ready-to-show", () => win?.show());
    windows.set(mode, win);
  } else {
    if (win.isMinimized()) win.restore();
    win.show();
  }
  app.focus({ steal: true });
  win.focus();
}

// The Map page asks for its data here. For now: the US ANSI layout plus fake
// sample shortcuts from data/sample-shortcuts.json. Real data plugs in here later.
ipcMain.handle("codem:get-map-data", () => {
  const file = loadShortcutFile(join(app.getAppPath(), "data", "sample-shortcuts.json"));
  return buildMapData(US_ANSI, file);
});

app.whenReady().then(() => {
  // Menu bar only: no Dock icon.
  app.dock?.hide();

  // Text-only menu bar item ("M"), so no image file is needed yet.
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle("M");
  tray.setToolTip("codeM");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Map  (⌘⇧M)", click: () => showWindow("Map") },
      { label: "List (⌘⇧⌥M)", click: () => showWindow("List") },
      { type: "separator" },
      { label: "Quit codeM", role: "quit" },
    ]),
  );

  const ok1 = globalShortcut.register("CommandOrControl+Shift+M", () => showWindow("Map"));
  const ok2 = globalShortcut.register("CommandOrControl+Shift+Alt+M", () => showWindow("List"));
  if (!ok1) console.warn("Could not register Cmd+Shift+M (already used by another app?)");
  if (!ok2) console.warn("Could not register Cmd+Shift+Option+M (already used by another app?)");
});

// Keep running in the menu bar when all windows are closed.
app.on("window-all-closed", () => {});

app.on("will-quit", () => globalShortcut.unregisterAll());
