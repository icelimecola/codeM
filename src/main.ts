// codeM: a menu bar item plus two global shortcuts (changeable in Settings).
//   Cmd+Shift+M        -> "Map" window  (keyboard map with system + imported shortcuts)
//   Cmd+Shift+Option+M -> "List" window (search every shortcut, Raycast-style)
//   Cmd+,              -> "Settings" window (only while a codeM window is in front)
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, shell, systemPreferences, Tray } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acceleratorLabel, DEFAULT_HOTKEYS, keyPressToAccelerator, sameHotkey, type HotkeyMode, type KeyPress } from "./model/hotkeys.js";
import { inputSourceName, LAYOUTS, resolveLayout } from "./model/layouts/index.js";
import { buildListData, searchIndices, type ListData } from "./model/list.js";
import { normalizeSettings, type Appearance, type Settings } from "./model/settings.js";
import { buildMapData } from "./model/shortcuts.js";
import type { Modifier } from "./model/types.js";
import { detectInputSource, importsFolder, loadAllShortcuts } from "./sources.js";

type Mode = "Map" | "List";
const MODE_OF: Record<HotkeyMode, Mode> = { map: "Map", list: "List" };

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

// Settings live in settings.json in userData (appearance, hotkeys, layout).
// Language is kept by the pages themselves (localStorage "codem.lang"), which
// all codeM windows share. Appearance: setting nativeTheme.themeSource switches
// every window at once (their CSS follows prefers-color-scheme).
function settingsFile(): string {
  return join(app.getPath("userData"), "settings.json");
}

function readSettingsFile(): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(readFileSync(settingsFile(), "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

let settings: Settings = normalizeSettings({});

function saveSettings(change: Partial<Settings>): void {
  settings = { ...settings, ...change };
  try {
    // Keep any keys this version does not know about.
    writeFileSync(settingsFile(), JSON.stringify({ ...readSettingsFile(), ...settings }, null, 2) + "\n");
  } catch (error) {
    console.warn(`[codeM] Could not save settings: ${(error as Error).message}`);
  }
}

function setAppearance(value: Appearance): void {
  nativeTheme.themeSource = value;
  saveSettings({ appearance: value });
}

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
// Both windows work like Raycast: no title bar, float above other windows
// (also over full-screen apps), and close as soon as they lose focus.
const POPUP_WINDOW_OPTIONS = {
  frame: false,
  resizable: false,
  minimizable: false,
  maximizable: false,
  fullscreenable: false,
  skipTaskbar: true,
} as const;

function showWindow(mode: Mode): void {
  let win = windows.get(mode);
  // Pressing a window's hotkey while that window is in front closes it again (toggle).
  if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) {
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
      ...POPUP_WINDOW_OPTIONS,
      webPreferences: { preload: join(__dirname, "preload.js") },
    });
    const popup = win;
    popup.setAlwaysOnTop(true, "floating");
    popup.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Clicking anywhere else (another app, the desktop, the other codeM window)
    // closes this window. Closing the Map also stops global modifier watching
    // (see the "closed" handler below). Armed only after the window has really
    // had focus once, so a window that never got focus does not vanish at once.
    popup.once("focus", () => {
      popup.on("blur", () => {
        if (!popup.isDestroyed()) popup.close();
      });
    });
    win.on("page-title-updated", (e) => e.preventDefault());
    openSettingsOnCmdComma(win);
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
  const { layout } = resolveLayout(settings.layout, await detectInputSource());
  return buildMapData(layout, set, sources, {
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

// ---- Global hotkeys -------------------------------------------------------

const hotkeyOk: Record<HotkeyMode, boolean> = { map: false, list: false };

function registerHotkey(mode: HotkeyMode, accelerator: string): boolean {
  try {
    return globalShortcut.register(accelerator, () => showWindow(MODE_OF[mode]));
  } catch {
    return false; // Electron throws on an accelerator it cannot parse.
  }
}

function registerHotkeys(): void {
  for (const mode of ["map", "list"] as const) {
    hotkeyOk[mode] = registerHotkey(mode, settings.hotkeys[mode]);
    if (!hotkeyOk[mode]) console.warn(`[codeM] Could not register ${acceleratorLabel(settings.hotkeys[mode])} (already used by another app?)`);
  }
}

type HotkeyResult = { ok: true } | { ok: false; reason: "modifier-only" | "needs-modifier" | "unsupported-key" | "same-as-other" | "taken" };

/** Change one mode's hotkey. If the new one cannot be registered, the old one stays. */
function changeHotkey(mode: HotkeyMode, accelerator: string): HotkeyResult {
  const other: HotkeyMode = mode === "map" ? "list" : "map";
  if (sameHotkey(accelerator, settings.hotkeys[other])) return { ok: false, reason: "same-as-other" };
  const old = settings.hotkeys[mode];
  if (hotkeyOk[mode]) globalShortcut.unregister(old);
  if (!registerHotkey(mode, accelerator)) {
    hotkeyOk[mode] = registerHotkey(mode, old);
    return { ok: false, reason: "taken" };
  }
  hotkeyOk[mode] = true;
  saveSettings({ hotkeys: { ...settings.hotkeys, [mode]: accelerator } });
  buildTrayMenu();
  return { ok: true };
}

// ---- Settings window -----------------------------------------------------

let settingsWindow: BrowserWindow | null = null;
/** True while the Settings page is listening for a new hotkey (global hotkeys are paused). */
let hotkeysPaused = false;

function showSettings(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
  } else {
    // An ordinary window with a title bar: unlike Map and List it stays open
    // when you click elsewhere, so you can try a change and come back.
    const win = new BrowserWindow({
      title: "codeM",
      width: 560,
      height: 700,
      useContentSize: true,
      show: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      webPreferences: { preload: join(__dirname, "preload.js") },
    });
    win.loadFile(join(app.getAppPath(), "static", "settings.html"));
    win.once("ready-to-show", () => win.show());
    win.on("closed", () => {
      settingsWindow = null;
      resumeHotkeys();
    });
    settingsWindow = win;
  }
  app.focus({ steal: true });
  settingsWindow.focus();
}

/** ⌘, opens Settings from the Map or List window, like in other Mac apps. Not global. */
function openSettingsOnCmdComma(win: BrowserWindow): void {
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.meta && !input.control && !input.alt && input.code === "Comma") {
      event.preventDefault();
      showSettings();
    }
  });
}

