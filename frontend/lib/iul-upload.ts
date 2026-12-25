import { analyzeIulPdf } from "@/lib/api";

export const IUL_MAX_PDF_MB = 150;
export const IUL_MAX_PDF_BYTES = IUL_MAX_PDF_MB * 1024 * 1024;

export function checkIulPdfSize(file: File) {
  if (file.size > IUL_MAX_PDF_BYTES) {
    throw new Error(`«${file.name}» превышает лимит ${IUL_MAX_PDF_MB} МБ на один PDF.`);
  }
}

/** The original stays with the caller for hashing. Only the stamp reader uses a copy. */
export async function readIulStamp(file: File, progress?: (label: string) => void) {
  checkIulPdfSize(file);
  // A multipart envelope also counts towards the proxy's 100 MiB request limit.
  if (file.size > 99 * 1024 * 1024) {
    const { analyzeLargeDrawing } = await import("./iul-large-drawing");
    return analyzeLargeDrawing(file, progress);
  }
  progress?.("Читаем штампы…");
  return analyzeIulPdf(file, { extractSignatures: false });
}
