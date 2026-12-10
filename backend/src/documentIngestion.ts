import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import pdf from "pdf-parse";
import { config } from "./config.js";
import { embedTexts } from "./gemini.js";

const MAX_CHUNK_CHARS = 1_200;
const CHUNK_OVERLAP_CHARS = 200;

export class DocumentInputError extends Error {
  status = 400;
}

export type DocumentChunk = {
  pageStart: number;
  pageEnd: number;
  kind: "text" | "table";
  content: string;
};

function clean(text: string) {
  return text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function isTable(lines: string[]) {
  const rows = lines.filter((line) => line.trim());
  const tabularRows = rows.filter((line) => (line.includes("\t") || line.includes("|") || /\s{2,}/.test(line)));
  return rows.length >= 2 && tabularRows.length >= 2;
}

function chunkText(text: string, page: number): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + MAX_CHUNK_CHARS);
    if (end < text.length) {
      const boundary = text.lastIndexOf("\n", end);
      if (boundary > start + MAX_CHUNK_CHARS / 2) end = boundary;
    }
    const content = text.slice(start, end).trim();
    if (content) chunks.push({ pageStart: page, pageEnd: page, kind: "text", content });
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP_CHARS, start + 1);
  }
  return chunks;
}

export function makeChunks(pageTexts: string[]): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  for (let index = 0; index < pageTexts.length; index += 1) {
    const page = index + 1;
    const text = clean(pageTexts[index]);
    if (!text) continue;
    const lines = text.split("\n");
    if (isTable(lines)) {
      chunks.push({ pageStart: page, pageEnd: page, kind: "table", content: text });
    } else {
      chunks.push(...chunkText(text, page));
    }
  }
  return chunks;
}

async function parsePages(buffer: Buffer) {
  const pages: string[] = [];
  const parsed = await pdf(buffer, {
    pagerender: async (page) => {
      const content = await page.getTextContent();
      const lines: Array<{ y: number; items: Array<{ x: number; width: number; text: string }> }> = [];
      for (const item of content.items) {
        const text = item.str ?? "";
        const x = item.transform?.[4] ?? 0;
        const y = item.transform?.[5] ?? 0;
        const line = lines.find((candidate) => Math.abs(candidate.y - y) < 2);
        if (line) line.items.push({ x, width: item.width ?? 0, text });
        else lines.push({ y, items: [{ x, width: item.width ?? 0, text }] });
      }
      const text = lines
        .sort((a, b) => b.y - a.y)
        .map((line) => {
          const items = line.items.sort((a, b) => a.x - b.x);
          let right = -Infinity;
          return items
            .map((item) => {
              const separator = item.x - right > 12 ? "  " : " ";
              right = item.x + item.width;
              return `${separator}${item.text}`;
            })
            .join("")
            .trim();
        })
        .filter(Boolean)
        .join("\n");
      pages.push(text);
      return text;
    },
  });
  if (pages.length === 0 && parsed.text.trim()) pages.push(...parsed.text.split(/\f/));
  return { pages, pageCount: parsed.numpages };
}

function isPdf(buffer: Buffer) {
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

export async function ingestPdf(input: { buffer: Buffer; userId: string; filename: string }) {
  if (!isPdf(input.buffer)) throw new DocumentInputError("Only valid PDF files are supported");
  let parsed: { pages: string[]; pageCount: number };
  try {
    parsed = await parsePages(input.buffer);
  } catch {
    throw new DocumentInputError("The PDF could not be parsed");
  }
  const chunks = makeChunks(parsed.pages);
  if (chunks.length === 0) {
    throw new DocumentInputError("Scanned PDFs are not supported; upload a text-based PDF");
  }
  const embeddings = await embedTexts(chunks.map((chunk) => chunk.content), "document");
  const id = crypto.randomUUID();
  const directory = path.resolve(config.DOCUMENT_STORAGE_DIR, input.userId);
  const storagePath = path.join(directory, `${id}.pdf`);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(storagePath, input.buffer, { flag: "wx" });
  return { id, filename: input.filename, pageCount: parsed.pageCount, storagePath, contentHash: crypto.createHash("sha256").update(input.buffer).digest("hex"), chunks, embeddings };
}

export async function removeStoredDocument(storagePath: string | null | undefined) {
  if (!storagePath) return;
  try {
    await fs.unlink(storagePath);
  } catch (err) {
    if ((err as { code?: string }).code !== "ENOENT") throw err;
  }
}