function pauseHotkeys(): void {
  if (hotkeysPaused) return;
  hotkeysPaused = true;
  globalShortcut.unregisterAll();
  hotkeyOk.map = hotkeyOk.list = false;
}

function resumeHotkeys(): void {
  if (!hotkeysPaused) return;
  hotkeysPaused = false;
  registerHotkeys();
}

function loginItemSupported(): boolean {
  // In development codeM runs inside the generic Electron app, so a login item
  // would start an empty Electron, not codeM. Works once codeM is packaged.
  return app.isPackaged && (process.platform === "darwin" || process.platform === "win32");
}

/** Everything the Settings page shows. */
async function settingsState() {
  const detected = await detectInputSource();
  const { layout, matched } = resolveLayout(settings.layout, detected);
  const { sources } = await loadAllShortcuts(app.getAppPath(), app.getPath("userData"));
  return {
    platform: process.platform,
    appearance: settings.appearance,
    hotkeys: (["map", "list"] as const).map((mode) => ({
      mode,
      label: acceleratorLabel(settings.hotkeys[mode]),
      isDefault: sameHotkey(settings.hotkeys[mode], DEFAULT_HOTKEYS[mode]),
      registered: hotkeyOk[mode] || hotkeysPaused,
    })),
    layout: {
      choice: settings.layout,
      options: LAYOUTS.map((l) => ({ id: l.id, name: l.name })),
      detected: detected ? inputSourceName(detected) : undefined,
      using: layout.name,
      matched,
    },
    imports: { folder: importsFolder(app.getPath("userData")), sources },
    accessibility: process.platform === "darwin" ? systemPreferences.isTrustedAccessibilityClient(false) : undefined,
    loginItem: {
      supported: loginItemSupported(),
      enabled: loginItemSupported() ? app.getLoginItemSettings().openAtLogin : false,
    },
  };
}

ipcMain.handle("codem:get-settings", () => settingsState());
ipcMain.handle("codem:open-settings", () => showSettings());

ipcMain.handle("codem:set-appearance", (_e, value: unknown) => {
  if (value === "system" || value === "light" || value === "dark") setAppearance(value);
});

ipcMain.handle("codem:set-layout", (_e, value: unknown) => {
  if (typeof value === "string" && (value === "auto" || LAYOUTS.some((l) => l.id === value))) saveSettings({ layout: value });
});

ipcMain.handle("codem:pause-hotkeys", () => pauseHotkeys());
ipcMain.handle("codem:resume-hotkeys", () => resumeHotkeys());

ipcMain.handle("codem:record-hotkey", (_e, mode: unknown, press: KeyPress): HotkeyResult => {
  if (mode !== "map" && mode !== "list") return { ok: false, reason: "unsupported-key" };
  const result = keyPressToAccelerator(press);
  if (!result.ok) return result;
  resumeHotkeys();
  return changeHotkey(mode, result.accelerator);
});

ipcMain.handle("codem:reset-hotkey", (_e, mode: unknown): HotkeyResult => {
  if (mode !== "map" && mode !== "list") return { ok: false, reason: "unsupported-key" };
  resumeHotkeys();
  return changeHotkey(mode, DEFAULT_HOTKEYS[mode]);
});

ipcMain.handle("codem:open-imports-folder", () => openImportsFolder());
ipcMain.handle("codem:request-accessibility", () => requestAccessibility());

ipcMain.handle("codem:set-login-item", (_e, enabled: unknown) => {
  if (loginItemSupported() && typeof enabled === "boolean") app.setLoginItemSettings({ openAtLogin: enabled });
});

// ---- Menu bar item -------------------------------------------------------

function buildTrayMenu(): void {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Map  (${acceleratorLabel(settings.hotkeys.map)})`, click: () => showWindow("Map") },
      { label: `List (${acceleratorLabel(settings.hotkeys.list)})`, click: () => showWindow("List") },
      { type: "separator" },
      // The ⌘, shown here only works while a codeM window is in front (see openSettingsOnCmdComma).
      { label: "Settings… 设置…", accelerator: "Command+,", registerAccelerator: false, click: showSettings },
      { type: "separator" },
      { label: "Quit codeM", role: "quit" },
    ]),
  );
}

app.whenReady().then(() => {
  // Menu bar only: no Dock icon.
  app.dock?.hide();

  settings = normalizeSettings(readSettingsFile());
  nativeTheme.themeSource = settings.appearance;

  // Text-only menu bar item ("M"), so no image file is needed yet.
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle("M");
  tray.setToolTip("codeM");
  buildTrayMenu();
  registerHotkeys();

  // `npm start -- --open=settings` (or map / list) opens that window right away.
  const open = app.commandLine.getSwitchValue("open");
  if (open === "settings") showSettings();
  else if (open === "map") showWindow("Map");
  else if (open === "list") showWindow("List");
});

// Keep running in the menu bar when all windows are closed.
app.on("window-all-closed", () => {});

app.on("will-quit", () => {
  releaseGlobalModifiers();
  globalShortcut.unregisterAll();
});
