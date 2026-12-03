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
