let catalog;

export function unicodeEmoji(code) {
  return String.fromCodePoint(...code.split("-").map(point => parseInt(point, 16)));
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
