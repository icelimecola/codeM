// Drawing code for the Map window. It only draws a MapData object it is given;
// it does not know where the data comes from.
import type { MapData, Modifier, Overlay, Text } from "../model/types.js";

interface ModifierState {
  active: boolean;
  modifiers: Modifier[];
}

declare global {
  interface Window {
    codem: {
      getMapData: (appFilter?: string) => Promise<MapData>;
      onRefresh: (callback: () => void) => void;
      getModifierState: () => Promise<ModifierState>;
      onModifiers: (callback: (state: ModifierState) => void) => void;
      openSettings: () => Promise<void>;
    };
  }
}

const ORDER: Modifier[] = ["ctrl", "opt", "shift", "cmd"];
const SYMBOL: Record<Modifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };
const UNIT = 58; // pixels per key unit
const GAP = 4; // pixels between keys

type Lang = keyof Text;
// The language choice is shared with the List window (same storage).
let lang: Lang = localStorage.getItem("codem.lang") === "en" ? "en" : "zh";
let data: MapData;
/** Empty = show every app; otherwise show this app plus global shortcuts. */
let appFilter = "";
/** True when modifier keys are watched globally (not only while this window has focus). */
let globalModifierMonitoring = false;
/** Modifiers physically held right now. */
const held = new Set<Modifier>();
/** Modifiers turned on by clicking (stay on until clicked again). */
const locked = new Set<Modifier>();
const keyEls = new Map<HTMLElement, { code: string; modifier?: Modifier }>();

function active(): Modifier[] {
  return ORDER.filter((m) => held.has(m) || locked.has(m));
}

function draw(): void {
  const board = document.getElementById("keyboard")!;
  const { layout } = data;
  board.style.width = `${layout.width * UNIT}px`;
  board.style.height = `${layout.height * UNIT}px`;
  for (const key of layout.keys) {
    const el = document.createElement("div");
    el.className = "key" + (key.modifier ? " modifier" : "") + (key.code ? "" : " inert") + (key.h < 0.7 ? " short" : "");
    el.style.left = `${key.x * UNIT}px`;
    el.style.top = `${key.y * UNIT}px`;
    el.style.width = `${key.w * UNIT - GAP}px`;
    el.style.height = `${key.h * UNIT - GAP}px`;
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = key.modifier ? `${SYMBOL[key.modifier]} ${key.label}` : key.label;
    const shortcut = document.createElement("span");
    shortcut.className = "shortcut";
    el.append(label, shortcut);
    if (key.modifier) {
      const mod = key.modifier;
      el.addEventListener("click", () => {
        if (locked.has(mod)) locked.delete(mod);
        else locked.add(mod);
        update();
      });
    }
    board.append(el);
    keyEls.set(el, { code: key.code, modifier: key.modifier });
  }
}

function update(): void {
  const mods = active();
  const combo = mods.join("+");
  const overlays: Record<string, Overlay> = mods.length ? (data.overlays[combo] ?? {}) : {};
  for (const [el, key] of keyEls) {
    const overlay = key.code ? overlays[key.code] : undefined;
    const entry = overlay?.entries[0];
    const shortcut = el.querySelector<HTMLElement>(".shortcut")!;
    el.classList.toggle("assigned", !!entry);
    el.classList.toggle("conflict", !!overlay?.conflict);
    el.classList.toggle("down", !!key.modifier && mods.includes(key.modifier));
    el.style.setProperty("--app-color", entry ? entry.color : "transparent");
    shortcut.textContent = entry ? entry.action[lang] + (overlay?.conflict ? " ⚠" : "") : "";
    if (overlay) {
      const lines = overlay.entries.map((e) => {
        const appName = data.apps[e.app]?.name[lang] ?? e.app;
        return `${appName}: ${e.action.zh} / ${e.action.en}`;
      });
      if (overlay.conflict) lines.push(lang === "zh" ? "⚠ 快捷键冲突" : "⚠ Shortcut conflict");
      el.title = lines.join("\n");
    } else {
      el.title = "";
    }
  }
  const status = document.getElementById("status")!;
  if (mods.length) {
    const count = Object.keys(overlays).length;
    status.textContent = mods.map((m) => SYMBOL[m]).join("") + "  " + (lang === "zh" ? `${count} 个快捷键` : `${count} shortcuts`);
  } else {
    status.textContent = lang === "zh" ? "按住 ⌘ ⌥ ⇧ ⌃（或点击键盘上的修饰键）查看快捷键" : "Hold ⌘ ⌥ ⇧ ⌃ (or click a modifier key) to see shortcuts";
  }
  drawLegend();
}

