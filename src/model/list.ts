// Data for the List window: every shortcut as one row, plus search.
// No drawing code here, so it can be tested without Electron.
import { comboId, entriesConflict, scopeOf } from "./shortcuts.js";
import { MODIFIER_ORDER, MODIFIER_SYMBOL, type Modifier, type ShortcutScope, type ShortcutSet, type SourceInfo, type SourceRef, type Text } from "./types.js";

/** One shortcut, ready to show as one line in the list. */
export interface ListRow {
  /** Set for shortcuts the user entered in codeM (editable). */
  id?: string;
  app: string;
  appName: Text;
  color: string;
  modifiers: Modifier[];
  fn: boolean;
  /** Physical key id (KeyboardEvent.code), e.g. "KeyC". */
  key: string;
  /** What to print for the key, e.g. "C", "Space", "←". */
  keyLabel: string;
  /** The whole shortcut as Mac symbols, e.g. "⇧⌘4". */
  keys: string;
  action: Text;
  group?: Text;
  scope: ShortcutScope;
  /** Where it was read from (the first source, if several list it). */
  source?: SourceRef;
  /** Another enabled shortcut uses the same keys and really clashes with this one. */
  conflict: boolean;
  /** The other shortcuts it clashes with ("App: action"), for a tooltip. */
  conflictsWith: Text[];
  /** Lower-case text that search looks through (both languages). */
  haystack: string;
}

/** Answer to a search: positions in ListData.rows, best first, and the words to highlight. */
export interface SearchResult {
  indices: number[];
  words: string[];
}

export interface ListData {
  rows: ListRow[];
  apps: ShortcutSet["apps"];
  sources: SourceInfo[];
}

/** Symbols for keys that have no letter on them, plus words people may type to find them. */
const SPECIAL_KEYS: Record<string, { label: string; words: string }> = {
  Space: { label: "Space", words: "space 空格" },
  Enter: { label: "↩", words: "return enter 回车" },
  NumpadEnter: { label: "⌤", words: "enter numpad 回车" },
  Tab: { label: "⇥", words: "tab" },
  Backspace: { label: "⌫", words: "delete backspace 删除" },
  Delete: { label: "⌦", words: "forward delete 删除" },
  Escape: { label: "⎋", words: "esc escape" },
  ArrowLeft: { label: "←", words: "left arrow 左" },
  ArrowRight: { label: "→", words: "right arrow 右" },
  ArrowUp: { label: "↑", words: "up arrow 上" },
  ArrowDown: { label: "↓", words: "down arrow 下" },
  Home: { label: "↖", words: "home" },
  End: { label: "↘", words: "end" },
  PageUp: { label: "⇞", words: "page up" },
  PageDown: { label: "⇟", words: "page down" },
  CapsLock: { label: "⇪", words: "caps lock" },
  Backquote: { label: "`", words: "backquote grave" },
  Minus: { label: "-", words: "minus" },
  Equal: { label: "=", words: "equal plus" },
  BracketLeft: { label: "[", words: "bracket" },
  BracketRight: { label: "]", words: "bracket" },
  Backslash: { label: "\\", words: "backslash" },
  Semicolon: { label: ";", words: "semicolon" },
  Quote: { label: "'", words: "quote" },
  Comma: { label: ",", words: "comma" },
  Period: { label: ".", words: "period dot" },
  Slash: { label: "/", words: "slash" },
  IntlBackslash: { label: "§", words: "section" },
  AudioVolumeUp: { label: "🔊", words: "volume up" },
  AudioVolumeDown: { label: "🔉", words: "volume down" },
  AudioVolumeMute: { label: "🔇", words: "mute" },
  Help: { label: "Help", words: "help" },
};

/** What to print for a physical key id. */
export function keyLabel(code: string): string {
  if (SPECIAL_KEYS[code]) return SPECIAL_KEYS[code].label;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num " + code.slice(6);
  return code;
}

/** Words that name a modifier in a search query. */
const MODIFIER_WORDS: Record<string, Modifier> = {
  cmd: "cmd", command: "cmd", "⌘": "cmd",
  shift: "shift", "⇧": "shift",
  opt: "opt", option: "opt", alt: "opt", "⌥": "opt",
  ctrl: "ctrl", control: "ctrl", "⌃": "ctrl",
};

/**
 * Apple's Chinese wording is not always the word people type. If an action
 * contains the first word, the other words also find it (e.g. 复制 finds 拷贝).
 */
const ZH_SYNONYMS: [string, string][] = [
  ["拷贝", "复制"],
  ["存储", "保存"],
  ["截屏", "截图"],
  ["屏幕快照", "截图"],
  ["撤销", "撤回 撤消"],
  ["偏好设置", "设置"],
];

function synonyms(text: string): string {
  return ZH_SYNONYMS.filter(([word]) => text.includes(word)).map(([, more]) => more).join(" ");
}

const SCOPE_WORDS: Record<ShortcutScope, string> = { global: "global 全局", app: "app 应用" };

/** Shortcut keys as Mac symbols, in Apple's order: ⌃⌥⇧⌘ then the key. */
export function keysText(modifiers: Modifier[], key: string, fn = false): string {
  const set = new Set(modifiers);
  return (fn ? "fn " : "") + MODIFIER_ORDER.filter((m) => set.has(m)).map((m) => MODIFIER_SYMBOL[m]).join("") + keyLabel(key);
}

