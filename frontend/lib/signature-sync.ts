import { companyKey } from "@/lib/company-cache";

/**
 * Синхронизация библиотеки подписей компании с сервером.
 * Сервер (`/signatures/library`) — источник правды, localStorage — кэш.
 * Библиотека загружается после проверки организации.
 */

import {
  fetchSignatureLibrary,
  putSignatureLibrary,
  type SignatureLibraryDTO,
} from "@/lib/api";
import {
  dumpSignatureLibrary,
  surnameKey,
  fileToDataUrl,
  replaceSignatureLibrary,
} from "@/lib/signature-library";

const REV_KEY = "docsaas_sign_lib_server_rev_v1";

function toDTO(): SignatureLibraryDTO {
  const store = dumpSignatureLibrary();
  const revRaw =
    typeof sessionStorage !== "undefined" ? sessionStorage.getItem(companyKey(REV_KEY)) : null;
  return {
    folders: store.folders.map((f) => ({
      id: f.id,
      parentId: f.parentId,
      name: f.name,
      createdAt: f.createdAt,
    })),
    entries: store.entries.map((e) => ({
      id: e.id,
      folderId: e.folderId,
      surname: e.surname,
      imageDataUrl: e.imageDataUrl,
      createdAt: e.createdAt,
    })),
    revision: revRaw ? Number(revRaw) || 0 : 0,
  };
}

function notifyChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent("docsaas:signatures-changed"));
  } catch {
    /* ignore */
  }
}

/**
 * Загрузить библиотеку компании с сервера (вызывать на старте, после входа).
 * Если сервер пуст, а локально что-то есть — один раз заливаем локальное.
 */
export async function loadCompanySignatureLibrary(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const remote = await fetchSignatureLibrary();
    const local = dumpSignatureLibrary();
    const localHas = local.entries.length > 0 || local.folders.length > 0;

    if (remote.server_revision === 0 && localHas) {
      const put = await putSignatureLibrary(toDTO(), true);
      sessionStorage.setItem(companyKey(REV_KEY), String(put.server_revision));
      return;
    }

    replaceSignatureLibrary({
      folders: remote.library.folders.map((f) => ({
        id: f.id,
        parentId: f.parentId,
        name: f.name,
        createdAt: f.createdAt,
      })),
      entries: remote.library.entries.map((e) => ({
        id: e.id,
        folderId: e.folderId,
        surname: e.surname,
        imageDataUrl: e.imageDataUrl || "",
        createdAt: e.createdAt,
      })),
    });
    sessionStorage.setItem(companyKey(REV_KEY), String(remote.server_revision));
    notifyChanged();
  } catch {
    /* offline — работаем с локальным кэшем */
  }
}

/** Debounced push после локальных правок (вызывается из signature-library). */
let pushTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSignaturePush(delayMs = 1200): void {
  if (typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    const dto = toDTO();
    const expected = dto.revision;
    void putSignatureLibrary(dto, false, expected)
      .then((res) => {
        sessionStorage.setItem(companyKey(REV_KEY), String(res.server_revision));
      })
      .catch(() => {
        /* 409/offline → подтянем правду при следующей загрузке */
      });
  }, delayMs);
}

export async function importSignatures(files: File[], folderId: string | null) {
  const org = sessionStorage.getItem("office_company");
  if (!org) throw new Error("Войдите в кабинет организации.");
  const prepared = [];
  for (const file of files) {
    const surname = file.name.replace(/\.(png|jpe?g)$/i, "").trim().normalize("NFC");
    if (!surname || !/\.(png|jpe?g)$/i.test(file.name) ||
        !["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 1124980) {
      throw new Error(`Проверьте файл «${file.name}». Нужен PNG или JPEG до 1,1 МБ.`);
    }
    prepared.push({ surname, imageDataUrl: await fileToDataUrl(file) });
  }
  if (org !== sessionStorage.getItem("office_company")) throw new Error("Аккаунт изменился.");
  const dto = toDTO();
  const names = new Set(dto.entries.map(e => surnameKey(e.surname)));
  if (folderId && !dto.folders.some(f => f.id === folderId)) throw new Error("Папка удалена.");
  let added = 0;
  for (const entry of prepared) {
    const key = surnameKey(entry.surname);
    if (names.has(key)) continue;
    names.add(key);
    dto.entries.push({ ...entry, folderId, id: crypto.randomUUID(), createdAt: new Date().toISOString() });
    added++;
  }
  if (added) {
    const result = await putSignatureLibrary(dto, false, dto.revision);
    if (org !== sessionStorage.getItem("office_company")) throw new Error("Аккаунт изменился.");
    const latest = dumpSignatureLibrary();
    latest.entries.push(...dto.entries.slice(-added));
    replaceSignatureLibrary(latest);
    sessionStorage.setItem(companyKey(REV_KEY), String(result.server_revision));
    notifyChanged();
  }
  return { added, skipped: files.length - added };
}
