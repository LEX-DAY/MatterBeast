import {$, errorText} from "./dom.js";

export function setupUpdates(api) {
  const check = $("check-update"), download = $("get-update"), note = $("update-status");
  const banner = $("update-banner");
  let version = "", deferred = "", busy = false;
  function working(value) {
    busy = value;
    check.disabled = download.disabled = value;
  }
  async function refresh(manual) {
    if (busy) return;
    working(true);
    if (manual) note.textContent = "Проверяем обновления…";
    try {
      version = await api.CheckUpdate();
      download.hidden = !version;
      banner.hidden = !version || version === deferred;
      if (version) {
        $("update-label").textContent = "Доступна версия " + version;
        download.textContent = "Скачать MatterBeast " + version;
      }
      note.textContent = !version && manual ? "Установлена последняя версия" : "";
    } catch (error) {
      if (manual) note.textContent = errorText(error);
    } finally { working(false); }
  }
  $("hide-update").onclick = () => {deferred = version; banner.hidden = true;};
  $("show-update").onclick = () => {
    $("settings").showModal();
    download.focus();
    download.scrollIntoView({block:"center"});
  };
  check.onclick = () => refresh(true);
  download.onclick = async () => {
    if (busy || !version) return;
    working(true);
    note.textContent = "Скачиваем и проверяем пакет…";
    try {
      const saved = await api.DownloadUpdate(version);
      note.textContent = saved ? "Пакет проверен и сохранён. Закройте приложение перед установкой." : "";
      if (saved) {deferred = version; banner.hidden = true;}
    } catch (error) {
      note.textContent = errorText(error);
    } finally { working(false); }
  };
  refresh(false);
  setInterval(() => refresh(false), 6 * 60 * 60 * 1000);
}
