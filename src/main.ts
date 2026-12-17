// codeM minimal demo: a menu bar item plus two global shortcuts.
//   Cmd+Shift+M        -> "Map" window  (keyboard map with system + imported shortcuts)
//   Cmd+Shift+Option+M -> "List" window (search every shortcut, Raycast-style)
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, shell, systemPreferences, Tray } from "electron";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { US_ANSI } from "./model/layouts/us-ansi.js";
import { buildListData, searchIndices, type ListData } from "./model/list.js";
import { buildMapData } from "./model/shortcuts.js";
import type { Modifier } from "./model/types.js";
import { importsFolder, loadAllShortcuts } from "./sources.js";

type Mode = "Map" | "List";

const windows = new Map<Mode, BrowserWindow>();
let tray: Tray | null = null;

/**
 * Pin user data to one folder. Electron's default is not stable across dev and
 * packaged runs (in dev it can resolve to .../Application Support/Chromium), and
 * the imports folder is documented relative to userData.
 * An explicit --user-data-dir (used by tests) still wins.
 */
function configureUserData(): void {
  if (app.commandLine.getSwitchValue("user-data-dir")) return;
  const folder = join(app.getPath("appData"), "codem");
  try {
    mkdirSync(folder, { recursive: true });
    app.setPath("userData", folder);
  } catch (error) {
    console.warn(`[codeM] Could not use user data folder ${folder}: ${(error as Error).message}`);
  }
}
configureUserData();

// Global modifier state, shown on the Map even when another app has focus.
let globalModifierState: Modifier[] = [];
let globalModifiersActive = false;
let startingGlobalModifiers = false;
/** Set once the native monitor has loaded, so it can be stopped later. */
let stopGlobalModifiers: (() => void) | undefined;

function publishGlobalModifiers(): void {
  const win = windows.get("Map");
  if (win && !win.isDestroyed()) {
    win.webContents.send("codem:modifiers", { active: globalModifiersActive, modifiers: globalModifierState });
  }
}

function monitoringAllowed(): boolean {
  if (process.platform !== "darwin") return false;
  // A global keyboard event tap needs Accessibility permission on macOS. Until
  // it is granted the Map still works from window key events (the old behaviour).
  return systemPreferences.isTrustedAccessibilityClient(false);
}

async function ensureGlobalModifiers(): Promise<void> {
  if (globalModifiersActive || startingGlobalModifiers) return;
  if (!monitoringAllowed()) {
    publishGlobalModifiers();
    return;
  }
  startingGlobalModifiers = true;
  try {
    const monitor = await import("./global-modifiers.js");
    stopGlobalModifiers = monitor.stopGlobalModifiers;
    // The Map may have been closed while the native module was loading.
    if (!mapWindowOpen()) return;
    globalModifiersActive = monitor.startGlobalModifiers((modifiers) => {
      globalModifierState = modifiers;
      publishGlobalModifiers();
    });
    if (globalModifiersActive) console.log("[codeM] Global modifier watching started.");
  } catch (error) {
    globalModifiersActive = false;
    console.warn(`[codeM] Global modifier monitor unavailable: ${(error as Error).message}`);
  } finally {
    startingGlobalModifiers = false;
    publishGlobalModifiers();
  }
}

function mapWindowOpen(): boolean {
  const win = windows.get("Map");
  return !!win && !win.isDestroyed();
}

// Stop watching keys globally while no Map window is open. Opening the Map again
// starts the watcher again (if Accessibility permission is granted).
function releaseGlobalModifiers(): void {
  if (globalModifiersActive) console.log("[codeM] Global modifier watching stopped.");
  stopGlobalModifiers?.();
  globalModifiersActive = false;
  globalModifierState = [];
}

function openImportsFolder(): void {
  const folder = importsFolder(app.getPath("userData"));
  try {
    mkdirSync(folder, { recursive: true });
    void shell.openPath(folder);
  } catch (error) {
    console.warn(`[codeM] Could not open the imports folder: ${(error as Error).message}`);
  }
}

