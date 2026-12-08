import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Profile } from "./types";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const BOTTOM = 54;
const TEXT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const INK = rgb(0.114, 0.114, 0.122);
const MUTED = rgb(0.431, 0.431, 0.451);

type Pen = { page: PDFPage; y: number };

export async function resumePdf(profile: Profile): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pen = startPage(doc);
  const name = pdfText(profile.fullName).trim() || pdfText(profile.targetTitle).trim() || "Resume";

  draw(doc, pen, name, bold, 18, INK, 4);
  const title = pdfText(profile.targetTitle).trim();
  if (title && title !== name) draw(doc, pen, title, regular, 11, INK, 3);
  const contact = [profile.location, profile.email, profile.phone].map((part) => pdfText(part).trim()).filter(Boolean).join(" | ");
  if (contact) drawWrapped(doc, pen, contact, regular, 10, MUTED, 2);
  const links = pdfText(profile.links).trim();
  if (links) drawWrapped(doc, pen, links, regular, 10, MUTED, 2);

  drawSection(doc, pen, "Summary", profile.summary, regular, bold);
  const skills = profile.skills.map((skill) => pdfText(skill).trim()).filter(Boolean).join(", ");
  drawSection(doc, pen, "Skills", skills, regular, bold);
  drawSection(doc, pen, "Experience", profile.experience, regular, bold);
  drawSection(doc, pen, "Projects", profile.projects, regular, bold);
  drawSection(doc, pen, "Education", profile.education, regular, bold);

  return doc.save();
}

export function resumeFileName(profile: Profile, company: string, role: string): string {
  const parts = [profile.fullName, company, role].map(fileSlug).filter(Boolean);
  const base = (parts.join("-") || "resume").slice(0, 80).replace(/-+$/g, "");
  return `${base || "resume"}.pdf`;
}

function drawSection(doc: PDFDocument, pen: Pen, title: string, body: string, regular: PDFFont, bold: PDFFont): void {
  const text = pdfText(body).trim();
  if (!text) return;
  room(doc, pen, 46);
  pen.y -= 12;
  draw(doc, pen, title.toUpperCase(), bold, 10, INK, 2);
  pen.page.drawLine({
    start: { x: MARGIN, y: pen.y + 2 },
    end: { x: PAGE_WIDTH - MARGIN, y: pen.y + 2 },
    thickness: 0.6,
    color: rgb(0.82, 0.82, 0.84),
  });
  pen.y -= 6;
  drawWrapped(doc, pen, text, regular, 10.5, INK, 3);
}

function drawWrapped(doc: PDFDocument, pen: Pen, text: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, leading: number): void {
  for (const line of wrap(text, font, size, TEXT_WIDTH)) {
    if (!line) {
      pen.y -= size * 0.45;
      continue;
    }
    draw(doc, pen, line, font, size, color, leading);
  }
}

function draw(doc: PDFDocument, pen: Pen, text: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, leading: number): void {
  room(doc, pen, size + leading);
  pen.page.drawText(text, { x: MARGIN, y: pen.y - size, size, font, color });
  pen.y -= size + leading;
}

function room(doc: PDFDocument, pen: Pen, height: number): void {
  if (pen.y - height >= BOTTOM) return;
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pen.page = page;
  pen.y = PAGE_HEIGHT - MARGIN;
}

function startPage(doc: PDFDocument): Pen {
  return { page: doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]), y: PAGE_HEIGHT - MARGIN };
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      for (const piece of breakWord(word, font, size, maxWidth)) {
        const next = current ? `${current} ${piece}` : piece;
        if (font.widthOfTextAtSize(next, size) <= maxWidth) {
          current = next;
          continue;
        }
        if (current) lines.push(current);
        current = piece;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function breakWord(word: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (font.widthOfTextAtSize(word, size) <= maxWidth) return [word];
  const parts: string[] = [];
  let current = "";
  for (const char of word) {
    const next = current + char;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
      continue;
    }
    if (current) parts.push(current);
    current = char;
  }
  if (current) parts.push(current);
  return parts;
}

export function pdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("\u2018", "'")
    .replaceAll("\u2019", "'")
    .replaceAll("\u201c", '"')
    .replaceAll("\u201d", '"')
    .replaceAll("\u2013", "-")
    .replaceAll("\u2014", "-")
    .replaceAll("\u2022", "-")
    .replaceAll("\u00a0", " ")
    .replaceAll("\u2026", "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function fileSlug(value: string): string {
  return pdfText(value)
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
