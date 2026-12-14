// Drawing code for the Map window. It only draws a MapData object it is given;
// it does not know where the data comes from.
import type { MapData, Modifier, Overlay, Text } from "../model/types.js";

declare global {
  interface Window {
    codem: { getMapData: () => Promise<MapData> };
  }
}

const ORDER: Modifier[] = ["ctrl", "opt", "shift", "cmd"];
const SYMBOL: Record<Modifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };
const UNIT = 58; // pixels per key unit
const GAP = 4; // pixels between keys

type Lang = keyof Text;
let lang: Lang = "zh";
let data: MapData;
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
    const o = key.code ? overlays[key.code] : undefined;
    const shortcut = el.querySelector<HTMLElement>(".shortcut")!;
    el.classList.toggle("assigned", !!o);
    el.classList.toggle("conflict", !!o?.conflict);
    el.classList.toggle("down", !!key.modifier && mods.includes(key.modifier));
    el.style.setProperty("--app-color", o ? o.color : "transparent");
    shortcut.textContent = o ? o.action[lang] + (o.conflict ? " ⚠" : "") : "";
    el.title = o ? `${data.apps[o.app]?.name[lang] ?? o.app}: ${o.action.zh} / ${o.action.en}${o.conflict ? (lang === "zh" ? "（冲突）" : " (conflict)") : ""}` : "";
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
  legend.replaceChildren(
    ...Object.values(data.apps).map((a) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.style.setProperty("--app-color", a.color);
      item.textContent = a.name[lang];
      return item;
    }),
  );
  document.getElementById("layout-name")!.textContent = data.layout.name[lang];
  document.getElementById("lang")!.textContent = lang === "zh" ? "EN" : "中";
}

function readModifiers(e: KeyboardEvent): void {
  held.clear();
  if (e.ctrlKey) held.add("ctrl");
  if (e.altKey) held.add("opt");
  if (e.shiftKey) held.add("shift");
  if (e.metaKey) held.add("cmd");
  update();
}

async function main(): Promise<void> {
  data = await window.codem.getMapData();
  draw();
  window.addEventListener("keydown", readModifiers);
  window.addEventListener("keyup", readModifiers);
  // If the window loses focus while a key is held, we never see the key-up.
  window.addEventListener("blur", () => {
    held.clear();
    update();
  });
  document.getElementById("lang")!.addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    update();
  });
  update();
}

main();
