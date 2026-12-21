// Collects shortcuts from every source for the Map window (main process only).
// Everything here only READS other apps' settings. codeM never changes them.
// The one file codeM writes is its own list of shortcuts the user entered by hand.
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { CUSTOM_FILE, CUSTOM_SOURCE, customToSet, emptyCustom, parseCustom, serializeCustom, type CustomData } from "./model/custom.js";
import { parseImport } from "./model/import-format.js";
import { parsePlist, type PlistValue } from "./model/macos/plist.js";
import { SYSTEM_APP, symbolicHotkeysToShortcuts } from "./model/macos/symbolic-hotkeys.js";
import { mergeSets } from "./model/shortcuts.js";
import type { ShortcutSet, SourceInfo, SourceRef } from "./model/types.js";

/** Mark every shortcut of a set with where it came from. */
function tag(set: ShortcutSet, source: SourceRef): ShortcutSet {
  return { ...set, shortcuts: set.shortcuts.map((s) => ({ ...s, source })) };
}

const run = promisify(execFile);

/** Read the user's system shortcut settings with Apple's own `defaults` tool (read-only "export"). */
async function readSymbolicHotkeys(): Promise<PlistValue> {
  if (process.platform !== "darwin") throw new Error("not macOS");
  const { stdout } = await run("/usr/bin/defaults", ["export", "com.apple.symbolichotkeys", "-"], { maxBuffer: 8 * 1024 * 1024 });
  return parsePlist(stdout);
}

async function systemSource(): Promise<{ set: ShortcutSet; info: SourceInfo }> {
  let domain: PlistValue | null = null;
  let error: string | undefined;
  try {
    domain = await readSymbolicHotkeys();
  } catch (e) {
    error = `${(e as Error).message.split("\n")[0]} — showing macOS factory defaults instead`;
  }
  const { shortcuts, warnings } = symbolicHotkeysToShortcuts(domain);
  const count = shortcuts.filter((s) => s.enabled !== false).length;
  const name = { zh: "macOS 系统设置", en: "macOS System Settings" };
  return {
    set: tag({ apps: SYSTEM_APP, shortcuts }, { kind: "system", name }),
    info: { name, count, error, warnings },
  };
}

function fileSource(path: string, ref: SourceRef, usedColors: Set<string>): { set?: ShortcutSet; info: SourceInfo } {
  const { name } = ref;
  try {
    const { set, warnings } = parseImport(JSON.parse(readFileSync(path, "utf8")), usedColors);
    return { set: tag(set, ref), info: { name, count: set.shortcuts.length, warnings } };
  } catch (e) {
    return { info: { name, count: 0, error: (e as Error).message } };
  }
}

/** Folder where the user can drop files in the codeM import format. */
export function importsFolder(userData: string): string {
  return join(userData, "imports");
}

// ---- Shortcuts the user entered in codeM -----------------------------------

export function customFile(userData: string): string {
  return join(userData, CUSTOM_FILE);
}

/** The user's own shortcuts. A missing file is simply empty; a broken one is reported. */
export function readCustom(userData: string): { data: CustomData; error?: string } {
  let text: string;
  try {
    text = readFileSync(customFile(userData), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { data: emptyCustom() };
    return { data: emptyCustom(), error: (e as Error).message };
  }
  try {
    return { data: parseCustom(JSON.parse(text)) };
  } catch (e) {
    return { data: emptyCustom(), error: (e as Error).message };
  }
}

/** Save the user's own shortcuts. Writes a temporary file first, so a crash can't leave half a file. */
export function writeCustom(userData: string, data: CustomData): void {
  mkdirSync(userData, { recursive: true });
  const file = customFile(userData);
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(serializeCustom(data), null, 2) + "\n");
  renameSync(tmp, file);
}

function customSource(userData: string, usedColors: Set<string>): { set?: ShortcutSet; info: SourceInfo } {
  const { data, error } = readCustom(userData);
  const set = customToSet(data);
  for (const a of Object.values(set.apps)) usedColors.add(a.color);
  // A broken file is not hidden behind an empty list: keep it, and say so.
  return { set, info: { name: CUSTOM_SOURCE.name, count: set.shortcuts.length, ...(error ? { error: `${customFile(userData)}: ${error}` } : {}) } };
}

export async function loadAllShortcuts(appPath: string, userData: string): Promise<{ set: ShortcutSet; sources: SourceInfo[] }> {
  const sys = await systemSource();
  const usedColors = new Set(Object.values(SYSTEM_APP).map((a) => a.color));
  const parts: { set?: ShortcutSet; info: SourceInfo }[] = [
    sys,
    fileSource(join(appPath, "data", "macos-standard.json"), { kind: "builtin", name: { zh: "macOS 通用快捷键", en: "macOS standard shortcuts" } }, usedColors),
    customSource(userData, usedColors),
  ];

  const folder = importsFolder(userData);
  try {
    mkdirSync(folder, { recursive: true });
    for (const f of readdirSync(folder).filter((f) => f.toLowerCase().endsWith(".json")).sort()) {
      parts.push(fileSource(join(folder, f), { kind: "import", file: basename(f), name: { zh: `导入：${basename(f)}`, en: `Imported: ${basename(f)}` } }, usedColors));
    }
  } catch (e) {
    parts.push({ info: { name: { zh: "导入文件夹", en: "Imports folder" }, count: 0, error: (e as Error).message } });
  }

  for (const p of parts) for (const w of p.info.warnings ?? []) console.warn(`[codeM] ${p.info.name.en}: ${w}`);
  for (const p of parts) if (p.info.error) console.warn(`[codeM] ${p.info.name.en}: ${p.info.error}`);

  return {
    set: mergeSets(parts.flatMap((p) => (p.set ? [p.set] : []))),
    sources: parts.map((p) => p.info),
  };
}

/**
 * The keyboard layout macOS is typing with right now, e.g. "com.apple.keylayout.ABC".
 * Read-only, with Apple's `defaults` tool. Undefined if unknown (or not macOS).
 */
export async function detectInputSource(): Promise<string | undefined> {
  if (process.platform !== "darwin") return undefined;
  try {
    const { stdout } = await run("/usr/bin/defaults", ["read", "com.apple.HIToolbox", "AppleCurrentKeyboardLayoutInputSourceID"]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}
