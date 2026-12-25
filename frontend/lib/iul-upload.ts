export const IUL_MAX_PDF_MB = 150;
export const IUL_MAX_PDF_BYTES = IUL_MAX_PDF_MB * 1024 * 1024;

// The current stamp service cannot accept larger multipart requests.
// Keep the full original for hashing in the browser, never truncate it.
export const IUL_STAMP_MAX_BYTES = 100 * 1024 * 1024;
export const IUL_MANUAL_STAMP =
  "Для PDF больше 100 МБ проверьте и заполните данные документа и подписи вручную.";

export function checkIulPdfSize(file: File) {
  if (file.size > IUL_MAX_PDF_BYTES) {
    throw new Error(`«${file.name}» превышает лимит ${IUL_MAX_PDF_MB} МБ на один PDF.`);
  }
}
