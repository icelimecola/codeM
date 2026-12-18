// The Settings window (menu bar ▸ Settings…, ⌘, or the ⚙︎ button in the Map /
// List window). A category bar along the top, like iTerm2: General, Hotkeys,
// Appearance, Data. It shows what the main process sends (getSettings, getData)
// and asks the main process to change things. Every change takes effect at
// once; there is no Save button.
import type { ListData, ListRow } from "../model/list.js";
import type { Text } from "../model/types.js";

type Lang = keyof Text;
type HotkeyMode = "map" | "list";
type HotkeyError = "modifier-only" | "needs-modifier" | "unsupported-key" | "same-as-other" | "taken";

interface SettingsState {
  platform: string;
  appearance: "system" | "light" | "dark";
  hotkeys: { mode: HotkeyMode; label: string; isDefault: boolean; registered: boolean }[];
  layout: { choice: string; options: { id: string; name: Text }[]; detected?: string; using: Text; matched: boolean };
  importsFolder: string;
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
  getData: () => Promise<ListData>;
  setAppearance: (value: string) => Promise<void>;
  setLayout: (value: string) => Promise<void>;
  pauseHotkeys: () => Promise<void>;
  resumeHotkeys: () => Promise<void>;
  recordHotkey: (mode: HotkeyMode, press: KeyPress) => Promise<{ ok: true } | { ok: false; reason: HotkeyError }>;
  resetHotkey: (mode: HotkeyMode) => Promise<{ ok: true } | { ok: false; reason: HotkeyError }>;
  openImportsFolder: () => Promise<void>;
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

type Tab = "general" | "hotkeys" | "appearance" | "data";
const TABS: Tab[] = ["general", "hotkeys", "appearance", "data"];
const saved = localStorage.getItem("codem.settingsTab");
let tab: Tab = TABS.includes(saved as Tab) ? (saved as Tab) : "general";
/** Every shortcut, loaded the first time the Data page is shown. */
let data: ListData | undefined;
/** App shown on the Data page. */
let selectedApp = "";

function clearHotkeyErrors(): void {
  delete hotkeyErrors.map;
  delete hotkeyErrors.list;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const TEXT: Record<string, Text> = {
  title: { zh: "codeM 设置", en: "codeM Settings" },
  "tab-general": { zh: "通用", en: "General" },
  "tab-hotkeys": { zh: "快捷键", en: "Hotkeys" },
  "tab-appearance": { zh: "外观", en: "Appearance" },
  "tab-data": { zh: "数据", en: "Data" },
  mode: { zh: "明暗", en: "Light and dark" },
  "mode-label": { zh: "模式", en: "Mode" },
  "settings-hotkey-note": {
    zh: "在地图或列表窗口里按 ⌘, 或点右上角的 ⚙︎ 可以打开设置。",
    en: "Press ⌘, or click ⚙︎ in the Map or List window to open Settings.",
  },
  reload: { zh: "重新读取", en: "Reload" },
  "col-keys": { zh: "按键", en: "Keys" },
  "col-action": { zh: "功能", en: "Action" },
  "col-group": { zh: "分组", en: "Group" },
  "col-scope": { zh: "范围", en: "Scope" },
  "col-source": { zh: "来源", en: "Source" },
  "scope-global": { zh: "全局", en: "Global" },
  "scope-app": { zh: "App 内", en: "In app" },
  "src-system": { zh: "系统设置", en: "System Settings" },
  "src-builtin": { zh: "macOS 通用", en: "macOS standard" },
  locked: { zh: "从系统读取，不能修改", en: "Read from macOS, can't be changed" },
  "data-note": {
    zh: "🔒 表示从系统读取、不能修改的快捷键。导入文件里的快捷键以后可以在这里编辑，现在只能查看。",
    en: "🔒 marks shortcuts read from macOS, which can't be changed. Imported ones may become editable here later; for now everything is view only.",
  },
  "no-data": { zh: "还没有快捷键", en: "No shortcuts yet" },
  language: { zh: "语言", en: "Language" },
  appearance: { zh: "外观", en: "Appearance" },
  "appearance-system": { zh: "跟随系统", en: "System" },
  "appearance-light": { zh: "浅色", en: "Light" },
  "appearance-dark": { zh: "深色", en: "Dark" },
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
  "open-folder": { zh: "打开文件夹", en: "Open Folder" },
  "login-item": { zh: "开机时自动启动 codeM", en: "Start codeM at login" },
  "login-dev": {
    zh: "现在 codeM 还是开发版（用 npm start 运行），这个开关要等打包成正式 App 后才能用。",
    en: "codeM is running as a development build (npm start). This works once codeM is packaged as an app.",
  },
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

function sourceLabel(row: ListRow): string {
  if (!row.source) return "";
  if (row.source.kind === "import") return row.source.file ?? row.source.name[lang];
  return t(`src-${row.source.kind}`);
}

/** Line above the Data page: each source with its count, problems in orange. */
function drawDataSources(d: ListData): void {
  const parts = d.sources.map((src) => {
    const span = document.createElement("span");
    const skipped = src.warnings?.length ? (lang === "zh" ? `，跳过 ${src.warnings.length} 条` : `, ${src.warnings.length} skipped`) : "";
    span.textContent = `${src.name[lang]}: ${src.count}${skipped}`;
    if (src.error) {
      span.className = "error";
      span.textContent += " ⚠";
    }
    const tip = [src.error, ...(src.warnings ?? [])].filter(Boolean).join("\n");
    if (tip) span.title = tip;
    return span;
  });
  $("sources").replaceChildren(...parts.flatMap((el, i) => (i ? [document.createTextNode(" · "), el] : [el])));
}

function drawData(): void {
  if (!data) return;
  const d = data;
  drawDataSources(d);
  // Apps that have at least one shortcut, in the order the sources list them.
  const counts = new Map<string, number>();
  for (const r of d.rows) counts.set(r.app, (counts.get(r.app) ?? 0) + 1);
  const apps = Object.keys(d.apps).filter((id) => counts.has(id));
  if (!apps.includes(selectedApp)) selectedApp = apps[0] ?? "";
  $("apps").replaceChildren(
    ...apps.map((id) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.className = id === selectedApp ? "selected" : "";
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.setProperty("--app-color", d.apps[id].color);
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = d.apps[id].name[lang];
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = String(counts.get(id));
      li.append(dot, name, count);
      li.addEventListener("click", () => {
        selectedApp = id;
        drawData();
      });
      return li;
    }),
  );

  const head = $("app-head");
  const rows = d.rows.filter((r) => r.app === selectedApp);
  if (!selectedApp) {
    head.textContent = t("no-data");
    $("shortcuts").querySelector("tbody")!.replaceChildren();
    return;
  }
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.setProperty("--app-color", d.apps[selectedApp].color);
  const title = document.createElement("span");
  title.textContent = d.apps[selectedApp].name[lang];
  const sub = document.createElement("span");
  sub.className = "sub";
  const conflicts = rows.filter((r) => r.conflict).length;
  sub.textContent = lang === "zh"
    ? `${rows.length} 个快捷键${conflicts ? `，${conflicts} 个冲突` : ""}`
    : `${rows.length} shortcuts${conflicts ? `, ${conflicts} conflicts` : ""}`;
  head.replaceChildren(dot, title, sub);

  const other: Lang = lang === "zh" ? "en" : "zh";
  $("shortcuts").querySelector("tbody")!.replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement("tr");
      const keys = document.createElement("td");
      keys.className = "keys";
      const kbd = document.createElement("kbd");
      kbd.textContent = r.keys;
      keys.append(kbd);
      if (r.conflict) {
        const warn = document.createElement("span");
        warn.className = "conflict";
        warn.textContent = "⚠";
        warn.title = (lang === "zh" ? "快捷键冲突，同样的按键还用于：\n" : "Conflict. The same keys are also used for:\n") + r.conflictsWith.map((c) => c[lang]).join("\n");
        keys.append(warn);
      }
      const action = document.createElement("td");
      action.textContent = r.action[lang];
      if (r.action[other] !== r.action[lang]) {
        const o = document.createElement("div");
        o.className = "other";
        o.textContent = r.action[other];
        action.append(o);
      }
      const group = document.createElement("td");
      group.className = "muted";
      group.textContent = r.group?.[lang] ?? "";
      const scope = document.createElement("td");
      scope.className = "muted";
      scope.textContent = t(`scope-${r.scope}`);
      const source = document.createElement("td");
      source.className = "muted";
      if (r.source && r.source.kind !== "import") {
        const lock = document.createElement("span");
        lock.className = "lock";
        lock.textContent = "🔒";
        source.title = t("locked");
        source.append(lock);
      }
      source.append(sourceLabel(r));
      tr.append(keys, action, group, scope, source);
      return tr;
    }),
  );
}

