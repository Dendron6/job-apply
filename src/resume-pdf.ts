import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Profile } from "./types";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const BOTTOM = 48;
const TEXT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const INK = rgb(0.12, 0.13, 0.16);
const MUTED = rgb(0.36, 0.39, 0.44);
const RULE = rgb(0.76, 0.78, 0.81);

const ASCENT = 0.72;
const DESCENT = 0.22;
const BODY = 10.5;

type Pen = { page: PDFPage; y: number };
type Block = { title: string[]; bullets: string[] };

export async function resumePdf(profile: Profile): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pen = startPage(doc);
  const name = pdfText(profile.fullName).trim() || pdfText(profile.targetTitle).trim() || "Resume";

  drawWrapped(doc, pen, name, bold, 20, INK, 0, 5);
  const title = pdfText(profile.targetTitle).trim();
  if (title && title !== name) drawWrapped(doc, pen, title, regular, 11, MUTED, 0, 3);
  const contact = [profile.location, profile.email, profile.phone].map((part) => pdfText(part).trim()).filter(Boolean).join("  |  ");
  if (contact) drawWrapped(doc, pen, contact, regular, 9.5, MUTED, 0, 2);
  const links = pdfText(profile.links).trim();
  if (links) drawWrapped(doc, pen, links, regular, 9.5, MUTED, 0, 2);
  pen.y -= 8;
  rule(pen, 0.9);
  pen.y -= 14;

  drawProseSection(doc, pen, "Summary", profile.summary, regular, bold);
  drawSkills(doc, pen, profile.skills, regular, bold);
  drawEntries(doc, pen, "Experience", profile.experience, regular, bold);
  drawEntries(doc, pen, "Projects", profile.projects, regular, bold);
  drawEntries(doc, pen, "Education", profile.education, regular, bold);
  numberPages(doc, regular);

  return doc.save();
}

export function resumeFileName(profile: Profile, company: string, role: string): string {
  const parts = [profile.fullName, company, role].map(fileSlug).filter(Boolean);
  const base = (parts.join("-") || "resume").slice(0, 80).replace(/-+$/g, "");
  return `${base || "resume"}.pdf`;
}

function drawProseSection(doc: PDFDocument, pen: Pen, title: string, body: string, regular: PDFFont, bold: PDFFont): void {
  const text = pdfText(body).trim();
  if (!text) return;
  beginSection(doc, pen, title, bold);
  drawProse(doc, pen, text, regular);
}

function drawSkills(doc: PDFDocument, pen: Pen, skills: string[], regular: PDFFont, bold: PDFFont): void {
  const clean = skills.map((skill) => pdfText(skill).trim()).filter(Boolean);
  if (clean.length === 0) return;
  beginSection(doc, pen, "Skills", bold);
  for (const line of skillLines(clean, regular, BODY, TEXT_WIDTH)) {
    drawLine(doc, pen, line, regular, BODY, INK, MARGIN, 3);
  }
}

function drawEntries(doc: PDFDocument, pen: Pen, title: string, body: string, regular: PDFFont, bold: PDFFont): void {
  const blocks = entries(body);
  if (blocks.length === 0) return;
  beginSection(doc, pen, title, bold);
  blocks.forEach((block, index) => {
    if (index > 0) pen.y -= 10;
    room(doc, pen, 40);
    if (isProse(block)) {
      drawProse(doc, pen, block.title.join("\n"), regular);
      return;
    }
    const [role, ...meta] = block.title;
    if (role) drawWrapped(doc, pen, role, bold, 11, INK, 0, 2);
    for (const line of meta) drawWrapped(doc, pen, line, regular, BODY, MUTED, 0, 2);
    for (const bullet of block.bullets) drawBullet(doc, pen, bullet, regular);
  });
}

function beginSection(doc: PDFDocument, pen: Pen, title: string, bold: PDFFont): void {
  const page = pen.page;
  room(doc, pen, 58);
  if (pen.page === page) pen.y -= 12;
  drawLine(doc, pen, title.toUpperCase(), bold, 9.5, INK, MARGIN, 4);
  rule(pen, 0.6);
  pen.y -= 8;
}

