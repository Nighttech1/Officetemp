import { jsPDF } from "jspdf";
import { analyzeIulPdf, type IulStampAnalyze } from "@/lib/api";
import { loadIulPdfFonts } from "@/lib/iul-pdf";

// Pinned, same-origin PDF.js browser distribution. Lazy load only for large files.
const root = "/pdfjs-5.4.624/";
const modulePath = root + "pdf.min.mjs";
const maxCopyBytes = 99 * 1024 * 1024;
type TextRun = { str: string; width: number; transform: number[] };
type Sheet = {
  getViewport(options: { scale: number }): {
    width: number; height: number; transform: number[];
  };
  getTextContent(): Promise<{ items: TextRun[] }>;
  render(options: { canvas: HTMLCanvasElement; viewport: ReturnType<Sheet["getViewport"]> }): { promise: Promise<void> };
  cleanup(): void;
};
type Drawing = { numPages: number; getPage(n: number): Promise<Sheet> };
type PDFReader = {
  GlobalWorkerOptions: { workerSrc: string };
  Util: { transform(a: number[], b: number[]): number[] };
  getDocument(options: object): { promise: Promise<Drawing>; destroy(): Promise<void> };
};

function pageFor(doc: jsPDF | undefined, width: number, height: number) {
  const orientation = width > height ? "landscape" : "portrait";
  const format = [width, height];
  if (doc) return doc.addPage(format, orientation);
  return new jsPDF({ orientation, format, unit: "pt", compress: true, putOnlyUsedFonts: true });
}

async function sendCopy(doc: jsPDF, original: File) {
  const blob = doc.output("blob");
  if (blob.size > maxCopyBytes) throw new Error("Не удалось уменьшить листы для распознавания.");
  const copy = new File([blob], original.name, { type: "application/pdf" });
  return analyzeIulPdf(copy, { extractSignatures: false });
}

// Raster pages are kept separate. A single vector page can suppress OCR on the API.
// Match its two title pages and up to eight evenly distributed stamp candidates.
async function scanCopy(pdf: Drawing, scans: number[], file: File) {
  const title = scans.filter(n => n <= 2);
  const others = scans.filter(n => n > 2);
  const count = Math.min(8, others.length);
  const chosen = title.concat(Array.from({ length: count }, (_, i) =>
    others[Math.round(i * (others.length - 1) / Math.max(1, count - 1))],
  ));
  let out: jsPDF | undefined;
  const canvas = document.createElement("canvas");
  for (const n of chosen) {
    const sheet = await pdf.getPage(n);
    try {
      const { width, height } = sheet.getViewport({ scale: 1 });
      // Bound both browser canvas size and the API's high-resolution OCR region.
      const scale = Math.min(1, 1190 / Math.max(width, height));
      const view = sheet.getViewport({ scale: scale * 2.5 });
      canvas.width = Math.ceil(view.width);
      canvas.height = Math.ceil(view.height);
      await sheet.render({ canvas, viewport: view }).promise;
      out = pageFor(out, width * scale, height * scale);
      out.addImage(canvas.toDataURL("image/jpeg", 0.84), "JPEG", 0, 0, width * scale, height * scale);
    } finally {
      canvas.width = canvas.height = 0;
      sheet.cleanup();
    }
  }
  if (!out) throw new Error("В PDF нет страниц для распознавания.");
  const result = await sendCopy(out, file);
  if (result.source_page) result.source_page = chosen[result.source_page - 1] ?? null;
  return result;
}

function mergeScans(text: IulStampAnalyze, scan: IulStampAnalyze, scannedTitle: boolean) {
  const seen = new Set<string>();
  const signatures = [...text.signatures, ...scan.signatures].filter(s => {
    const key = [s.role, s.surname].join("|").toLowerCase().replace(/ё/g, "е").trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    ...text,
    doc_name: scannedTitle ? scan.doc_name || text.doc_name : text.doc_name || scan.doc_name,
    doc_designation: text.doc_designation || scan.doc_designation,
    doc_version: text.doc_version || scan.doc_version,
    ul_code: text.ul_code || scan.ul_code,
    source_page: text.source_page || scan.source_page,
    signatures,
    warnings: [...new Set([...text.warnings, ...scan.warnings])],
  };
}

export async function analyzeLargeDrawing(file: File, progress?: (label: string) => void) {
  progress?.("Открываем чертёж…");
  const reader: PDFReader = await import(/* webpackIgnore: true */ modulePath);
  reader.GlobalWorkerOptions.workerSrc = root + "pdf.worker.min.mjs";
  const task = reader.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    wasmUrl: new URL(root + "wasm/", location.origin).href,
    maxImageSize: 64_000_000,
  });
  try {
    const pdf = await task.promise;
    const scans: number[] = [];
    let textDoc: jsPDF | undefined;
    let hasText = false;

    for (let n = 1; n <= pdf.numPages; n++) {
      progress?.(`Читаем лист ${n} из ${pdf.numPages}…`);
      const sheet = await pdf.getPage(n);
      try {
        const view = sheet.getViewport({ scale: 1 });
        const { items } = await sheet.getTextContent();
        const content = items.map(t => t.str).join("").replace(/\s/g, "");
        const useful = /[а-яё]{3}|\d{2}-\d{4}-/i.test(content);
        const stamp = /разраб|провер|гип|контр|состав|утв\.|согласова|изм\.|стадия|\d{2}-\d{4}-/i.test(content);
        if (!useful) scans.push(n);
        // Keep original page numbers for source_page and the parser's title heuristics.
        if (!textDoc) {
          const fonts = await loadIulPdfFonts();
          textDoc = pageFor(undefined, view.width, view.height);
          textDoc.addFileToVFS("iul.ttf", fonts.normal);
          textDoc.addFont("iul.ttf", "IUL", "normal");
          textDoc.setFont("IUL", "normal");
        } else {
          pageFor(textDoc, view.width, view.height);
        }
        if (!useful || (n > 3 && !stamp)) continue;
        hasText = true;
        // Preserve word positions and widths. The parser pairs a role and surname by row.
        // No embedded drawings, signatures, attachments or PDF actions are copied.
        for (const item of items) {
          if (!item.str?.trim()) continue;
          const [a, b, c, d, x, y] = reader.Util.transform(view.transform, item.transform);
          const size = Math.hypot(c, d);
          if (!size || !Number.isFinite(size)) continue;
          const str = item.str.replace(/[\r\n\t]/g, " ");
          textDoc.setFontSize(size);
          const width = textDoc.getTextWidth(str);
          const horizontalScale = width && item.width ? item.width / width : 1;
          textDoc.text(str, x, y, { horizontalScale, angle: -Math.atan2(b, a) * 180 / Math.PI });
        }
      } finally {
        sheet.cleanup();
      }
    }
    progress?.("Распознаём документ и подписантов…");
    const text = hasText && textDoc ? await sendCopy(textDoc, file) : null;
    textDoc = undefined;
    // A watermark or a digital signature may be the only text above a scan.
    if (text && !text.signatures.length) {
      scans.length = 0;
      for (let n = 1; n <= pdf.numPages; n++) scans.push(n);
    }
    if (scans.length) {
      progress?.("Распознаём сканы…");
      try {
        const scan = await scanCopy(pdf, scans, file);
        return text ? mergeScans(text, scan, scans.includes(1)) : scan;
      } catch (error) {
        if (!text) throw error;
        text.warnings.push("Не удалось распознать сканированные листы. Проверьте поля и подписи.");
      }
    }
    if (!text) throw new Error("В PDF не найдено листов для распознавания.");
    return text;
  } finally {
    await task.destroy();
  }
}
