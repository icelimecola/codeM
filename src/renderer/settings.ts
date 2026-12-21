// The Settings window (menu bar ▸ Settings…, ⌘, or the ⚙︎ button in the Map /
// List window). A category bar along the top, like iTerm2: General, Hotkeys,
// Appearance, Data. It shows what the main process sends (getSettings, getData)
// and asks the main process to change things. Every change takes effect at
// once; there is no Save button.
import type { CustomApp } from "../model/custom.js";
import type { ListData, ListRow } from "../model/list.js";
import type { AppInfo, KeyboardLayout, Modifier, Text } from "../model/types.js";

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

/** What the Data page gets: every shortcut, the apps the user added, and the keyboard drawing. */
interface DataPage extends ListData {
  customApps: Record<string, CustomApp>;
  layout: KeyboardLayout;
}

interface InstalledApp {
  bundleId: string;
  name: Text;
  path: string;
  icon?: string;
}

/** Which app a shortcut belongs to, as chosen in the form (same shape as AppChoice in model/custom.ts). */
type AppChoice =
  | { kind: "existing"; id: string }
  | { kind: "installed"; bundleId: string; name: Text }
  | { kind: "custom"; name: string; color?: string }
  | { kind: "global" };

type CustomResult = { ok: true; id?: string } | { ok: false; reason: string };

