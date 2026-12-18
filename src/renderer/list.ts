// Drawing code for the List window (⌘⇧⌥M): one search box over every shortcut.
// It only shows a ListData object it is given. Searching runs in the main
// process (model/list.ts), because this page can only load type information.
import type { ListData, ListRow, SearchResult } from "../model/list.js";
import type { Modifier, Text } from "../model/types.js";

/** Functions the preload script gives this page (see preload.ts). */
interface ListApi {
  getListData: () => Promise<ListData>;
  searchList: (query: string) => Promise<SearchResult>;
  onRefresh: (callback: () => void) => void;
  openSettings: () => Promise<void>;
}
const api = (window as unknown as { codem: ListApi }).codem;

type Lang = keyof Text;
const SYMBOL: Record<Modifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };
/** Shown at most at once; more than this is too many to scroll through anyway. */
const MAX_ROWS = 500;

// The language choice is shared with the Map window (same storage).
let lang: Lang = localStorage.getItem("codem.lang") === "en" ? "en" : "zh";
let data: ListData = { rows: [], apps: {}, sources: [] };
let shown: ListRow[] = [];
let selected = 0;
let onlyConflicts = false;
/** Empty = every app; otherwise only this app plus global shortcuts (same rule as the Map). */
let appFilter = "";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const t = (zh: string, en: string) => (lang === "zh" ? zh : en);

/** Text with every searched word marked. Built from DOM nodes, never as HTML. */
function highlighted(text: string, words: string[]): Node[] {
  const lower = text.toLowerCase();
  const marks: [number, number][] = [];
  for (const w of words) {
    for (let i = lower.indexOf(w); i >= 0 && w; i = lower.indexOf(w, i + w.length)) marks.push([i, i + w.length]);
  }
  if (!marks.length) return [document.createTextNode(text)];
  marks.sort((a, b) => a[0] - b[0]);
  const nodes: Node[] = [];
  let pos = 0;
  for (const [start, end] of marks) {
    if (end <= pos) continue;
    const from = Math.max(start, pos);
    if (from > pos) nodes.push(document.createTextNode(text.slice(pos, from)));
    const mark = document.createElement("mark");
    mark.textContent = text.slice(from, end);
    nodes.push(mark);
    pos = end;
  }
  if (pos < text.length) nodes.push(document.createTextNode(text.slice(pos)));
  return nodes;
}

function rowElement(row: ListRow, index: number, words: string[]): HTMLElement {
  const el = document.createElement("div");
  el.className = "row" + (index === selected ? " selected" : "");
  el.setAttribute("role", "option");
  el.addEventListener("mousemove", () => {
    if (selected !== index) select(index, false);
  });

  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.setProperty("--app-color", row.color);

  const text = document.createElement("div");
  text.className = "text";
  const action = document.createElement("div");
  action.className = "action";
  action.append(...highlighted(row.action[lang], words));
  const meta = document.createElement("div");
  meta.className = "meta";
  const other = lang === "zh" ? row.action.en : row.action.zh;
  const metaText = [row.appName[lang], row.group?.[lang], other !== row.action[lang] ? other : ""].filter(Boolean).join(" · ");
  meta.append(...highlighted(metaText, words));
  text.append(action, meta);

  const parts: HTMLElement[] = [dot, text];
  if (row.scope === "global") {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = t("全局", "Global");
    tag.title = t("在任何 App 里都有效", "Works in every app");
    parts.push(tag);
  }
  if (row.conflict) {
    const warn = document.createElement("span");
    warn.className = "warn";
    warn.textContent = "⚠";
    warn.title = t("快捷键冲突，同样的按键还用于：\n", "Shortcut conflict. The same keys are also used for:\n") + row.conflictsWith.map((c) => c[lang]).join("\n");
    parts.push(warn);
  }
  const keys = document.createElement("span");
  keys.className = "keys";
  const caps = [...(row.fn ? ["fn"] : []), ...row.modifiers.map((m) => SYMBOL[m]), row.keyLabel];
  keys.append(
    ...caps.map((c) => {
      const k = document.createElement("kbd");
      k.textContent = c;
      return k;
    }),
  );
  parts.push(keys);
  el.append(...parts);
  return el;
}

function filteredRows(): ListRow[] {
  return data.rows.filter(
    (r) => (!onlyConflicts || r.conflict) && (!appFilter || r.app === appFilter || r.scope === "global"),
  );
}

/** Latest search answer from the main process: row order and words to highlight. */
let result: SearchResult = { indices: [], words: [] };
let searchVersion = 0;

async function search(): Promise<void> {
  const version = ++searchVersion;
  const next = await api.searchList($<HTMLInputElement>("search").value);
  if (version !== searchVersion) return; // a newer keystroke already answered
  result = next;
  render();
}

