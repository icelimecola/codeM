// The apps installed on this Mac, for the app picker in Settings ▸ Data.
// Read-only: looks into the usual Applications folders and reads each app's
// Info.plist (its name and bundle id). Main process only, no Electron here.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { promisify } from "node:util";
import { parsePlist, type PlistValue } from "./model/macos/plist.js";
import type { Text } from "./model/types.js";

const run = promisify(execFile);

export interface InstalledApp {
  bundleId: string;
  name: Text;
  /** Where the .app is, e.g. /Applications/Safari.app. */
  path: string;
  /** The app's .icns file, if its Info.plist names one (fallback for the icon). */
  iconFile?: string;
}

function iconFileOf(appPath: string, info: Record<string, PlistValue>): string | undefined {
  // Newer apps may name only CFBundleIconName; most still ship AppIcon.icns next to it.
  const names = [str(info.CFBundleIconFile), str(info.CFBundleIconName), "AppIcon"].filter((n): n is string => !!n);
  for (const n of names) {
    const file = join(appPath, "Contents", "Resources", n.endsWith(".icns") ? n : `${n}.icns`);
    if (existsSync(file)) return file;
  }
  return undefined;
}

/** Folders to look in. CODEM_APP_DIRS (folders separated by ":") replaces them, for tests. */
export function appFolders(): string[] {
  if (process.env.CODEM_APP_DIRS) return process.env.CODEM_APP_DIRS.split(delimiter).filter(Boolean);
  if (process.platform !== "darwin") return [];
  return [
    "/Applications",
    "/Applications/Utilities",
    "/System/Applications",
    "/System/Applications/Utilities",
    "/System/Library/CoreServices/Applications",
    join(homedir(), "Applications"),
  ];
}

/** Every .app in the folders, plus .app bundles one folder deeper (e.g. /Applications/Microsoft Office/…). */
function findAppBundles(folders: string[]): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (p: string) => {
    if (!seen.has(p)) {
      seen.add(p);
      found.push(p);
    }
  };
  for (const folder of folders) {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch {
      continue;
    }
    for (const name of names) {
      if (name.startsWith(".")) continue;
      const full = join(folder, name);
      if (name.endsWith(".app")) {
        add(full);
        continue;
      }
      try {
        if (!statSync(full).isDirectory() || folders.includes(full)) continue;
        for (const inner of readdirSync(full)) if (inner.endsWith(".app")) add(join(full, inner));
      } catch {
        // Not readable: skip.
      }
    }
  }
  return found;
}

async function readInfoPlist(appPath: string): Promise<Record<string, PlistValue> | undefined> {
  const file = join(appPath, "Contents", "Info.plist");
  let raw: Buffer;
  try {
    raw = readFileSync(file);
  } catch {
    return undefined;
  }
  let xml = raw.toString("utf8");
  // Many apps ship a binary plist; Apple's plutil turns it into XML (read-only, writes to stdout).
  if (raw.subarray(0, 6).toString("latin1") === "bplist") {
    if (process.platform !== "darwin") return undefined;
    try {
      xml = (await run("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", file], { maxBuffer: 4 * 1024 * 1024 })).stdout;
    } catch {
      return undefined;
    }
  }
  try {
    const value = parsePlist(xml);
    return value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The names Finder shows (in the Mac's own language, e.g. 日历 for Calendar),
 * from Spotlight, in one call. Best effort: empty when Spotlight can't answer.
 */
async function finderNames(paths: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (process.platform !== "darwin" || !paths.length) return names;
  try {
    const { stdout } = await run("/usr/bin/mdls", ["-name", "kMDItemDisplayName", "-raw", ...paths], { maxBuffer: 4 * 1024 * 1024 });
    const values = stdout.split("\0");
    paths.forEach((p, i) => {
      const v = values[i]?.trim();
      if (v && v !== "(null)") names.set(p, v.replace(/\.app$/i, ""));
    });
  } catch {
    // Spotlight off or mdls missing: English names from Info.plist are used.
  }
  return names;
}

/** Run `fn` over `items` with at most `limit` at a time. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const str = (v: PlistValue | undefined): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** One .app the user picked in Finder (it can be anywhere, not only in Applications). */
export async function readApp(path: string): Promise<InstalledApp | undefined> {
  if (!path.endsWith(".app")) return undefined;
  const [info, localized] = await Promise.all([readInfoPlist(path), finderNames([path])]);
  const bundleId = str(info?.CFBundleIdentifier);
  if (!info || !bundleId) return undefined;
  const en = str(info.CFBundleDisplayName) ?? str(info.CFBundleName) ?? basename(path, ".app");
  return { bundleId, name: { zh: localized.get(path) ?? en, en }, path, iconFile: iconFileOf(path, info) };
}

export async function listInstalledApps(folders = appFolders()): Promise<InstalledApp[]> {
  const paths = findAppBundles(folders);
  const [infos, localized] = await Promise.all([mapLimit(paths, 8, readInfoPlist), finderNames(paths)]);
  const byId = new Map<string, InstalledApp>();
  paths.forEach((path, i) => {
    const info = infos[i];
    const bundleId = str(info?.CFBundleIdentifier);
    if (!info || !bundleId || byId.has(bundleId)) return;
    // Background helpers (no Dock icon, no menu bar) are not apps people pick.
    if (info.LSBackgroundOnly === true || info.LSBackgroundOnly === "1") return;
    const en = str(info.CFBundleDisplayName) ?? str(info.CFBundleName) ?? basename(path, ".app");
    const zh = localized.get(path) ?? en;
    byId.set(bundleId, { bundleId, name: { zh, en }, path, iconFile: iconFileOf(path, info) });
  });
  return [...byId.values()].sort((a, b) => a.name.en.localeCompare(b.name.en, "en", { sensitivity: "base" }));
}
