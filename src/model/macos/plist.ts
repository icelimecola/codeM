// A tiny reader for Apple's XML property list format (the output of
// `defaults export <domain> -`). Read-only, no dependencies.

export type PlistValue = string | number | boolean | Date | PlistValue[] | { [key: string]: PlistValue };

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function unescape(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, name: string) => {
    if (name.startsWith("#x")) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#")) return String.fromCodePoint(parseInt(name.slice(1), 10));
    return ENTITIES[name] ?? m;
  });
}

interface Token {
  kind: "open" | "close" | "empty";
  name: string;
  text: string; // text right after this tag, up to the next tag
}

function tokenize(xml: string): Token[] {
  // Drop the XML declaration, doctype and comments.
  const body = xml.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  const tokens: Token[] = [];
  const re = /<(\/?)([A-Za-z]+)[^>]*?(\/?)>([^<]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const kind = m[1] ? "close" : m[3] ? "empty" : "open";
    tokens.push({ kind, name: m[2], text: m[4] });
  }
  return tokens;
}

/** Parse an XML plist and return its root value. Throws on malformed input. */
export function parsePlist(xml: string): PlistValue {
  const tokens = tokenize(xml);
  let i = 0;
  const expectClose = (name: string) => {
    const t = tokens[i++];
    if (!t || t.kind !== "close" || t.name !== name) throw new Error(`plist: expected </${name}>`);
  };

  function value(): PlistValue {
    const t = tokens[i++];
    if (!t) throw new Error("plist: unexpected end of input");
    if (t.kind === "close") throw new Error(`plist: unexpected </${t.name}>`);
    const empty = t.kind === "empty";
    switch (t.name) {
      case "true":
      case "false":
        if (!empty) expectClose(t.name);
        return t.name === "true";
      case "string":
      case "integer":
      case "real":
      case "date":
      case "data": {
        const text = empty ? "" : unescape(t.text);
        if (!empty) expectClose(t.name);
        if (t.name === "integer" || t.name === "real") {
          const n = Number(text.trim());
          if (Number.isNaN(n)) throw new Error(`plist: bad number "${text}"`);
          return n;
        }
        if (t.name === "date") return new Date(text.trim());
        if (t.name === "data") return text.replace(/\s+/g, "");
        return text;
      }
      case "array": {
        const arr: PlistValue[] = [];
        if (empty) return arr;
        while (tokens[i] && tokens[i].kind !== "close") arr.push(value());
        expectClose("array");
        return arr;
      }
      case "dict": {
        const obj: { [key: string]: PlistValue } = {};
        if (empty) return obj;
        while (tokens[i] && tokens[i].kind !== "close") {
          const k = tokens[i++];
          if (k.name !== "key") throw new Error(`plist: expected <key>, got <${k.name}>`);
          const keyText = k.kind === "empty" ? "" : unescape(k.text);
          if (k.kind !== "empty") expectClose("key");
          obj[keyText] = value();
        }
        expectClose("dict");
        return obj;
      }
      case "plist": {
        const v = value();
        expectClose("plist");
        return v;
      }
      default:
        throw new Error(`plist: unknown tag <${t.name}>`);
    }
  }

  return value();
}
