// codeM: a menu bar item plus two global shortcuts (changeable in Settings).
//   Cmd+Shift+M        -> "Map" window  (keyboard map with system + imported shortcuts)
//   Cmd+Shift+Option+M -> "List" window (search every shortcut, Raycast-style)
//   Cmd+,              -> "Settings" window (only while a codeM window is in front)
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, shell, Tray } from "electron";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { join } from "node:path";
import { listInstalledApps, readApp, type InstalledApp } from "./installed-apps.js";
import { addApp, deleteApp, deleteShortcut, saveShortcut, type AppChoice, type CustomData, type ShortcutInput } from "./model/custom.js";
import { acceleratorLabel, DEFAULT_HOTKEYS, keyPressToAccelerator, sameHotkey, type HotkeyMode, type KeyPress } from "./model/hotkeys.js";
import { inputSourceName, LAYOUTS, resolveLayout } from "./model/layouts/index.js";
import { buildListData, keysText, searchIndices, type ListData } from "./model/list.js";
import { normalizeSettings, type Appearance, type Settings } from "./model/settings.js";
import { buildMapData } from "./model/shortcuts.js";
import { MODIFIER_ORDER, type AppInfo, type Modifier } from "./model/types.js";
import { detectInputSource, importsFolder, loadAllShortcuts, readCustom, writeCustom } from "./sources.js";

const runFile = promisify(execFile);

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

// Only one codeM at a time (the lock lives in the user data folder, so this
// also covers the packaged app and `npm start` running together). Opening it
// again just shows the map of the copy that is already running.
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();
app.on("second-instance", () => showWindow("Map"));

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

function openImportsFolder(): void {
  const folder = importsFolder(app.getPath("userData"));
  try {
    mkdirSync(folder, { recursive: true });
    void shell.openPath(folder);
  } catch (error) {
    console.warn(`[codeM] Could not open the imports folder: ${(error as Error).message}`);
  }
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
    // closes this window. Armed only after the window has really
    // had focus once, so a window that never got focus does not vanish at once.
    popup.once("focus", () => {
      popup.on("blur", () => {
        if (!popup.isDestroyed()) popup.close();
      });
    });
    win.on("page-title-updated", (e) => e.preventDefault());
    openSettingsOnCmdComma(win);
    win.on("closed", () => windows.delete(mode));
    if (mode === "Map") {
      win.loadFile(join(app.getAppPath(), "static", "map.html"));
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
/**
 * True while the "new shortcut" form is recording a key combination. Every key
 * press in the Settings window then goes to the form, even ones like ⌘W or ⌘Q
 * that would otherwise close the window or quit codeM.
 */
let capturingKeys = false;

/** A key + modifiers to fill into the "new shortcut" form (from the Map's right-click menu). */
export interface NewShortcutPrefill {
  key: string;
  modifiers: Modifier[];
}

function showSettings(prefill?: NewShortcutPrefill): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    if (prefill) {
      if (settingsWindow.webContents.isLoading()) settingsWindow.webContents.once("did-finish-load", () => settingsWindow?.webContents.send("codem:new-shortcut", prefill));
      else settingsWindow.webContents.send("codem:new-shortcut", prefill);
    }
  } else {
    // An ordinary window with a title bar: unlike Map and List it stays open
    // when you click elsewhere, so you can try a change and come back.
    const win = new BrowserWindow({
      title: "codeM",
      width: 760,
      height: 560,
      minWidth: 620,
      minHeight: 440,
      useContentSize: true,
      show: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      webPreferences: { preload: join(__dirname, "preload.js") },
    });
    win.loadFile(join(app.getAppPath(), "static", "settings.html"));
    win.once("ready-to-show", () => win.show());
    if (prefill) win.webContents.once("did-finish-load", () => win.webContents.send("codem:new-shortcut", prefill));
    win.webContents.on("before-input-event", (event, input) => {
      if (!capturingKeys || input.type !== "keyDown") return;
      // Keep the key away from the menu (⌘W, ⌘Q...) and hand it to the form instead.
      event.preventDefault();
      win.webContents.send("codem:captured-key", { code: input.code, meta: input.meta, ctrl: input.control, alt: input.alt, shift: input.shift });
    });
    win.on("closed", () => {
      settingsWindow = null;
      capturingKeys = false;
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
    importsFolder: importsFolder(app.getPath("userData")),
    loginItem: {
      supported: loginItemSupported(),
      enabled: loginItemSupported() ? app.getLoginItemSettings().openAtLogin : false,
    },
  };
}

ipcMain.handle("codem:get-settings", () => settingsState());
ipcMain.handle("codem:open-settings", () => showSettings());

// Settings ▸ Data: every shortcut as a row (same rows as the List), grouped by app in the page,
// plus the apps the user added and the keyboard drawing (for picking keys by clicking).
ipcMain.handle("codem:get-data", async () => {
  const userData = app.getPath("userData");
  const { set, sources } = await loadAllShortcuts(app.getAppPath(), userData);
  const { layout } = resolveLayout(settings.layout, await detectInputSource());
  return { ...buildListData(set, sources), customApps: readCustom(userData).data.apps, layout };
});

// ---- Shortcuts entered by hand (Settings ▸ Data) ---------------------------

/** Installed apps with their icons, read once per run (Reload in the picker reads again). */
let installedApps: Promise<(InstalledApp & { icon?: string })[]> | undefined;

/**
 * The app's icon as a small PNG data URL. Electron's getFileIcon gives the same
 * generic icon for every .app on macOS, so the app's own .icns file (named in its
 * Info.plist) is read first: directly if possible, otherwise converted to PNG with
 * Apple's `sips` tool. Converted icons are kept in userData/icon-cache.
 */
async function withIcon(a: InstalledApp): Promise<InstalledApp & { icon?: string }> {
  const fromIcns = a.iconFile ? await icnsToDataUrl(a.iconFile, a.bundleId) : undefined;
  if (fromIcns) return { ...a, icon: fromIcns };
  try {
    const icon = await app.getFileIcon(a.path, { size: "normal" });
    if (!icon.isEmpty()) return { ...a, icon: icon.resize({ width: 32, height: 32 }).toDataURL() };
  } catch {
    // no icon
  }
  return a;
}

async function icnsToDataUrl(icnsFile: string, bundleId: string): Promise<string | undefined> {
  const direct = nativeImage.createFromPath(icnsFile);
  if (!direct.isEmpty()) return direct.resize({ width: 32, height: 32 }).toDataURL();
  if (process.platform !== "darwin") return undefined;
  try {
    const folder = join(app.getPath("userData"), "icon-cache");
    mkdirSync(folder, { recursive: true });
    const png = join(folder, `${bundleId.replace(/[^\w.-]/g, "_")}-${Math.floor(statSync(icnsFile).mtimeMs)}.png`);
    if (!existsSync(png)) await runFile("/usr/bin/sips", ["-s", "format", "png", "-Z", "64", icnsFile, "--out", png]);
    const img = nativeImage.createFromPath(png);
    return img.isEmpty() ? undefined : img.resize({ width: 32, height: 32 }).toDataURL();
  } catch {
    return undefined;
  }
}

async function loadInstalledApps(): Promise<(InstalledApp & { icon?: string })[]> {
  const apps = await listInstalledApps();
  // A few at a time: each icon may start a small `sips` process.
  const out: (InstalledApp & { icon?: string })[] = [];
  for (let i = 0; i < apps.length; i += 8) out.push(...(await Promise.all(apps.slice(i, i + 8).map(withIcon))));
  return out;
}

// "Choose in Finder…": the usual Mac file panel, starting in Applications, for an app
// the list doesn't show (e.g. one kept in another folder).
ipcMain.handle("codem:choose-app-file", async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const options = { defaultPath: "/Applications", properties: ["openFile" as const], filters: [{ name: "Applications", extensions: ["app"] }] };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths[0]) return undefined;
  const picked = await readApp(result.filePaths[0]);
  return picked ? withIcon(picked) : { error: "not-an-app" };
});

