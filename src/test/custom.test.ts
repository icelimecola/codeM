import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { readFileSync } from "node:fs";
import { listInstalledApps } from "../installed-apps.js";
import { addApp, customToSet, deleteApp, deleteShortcut, emptyCustom, GLOBAL_APP, parseCustom, saveShortcut, serializeCustom, type ShortcutInput } from "../model/custom.js";
import { buildListData } from "../model/list.js";
import { buildMapData, mergeSets } from "../model/shortcuts.js";
import { US_ANSI } from "../model/layouts/us-ansi.js";

let n = 0;
const newId = () => `id${++n}`;
const known = { apps: { system: { name: { zh: "系统", en: "System" }, color: "#4C8DF6" }, thor: { name: { zh: "Thor", en: "Thor" }, color: "#F29D38", bundleId: "me.alvinzhu.Thor" } } };
const input = (over: Partial<ShortcutInput> = {}): ShortcutInput => ({ action: "Open notes", key: "KeyK", modifiers: ["shift", "cmd"], app: { kind: "global" }, ...over });

test("custom: save a new shortcut under Global", () => {
  const r = saveShortcut(emptyCustom(), input(), known, newId);
  assert.ok(r.ok);
  assert.equal(r.app, GLOBAL_APP);
  assert.deepEqual(r.data.shortcuts[0], { id: r.id, app: "global", key: "KeyK", modifiers: ["shift", "cmd"], action: { zh: "Open notes", en: "Open notes" }, scope: "global" });
  assert.ok(r.data.apps.global);
});

test("custom: refuses missing name, keys, modifiers or app", () => {
  const d = emptyCustom();
  assert.deepEqual(saveShortcut(d, input({ action: "  " }), known, newId), { ok: false, reason: "no-action" });
  assert.deepEqual(saveShortcut(d, input({ key: "" }), known, newId), { ok: false, reason: "no-key" });
  assert.deepEqual(saveShortcut(d, input({ key: "KeyÄ" }), known, newId), { ok: false, reason: "unknown-key" });
  assert.deepEqual(saveShortcut(d, input({ modifiers: [] }), known, newId), { ok: false, reason: "needs-modifier" });
  assert.ok(saveShortcut(d, input({ modifiers: [], key: "F5" }), known, newId).ok, "function keys are fine alone");
  assert.deepEqual(saveShortcut(d, input({ app: { kind: "existing", id: "nope" } }), known, newId), { ok: false, reason: "no-app" });
  assert.deepEqual(saveShortcut(d, input({ app: { kind: "custom", name: " " } }), known, newId), { ok: false, reason: "no-app" });
  assert.deepEqual(saveShortcut(d, input({ id: "missing" }), known, newId), { ok: false, reason: "not-found" });
});

test("custom: installed apps reuse an app with the same bundle id; new ones get a free color", () => {
  const thor = saveShortcut(emptyCustom(), input({ app: { kind: "installed", bundleId: "me.alvinzhu.Thor", name: { zh: "Thor", en: "Thor" } } }), known, newId);
  assert.ok(thor.ok);
  assert.equal(thor.app, "thor");
  assert.deepEqual(thor.data.apps, {});
  const safari = saveShortcut(emptyCustom(), input({ scope: "app", app: { kind: "installed", bundleId: "com.apple.Safari", name: { zh: "Safari 浏览器", en: "Safari" } } }), known, newId);
  assert.ok(safari.ok);
  assert.equal(safari.app, "com.apple.Safari");
  assert.equal(safari.data.shortcuts[0].scope, "app");
  assert.equal(safari.data.apps["com.apple.Safari"].bundleId, "com.apple.Safari");
  assert.ok(!["#4C8DF6", "#F29D38"].includes(safari.data.apps["com.apple.Safari"].color));
});

test("custom: a typed app name makes a custom app, or reuses one with that name", () => {
  const r = saveShortcut(emptyCustom(), input({ app: { kind: "custom", name: "My Tool" } }), known, newId);
  assert.ok(r.ok);
  assert.equal(r.app, "custom:My Tool");
  const again = saveShortcut(r.data, input({ app: { kind: "custom", name: "my tool" } }), known, newId);
  assert.ok(again.ok);
  assert.equal(again.app, "custom:My Tool");
  assert.equal(Object.keys(again.data.apps).length, 1);
  const thor = saveShortcut(emptyCustom(), input({ app: { kind: "custom", name: "Thor" } }), known, newId);
  assert.ok(thor.ok && thor.app === "thor");
});