function requestAccessibility(): void {
  if (process.platform === "darwin") systemPreferences.isTrustedAccessibilityClient(true);
}

// Show the window for this mode, creating it if needed, and bring it to the front.
// The List window works like Raycast: no title bar, floats above other windows
// (also over full-screen apps), and closes as soon as it loses focus.
const LIST_WINDOW_OPTIONS = {
  frame: false,
  resizable: false,
  minimizable: false,
  maximizable: false,
  fullscreenable: false,
  skipTaskbar: true,
} as const;

function showWindow(mode: Mode): void {
  let win = windows.get(mode);
  // Pressing the List hotkey while the List is in front closes it again (toggle).
  if (mode === "List" && win && !win.isDestroyed() && win.isVisible() && win.isFocused()) {
    win.close();
    return;
  }
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      title: mode,
      width: mode === "Map" ? 900 : 680,
      height: mode === "Map" ? 520 : 560,
      useContentSize: true,
      show: false,
      ...(mode === "List" ? LIST_WINDOW_OPTIONS : {}),
      webPreferences: { preload: join(__dirname, "preload.js") },
    });
    if (mode === "List") {
      const listWin = win;
      listWin.setAlwaysOnTop(true, "floating");
      listWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      // Clicking anywhere else (another app, the desktop, the Map) closes the List.
      // Armed only after the window has really had focus once, so a window that
      // never got focus (e.g. macOS was busy switching apps) does not vanish at once.
      listWin.once("focus", () => {
        listWin.on("blur", () => {
          if (!listWin.isDestroyed()) listWin.close();
        });
      });
    }
    win.on("page-title-updated", (e) => e.preventDefault());
    win.on("closed", () => {
      windows.delete(mode);
      if (mode === "Map") releaseGlobalModifiers();
    });
    if (mode === "Map") {
      win.loadFile(join(app.getAppPath(), "static", "map.html"));
      win.on("focus", () => void ensureGlobalModifiers());
    } else {
      win.loadFile(join(app.getAppPath(), "static", "list.html"));
    }
    win.once("ready-to-show", () => win?.show());
    windows.set(mode, win);
  } else {
    if (win.isMinimized()) win.restore();
    win.show();
    // Settings may have changed since the window was opened: re-read them.
    win.webContents.send("codem:refresh");
  }
  if (mode === "Map") void ensureGlobalModifiers();
  app.focus({ steal: true });
  win.focus();
}

// The Map page asks for its data here, each time the window opens or reloads:
// the user's macOS system shortcuts, the standard macOS shortcuts (⌘C, ⌘V...),
// and any files in the imports folder. All read-only.
ipcMain.handle("codem:get-map-data", async (_event, appFilter?: string) => {
  const { set, sources } = await loadAllShortcuts(app.getAppPath(), app.getPath("userData"));
  return buildMapData(US_ANSI, set, sources, {
    appFilter: typeof appFilter === "string" && appFilter ? appFilter : undefined,
  });
});

// The List page asks for every shortcut as a row each time it opens, and keeps
// them here so each keystroke in the search box only searches, without re-reading files.
let listData: ListData = { rows: [], apps: {}, sources: [] };

ipcMain.handle("codem:get-list-data", async () => {
  const { set, sources } = await loadAllShortcuts(app.getAppPath(), app.getPath("userData"));
  listData = buildListData(set, sources);
  return listData;
});

ipcMain.handle("codem:search-list", (_event, query: unknown) =>
  searchIndices(listData.rows, typeof query === "string" ? query : ""),
);

// The Map page asks once for the current modifier state, and then listens for changes.
ipcMain.handle("codem:get-modifier-state", () => ({
  active: globalModifiersActive,
  modifiers: globalModifierState,
}));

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
      { label: "Open Imports Folder", click: openImportsFolder },
      { label: "Enable Global Modifier Keys…", click: requestAccessibility },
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

app.on("will-quit", () => {
  releaseGlobalModifiers();
  globalShortcut.unregisterAll();
});
