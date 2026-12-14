const imageFormat = /^image\/(png|jpeg|gif|webp)$/;
export const maxImageBytes = 10 * 1024 * 1024;
export const maxUploadBytes = 50 * 1024 * 1024;
export const maxDraftFiles = 10;

export function clipboardPayload(data) {
  const files = Array.from(data?.files || []).filter(file => imageFormat.test(file.type));
  if (!files.length) {
    for (const item of data?.items || []) {
      if (item.kind === "file" && imageFormat.test(item.type)) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }
  return {files, text: data?.getData("text/plain") || ""};
}

export async function readClipboard() {
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      const files = [];
      let text = "";
      for (const item of items.slice(0, maxDraftFiles)) {
        const image = item.types.find(type => imageFormat.test(type));
        if (image) files.push(await item.getType(image));
        else if (!text && item.types.includes("text/plain")) text = await (await item.getType("text/plain")).text();
      }
      if (files.length || text) return {files, text};
    } catch {
      // Some WebViews expose text through the desktop bridge only.
    }
  }
  return {files: [], text: await window.runtime.ClipboardGetText()};
}

export function fileBytes(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",", 2)[1]);
    reader.onerror = () => reject(new Error("Не удалось прочитать вложение"));
    reader.readAsDataURL(blob);
  });
}