function render(): void {
  const allowed = new Set(filteredRows());
  shown = result.indices.map((i) => data.rows[i]).filter((r) => r && allowed.has(r));
  if (selected >= shown.length) selected = Math.max(0, shown.length - 1);
  const words = result.words;
  const list = $("list");
  const visible = shown.slice(0, MAX_ROWS);
  if (visible.length) {
    list.replaceChildren(...visible.map((r, i) => rowElement(r, i, words)));
  } else {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = t("没有找到匹配的快捷键", "No matching shortcuts");
    list.replaceChildren(empty);
  }
  const more = shown.length > MAX_ROWS ? t(`（只显示前 ${MAX_ROWS} 个）`, ` (showing first ${MAX_ROWS})`) : "";
  $("count").textContent = t(`${shown.length} / ${data.rows.length} 个快捷键`, `${shown.length} of ${data.rows.length} shortcuts`) + more;
  drawChrome();
}

/** Everything around the list: placeholder, buttons, hint and sources line. */
function drawChrome(): void {
  $<HTMLInputElement>("search").placeholder = t("搜索快捷键：App、功能、按键…  例如 复制、⌘⇧4、Safari", "Search shortcuts: app, action, keys…  e.g. copy, ⌘⇧4, Safari");
  const conflicts = data.rows.filter((r) => r.conflict).length;
  const btn = $("conflicts");
  btn.textContent = t(`⚠ 只看冲突（${conflicts}）`, `⚠ Conflicts only (${conflicts})`);
  btn.setAttribute("aria-pressed", String(onlyConflicts));
  $("lang").textContent = lang === "zh" ? "EN" : "中";
  $("settings").title = t("设置（⌘,）", "Settings (⌘,)");
  $("hint").textContent = t("↑ ↓ 选择 · esc 清空搜索 / 关闭 · 点窗口外面也会关闭 · 只能查看，不会修改快捷键", "↑ ↓ to move · esc clears search / closes · clicking outside closes · view only");
  drawSources();
}

function drawSources(): void {
  const box = $("sources");
  const parts: HTMLElement[] = data.sources.map((src) => {
    const span = document.createElement("span");
    span.textContent = `${src.name[lang]}: ${src.count}`;
    if (src.error) {
      span.className = "error";
      span.textContent += " ⚠";
      span.title = src.error;
    }
    return span;
  });
  box.replaceChildren(...parts.flatMap((el, i) => (i ? [document.createTextNode(" · "), el] : [el])));
}

function drawAppFilter(): void {
  const select = $<HTMLSelectElement>("app-filter");
  if (appFilter && !data.apps[appFilter]) appFilter = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = t("全部 App", "All apps");
  const options = [all];
  for (const [id, app] of Object.entries(data.apps)) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = app.name[lang];
    options.push(option);
  }
  select.replaceChildren(...options);
  select.value = appFilter;
}

function select(index: number, scroll = true): void {
  const rows = $("list").querySelectorAll<HTMLElement>(".row");
  rows[selected]?.classList.remove("selected");
  selected = index;
  rows[selected]?.classList.add("selected");
  if (scroll) rows[selected]?.scrollIntoView({ block: "nearest" });
}

function onKey(e: KeyboardEvent): void {
  const box = $<HTMLInputElement>("search");
  const last = Math.min(shown.length, MAX_ROWS) - 1;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (last >= 0) select(Math.min(selected + 1, last));
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (last >= 0) select(Math.max(selected - 1, 0));
  } else if (e.key === "Escape") {
    e.preventDefault();
    if (box.value) {
      box.value = "";
      selected = 0;
      void search();
    } else {
      window.close();
    }
  } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && document.activeElement !== box) {
    // Typing anywhere goes into the search box.
    box.focus();
  }
}

async function reload(): Promise<void> {
  data = await api.getListData();
  drawAppFilter();
  await search();
  // Reopened with old text in the box: select it, so typing starts a new search.
  $<HTMLInputElement>("search").select();
}

function main(): void {
  $("search").addEventListener("input", () => {
    selected = 0;
    $("list").scrollTop = 0;
    void search();
  });
  window.addEventListener("keydown", onKey);
  $("conflicts").addEventListener("click", () => {
    onlyConflicts = !onlyConflicts;
    selected = 0;
    render();
  });
  $("app-filter").addEventListener("change", (e) => {
    appFilter = (e.target as HTMLSelectElement).value;
    selected = 0;
    render();
  });
  $("lang").addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    localStorage.setItem("codem.lang", lang);
    drawAppFilter();
    render();
  });
  $("settings").addEventListener("click", () => void api.openSettings());
  api.onRefresh(() => void reload());
  drawChrome();
  void reload();
}

main();
