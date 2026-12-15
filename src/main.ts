// codeM minimal demo: a menu bar item plus two global shortcuts.
//   Cmd+Shift+M        -> "Map" window  (keyboard map with system + imported shortcuts)
//   Cmd+Shift+Option+M -> "List" window (searchable list mode, empty for now)
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, Tray } from "electron";
import { join } from "node:path";
import { US_ANSI } from "./model/layouts/us-ansi.js";
import { buildMapData } from "./model/shortcuts.js";
import { loadAllShortcuts } from "./sources.js";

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
      height: mode === "Map" ? 520 : 500,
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
    // Settings may have changed since the window was opened: re-read them.
    if (mode === "Map") win.webContents.send("codem:refresh");
  }
  app.focus({ steal: true });
  win.focus();
}

// The Map page asks for its data here, each time the window opens or reloads:
// the user's macOS system shortcuts, the standard macOS shortcuts (⌘C, ⌘V...),
// and any files in the imports folder. All read-only.
ipcMain.handle("codem:get-map-data", async () => {
  const { set, sources } = await loadAllShortcuts(app.getAppPath(), app.getPath("userData"));
  return buildMapData(US_ANSI, set, sources);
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
