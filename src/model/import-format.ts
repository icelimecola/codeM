// The generic codeM import format ("codem-shortcuts", version 1).
// Any tool's export can be converted into this shape; codeM has no per-app readers.
// The formal description is schema/codem-shortcuts.schema.json; this file checks
// the same rules in code and turns a file into a ShortcutSet.
import { KNOWN_CODES } from "./macos/keycodes.js";
import type { AppInfo, Modifier, ShortcutRecord, ShortcutScope, ShortcutSet, Text } from "./types.js";

export const FORMAT_ID = "codem-shortcuts";
export const FORMAT_VERSION = 1;

/** A label in one language for both, or separate Chinese and English. */
export type ImportText = string | { zh?: string; en?: string };
export type ImportModifier = Modifier | "fn";

export interface ImportApp {
  name: ImportText;
  /** "#RRGGBB". Picked automatically when missing. */
  color?: string;
  bundleId?: string;
}

export interface ImportShortcut {
  app: string;
  /** Physical key id, W3C KeyboardEvent.code, e.g. "KeyK", "Digit3", "Space". */
  key: string;
  modifiers: ImportModifier[];
  action: ImportText;
  group?: ImportText;
  /** Defaults to the file's scope, which defaults to "app". */
  scope?: ShortcutScope;
  enabled?: boolean;
  note?: string;
}

export interface ImportFile {
  $schema?: string;
  format: typeof FORMAT_ID;
  version: typeof FORMAT_VERSION;
  source?: { name?: string; url?: string; exportedAt?: string };
  /** Default scope for all shortcuts in the file. "app" when missing. */
  scope?: ShortcutScope;
  apps?: Record<string, ImportApp>;
  shortcuts: ImportShortcut[];
}

const MODIFIERS: ReadonlySet<string> = new Set(["cmd", "shift", "opt", "ctrl", "fn"]);
const COLOR = /^#[0-9a-fA-F]{6}$/;
/** Colors handed out to apps that do not bring their own. */
export const PALETTE = ["#F29D38", "#3FB37F", "#B36AE2", "#E5596B", "#2BB3C0", "#C9A227", "#7A8CF0", "#8C6D4F"];

export interface ParseResult {
  set: ShortcutSet;
  /** One line per skipped record or ignored field. */
  warnings: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function toText(v: unknown): Text | undefined {
  if (typeof v === "string" && v.trim()) return { zh: v, en: v };
  if (isObj(v)) {
    const zh = typeof v.zh === "string" && v.zh.trim() ? v.zh : undefined;
    const en = typeof v.en === "string" && v.en.trim() ? v.en : undefined;
    if (zh || en) return { zh: zh ?? en!, en: en ?? zh! };
  }
  return undefined;
}

/**
 * Check a parsed JSON value against the import format and convert it.
 * Throws if the file as a whole is not in this format. Single bad records are
 * skipped and reported in `warnings`, so one typo does not hide a whole file.
 */
export function parseImport(json: unknown, usedColors: Set<string> = new Set()): ParseResult {
  if (!isObj(json)) throw new Error("not a JSON object");
  if (json.format !== FORMAT_ID) throw new Error(`"format" must be "${FORMAT_ID}"`);
  if (json.version !== FORMAT_VERSION) throw new Error(`unsupported "version" ${JSON.stringify(json.version)} (codeM reads version ${FORMAT_VERSION})`);
  if (!Array.isArray(json.shortcuts)) throw new Error(`"shortcuts" must be a list`);
  if (json.apps !== undefined && !isObj(json.apps)) throw new Error(`"apps" must be an object`);
  const isScope = (v: unknown): v is ShortcutScope => v === "app" || v === "global";
  if (json.scope !== undefined && !isScope(json.scope)) throw new Error(`"scope" must be "app" or "global"`);
  const fileScope: ShortcutScope = json.scope ?? "app";

  const warnings: string[] = [];
  const apps: Record<string, AppInfo> = {};
  let paletteIndex = 0;
  const nextColor = () => {
    for (let n = 0; n < PALETTE.length; n++) {
      const c = PALETTE[(paletteIndex + n) % PALETTE.length];
      if (!usedColors.has(c)) {
        paletteIndex += n + 1;
        return c;
      }
    }
    return PALETTE[paletteIndex++ % PALETTE.length];
  };
  const addApp = (id: string, info?: Record<string, unknown>) => {
    let color = typeof info?.color === "string" && COLOR.test(info.color) ? info.color.toUpperCase() : undefined;
    if (info?.color !== undefined && !color) warnings.push(`apps.${id}.color: not "#RRGGBB", picked one`);
    color ??= nextColor();
    usedColors.add(color);
    apps[id] = { name: toText(info?.name) ?? { zh: id, en: id }, color };
    if (typeof info?.bundleId === "string" && info.bundleId) apps[id].bundleId = info.bundleId;
  };
  for (const [id, info] of Object.entries((json.apps as Record<string, unknown>) ?? {})) {
    if (!isObj(info)) {
      warnings.push(`apps.${id}: not an object, skipped`);
      continue;
    }
    addApp(id, info);
  }

  const shortcuts: ShortcutRecord[] = [];
  json.shortcuts.forEach((raw: unknown, i: number) => {
    const where = `shortcuts[${i}]`;
    if (!isObj(raw)) return warnings.push(`${where}: not an object, skipped`);
    const { app, key, modifiers, action } = raw;
    if (typeof app !== "string" || !app) return warnings.push(`${where}: missing "app", skipped`);
    if (typeof key !== "string" || !KNOWN_CODES.has(key)) return warnings.push(`${where}: unknown "key" ${JSON.stringify(key)}, skipped (use KeyboardEvent.code names like "KeyK")`);
    if (!Array.isArray(modifiers) || modifiers.some((m) => typeof m !== "string" || !MODIFIERS.has(m)))
      return warnings.push(`${where}: "modifiers" must be a list of cmd/shift/opt/ctrl/fn, skipped`);
    const text = toText(action);
    if (!text) return warnings.push(`${where}: missing "action", skipped`);
    if (raw.scope !== undefined && !isScope(raw.scope))
      return warnings.push(`${where}: "scope" must be "app" or "global", skipped`);
    if (!apps[app]) addApp(app);
    const record: ShortcutRecord = {
      app,
      key,
      modifiers: [...new Set(modifiers.filter((m): m is Modifier => m !== "fn"))],
      action: text,
      scope: raw.scope ?? fileScope,
    };
    if (modifiers.includes("fn")) record.fn = true;
    const group = toText(raw.group);
    if (group) record.group = group;
    if (raw.enabled === false) record.enabled = false;
    shortcuts.push(record);
  });

  return { set: { apps, shortcuts }, warnings };
}
