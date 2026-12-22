import { createRequire } from "node:module";
import path from "node:path";
import { AppError } from "./errors";

export const MAX_FILE = 5 * 1024 * 1024;
const MAX_PAGES = 15, OCR_PAGES = 4;

export type FileType = { ext: "pdf" | "docx" | "png" | "jpg" | "webp"; mime: string };

/** Identifies a file by its content. Names and browser-supplied types are not trusted. */
export function sniff(b: Buffer): FileType | null {
  if (b.subarray(0, 1024).includes("%PDF-")) return { ext: "pdf", mime: "application/pdf" };
  if (b.readUInt32BE(0) === 0x504b0304 && b.includes("word/document.xml")) return { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  if (b.readUInt32BE(0) === 0x89504e47) return { ext: "png", mime: "image/png" };
  if (b[0] === 0xff && b[1] === 0xd8) return { ext: "jpg", mime: "image/jpeg" };
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return { ext: "webp", mime: "image/webp" };
  return null;
}

export async function readUpload(file: unknown, allowed: FileType["ext"][]) {
  if (!(file instanceof File) || !file.size) throw new AppError("Choose a file to upload.");
  if (file.size > MAX_FILE) throw new AppError("The file is larger than 5 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  const type = data.length > 16 ? sniff(data) : null;
  if (!type || !allowed.includes(type.ext)) throw new AppError(`Upload a ${allowed.map((a) => a.toUpperCase()).join(" or ")} file.`);
  return { data, type, filename: file.name.replace(/[^\w .()-]+/g, "_").slice(-120) || `file.${type.ext}` };
}

/** Rejects archives that expand to an unreasonable size (zip bombs). */
function assertSafeZip(b: Buffer) {
  let total = 0;
  for (let i = b.indexOf("PK\x01\x02", 0, "latin1"); i >= 0 && i + 28 < b.length; i = b.indexOf("PK\x01\x02", i + 4, "latin1")) total += b.readUInt32LE(i + 24);
  if (total > 60 * 1024 * 1024) throw new AppError("This document is too large to open.");
}

export async function extractText(data: Buffer, ext: "pdf" | "docx"): Promise<{ text: string; ocr: boolean }> {
  try {
    if (ext === "docx") {
      assertSafeZip(data);
      const mammoth = (await import("mammoth")).default;
      const { value } = await mammoth.extractRawText({ buffer: data });
      return { text: clean(value), ocr: false };
    }
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(data));
    let text = "";
    for (let p = 1; p <= Math.min(pdf.numPages, MAX_PAGES); p++) {
      const content = await (await pdf.getPage(p)).getTextContent();
      let lastY: number | null = null;
      for (const it of content.items) {
        if (!("str" in it)) continue;
        const y = it.transform[5] as number;
        if (lastY !== null && Math.abs(y - lastY) > 3 && !text.endsWith("\n")) text += "\n";
        text += it.str;
        lastY = y;
        if (it.hasEOL) text += "\n";
      }
      text += "\n";
    }
    text = clean(text);
    if (text.replace(/\s/g, "").length >= 120) return { text, ocr: false };
    const scanned = clean(await ocr(data, Math.min(pdf.numPages, OCR_PAGES)));
    return { text: scanned.length > text.length ? scanned : text, ocr: true };
  } catch (e) {
    if (e instanceof AppError) throw e;
    console.error("[extract]", (e as Error).message);
    throw new AppError("We could not read this file. It may be damaged or password protected.");
  }
}

const clean = (s: string) => s.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 60_000);

/** Reads scanned PDFs on this server; images never leave it. */
async function ocr(data: Buffer, pages: number): Promise<string> {
  const { renderPageAsImage } = await import("unpdf");
  const { createWorker } = await import("tesseract.js");
  const lang = path.join(path.dirname(createRequire(path.join(process.cwd(), "package.json")).resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");
  const worker = await createWorker("eng", 1, { langPath: lang, gzip: true, cacheMethod: "none" });
  try {
    const out: string[] = [];
    for (let p = 1; p <= pages; p++) {
      const img = await renderPageAsImage(new Uint8Array(data), p, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
      out.push((await worker.recognize(Buffer.from(img))).data.text);
    }
    return out.join("\n");
  } finally {
    await worker.terminate();
  }
}
