import {$} from "./dom.js";

const storageKey = "matterleast.appearance.v1";
const defaults = {theme: "dark", accent: "blue", size: 15, compact: false};

export function appearanceSettings(value) {
  return {
    theme: ["dark", "light", "system"].includes(value?.theme) ? value.theme : defaults.theme,
    accent: ["blue", "teal", "violet", "orange"].includes(value?.accent) ? value.accent : defaults.accent,
    size: Number.isInteger(value?.size) && value.size >= 13 && value.size <= 21 ? value.size : defaults.size,
    compact: value?.compact === true,
  };
}

export function setupAppearance() {
  const form = $("appearance");
  const fields = form.elements;
  const note = $("appearance-note");
  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  let settings = defaults;
  try {
    settings = appearanceSettings(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    note.textContent = "Не удалось прочитать настройки оформления. Применены стандартные значения.";
  }

  function applyTheme() {
    const theme = settings.theme;
    root.dataset.theme = theme === "system" ? (system.matches ? "dark" : "light") : theme;
    if (form.dataset.theme === theme) return;
    form.dataset.theme = theme;
    if (theme === "system") window.runtime?.WindowSetSystemDefaultTheme?.();
    else if (theme === "light") window.runtime?.WindowSetLightTheme?.();
    else window.runtime?.WindowSetDarkTheme?.();
  }

  function previewSize() {
    root.style.setProperty("--message-size", fields.size.value + "px");
    $("size-label").value = fields.size.value + " px";
  }

  function apply() {
    fields.theme.value = settings.theme;
    fields.accent.value = settings.accent;
    fields.size.value = settings.size;
    fields.compact.checked = settings.compact;
    applyTheme();
    root.dataset.accent = settings.accent;
    root.toggleAttribute("data-compact", settings.compact);
    previewSize();
  }

  function save(value) {
    settings = value;
    apply();
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
      note.textContent = "";
    } catch {
      note.textContent = "Сохранить оформление не удалось. Изменения действуют до перезапуска.";
    }
  }

  form.onchange = () => save(appearanceSettings({
    theme: fields.theme.value, accent: fields.accent.value,
    size: fields.size.valueAsNumber, compact: fields.compact.checked,
  }));
  fields.size.oninput = previewSize;
  $("reset-appearance").onclick = () => save(defaults);
  system.addEventListener("change", () => {
    if (settings.theme === "system") applyTheme();
  });
  apply();
}
