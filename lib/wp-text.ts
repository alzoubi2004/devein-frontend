// Named references commonly emitted by WordPress typography and excerpt filters.
const entities = new Map(Object.entries({
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—",
  hellip: "…", copy: "©", reg: "®", trade: "™", laquo: "«", raquo: "»",
}));

export function wordpressText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-z][\w:-]*)\b(?:[^'">]|"[^"]*"|'[^']*')*>/gi, (_, tag: string) =>
      /^(?:br|p|div|li|h[1-6]|blockquote|hr|td|section)$/i.test(tag) ? " " : "")
    .replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (match, name: string) => {
      if (!name.startsWith("#")) return entities.get(name) ?? match;
      const hex = name[1].toLowerCase() === "x";
      const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : "�";
    })
    .replace(/\s+/g, " ")
    .trim();
}
