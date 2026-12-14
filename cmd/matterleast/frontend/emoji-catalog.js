export const pageSize = 60;
let catalog;
let lookup;

export function unicodeEmoji(code) {
  return String.fromCodePoint(...code.split("-").map(point => parseInt(point, 16)));
}

export function emojiIndex() {
  if (!lookup) {
    lookup = emojiCatalog().then(values => {
      const byName = new Map();
      for (const [code, names] of values) {
        const glyph = unicodeEmoji(code);
        for (const name of names.split(" ")) byName.set(name, glyph);
      }
      return byName;
    }).catch(error => {
      lookup = null;
      throw error;
    });
  }
  return lookup;
}

export async function emojiPage(api, key, request) {
  const {kind, term, page} = request;
  const start = page * pageSize;
  if (kind === "custom") {
    if (!term) return api.ServerEmojis(key, "", page);
    request.source ??= await api.ServerEmojis(key, term, 0) || [];
    return request.source.slice(start, start + pageSize);
  }
  if (!request.source) {
    const values = await emojiCatalog();
    const query = term.toLowerCase().replace(/^:|:$/g, "");
    request.source = query ? values.filter(([, names]) => names.includes(query)) : values;
  }
  return request.source.slice(start, start + pageSize).map(([code, names]) => ({
    name: names.split(" ")[0], glyph: unicodeEmoji(code),
  }));
}

export function emojiCatalog() {
  if (!catalog) {
    catalog = fetch("./emoji-catalog.json").then(response => {
      if (!response.ok) throw new Error("Не удалось открыть каталог эмодзи");
      return response.json();
    }).catch(error => {
      catalog = null;
      throw error;
    });
  }
  return catalog;
}