function drawProse(doc: PDFDocument, pen: Pen, text: string, font: PDFFont): void {
  for (const paragraph of text.split("\n")) {
    if (!paragraph.trim()) {
      if (pen.y - 8 >= BOTTOM) pen.y -= 8;
      continue;
    }
    drawWrapped(doc, pen, paragraph.trim(), font, BODY, INK, 0, 3);
  }
}

function drawBullet(doc: PDFDocument, pen: Pen, text: string, font: PDFFont): void {
  const lines = wrap(text, font, BODY, TEXT_WIDTH - 14);
  lines.forEach((line, index) => {
    const gap = index === lines.length - 1 ? 2.4 : 1.6;
    const baseline = openLine(doc, pen, BODY, gap);
    if (index === 0) {
      pen.page.drawCircle({ x: MARGIN + 2.6, y: baseline + BODY * 0.28, size: 1.15, color: INK });
    }
    pen.page.drawText(line, { x: MARGIN + 14, y: baseline, size: BODY, font, color: INK });
  });
}

function drawWrapped(
  doc: PDFDocument,
  pen: Pen,
  text: string,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>,
  indent: number,
  gap: number,
): void {
  for (const line of wrap(text, font, size, TEXT_WIDTH - indent)) {
    drawLine(doc, pen, line, font, size, color, MARGIN + indent, gap);
  }
}

function drawLine(
  doc: PDFDocument,
  pen: Pen,
  text: string,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>,
  x: number,
  gap: number,
): void {
  const baseline = openLine(doc, pen, size, gap);
  if (text) pen.page.drawText(text, { x, y: baseline, size, font, color });
}

function openLine(doc: PDFDocument, pen: Pen, size: number, gap: number): number {
  room(doc, pen, size * (ASCENT + DESCENT) + gap);
  const baseline = pen.y - size * ASCENT;
  pen.y = baseline - size * DESCENT - gap;
  return baseline;
}

function rule(pen: Pen, thickness: number): void {
  pen.page.drawLine({
    start: { x: MARGIN, y: pen.y },
    end: { x: PAGE_WIDTH - MARGIN, y: pen.y },
    thickness,
    color: RULE,
  });
}

function room(doc: PDFDocument, pen: Pen, height: number): void {
  if (pen.y - height >= BOTTOM) return;
  pen.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pen.y = PAGE_HEIGHT - MARGIN;
}

function startPage(doc: PDFDocument): Pen {
  return { page: doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]), y: PAGE_HEIGHT - MARGIN };
}

function numberPages(doc: PDFDocument, font: PDFFont): void {
  const pages = doc.getPages();
  if (pages.length < 2) return;
  for (const [index, page] of pages.entries()) {
    const label = String(index + 1);
    const width = font.widthOfTextAtSize(label, 8);
    page.drawText(label, { x: PAGE_WIDTH - MARGIN - width, y: 30, size: 8, font, color: MUTED });
  }
}

function entries(raw: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const start = (): Block => {
    current = { title: [], bullets: [] };
    blocks.push(current);
    return current;
  };
  for (const rawLine of pdfText(raw).split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      current = null;
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      const block = current ?? start();
      if (bullet[1]) block.bullets.push(bullet[1]);
      continue;
    }
    if (current?.bullets.length) current = null;
    (current ?? start()).title.push(line);
  }
  return blocks.filter((block) => block.title.length > 0 || block.bullets.length > 0);
}

function isProse(block: Block): boolean {
  if (block.bullets.length > 0) return false;
  return block.title.length >= 4 || block.title.join(" ").length > 180;
}

function skillLines(skills: string[], font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const skill of skills) {
    for (const piece of breakWord(skill, font, size, maxWidth)) {
      const next = current ? `${current}   |   ${piece}` : piece;
      if (current && font.widthOfTextAtSize(next, size) > maxWidth) {
        lines.push(current);
        current = piece;
        continue;
      }
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  const words = text.split(/\s+/).filter(Boolean);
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