async function loadData(): Promise<void> {
  data = await api.getData();
  drawData();
}

function showTab(next: Tab): void {
  tab = next;
  localStorage.setItem("codem.settingsTab", tab);
  for (const b of $("tabs").querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  }
  for (const id of TABS) $(`page-${id}`).hidden = id !== tab;
  if (tab !== "hotkeys") void stopRecording();
  if (tab === "data" && !data) void loadData();
}

function drawSystem(s: SettingsState): void {
  const box = $<HTMLInputElement>("login-item");
  box.checked = s.loginItem.enabled;
  box.disabled = !s.loginItem.supported;
  $("login-note").textContent = s.loginItem.supported ? "" : t("login-dev");
}

function draw(): void {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t("title");
  for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t(el.dataset.t!);
  setPressed("lang", lang);
  drawData();
  if (!state) return;
  setPressed("appearance", state.appearance);
  drawHotkeys(state);
  drawLayout(state);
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
  $("tabs").addEventListener("click", (e) => {
    const next = (e.target as HTMLElement).closest("button")?.dataset.tab as Tab | undefined;
    if (next && TABS.includes(next)) showTab(next);
  });
  $("reload-data").addEventListener("click", () => void loadData());
  window.addEventListener("keydown", (e) => void onKeyDown(e));
  // Coming back from Finder (imports) or elsewhere: show the new state.
  window.addEventListener("focus", () => {
    void refresh();
    if (tab === "data" && data) void loadData();
  });
  // Clicking away while recording a hotkey cancels it.
  window.addEventListener("blur", () => void stopRecording());
  showTab(tab);
  draw();
  void refresh();
}

main();