test("custom: edit, delete, add and delete apps", () => {
  const a = saveShortcut(emptyCustom(), input(), known, newId);
  assert.ok(a.ok);
  const edited = saveShortcut(a.data, input({ id: a.id, action: "Renamed", key: "KeyJ" }), known, newId);
  assert.ok(edited.ok);
  assert.equal(edited.data.shortcuts.length, 1);
  assert.equal(edited.data.shortcuts[0].action.en, "Renamed");
  assert.equal(edited.data.shortcuts[0].key, "KeyJ");
  assert.equal(deleteShortcut(edited.data, a.id).shortcuts.length, 0);

  const added = addApp(emptyCustom(), { kind: "custom", name: "Website" }, known);
  assert.ok(added);
  assert.equal(added.data.apps[added.id].name.en, "Website");
  const withShortcut = saveShortcut(added.data, input({ app: { kind: "existing", id: added.id } }), known, newId);
  assert.ok(withShortcut.ok);
  const gone = deleteApp(withShortcut.data, added.id);
  assert.deepEqual(gone, emptyCustom());
});

test("custom: file round trip, matches the import schema, shows on Map and List", () => {
  const a = saveShortcut(emptyCustom(), input({ action: "切换到 Obsidian", app: { kind: "custom", name: "Obsidian" }, scope: "global" }), known, newId);
  assert.ok(a.ok);
  const json = JSON.parse(JSON.stringify(serializeCustom(a.data))) as { shortcuts: unknown[] };
  const schema = JSON.parse(readFileSync(join(__dirname, "..", "..", "schema", "codem-shortcuts.schema.json"), "utf8"));
  const validate = new Ajv2020({ allErrors: true, validateFormats: false }).compile(schema);
  assert.ok(validate(json), JSON.stringify(validate.errors));
  assert.deepEqual(parseCustom(json), a.data);
  // Broken entries in the file are skipped, the rest kept.
  const broken = parseCustom({ ...json, shortcuts: [...json.shortcuts, { id: "x", app: "a", key: "Nope", modifiers: [], action: "?" }, "junk"] });
  assert.equal(broken.shortcuts.length, 1);

  const set = mergeSets([customToSet(a.data)]);
  const list = buildListData(set);
  assert.equal(list.rows[0].id, a.id);
  assert.equal(list.rows[0].source?.kind, "custom");
  const map = buildMapData(US_ANSI, set);
  assert.equal(map.overlays["shift+cmd"].KeyK.entries[0].action.zh, "切换到 Obsidian");
});

test("installed apps: reads names and bundle ids from Info.plist, skips background helpers", async () => {
  const root = mkdtempSync(join(tmpdir(), "codem-apps-"));
  const mk = (rel: string, plist: Record<string, string | boolean>) => {
    const dir = join(root, rel, "Contents");
    mkdirSync(dir, { recursive: true });
    const body = Object.entries(plist).map(([k, v]) => `<key>${k}</key>${typeof v === "boolean" ? (v ? "<true/>" : "<false/>") : `<string>${v}</string>`}`).join("");
    writeFileSync(join(dir, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${body}</dict></plist>`);
  };
  mk("Safari.app", { CFBundleIdentifier: "com.apple.Safari", CFBundleName: "Safari" });
  mk("Office/Word.app", { CFBundleIdentifier: "com.microsoft.Word", CFBundleDisplayName: "Microsoft Word" });
  mk("Helper.app", { CFBundleIdentifier: "com.x.helper", LSBackgroundOnly: true });
  mk("NoId.app", { CFBundleName: "No Id" });
  const apps = await listInstalledApps([root]);
  assert.deepEqual(apps.map((a) => [a.bundleId, a.name.en]), [["com.microsoft.Word", "Microsoft Word"], ["com.apple.Safari", "Safari"]]);
});
