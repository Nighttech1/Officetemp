export const IUL_MAX_PDF_MB = 150;
export const IUL_MAX_PDF_BYTES = IUL_MAX_PDF_MB * 1024 * 1024;

export function checkIulPdfSize(file: File) {
  if (file.size > IUL_MAX_PDF_BYTES) {
    throw new Error(`«${file.name}» превышает лимит ${IUL_MAX_PDF_MB} МБ на один PDF.`);
  }
}
