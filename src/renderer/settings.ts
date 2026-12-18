// The Settings window (menu bar ▸ Settings…, or ⌘, in the Map / List window).
// It shows what the main process sends (getSettings) and asks the main process
// to change things. Every change takes effect at once; there is no Save button.
import type { SourceInfo, Text } from "../model/types.js";

type Lang = keyof Text;
type HotkeyMode = "map" | "list";
type HotkeyError = "modifier-only" | "needs-modifier" | "unsupported-key" | "same-as-other" | "taken";

interface SettingsState {
  platform: string;
  appearance: "system" | "light" | "dark";
  hotkeys: { mode: HotkeyMode; label: string; isDefault: boolean; registered: boolean }[];
  layout: { choice: string; options: { id: string; name: Text }[]; detected?: string; using: Text; matched: boolean };
  imports: { folder: string; sources: SourceInfo[] };
  accessibility?: boolean;
  loginItem: { supported: boolean; enabled: boolean };
}

interface KeyPress {
  code: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Functions the preload script gives this page (see preload.ts). */
interface SettingsApi {
  getSettings: () => Promise<SettingsState>;
  setAppearance: (value: string) => Promise<void>;
  setLayout: (value: string) => Promise<void>;
  pauseHotkeys: () => Promise<void>;
  resumeHotkeys: () => Promise<void>;
  recordHotkey: (mode: HotkeyMode, press: KeyPress) => Promise<{ ok: true } | { ok: false; reason: HotkeyError }>;
  resetHotkey: (mode: HotkeyMode) => Promise<{ ok: true } | { ok: false; reason: HotkeyError }>;
  openImportsFolder: () => Promise<void>;
  requestAccessibility: () => Promise<void>;
  setLoginItem: (enabled: boolean) => Promise<void>;
}
const api = (window as unknown as { codem: SettingsApi }).codem;

// Same storage as the Map and List windows, so they switch language too.
let lang: Lang = localStorage.getItem("codem.lang") === "en" ? "en" : "zh";
let state: SettingsState | undefined;
/** Which hotkey is waiting for a key press, if any. */
let recording: HotkeyMode | undefined;
/** Last problem per hotkey, shown under it until the next try. */
const hotkeyErrors: Partial<Record<HotkeyMode, HotkeyError>> = {};

function clearHotkeyErrors(): void {
  delete hotkeyErrors.map;
  delete hotkeyErrors.list;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const TEXT: Record<string, Text> = {
  title: { zh: "codeM 设置", en: "codeM Settings" },
  general: { zh: "通用", en: "General" },
  language: { zh: "语言", en: "Language" },
  appearance: { zh: "外观", en: "Appearance" },
  "appearance-system": { zh: "跟随系统", en: "System" },
  "appearance-light": { zh: "浅色", en: "Light" },
  "appearance-dark": { zh: "深色", en: "Dark" },
  hotkeys: { zh: "快捷键", en: "Hotkeys" },
  "hotkey-map": { zh: "打开键盘图", en: "Open Map" },
  "hotkey-list": { zh: "打开列表", en: "Open List" },
  "hotkeys-note": {
    zh: "点一下快捷键，再按下新的组合（要包含 ⌘、⌃ 或 ⌥ 中至少一个）。esc 取消。",
    en: "Click a hotkey, then press the new combination (with at least one of ⌘ ⌃ ⌥). esc cancels.",
  },
  "press-keys": { zh: "请按下新快捷键…", en: "Press new hotkey…" },
  reset: { zh: "恢复默认", en: "Reset" },
  "err-needs-modifier": { zh: "要加上 ⌘、⌃ 或 ⌥", en: "Add ⌘, ⌃ or ⌥" },
  "err-unsupported-key": { zh: "这个键不能用作快捷键", en: "This key can't be used" },
  "err-same-as-other": { zh: "和另一个快捷键重复了", en: "Same as the other hotkey" },
  "err-taken": { zh: "被别的 App 或系统占用了，换一个吧", en: "Used by another app or macOS, try another" },
  "err-not-registered": { zh: "没能启用（可能被别的 App 占用）", en: "Not active (maybe used by another app)" },
  layout: { zh: "键盘布局", en: "Keyboard layout" },
  "layout-label": { zh: "键盘图使用", en: "Map uses" },
  "layout-auto": { zh: "自动（跟随 macOS）", en: "Automatic (follow macOS)" },
  imports: { zh: "导入的快捷键", en: "Imported shortcuts" },
  "open-folder": { zh: "打开文件夹", en: "Open Folder" },
  system: { zh: "系统", en: "System" },
  "login-item": { zh: "开机时自动启动 codeM", en: "Start codeM at login" },
  "login-dev": {
    zh: "现在 codeM 还是开发版（用 npm start 运行），这个开关要等打包成正式 App 后才能用。",
    en: "codeM is running as a development build (npm start). This works once codeM is packaged as an app.",
  },
  accessibility: { zh: "全局修饰键", en: "Global modifier keys" },
  "accessibility-note": {
    zh: "授权「辅助功能」后，在别的 App 里按住 ⌘ 等修饰键，键盘图也能跟着显示。",
    en: "With Accessibility permission, the Map follows ⌘ and other modifiers even while another app is in front.",
  },
  granted: { zh: "已授权 ✓", en: "Allowed ✓" },
  "not-granted": { zh: "未授权", en: "Not allowed" },
  grant: { zh: "去授权…", en: "Allow…" },
};

const t = (key: string): string => TEXT[key]?.[lang] ?? key;

function setPressed(groupId: string, value: string): void {
  for (const b of $(groupId).querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-pressed", String(b.dataset.value === value));
  }
}

function drawHotkeys(s: SettingsState): void {
  const rows = s.hotkeys.map((h) => {
    const row = document.createElement("div");
    row.className = "row";
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = t(`hotkey-${h.mode}`);
    const error = hotkeyErrors[h.mode] ? t(`err-${hotkeyErrors[h.mode]}`) : !h.registered ? t("err-not-registered") : "";
    if (error) {
      const msg = document.createElement("div");
      msg.className = "hotkey-error";
      msg.textContent = error;
      label.append(msg);
    }
    const right = document.createElement("span");
    right.className = "right";
    const box = document.createElement("button");
    box.type = "button";
    box.className = "hotkey" + (recording === h.mode ? " recording" : "") + (error ? " failed" : "");
    box.textContent = recording === h.mode ? t("press-keys") : h.label;
    box.addEventListener("click", () => void startRecording(h.mode));
    const reset = document.createElement("button");
    reset.type = "button";
    reset.textContent = t("reset");
    reset.disabled = h.isDefault;
    reset.addEventListener("click", async () => {
      await stopRecording();
      const result = await api.resetHotkey(h.mode);
      if (result.ok) clearHotkeyErrors();
      else hotkeyErrors[h.mode] = result.reason;
      await refresh();
    });
    right.append(box, reset);
    row.append(label, right);
    return row;
  });
  $("hotkeys").replaceChildren(...rows);
}

function drawLayout(s: SettingsState): void {
  const select = $<HTMLSelectElement>("layout");
  const auto = new Option(t("layout-auto"), "auto");
  select.replaceChildren(auto, ...s.layout.options.map((o) => new Option(o.name[lang], o.id)));
  select.value = s.layout.choice;
  const note = $("layout-note");
  const parts: string[] = [];
  if (s.layout.choice === "auto") {
    if (s.layout.detected) {
      parts.push(lang === "zh" ? `macOS 现在用的键盘布局：${s.layout.detected}。` : `macOS keyboard layout: ${s.layout.detected}.`);
    } else {
      parts.push(lang === "zh" ? "读不到 macOS 的键盘布局。" : "Could not read the macOS keyboard layout.");
    }
    if (s.layout.matched) {
      parts.push(lang === "zh" ? `键盘图显示为：${s.layout.using.zh}。` : `The Map shows: ${s.layout.using.en}.`);
    } else if (s.layout.detected) {
      parts.push(lang === "zh" ? `暂时还没有这个布局的键盘图，先用${s.layout.using.zh}显示。` : `No drawing for this layout yet, showing ${s.layout.using.en}.`);
    } else {
      parts.push(lang === "zh" ? `先用${s.layout.using.zh}显示。` : `Showing ${s.layout.using.en}.`);
    }
  }
  parts.push(lang === "zh" ? "目前只做了美式 ANSI 这一种键盘图。" : "So far only the US ANSI drawing exists.");
  note.textContent = parts.join(lang === "zh" ? "" : " ");
}

function drawSources(s: SettingsState): void {
  $("imports-folder").textContent = s.imports.folder;
  $("imports-folder").title = s.imports.folder;
  const items = s.imports.sources.map((src) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = src.name[lang];
    const count = document.createElement("span");
    count.className = "count";
    const skipped = src.warnings?.length ? (lang === "zh" ? `，跳过 ${src.warnings.length} 条` : `, ${src.warnings.length} skipped`) : "";
    count.textContent = (lang === "zh" ? `${src.count} 个` : `${src.count}`) + skipped;
    if (src.error) {
      li.className = "error";
      count.textContent += " ⚠";
      li.title = src.error;
    } else if (src.warnings?.length) {
      li.title = src.warnings.join("\n");
    }
    li.append(name, count);
    return li;
  });
  $("sources").replaceChildren(...items);
}

function drawSystem(s: SettingsState): void {
  const box = $<HTMLInputElement>("login-item");
  box.checked = s.loginItem.enabled;
  box.disabled = !s.loginItem.supported;
  $("login-note").textContent = s.loginItem.supported ? "" : t("login-dev");
  const mac = s.accessibility !== undefined;
  $("accessibility-row").hidden = !mac;
  $("accessibility-note").hidden = !mac;
  const status = $("accessibility-status");
  status.textContent = s.accessibility ? t("granted") : t("not-granted");
  status.className = s.accessibility ? "" : "warn";
  $("accessibility").hidden = !!s.accessibility;
}

function draw(): void {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t("title");
  for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t(el.dataset.t!);
  setPressed("lang", lang);
  if (!state) return;
  setPressed("appearance", state.appearance);
  drawHotkeys(state);
  drawLayout(state);
  drawSources(state);
  drawSystem(state);
}

async function refresh(): Promise<void> {
  state = await api.getSettings();
  draw();
}

async function startRecording(mode: HotkeyMode): Promise<void> {
  if (recording === mode) return stopRecording();
  recording = mode;
  delete hotkeyErrors[mode];
  // Otherwise pressing the current hotkey would open the Map instead of being recorded.
  await api.pauseHotkeys();
  draw();
}

async function stopRecording(): Promise<void> {
  if (!recording) return;
  recording = undefined;
  await api.resumeHotkeys();
  draw();
}

async function onKeyDown(e: KeyboardEvent): Promise<void> {
  if (!recording) return;
  e.preventDefault();
  if (e.key === "Escape" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return stopRecording();
  const mode = recording;
  const result = await api.recordHotkey(mode, { code: e.code, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });
  if (!result.ok && result.reason === "modifier-only") return; // still holding modifiers: keep waiting
  if (result.ok) clearHotkeyErrors();
  else hotkeyErrors[mode] = result.reason;
  recording = undefined;
  // The main process has already turned the hotkeys back on.
  await refresh();
}

function main(): void {
  $("lang").addEventListener("click", (e) => {
    const value = (e.target as HTMLElement).closest("button")?.dataset.value;
    if (value !== "zh" && value !== "en") return;
    lang = value;
    localStorage.setItem("codem.lang", lang);
    draw();
  });
  $("appearance").addEventListener("click", async (e) => {
    const value = (e.target as HTMLElement).closest("button")?.dataset.value;
    if (!value) return;
    await api.setAppearance(value);
    await refresh();
  });
  $("layout").addEventListener("change", async (e) => {
    await api.setLayout((e.target as HTMLSelectElement).value);
    await refresh();
  });
  $("open-imports").addEventListener("click", () => void api.openImportsFolder());
  $("login-item").addEventListener("change", async (e) => {
    await api.setLoginItem((e.target as HTMLInputElement).checked);
    await refresh();
  });
  $("accessibility").addEventListener("click", () => void api.requestAccessibility());
  window.addEventListener("keydown", (e) => void onKeyDown(e));
  // Coming back from System Settings (Accessibility) or Finder (imports): show the new state.
  window.addEventListener("focus", () => void refresh());
  // Clicking away while recording a hotkey cancels it.
  window.addEventListener("blur", () => void stopRecording());
  draw();
  void refresh();
}

main();