ipcMain.handle("codem:get-installed-apps", (_e, reload?: unknown) => {
  if (!installedApps || reload === true) installedApps = loadInstalledApps().catch(() => []);
  return installedApps;
});

type CustomResult = { ok: true; id?: string } | { ok: false; reason: string };

/** Read the user's file, change it, write it back. Refuses to overwrite a file it could not read. */
async function changeCustom(change: (data: CustomData, known: { apps: Record<string, AppInfo> }) => { data: CustomData; id?: string } | { reason: string }): Promise<CustomResult> {
  const userData = app.getPath("userData");
  const current = readCustom(userData);
  if (current.error) return { ok: false, reason: "file-broken" };
  const { set } = await loadAllShortcuts(app.getAppPath(), userData);
  const result = change(current.data, { apps: set.apps });
  if ("reason" in result) return { ok: false, reason: result.reason };
  try {
    writeCustom(userData, result.data);
  } catch (error) {
    console.warn(`[codeM] Could not save custom shortcuts: ${(error as Error).message}`);
    return { ok: false, reason: "write-failed" };
  }
  // Windows that are open show the change right away.
  for (const win of windows.values()) if (!win.isDestroyed()) win.webContents.send("codem:refresh");
  return { ok: true, id: result.id };
}

ipcMain.handle("codem:save-shortcut", (_e, input: ShortcutInput) =>
  changeCustom((data, known) => {
    const r = saveShortcut(data, input, known, randomUUID);
    return r.ok ? { data: r.data, id: r.id } : { reason: r.reason };
  }),
);

ipcMain.handle("codem:delete-shortcut", (_e, id: unknown) =>
  changeCustom((data) => (typeof id === "string" ? { data: deleteShortcut(data, id) } : { reason: "not-found" })),
);

ipcMain.handle("codem:add-app", (_e, choice: AppChoice) =>
  changeCustom((data, known) => addApp(data, choice, known) ?? { reason: "no-app" }),
);

ipcMain.handle("codem:delete-app", (_e, id: unknown) =>
  changeCustom((data) => (typeof id === "string" && data.apps[id] ? { data: deleteApp(data, id) } : { reason: "not-found" })),
);

/** The form is recording a key combination: pause the global hotkeys and send every key press to the form. */
ipcMain.handle("codem:capture-keys", (_e, on: unknown) => {
  capturingKeys = on === true;
  if (capturingKeys) pauseHotkeys();
  else resumeHotkeys();
});

// Map: right-click a key → "Add shortcut here (⇧⌘K)" → Settings ▸ Data with the form filled in.
ipcMain.handle("codem:key-menu", (event, code: unknown, mods: unknown, lang: unknown) => {
  if (typeof code !== "string" || !code) return;
  const modifiers = Array.isArray(mods) ? MODIFIER_ORDER.filter((m) => mods.includes(m)) : [];
  const keys = keysText(modifiers, code);
  const label = lang === "en" ? `Add Shortcut Here (${keys})…` : `在这里添加快捷键（${keys}）…`;
  const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
  Menu.buildFromTemplate([{ label, click: () => showSettings({ key: code, modifiers }) }]).popup({ window: win });
});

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
      { label: "Settings… 设置…", accelerator: "Command+,", registerAccelerator: false, click: () => showSettings() },
      { type: "separator" },
      { label: "Quit codeM", role: "quit" },
    ]),
  );
}

app.whenReady().then(() => {
  if (!isFirstInstance) return;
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
  globalShortcut.unregisterAll();
});
