type TokenKind = "key" | "str" | "num" | "com" | "punct" | "variable" | "empty";
type Token = { text: string; kind?: TokenKind };

const placeholder = /\bYOUR_[A-Z0-9_]+\b|\[[a-z][^\]\n]{2,60}\]/g;
const json = /"(?:\\.|[^"\\])*"\s*(?=:)|"(?:\\.|[^"\\])*"|\b(?:\d+(?:\.\d+)?|true|false|null)\b|[{}\[\]:,]/g;
const yaml = /#.*$|[\w.-]+(?=:\s|:$)|"(?:\\.|[^"\\])*"|\b(?:\d+(?:\.\d+)?|true|false|null)\b|[:\-]/g;

export function placeholderCount(text: string) {
  return new Set(text.match(placeholder)).size;
}

function syntaxKind(text: string, next: string): TokenKind {
  if (text.startsWith("#")) return "com";
  if (next === ":") return "key";
  if (text.startsWith('"')) return "str";
  if (/^[\d]|^(?:true|false|null)$/.test(text)) return "num";
  return "punct";
}

export function highlight(text: string, mime: string, values: string[]): Token[][] {
  const variants = [...new Set(values.filter(Boolean).flatMap((value) => [
    value,
    JSON.stringify(value).slice(1, -1),
    value.replace(/[\\`*_{}\[\]()<>#!|&~]/g, "\\$&"),
    new URLSearchParams({ value }).toString().slice(6),
  ]))].sort((a, b) => b.length - a.length);
  const escaped = variants.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const marks = new RegExp([placeholder.source, ...escaped].join("|"), "g");
  const syntax = mime === "application/json" ? json : mime === "application/yaml" ? yaml : null;
  return text.split("\n").map((line) => {
    const tokens: Token[] = [];
    function mark(from: number, to: number, kind?: TokenKind) {
      const part = line.slice(from, to);
      let cursor = 0;
      for (const match of part.matchAll(marks)) {
        const index = match.index;
        const value = match[0];
        if (index > cursor) tokens.push({ text: part.slice(cursor, index), kind });
        tokens.push({ text: value, kind: placeholderCount(value) ? "empty" : "variable" });
        cursor = index + value.length;
      }
      if (cursor < part.length) tokens.push({ text: part.slice(cursor), kind });
    }
    let cursor = 0;
    if (syntax) {
      for (const match of line.matchAll(syntax)) {
        const index = match.index;
        const token = match[0];
        if (index > cursor) mark(cursor, index);
        cursor = index + token.length;
        mark(index, cursor, syntaxKind(token, line[cursor] ?? ""));
      }
    }
    if (cursor < line.length) mark(cursor, line.length);
    return tokens;
  });
}
