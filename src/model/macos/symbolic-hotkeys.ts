// macOS system shortcuts (System Settings > Keyboard > Keyboard Shortcuts) are
// stored in the preferences domain "com.apple.symbolichotkeys", key
// "AppleSymbolicHotKeys". Each entry is a numbered system action:
//   "64": { enabled: true, value: { parameters: [32, 49, 1048576], type: "standard" } }
// parameters = [character code, virtual key code, modifier mask]; 65535 means "none".
//
// macOS only writes an entry there once it differs from the factory setting or
// the Settings page has saved it. Actions missing from the file use their
// factory shortcut, listed in DEFAULTS below.
//
// This file only converts data. It never writes anything back: codeM is view-only.
import type { ShortcutRecord, ShortcutSet, Text } from "../types.js";
import type { PlistValue } from "./plist.js";
import { MAC_FLAG, MAC_KEYCODE_TO_CODE, fnIsImplicit } from "./keycodes.js";

const NONE = 65535;

const G = {
  keyboard: { zh: "键盘导航", en: "Keyboard navigation" },
  screenshots: { zh: "截屏", en: "Screenshots" },
  mission: { zh: "调度中心", en: "Mission Control" },
  input: { zh: "输入法", en: "Input Sources" },
  spotlight: { zh: "聚焦", en: "Spotlight" },
  access: { zh: "辅助功能", en: "Accessibility" },
  dock: { zh: "程序坞", en: "Dock" },
  apps: { zh: "App 快捷键", en: "App Shortcuts" },
} satisfies Record<string, Text>;

interface Known {
  action: Text;
  group: Text;
  /** Factory setting: [virtual key code, modifier mask, enabled]. Missing = no factory shortcut. */
  factory?: [number, number, boolean];
}

const { shift, ctrl, opt, cmd, fn } = MAC_FLAG;
const t = (zh: string, en: string): Text => ({ zh, en });

/**
 * Known action ids. Names follow System Settings. The factory shortcuts are the
 * commonly documented macOS defaults; an entry in the user's file always wins.
 */
export const KNOWN: Record<number, Known> = {
  12: { action: t("打开或关闭键盘导航", "Turn keyboard access on or off"), group: G.keyboard, factory: [122, ctrl, true] },
  7: { action: t("将焦点移到菜单栏", "Move focus to the menu bar"), group: G.keyboard, factory: [120, ctrl, true] },
  8: { action: t("将焦点移到程序坞", "Move focus to the Dock"), group: G.keyboard, factory: [99, ctrl, true] },
  9: { action: t("将焦点移到活跃窗口或下一个窗口", "Move focus to active or next window"), group: G.keyboard, factory: [118, ctrl, true] },
  10: { action: t("将焦点移到窗口工具栏", "Move focus to the window toolbar"), group: G.keyboard, factory: [96, ctrl, true] },
  11: { action: t("将焦点移到浮动窗口", "Move focus to the floating window"), group: G.keyboard, factory: [97, ctrl, true] },
  13: { action: t("更改 Tab 键移动焦点的方式", "Change the way Tab moves focus"), group: G.keyboard, factory: [98, ctrl, true] },
  57: { action: t("将焦点移到状态菜单", "Move focus to status menus"), group: G.keyboard, factory: [100, ctrl, true] },
  27: { action: t("将焦点移到下一个窗口", "Move focus to next window"), group: G.keyboard, factory: [50, cmd, true] },

  28: { action: t("将屏幕图片存储为文件", "Save picture of screen as a file"), group: G.screenshots, factory: [20, shift | cmd, true] },
  29: { action: t("将屏幕图片拷贝到剪贴板", "Copy picture of screen to the clipboard"), group: G.screenshots, factory: [20, ctrl | shift | cmd, true] },
  30: { action: t("将所选区域的图片存储为文件", "Save picture of selected area as a file"), group: G.screenshots, factory: [21, shift | cmd, true] },
  31: { action: t("将所选区域的图片拷贝到剪贴板", "Copy picture of selected area to the clipboard"), group: G.screenshots, factory: [21, ctrl | shift | cmd, true] },
  184: { action: t("截屏和录制选项", "Screenshot and recording options"), group: G.screenshots, factory: [23, shift | cmd, true] },

  32: { action: t("调度中心", "Mission Control"), group: G.mission, factory: [126, ctrl, true] },
  33: { action: t("应用程序窗口", "Application windows"), group: G.mission, factory: [125, ctrl, true] },
  36: { action: t("显示桌面", "Show Desktop"), group: G.mission, factory: [103, 0, true] },
  79: { action: t("向左移动一个空间", "Move left a space"), group: G.mission, factory: [123, ctrl, true] },
  81: { action: t("向右移动一个空间", "Move right a space"), group: G.mission, factory: [124, ctrl, true] },
  118: { action: t("切换到桌面 1", "Switch to Desktop 1"), group: G.mission, factory: [18, ctrl, false] },
  119: { action: t("切换到桌面 2", "Switch to Desktop 2"), group: G.mission, factory: [19, ctrl, false] },
  120: { action: t("切换到桌面 3", "Switch to Desktop 3"), group: G.mission, factory: [20, ctrl, false] },
  121: { action: t("切换到桌面 4", "Switch to Desktop 4"), group: G.mission, factory: [21, ctrl, false] },
  163: { action: t("显示通知中心", "Show Notification Center"), group: G.mission },
  175: { action: t("打开或关闭勿扰模式", "Turn Do Not Disturb on or off"), group: G.mission },
  190: { action: t("快速备忘录", "Quick Note"), group: G.mission, factory: [12, fn, true] },

  60: { action: t("选择上一个输入法", "Select the previous input source"), group: G.input, factory: [49, ctrl, true] },
  61: { action: t("选择“输入法”菜单中的下一个输入法", "Select next source in Input menu"), group: G.input, factory: [49, ctrl | opt, true] },

  64: { action: t("显示“聚焦”搜索", "Show Spotlight search"), group: G.spotlight, factory: [49, cmd, true] },
  65: { action: t("显示“访达”搜索窗口", "Show Finder search window"), group: G.spotlight, factory: [49, opt | cmd, true] },

  15: { action: t("打开或关闭缩放", "Turn zoom on or off"), group: G.access, factory: [28, opt | cmd, false] },
  17: { action: t("放大", "Zoom in"), group: G.access, factory: [24, opt | cmd, false] },
  19: { action: t("缩小", "Zoom out"), group: G.access, factory: [27, opt | cmd, false] },
  23: { action: t("打开或关闭图像平滑", "Turn image smoothing on or off"), group: G.access, factory: [42, opt | cmd, false] },
  21: { action: t("反转颜色", "Invert colors"), group: G.access, factory: [28, ctrl | opt | cmd, false] },
  25: { action: t("增强对比度", "Increase contrast"), group: G.access, factory: [47, ctrl | opt | cmd, false] },
  26: { action: t("降低对比度", "Decrease contrast"), group: G.access, factory: [43, ctrl | opt | cmd, false] },
  59: { action: t("打开或关闭旁白", "Turn VoiceOver on or off"), group: G.access, factory: [96, cmd, true] },
  162: { action: t("显示辅助功能控制", "Show Accessibility controls"), group: G.access, factory: [96, opt | cmd, true] },

  52: { action: t("打开或关闭程序坞自动隐藏", "Turn Dock hiding on or off"), group: G.dock, factory: [2, opt | cmd, true] },
  160: { action: t("显示启动台", "Show Launchpad"), group: G.dock },

  98: { action: t("显示“帮助”菜单", "Show Help menu"), group: G.apps, factory: [44, shift | cmd, true] },
};