/** Functions the preload script gives this page (see preload.ts). */
interface SettingsApi {
  getSettings: () => Promise<SettingsState>;
  getData: () => Promise<DataPage>;
  getInstalledApps: (reload?: boolean) => Promise<InstalledApp[]>;
  chooseAppFile: () => Promise<InstalledApp | { error: string } | undefined>;
  saveShortcut: (input: {
    id?: string;
    action: string;
    key: string;
    modifiers: Modifier[];
    scope: "app" | "global";
    app: AppChoice;
  }) => Promise<CustomResult>;
  deleteShortcut: (id: string) => Promise<CustomResult>;
  addApp: (choice: AppChoice) => Promise<CustomResult>;
  deleteApp: (id: string) => Promise<CustomResult>;
  captureKeys: (on: boolean) => Promise<void>;
  onCapturedKey: (callback: (press: KeyPress) => void) => void;
  onNewShortcut: (callback: (prefill: { key: string; modifiers: Modifier[] }) => void) => void;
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
let data: DataPage | undefined;
/** App shown on the Data page. */
let selectedApp = "";
/** "Delete App" was clicked once and waits for the second click. */
let deleteAppArmed = false;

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
  "src-custom": { zh: "我的", en: "Mine" },
  "data-note": {
    zh: "🔒 表示从系统读取、不能修改的快捷键。「我的」是你自己添加的，点 ✎ 可以修改或删除。在键盘图上右键某个键，也能直接添加。",
    en: "🔒 marks shortcuts read from macOS, which can't be changed. \"Mine\" are the ones you added: click ✎ to edit or delete. You can also right-click a key on the Map to add one.",
  },
  "new-shortcut": { zh: "＋ 新建快捷键", en: "+ New Shortcut" },
  apps: { zh: "App", en: "Apps" },
  "add-app": { zh: "添加 App", en: "Add App" },
  "add-app-note": {
    zh: "从这台 Mac 上的应用里选一个，或者输入一个名字，新建一个系统里没有的条目（比如某个小工具、网站）。",
    en: "Pick an app installed on this Mac, or type a name to make an entry for something that isn't an installed app (a small tool, a website…).",
  },
  "entry-new": { zh: "新建快捷键", en: "New Shortcut" },
  "entry-edit": { zh: "修改快捷键", en: "Edit Shortcut" },
  "f-name": { zh: "名称", en: "Name" },
  "f-app": { zh: "所属 App", en: "App" },
  "f-scope": { zh: "生效范围", en: "Works" },
  "f-keys": { zh: "快捷键", en: "Shortcut" },
  "scope-only-app": { zh: "App", en: "App" },
  "scope-global-long": { zh: "全局", en: "Global" },
  "mode-record": { zh: "按键录制", en: "Record" },
  "mode-pick": { zh: "虚拟键盘", en: "Virtual keyboard" },
  "choose-app": { zh: "选择 App…", en: "Choose app…" },
  "click-to-record": { zh: "点这里，然后按下组合键", en: "Click, then press the keys" },
  "press-combo": { zh: "请按下组合键…（esc 取消）", en: "Press the keys… (esc cancels)" },
  "record-note": {
    zh: "有些组合会被 macOS 先拿走（比如 ⌘Tab、⌘空格），按了也录不到。遇到这种情况可以切到「虚拟键盘」。",
    en: "Some combinations are taken by macOS first (⌘Tab, ⌘Space…) and can't be recorded. Use \"Virtual keyboard\" for those.",
  },
  "pick-note": { zh: "点修饰键（⌘ ⌥ ⇧ ⌃）开关它们，再点一个键。", en: "Click modifier keys (⌘ ⌥ ⇧ ⌃) to turn them on or off, then click a key." },
  "no-keys": { zh: "还没有选按键", en: "No keys yet" },
  "also-used": { zh: "这个组合也用于：", en: "These keys are also used for:" },
  "pick-search": { zh: "搜索或输入新名字…", en: "Search or type a new name…" },
  "pick-global": { zh: "全局（不属于任何 App）", en: "Global (no particular app)" },
  "pick-existing": { zh: "codeM 里已有", en: "Already in codeM" },
  "pick-installed": { zh: "这台 Mac 上的应用", en: "Apps on this Mac" },
  "pick-loading": { zh: "正在读取应用…", en: "Reading apps…" },
  "pick-none-installed": { zh: "没有读到已安装的应用", en: "No installed apps found" },
  "pick-new": { zh: "＋ 新建自定义 App「{name}」", en: "+ New custom app \"{name}\"" },
  "pick-reload": { zh: "重新读取应用", en: "Reload apps" },
  "pick-finder": { zh: "从 Finder 中选择…", en: "Choose in Finder…" },
  "err-not-an-app": { zh: "选的不是一个应用（.app）", en: "That isn't an app (.app)" },
  cancel: { zh: "取消", en: "Cancel" },
  save: { zh: "保存", en: "Save" },
  delete: { zh: "删除", en: "Delete" },
  "delete-confirm": { zh: "再点一次确认删除", en: "Click again to delete" },
  "delete-app": { zh: "删除这个 App", en: "Delete App" },
  "delete-app-confirm": { zh: "再点一次：删除 App 和它下面你添加的 {n} 个快捷键", en: "Click again: delete the app and your {n} shortcuts in it" },
  edit: { zh: "修改", en: "Edit" },
  "err-no-action": { zh: "请填写名称", en: "Please enter a name" },
  "err-no-key": { zh: "请录制或点选按键", en: "Please record or pick the keys" },
  "err-unknown-key": { zh: "这个键 codeM 还不认识", en: "codeM doesn't know this key" },
  "err-needs-modifier": { zh: "要包含至少一个修饰键（⌘ ⌥ ⇧ ⌃），F1–F20 除外", en: "Needs at least one of ⌘ ⌥ ⇧ ⌃ (except F1–F20)" },
  "err-no-app": { zh: "请选择所属 App", en: "Please choose an app" },
  "err-not-found": { zh: "这个快捷键已经不在了，请重新读取", en: "This shortcut is gone, please reload" },
  "err-file-broken": { zh: "保存文件读不出来，为了不覆盖它，先不保存。请看数据页顶部的 ⚠ 提示。", en: "The saved file can't be read, so codeM won't overwrite it. See the ⚠ at the top of the Data page." },
  "err-write-failed": { zh: "保存失败（写不进文件）", en: "Could not save (file not writable)" },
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
  "err-hk-needs-modifier": { zh: "要加上 ⌘、⌃ 或 ⌥", en: "Add ⌘, ⌃ or ⌥" },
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
    const reason = hotkeyErrors[h.mode];
    const error = reason ? t(reason === "needs-modifier" ? "err-hk-needs-modifier" : `err-${reason}`) : !h.registered ? t("err-not-registered") : "";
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
  // Apps the user added stay in the list even before they have a shortcut.
  const apps = Object.keys(d.apps).filter((id) => counts.has(id) || d.customApps[id]);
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
      count.textContent = String(counts.get(id) ?? 0);
      li.append(dot, name, count);
      li.addEventListener("click", () => {
        selectedApp = id;
        deleteAppArmed = false;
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
  // An app the user added, with nothing from macOS or an import file in it, can be deleted.
  if (d.customApps[selectedApp] && rows.every((r) => r.source?.kind === "custom")) {
    const del = document.createElement("button");
    del.type = "button";
    del.className = "danger small" + (deleteAppArmed ? " armed" : "");
    del.textContent = deleteAppArmed ? t("delete-app-confirm").replace("{n}", String(rows.length)) : t("delete-app");
    del.addEventListener("click", async () => {
      if (!deleteAppArmed) {
        deleteAppArmed = true;
        return drawData();
      }
      deleteAppArmed = false;
      const result = await api.deleteApp(selectedApp);
      if (result.ok) selectedApp = "";
      await loadData();
    });
    const spacer = document.createElement("span");
    spacer.className = "spacer";
    head.append(spacer, del);
  }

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
      if (r.source && (r.source.kind === "system" || r.source.kind === "builtin")) {
        const lock = document.createElement("span");
        lock.className = "lock";
        lock.textContent = "🔒";
        source.title = t("locked");
        source.append(lock);
      }
      source.append(sourceLabel(r));
      const tools = document.createElement("td");
      tools.className = "tools";
      if (r.source?.kind === "custom" && r.id) {
        const id = r.id;
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "icon-button";
        edit.textContent = "✎";
        edit.title = t("edit");
        edit.addEventListener("click", () => void openEntry({ editId: id }));
        tools.append(edit);
        tr.classList.add("editable");
        tr.addEventListener("dblclick", () => void openEntry({ editId: id }));
      }
      tr.append(keys, action, group, scope, source, tools);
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
  for (const el of document.querySelectorAll<HTMLElement>("[data-t-title]")) el.title = t(el.dataset.tTitle!);
  drawEntry();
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

// ---- New / edit shortcut form ---------------------------------------------
// Opened by "+ New Shortcut", ✎ on one of the user's own rows, or the Map's
// right-click menu ("Add shortcut here", which fills in the keys).

const MOD_SYMBOL: Record<Modifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };
const MOD_ORDER: Modifier[] = ["ctrl", "opt", "shift", "cmd"];
const MODIFIER_CODE = /^(Meta|Control|Alt|Shift)(Left|Right)$|^(CapsLock|Fn)$/;

interface ChosenApp {
  choice: AppChoice;
  name: Text;
  color?: string;
  icon?: string;
}

interface EntryState {
  /** Set when editing one of the user's shortcuts. */
  editId?: string;
  app?: ChosenApp;
  scope: "app" | "global";
  /** False until the user picks a scope, so choosing "Global" as app can switch it for them. */
  scopeTouched: boolean;
  key?: string;
  modifiers: Modifier[];
  keyMode: "record" | "pick";
  /** Waiting for a key press. */
  recording: boolean;
  /** Modifiers held so far while recording (shown live). */
  heldMods: Modifier[];
  error?: string;
  deleteArmed: boolean;
}

let entry: EntryState | undefined;
let installed: InstalledApp[] | undefined;
let installedLoading: Promise<InstalledApp[]> | undefined;

function loadInstalled(reload = false): Promise<InstalledApp[]> {
  if (!installedLoading || reload) {
    installed = undefined;
    installedLoading = api.getInstalledApps(reload).then((apps) => {
      installed = apps;
      return apps;
    });
  }
  return installedLoading;
}

/** Mac-style symbols for a key: e.g. "K", "Space", "←". Same idea as keyLabel in model/list.ts. */
function keyName(code: string): string {
  const special: Record<string, string> = {
    Space: "Space", Enter: "↩", Tab: "⇥", Backspace: "⌫", Delete: "⌦", Escape: "⎋",
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Home: "↖", End: "↘", PageUp: "⇞", PageDown: "⇟",
    Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
    Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "§",
  };
  if (special[code]) return special[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num " + code.slice(6);
  return code;
}

const modsText = (mods: Modifier[]) => MOD_ORDER.filter((m) => mods.includes(m)).map((m) => MOD_SYMBOL[m]).join("");

/** Info shown for an app id codeM already knows. */
function knownApp(id: string): ChosenApp | undefined {
  if (!data) return undefined;
  if (id === "global") return { choice: { kind: "global" }, name: { zh: "全局", en: "Global" }, color: data.apps.global?.color ?? "#8E8E93" };
  const a: AppInfo | undefined = data.apps[id];
  if (!a) return undefined;
  const icon = a.bundleId ? installed?.find((i) => i.bundleId === a.bundleId)?.icon : installed?.find((i) => i.bundleId === id)?.icon;
  return { choice: { kind: "existing", id }, name: a.name, color: a.color, icon };
}

async function openEntry(opts: { editId?: string; key?: string; modifiers?: Modifier[] } = {}): Promise<void> {
  if (!data) await loadData();
  void loadInstalled().then(() => drawEntry());
  const row = opts.editId ? data!.rows.find((r) => r.id === opts.editId) : undefined;
  const dialog = $<HTMLDialogElement>("entry-dialog");
  if (row) {
    entry = {
      editId: row.id,
      app: knownApp(row.app),
      scope: row.scope,
      scopeTouched: true,
      key: row.key,
      modifiers: [...row.modifiers],
      keyMode: "record",
      recording: false,
      heldMods: [],
      deleteArmed: false,
    };
    $<HTMLInputElement>("entry-name").value = row.action[lang];
  } else {
    // A new shortcut starts in the app shown on the Data page (unless it came from the Map).
    const app = !opts.key && selectedApp ? knownApp(selectedApp) : undefined;
    entry = {
      app,
      scope: app ? defaultScope(app) : "app",
      scopeTouched: false,
      key: opts.key,
      modifiers: opts.modifiers ? [...opts.modifiers] : [],
      keyMode: "record",
      recording: false,
      heldMods: [],
      deleteArmed: false,
    };
    $<HTMLInputElement>("entry-name").value = "";
  }
  $("entry-picker").hidden = true;
  drawEntry();
  if (!dialog.open) dialog.showModal();
  $<HTMLInputElement>("entry-name").focus();
}

async function closeEntry(): Promise<void> {
  await stopEntryRecording();
  entry = undefined;
  const dialog = $<HTMLDialogElement>("entry-dialog");
  if (dialog.open) dialog.close();
}

async function startEntryRecording(): Promise<void> {
  if (!entry) return;
  entry.recording = true;
  entry.heldMods = [];
  entry.error = undefined;
  await api.captureKeys(true);
  drawEntry();
}

async function stopEntryRecording(): Promise<void> {
  if (!entry?.recording) return;
  entry.recording = false;
  entry.heldMods = [];
  await api.captureKeys(false);
  drawEntry();
}

/** A key press while recording (sent by the main process, see codem:capture-keys). */
function onCapturedKey(press: KeyPress): void {
  if (!entry?.recording) return;
  const mods: Modifier[] = [];
  if (press.ctrl) mods.push("ctrl");
  if (press.alt) mods.push("opt");
  if (press.shift) mods.push("shift");
  if (press.meta) mods.push("cmd");
  if (press.code === "Escape" && !mods.length) return void stopEntryRecording();
  if (MODIFIER_CODE.test(press.code)) {
    entry.heldMods = mods; // still holding modifiers: keep waiting, show them
    return drawEntry();
  }
  entry.key = press.code;
  entry.modifiers = mods;
  void stopEntryRecording();
}

/** Global for "Global", and for an app whose shortcuts are all global (e.g. Thor); otherwise App. */
function defaultScope(app: ChosenApp): "app" | "global" {
  if (app.choice.kind === "global") return "global";
  if (app.choice.kind !== "existing" || !data) return "app";
  const id = app.choice.id;
  const rows = data.rows.filter((r) => r.app === id);
  return rows.length && rows.every((r) => r.scope === "global") ? "global" : "app";
}

function setEntryApp(app: ChosenApp): void {
  if (!entry) return;
  entry.app = app;
  if (!entry.scopeTouched) entry.scope = defaultScope(app);
  entry.error = undefined;
  $("entry-picker").hidden = true;
  drawEntry();
}

function appChip(app: ChosenApp | undefined, placeholder: string): Node[] {
  if (!app) {
    const span = document.createElement("span");
    span.className = "muted";
    span.textContent = placeholder;
    return [span];
  }
  const nodes: Node[] = [];
  if (app.icon) {
    const img = document.createElement("img");
    img.src = app.icon;
    img.className = "app-icon";
    nodes.push(img);
  } else {
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.setProperty("--app-color", app.color ?? "#999999");
    nodes.push(dot);
  }
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = app.name[lang];
  nodes.push(name);
  return nodes;
}

function drawEntry(): void {
  const e = entry;
  if (!e) return;
  $("entry-title").textContent = t(e.editId ? "entry-edit" : "entry-new");
  $<HTMLInputElement>("entry-name").placeholder = lang === "zh" ? "比如：切换到 Obsidian" : "e.g. Switch to Obsidian";
  const caret = document.createElement("span");
  caret.className = "caret";
  caret.textContent = "▾";
  $("entry-app").replaceChildren(...appChip(e.app, t("choose-app")), caret);
  setPressed("entry-scope", e.scope);
  setPressed("entry-key-mode", e.keyMode);

  const box = $<HTMLButtonElement>("entry-keys");
  box.classList.toggle("recording", e.recording);
  // Grey until keys are recorded or picked, then bright like a key cap.
  box.classList.toggle("filled", !e.recording && !!e.key);
  box.disabled = e.keyMode === "pick";
  if (e.recording) box.textContent = e.heldMods.length ? modsText(e.heldMods) + "…" : t("press-combo");
  else if (e.key) box.textContent = modsText(e.modifiers) + keyName(e.key);
  else box.textContent = e.keyMode === "pick" ? t("no-keys") : t("click-to-record");
  $("entry-keys-note").textContent = t(e.keyMode === "pick" ? "pick-note" : "record-note");
  $("mini-kbd").hidden = e.keyMode !== "pick";
  if (e.keyMode === "pick") drawMiniKeyboard();
  drawEntryUses();

  $("entry-error").textContent = e.error ? t(`err-${e.error}`) : "";
  const del = $<HTMLButtonElement>("entry-delete");
  del.hidden = !e.editId;
  del.textContent = t(e.deleteArmed ? "delete-confirm" : "delete");
  del.classList.toggle("armed", e.deleteArmed);
  if (!$("entry-picker").hidden) drawPicker($("entry-picker"), true, setEntryApp);
}

/** Other shortcuts on the same keys, so the user sees a clash before saving. */
function drawEntryUses(): void {
  const box = $("entry-uses");
  const e = entry;
  if (!e?.key || !data) return box.replaceChildren();
  const combo = modsText(e.modifiers) + "/" + e.key;
  const appId = e.app?.choice.kind === "existing" ? e.app.choice.id : e.app?.choice.kind === "global" ? "global" : undefined;
  const same = data.rows.filter((r) => !r.fn && r.id !== e.editId && modsText(r.modifiers) + "/" + r.key === combo);
  if (!same.length) return box.replaceChildren();
  const title = document.createElement("div");
  title.textContent = t("also-used");
  const items = same.slice(0, 6).map((r) => {
    const div = document.createElement("div");
    // Same rule as the Map: two app-only shortcuts of different apps don't clash.
    const clash = e.scope === "global" || r.scope === "global" || r.app === appId;
    div.className = clash ? "clash" : "";
    div.textContent = `${clash ? "⚠ " : "· "}${r.appName[lang]}：${r.action[lang]}`;
    return div;
  });
  if (same.length > 6) {
    const more = document.createElement("div");
    more.textContent = `… +${same.length - 6}`;
    items.push(more);
  }
  box.replaceChildren(title, ...items);
}

/** A small keyboard to click keys on (for combinations macOS won't let through to codeM). */
function drawMiniKeyboard(): void {
  const e = entry;
  if (!e || !data) return;
  const UNIT = 31;
  const GAP = 3;
  const { layout } = data;
  const board = $("mini-kbd");
  board.style.width = `${layout.width * UNIT}px`;
  board.style.height = `${layout.height * UNIT}px`;
  board.replaceChildren(
    ...layout.keys.map((k) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "mkey" + (k.modifier ? " modifier" : "");
      el.style.left = `${k.x * UNIT}px`;
      el.style.top = `${k.y * UNIT}px`;
      el.style.width = `${k.w * UNIT - GAP}px`;
      el.style.height = `${k.h * UNIT - GAP}px`;
      el.textContent = k.modifier ? MOD_SYMBOL[k.modifier] : k.label;
      if (!k.code) {
        el.disabled = true;
        return el;
      }
      const on = k.modifier ? e.modifiers.includes(k.modifier) : e.key === k.code;
      el.classList.toggle("on", on);
      el.addEventListener("click", () => {
        if (!entry) return;
        if (k.modifier) {
          const m = k.modifier;
          entry.modifiers = entry.modifiers.includes(m) ? entry.modifiers.filter((x) => x !== m) : [...entry.modifiers, m];
        } else {
          entry.key = k.code;
        }
        entry.error = undefined;
        drawEntry();
      });
      return el;
    }),
  );
}

// ---- App picker (in the form, and in the "+" dialog above the app list) ----

const pickerQuery = new WeakMap<HTMLElement, string>();

/**
 * Draw the app picker into `box`: a search field, then Global (form only), apps codeM
 * already shows, apps installed on this Mac, and "+ New custom app" for a typed name.
 */
function drawPicker(box: HTMLElement, withGlobal: boolean, onPick: (app: ChosenApp) => void): void {
  let input = box.querySelector<HTMLInputElement>("input.pick-search");
  let list = box.querySelector<HTMLElement>(".pick-list");
  if (!input || !list) {
    input = document.createElement("input");
    input.type = "search";
    input.className = "pick-search";
    input.autocomplete = "off";
    input.spellcheck = false;
    list = document.createElement("div");
    list.className = "pick-list";
    const field = input;
    field.addEventListener("input", () => {
      pickerQuery.set(box, field.value);
      drawPicker(box, withGlobal, onPick);
    });
    field.addEventListener("keydown", (ev) => {
      // Enter picks the first match instead of submitting the form.
      if (ev.key === "Enter") {
        ev.preventDefault();
        box.querySelector<HTMLButtonElement>(".pick-item:not(.finder)")?.click();
      }
    });
    box.replaceChildren(input, list);
  }
  input.placeholder = t("pick-search");
  const query = (pickerQuery.get(box) ?? "").trim();
  const q = query.toLowerCase();
  const matches = (...texts: (string | undefined)[]) => !q || texts.some((x) => x?.toLowerCase().includes(q));

  const items: Node[] = [];
  const heading = (key: string) => {
    const h = document.createElement("div");
    h.className = "pick-head";
    h.textContent = t(key);
    items.push(h);
  };
  const item = (app: ChosenApp, sub?: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pick-item";
    b.append(...appChip(app, ""));
    if (sub) {
      const s = document.createElement("span");
      s.className = "sub";
      s.textContent = sub;
      b.append(s);
    }
    b.addEventListener("click", () => onPick(app));
    items.push(b);
  };

  if (withGlobal && matches("全局", "global")) item({ choice: { kind: "global" }, name: { zh: t("pick-global"), en: t("pick-global") }, color: "#8E8E93" });

  const d = data;
  const knownBundles = new Set<string>();
  let exact = false;
  if (d) {
    const ids = Object.keys(d.apps).filter((id) => id !== "global" && matches(d.apps[id].name.zh, d.apps[id].name.en, id));
    for (const id of Object.keys(d.apps)) {
      knownBundles.add(d.apps[id].bundleId ?? id);
      if (q && (d.apps[id].name.zh.toLowerCase() === q || d.apps[id].name.en.toLowerCase() === q)) exact = true;
    }
    if (ids.length) {
      heading("pick-existing");
      for (const id of ids) item(knownApp(id)!);
    }
  }

  heading("pick-installed");
  if (!installed) {
    const p = document.createElement("div");
    p.className = "pick-note";
    p.textContent = t("pick-loading");
    items.push(p);
  } else {
    const list2 = installed.filter((a) => !knownBundles.has(a.bundleId) && matches(a.name.zh, a.name.en, a.bundleId));
    for (const a of installed) if (q && (a.name.zh.toLowerCase() === q || a.name.en.toLowerCase() === q)) exact = true;
    for (const a of list2.slice(0, 300)) {
      item({ choice: { kind: "installed", bundleId: a.bundleId, name: a.name }, name: a.name, icon: a.icon }, a.name.zh !== a.name.en ? a.name[lang === "zh" ? "en" : "zh"] : undefined);
    }
    if (!installed.length) {
      const p = document.createElement("div");
      p.className = "pick-note";
      p.textContent = t("pick-none-installed");
      items.push(p);
    }
  }

  if (query && !exact) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pick-item new";
    b.textContent = t("pick-new").replace("{name}", query);
    b.addEventListener("click", () => onPick({ choice: { kind: "custom", name: query }, name: { zh: query, en: query } }));
    // Put "new" first when nothing else matches, so Enter makes it.
    const firstPick = items.findIndex((n) => (n as HTMLElement).classList?.contains("pick-item") && !(n as HTMLElement).classList.contains("finder"));
    if (firstPick < 0) items.unshift(b);
    else items.push(b);
  }

  // The usual Mac way too: a Finder panel, for apps the list doesn't show (first in the list).
  const finder = document.createElement("button");
  finder.type = "button";
  finder.className = "pick-item finder";
  finder.textContent = t("pick-finder");
  finder.addEventListener("click", async () => {
    const picked = await api.chooseAppFile();
    if (!picked) return;
    if ("error" in picked) {
      const err = document.createElement("div");
      err.className = "pick-note form-error";
      err.textContent = t(`err-${picked.error}`);
      return void finder.after(err);
    }
    onPick({ choice: { kind: "installed", bundleId: picked.bundleId, name: picked.name }, name: picked.name, icon: picked.icon });
  });
  // At the top of the list.
  items.unshift(finder);

  const reload = document.createElement("button");
  reload.type = "button";
  reload.className = "pick-reload";
  reload.textContent = t("pick-reload");
  reload.addEventListener("click", () => {
    void loadInstalled(true).then(() => drawPicker(box, withGlobal, onPick));
    drawPicker(box, withGlobal, onPick);
  });
  items.push(reload);
  list.replaceChildren(...items);
}

async function saveEntry(): Promise<void> {
  const e = entry;
  if (!e) return;
  await stopEntryRecording();
  const action = $<HTMLInputElement>("entry-name").value.trim();
  const fail = (reason: string) => {
    e.error = reason;
    drawEntry();
  };
  if (!action) return fail("no-action");
  if (!e.app) return fail("no-app");
  if (!e.key) return fail("no-key");
  const result = await api.saveShortcut({ id: e.editId, action, key: e.key, modifiers: e.modifiers, scope: e.scope, app: e.app.choice });
  if (!result.ok) return fail(result.reason);
  await closeEntry();
  await loadData();
  // Show the app the new shortcut went into.
  const row = data?.rows.find((r) => r.id === result.id);
  if (row) {
    selectedApp = row.app;
    drawData();
  }
}

async function deleteEntry(): Promise<void> {
  const e = entry;
  if (!e?.editId) return;
  if (!e.deleteArmed) {
    e.deleteArmed = true;
    return drawEntry();
  }
  await api.deleteShortcut(e.editId);
  await closeEntry();
  await loadData();
}

// "+" above the app list.
function openAppDialog(): void {
  void loadInstalled().then(() => drawAppDialog());
  pickerQuery.delete($("app-dialog-picker"));
  $("app-dialog-picker").replaceChildren();
  $("app-error").textContent = "";
  drawAppDialog();
  $<HTMLDialogElement>("app-dialog").showModal();
  $("app-dialog-picker").querySelector<HTMLInputElement>("input")?.focus();
}

function drawAppDialog(): void {
  if (!$<HTMLDialogElement>("app-dialog").open && $("app-dialog-picker").childElementCount) return;
  drawPicker($("app-dialog-picker"), false, async (app) => {
    // An app codeM already shows: just go there.
    if (app.choice.kind === "existing") {
      selectedApp = app.choice.id;
      $<HTMLDialogElement>("app-dialog").close();
      return drawData();
    }
    const result = await api.addApp(app.choice);
    if (!result.ok) {
      $("app-error").textContent = t(`err-${result.reason}`);
      return;
    }
    $<HTMLDialogElement>("app-dialog").close();
    await loadData();
    if (result.id) selectedApp = result.id;
    drawData();
  });
}

function setupEntryForm(): void {
  $("new-shortcut").addEventListener("click", () => void openEntry());
  $("add-app").addEventListener("click", () => openAppDialog());
  $("app-cancel").addEventListener("click", () => $<HTMLDialogElement>("app-dialog").close());
  $("entry-cancel").addEventListener("click", () => void closeEntry());
  $("entry-delete").addEventListener("click", () => void deleteEntry());
  $("entry-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    void saveEntry();
  });
  // esc / closing the dialog: also stop recording.
  $("entry-dialog").addEventListener("close", () => void closeEntry());
  $("entry-app").addEventListener("click", () => {
    const picker = $("entry-picker");
    picker.hidden = !picker.hidden;
    if (!picker.hidden) {
      pickerQuery.delete(picker);
      picker.replaceChildren();
      drawPicker(picker, true, setEntryApp);
      picker.querySelector<HTMLInputElement>("input")?.focus();
    }
  });
  $("entry-scope").addEventListener("click", (ev) => {
    const value = (ev.target as HTMLElement).closest("button")?.dataset.value;
    if (!entry || (value !== "app" && value !== "global")) return;
    entry.scope = value;
    entry.scopeTouched = true;
    drawEntry();
  });
  $("entry-key-mode").addEventListener("click", (ev) => {
    const value = (ev.target as HTMLElement).closest("button")?.dataset.value;
    if (!entry || (value !== "record" && value !== "pick")) return;
    entry.keyMode = value;
    void stopEntryRecording();
    drawEntry();
  });
  $("entry-keys").addEventListener("click", () => {
    if (entry?.recording) void stopEntryRecording();
    else void startEntryRecording();
  });
  $("entry-name").addEventListener("input", () => {
    if (entry?.error === "no-action") {
      entry.error = undefined;
      drawEntry();
    }
  });
  api.onCapturedKey(onCapturedKey);
  // Normally the main process catches the keys first (so ⌘W can't close the window).
  // Any key that still reaches the page while recording is handled the same way.
  window.addEventListener("keydown", (ev) => {
    if (!entry?.recording) return;
    ev.preventDefault();
    ev.stopPropagation();
    onCapturedKey({ code: ev.code, meta: ev.metaKey, ctrl: ev.ctrlKey, alt: ev.altKey, shift: ev.shiftKey });
  }, true);
  // From the Map's right-click menu: Data page, form open, keys filled in.
  api.onNewShortcut((prefill) => {
    showTab("data");
    void openEntry({ key: prefill.key, modifiers: prefill.modifiers });
  });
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
  window.addEventListener("blur", () => {
    void stopRecording();
    void stopEntryRecording();
  });
  setupEntryForm();
  showTab(tab);
  draw();
  void refresh();
}

main();