function drawLegend(): void {
  const legend = document.getElementById("legend")!;
  const used = new Set<string>();
  for (const perKey of Object.values(data.overlays)) {
    for (const overlay of Object.values(perKey)) {
      for (const entry of overlay.entries) used.add(entry.app);
    }
  }
  legend.replaceChildren(
    ...Object.entries(data.apps)
      .filter(([id]) => used.has(id))
      .map(([, a]) => {
        const item = document.createElement("span");
        item.className = "legend-item";
        item.style.setProperty("--app-color", a.color);
        item.textContent = a.name[lang];
        return item;
      }),
  );
  drawSources();
  document.getElementById("layout-name")!.textContent = data.layout.name[lang];
  document.getElementById("lang")!.textContent = lang === "zh" ? "EN" : "中";
  document.getElementById("settings")!.title = lang === "zh" ? "设置（⌘,）" : "Settings (⌘,)";
}

/** One line under the legend: where the shortcuts came from, and any problems. */
function drawSources(): void {
  const box = document.getElementById("sources")!;
  const parts: HTMLElement[] = data.sources.map((src) => {
    const span = document.createElement("span");
    const warn = src.warnings?.length ? (lang === "zh" ? `，跳过 ${src.warnings.length} 条` : `, ${src.warnings.length} skipped`) : "";
    span.textContent = `${src.name[lang]}: ${src.count}${warn}`;
    if (src.error) {
      span.className = "error";
      span.textContent += " ⚠";
      span.title = src.error;
    }
    if (src.warnings?.length) span.title = [src.error, ...src.warnings].filter(Boolean).join("\n");
    return span;
  });
  if (data.hidden) {
    const span = document.createElement("span");
    span.textContent = lang === "zh" ? `另有 ${data.hidden} 个不在这张键盘上（需要 fn、没有修饰键或按键不在图上）` : `${data.hidden} more not drawable here (fn, no modifier, or key not on this keyboard)`;
    parts.push(span);
  }
  box.replaceChildren(...parts.flatMap((el, i) => (i ? [document.createTextNode(" · "), el] : [el])));
}

function drawAppFilter(): void {
  const select = document.getElementById("app-filter") as HTMLSelectElement;
  if (appFilter && !data.apps[appFilter]) appFilter = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = lang === "zh" ? "全部 App" : "All apps";
  const options: HTMLOptionElement[] = [all];
  for (const [id, app] of Object.entries(data.apps)) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = app.name[lang];
    options.push(option);
  }
  select.replaceChildren(...options);
  select.value = appFilter;
}

let loadVersion = 0;

async function reload(): Promise<void> {
  const version = ++loadVersion;
  const next = await window.codem.getMapData(appFilter || undefined);
  if (version !== loadVersion) return;
  data = next;
  drawAppFilter();
  update();
}

function readModifiers(e: KeyboardEvent): void {
  // While the global watcher runs it is the only source of truth. Mixing in this
  // window's own key events left ⌘ stuck on after switching windows, because the
  // two sources could disagree and nothing reconciled them.
  if (globalModifierMonitoring) return;
  held.clear();
  if (e.ctrlKey) held.add("ctrl");
  if (e.altKey) held.add("opt");
  if (e.shiftKey) held.add("shift");
  if (e.metaKey) held.add("cmd");
  update();
}

function applyModifierState(state: ModifierState): void {
  globalModifierMonitoring = state.active;
  held.clear();
  for (const m of state.modifiers) held.add(m);
  update();
}

async function main(): Promise<void> {
  data = await window.codem.getMapData();
  draw();
  drawAppFilter();
  window.addEventListener("keydown", readModifiers);
  // esc closes the Map, like the List.
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") window.close();
  });
  window.addEventListener("keyup", readModifiers);
  // If the window loses focus while a key is held, we never see the key-up.
  // With the global monitor running, key-up is still delivered while unfocused.
  window.addEventListener("blur", () => {
    if (!globalModifierMonitoring) held.clear();
    update();
  });
  document.getElementById("lang")!.addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    localStorage.setItem("codem.lang", lang);
    drawAppFilter();
    update();
  });
  document.getElementById("settings")!.addEventListener("click", () => void window.codem.openSettings());
  document.getElementById("app-filter")!.addEventListener("change", (e) => {
    appFilter = (e.target as HTMLSelectElement).value;
    void reload();
  });
  window.codem.onRefresh(() => void reload());
  // Global modifier state: register for changes first, then ask for the current value.
  window.codem.onModifiers(applyModifierState);
  void window.codem.getModifierState().then(applyModifierState);
  update();
}

main();