const isObj = (v: PlistValue | undefined): v is { [key: string]: PlistValue } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

function toRecord(id: number, keycode: number, mask: number, enabled: boolean): ShortcutRecord | string {
  const code = MAC_KEYCODE_TO_CODE[keycode];
  if (!code) return `#${id}: unknown virtual key code ${keycode}`;
  const known = KNOWN[id];
  const record: ShortcutRecord = {
    app: "system",
    key: code,
    modifiers: [],
    action: known?.action ?? t(`系统快捷键 #${id}`, `System shortcut #${id}`),
    group: known?.group ?? t("其他", "Other"),
    scope: "global",
  };
  if (mask & ctrl) record.modifiers.push("ctrl");
  if (mask & opt) record.modifiers.push("opt");
  if (mask & shift) record.modifiers.push("shift");
  if (mask & cmd) record.modifiers.push("cmd");
  if (mask & fn && !fnIsImplicit(code)) record.fn = true;
  if (!enabled) record.enabled = false;
  return record;
}

export interface SymbolicResult {
  shortcuts: ShortcutRecord[];
  warnings: string[];
}

/**
 * Turn the parsed "com.apple.symbolichotkeys" domain into shortcut records.
 * Pass `null` when the domain could not be read; the factory defaults are used.
 */
export function symbolicHotkeysToShortcuts(domain: PlistValue | null): SymbolicResult {
  const warnings: string[] = [];
  const table = isObj(domain ?? undefined) && isObj((domain as { [k: string]: PlistValue }).AppleSymbolicHotKeys)
    ? ((domain as { [k: string]: PlistValue }).AppleSymbolicHotKeys as { [key: string]: PlistValue })
    : {};

  const seen = new Set<number>();
  const shortcuts: ShortcutRecord[] = [];
  const push = (r: ShortcutRecord | string) => (typeof r === "string" ? warnings.push(r) : shortcuts.push(r));

  for (const [idText, entry] of Object.entries(table)) {
    const id = Number(idText);
    if (!Number.isInteger(id) || !isObj(entry)) continue;
    seen.add(id);
    const enabled = entry.enabled === true || entry.enabled === 1;
    const value = entry.value;
    const params = isObj(value) && Array.isArray(value.parameters) ? value.parameters : undefined;
    // An entry without a key combination means "no shortcut set" for this action.
    if (!params || params.length < 3) continue;
    const [, keycode, mask] = params;
    if (typeof keycode !== "number" || typeof mask !== "number" || keycode === NONE) continue;
    push(toRecord(id, keycode, mask, enabled));
  }

  for (const [idText, known] of Object.entries(KNOWN)) {
    const id = Number(idText);
    if (seen.has(id) || !known.factory) continue;
    const [keycode, mask, enabled] = known.factory;
    push(toRecord(id, keycode, mask, enabled));
  }

  return { shortcuts, warnings };
}

export const SYSTEM_APP: ShortcutSet["apps"] = {
  system: { name: { zh: "系统", en: "System" }, color: "#4C8DF6" },
};