/**
 * Turn the merged shortcut set into list rows. Switched-off shortcuts are left
 * out (same as the Map). Exact duplicates (same app, keys and action from two
 * sources) are shown once.
 */
export function buildListData(set: ShortcutSet, sources: SourceInfo[] = []): ListData {
  const rows: ListRow[] = [];
  const seen = new Set<string>();
  for (const s of set.shortcuts) {
    if (s.enabled === false) continue;
    const scope = scopeOf(s);
    const combo = (s.fn ? "fn:" : "") + comboId(s.modifiers) + "/" + s.key;
    const dupKey = [s.app, scope, combo, s.action.en, s.action.zh].join("\u0000");
    if (seen.has(dupKey)) continue;
    seen.add(dupKey);
    const app = set.apps[s.app];
    const appName = app?.name ?? { zh: s.app, en: s.app };
    const modifiers = MODIFIER_ORDER.filter((m) => s.modifiers.includes(m));
    const label = keyLabel(s.key);
    const keys = keysText(modifiers, s.key, !!s.fn);
    const words = [
      appName.zh, appName.en, s.app,
      s.action.zh, s.action.en,
      s.group?.zh ?? "", s.group?.en ?? "",
      synonyms(`${s.action.zh} ${s.group?.zh ?? ""}`),
      SCOPE_WORDS[scope],
      keys, label, s.key, SPECIAL_KEYS[s.key]?.words ?? "",
      s.fn ? "fn globe" : "",
    ];
    rows.push({
      ...(s.id ? { id: s.id } : {}),
      app: s.app,
      appName,
      color: app?.color ?? "#999999",
      modifiers,
      fn: !!s.fn,
      key: s.key,
      keyLabel: label,
      keys,
      action: s.action,
      ...(s.group ? { group: s.group } : {}),
      scope,
      ...(s.source ? { source: s.source } : {}),
      conflict: false,
      conflictsWith: [],
      haystack: words.join(" ").toLowerCase(),
    });
  }

  // Mark conflicts: same keys, and entriesConflict (the Map's rule) says they clash.
  const byCombo = new Map<string, ListRow[]>();
  for (const r of rows) {
    const id = (r.fn ? "fn:" : "") + comboId(r.modifiers) + "/" + r.key;
    const list = byCombo.get(id) ?? [];
    list.push(r);
    byCombo.set(id, list);
  }
  for (const group of byCombo.values()) {
    for (const a of group) {
      for (const b of group) {
        if (a === b) continue;
        if (entriesConflict(a, b)) {
          a.conflict = true;
          a.conflictsWith.push({ zh: `${b.appName.zh}：${b.action.zh}`, en: `${b.appName.en}: ${b.action.en}` });
        }
      }
    }
  }
  return { rows, apps: set.apps, sources };
}

/**
 * Split a query into search words. Modifier symbols count as words on their
 * own, so "⌘⇧4", "cmd shift 4" and "cmd+shift+4" all mean the same thing.
 */
export function parseQuery(query: string): { modifiers: Modifier[]; words: string[] } {
  const spaced = query.toLowerCase().replace(/[⌘⇧⌥⌃]/g, (c) => ` ${c} `).replace(/\+/g, " ");
  const modifiers: Modifier[] = [];
  const words: string[] = [];
  for (const token of spaced.split(/\s+/).filter(Boolean)) {
    const mod = MODIFIER_WORDS[token];
    if (mod) {
      if (!modifiers.includes(mod)) modifiers.push(mod);
    } else words.push(token);
  }
  return { modifiers, words };
}

/**
 * Rows matching the query, best matches first.
 * Every word must appear somewhere in the row (app, action, group, keys, scope,
 * either language). A modifier word ("cmd", "⌘") must be one of the row's modifiers.
 * Rows whose key is exactly a typed word come first, then rows where a word
 * starts a word of the action, then the rest, each in their original order.
 */
export function searchRows(rows: ListRow[], query: string): ListRow[] {
  const { modifiers, words } = parseQuery(query);
  if (!modifiers.length && !words.length) return rows;
  const scored: { row: ListRow; score: number; index: number }[] = [];
  rows.forEach((row, index) => {
    if (!modifiers.every((m) => row.modifiers.includes(m))) return;
    let score = 0;
    for (const w of words) {
      if (!row.haystack.includes(w)) return;
      if (row.keyLabel.toLowerCase() === w) score += 3;
      else if (row.action.en.toLowerCase() === w || row.action.zh === w || synonyms(row.action.zh).split(" ").includes(w)) score += 3;
      else if (` ${row.action.en.toLowerCase()}`.includes(` ${w}`) || row.action.zh.startsWith(w)) score += 2;
      else score += 1;
    }
    // Typing exactly the row's modifiers ranks it above rows with extra modifiers.
    if (modifiers.length && modifiers.length === row.modifiers.length) score += 1;
    scored.push({ row, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((s) => s.row);
}

/** Same as searchRows, but answers with row positions (what the List page needs). */
export function searchIndices(rows: ListRow[], query: string): SearchResult {
  const position = new Map(rows.map((r, i) => [r, i]));
  return { indices: searchRows(rows, query).map((r) => position.get(r)!), words: parseQuery(query).words };
}
