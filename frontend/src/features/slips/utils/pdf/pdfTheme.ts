import type jsPDF from "jspdf";
import type { UserOptions } from "jspdf-autotable";

import sustLogo from "@/assets/sust-logo.png?inline";
import { formatDate, formatDateTime } from "@/shared/utils/date";

import type { PdfImage } from "./pdfImages";

/**
 * The one look of every printed slip, the same as the requisition view on screen: the masthead
 * (logo, university line, bold uppercase title with a rule, application number and status on the
 * right), uppercase section headings with a light divider, two-column label-over-value fields with a
 * rule under each, a ruled table for the journey, signature boxes of the on-screen size, and a
 * footer on every page. White page, no filled bands, so slips print cleanly.
 */
export const PDF_COLORS = {
  ink: [15, 23, 42] as [number, number, number], // #0F172A form-ink
  muted: [100, 116, 139] as [number, number, number], // #64748B form-muted
  rule: [226, 232, 240] as [number, number, number], // #E2E8F0 form-rule
  field: [248, 250, 252] as [number, number, number], // #F8FAFC form-band
  success: [21, 128, 61] as [number, number, number], // #15803D
  error: [185, 28, 28] as [number, number, number], // #B91C1C
  errorSoft: [254, 226, 226] as [number, number, number], // #FEE2E2
  warning: [180, 83, 9] as [number, number, number], // #B45309
};

export type PdfTone = "ink" | "success" | "error" | "warning";

export const MARGIN = 14;
/** Room kept free above the footer rule. */
const FOOTER_SPACE = 24;

/** Logo height in mm; width follows the 250 x 272 source aspect ratio. */
const LOGO_H = 20;
const LOGO_W = (LOGO_H * 250) / 272;

/** A signature box: 44 x 18 mm, the proportions of the 176 x 72 px box on screen. */
export const SIGNATURE_W = 44;
export const SIGNATURE_H = 18;

/**
 * The PDF's standard fonts only cover Windows-1252, so characters outside it (the arrow the app
 * uses between stops) are written in a form that prints.
 */
export function pdfText(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replace(/→/g, "->").replace(/[‐‑]/g, "-");
}

/** A calendar date as the app shows it ("10 Dec 2026"). */
export const pdfDate = (value: string | null | undefined) => formatDate(value);

/** "10 Dec 2026" or "10 Dec 2026 – 12 Dec 2026", as the Date field on screen. */
export function pdfDateRange(start: string | null | undefined, end: string | null | undefined) {
  if (!start) return "—";
  const from = pdfDate(start);
  const to = pdfDate(end || start);
  return from === to ? from : `${from} – ${to}`;
}

export function toneColor(tone: PdfTone): [number, number, number] {
  return tone === "success"
    ? PDF_COLORS.success
    : tone === "error"
      ? PDF_COLORS.error
      : tone === "warning"
        ? PDF_COLORS.warning
        : PDF_COLORS.ink;
}

/** The colour a trip or slip status is printed in, as its badge on screen. */
export function statusTone(status: string): PdfTone {
  if (/approved|completed|active/i.test(status)) return "success";
  if (/rejected|superseded/i.test(status)) return "error";
  if (/pending|requested|forwarded|recommend/i.test(status)) return "warning";
  return "ink";
}

interface HeaderOptions {
  applicationNo: string;
  /** Printed under the application number, in the colour of its badge. */
  status?: string;
}

/** Masthead, as `GovFormMasthead` on screen. Returns the y where the body starts. */
export function drawHeader(doc: jsPDF, title: string, { applicationNo, status }: HeaderOptions) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const right = pageWidth - MARGIN;

  doc.addImage(sustLogo, "PNG", MARGIN, 12, LOGO_W, LOGO_H);
  const textX = MARGIN + LOGO_W + 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.muted);
  doc.text("Shahjalal University of Science and Technology  ·  Transport Wing", textX, 18);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...PDF_COLORS.ink);
  const upper = title.toUpperCase();
  doc.text(upper, textX, 27);

  // Dark rule directly under the title, same width as the text.
  doc.setDrawColor(...PDF_COLORS.ink);
  doc.setLineWidth(0.6);
  doc.line(textX, 29, textX + doc.getTextWidth(upper), 29);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.muted);
  doc.text("Application No.", right, 18, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...PDF_COLORS.ink);
  doc.text(applicationNo, right, 24.5, { align: "right" });

  if (status) {
    doc.setFontSize(8.5);
    doc.setTextColor(...toneColor(statusTone(status)));
    doc.text(status.toUpperCase(), right, 30, { align: "right" });
  }

  doc.setFont("helvetica", "normal");
  doc.setLineWidth(0.2);
  return 42;
}

/**
 * A superseded slip: a red notice under the masthead and a faint diagonal word across every page,
 * so a printed copy can never pass for the current one (FRD §21).
 */
export function drawSupersededNotice(doc: jsPDF, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setDrawColor(...PDF_COLORS.error);
  doc.setFillColor(...PDF_COLORS.errorSoft);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN, y - 5, pageWidth - 2 * MARGIN, 9, 1.5, 1.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...PDF_COLORS.error);
  doc.text("Superseded — see new slip", pageWidth / 2, y + 0.6, { align: "center" });

  doc.setFont("helvetica", "normal");
  return y + 12;
}

function drawWatermark(doc: jsPDF, word: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  // Drawn after the page's content, so it is see-through: the text under it stays readable.
  doc.saveGraphicsState();
  doc.setGState(doc.GState({ opacity: 0.12 }));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(72);
  doc.setTextColor(...PDF_COLORS.error);
  doc.text(word, pageWidth / 2, pageHeight / 2 + 20, { align: "center", angle: 35 });
  doc.restoreGraphicsState();
  doc.setFont("helvetica", "normal");
}

/** Starts a new page when `height` mm would run into the footer; returns the y to draw at. */
export function ensureSpace(doc: jsPDF, y: number, height: number): number {
  if (y + height <= doc.internal.pageSize.getHeight() - FOOTER_SPACE) return y;
  doc.addPage();
  return 20;
}

/** Uppercase bold section heading with a full-width light divider, as on screen. */
export function drawSectionHeading(doc: jsPDF, text: string, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  y = ensureSpace(doc, y, 20);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...PDF_COLORS.ink);
  doc.text(text.toUpperCase(), MARGIN, y);

  doc.setDrawColor(...PDF_COLORS.rule);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, y + 2.5, pageWidth - MARGIN, y + 2.5);

  doc.setFont("helvetica", "normal");
  return y + 8.5;
}

/** One field: `wide` spans both columns (a purpose, an address). */
export interface PdfField {
  label: string;
  value: string | null | undefined;
  wide?: boolean;
}

/**
 * Fields two to a row, each a small muted label over the value with a light rule under it, as the
 * read-only fields of the view. A field without a value is left out, as on screen.
 */
export function drawFields(doc: jsPDF, fields: PdfField[], y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 8;
  const columnWidth = (pageWidth - 2 * MARGIN - gap) / 2;
  const shown = fields.filter((field) => field.value);

  let column = 0;
  let rowHeight = 0;
  const flushRow = () => {
    y += rowHeight;
    column = 0;
    rowHeight = 0;
  };

  for (const field of shown) {
    if (field.wide && column === 1) flushRow();
    const width = field.wide ? pageWidth - 2 * MARGIN : columnWidth;
    const x = MARGIN + column * (columnWidth + gap);

    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(pdfText(field.value), width) as string[];
    const height = 5 + lines.length * 4.4 + 3.5;
    if (column === 0) y = ensureSpace(doc, y, height);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.muted);
    doc.text(field.label, x, y);

    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_COLORS.ink);
    doc.text(lines, x, y + 4.6);

    doc.setDrawColor(...PDF_COLORS.rule);
    doc.setLineWidth(0.2);
    doc.line(x, y + height - 2.5, x + width, y + height - 2.5);

    rowHeight = Math.max(rowHeight, height + 1.5);
    if (field.wide || column === 1) flushRow();
    else column = 1;
  }
  if (column === 1) flushRow();
  return y + 3;
}

/** Table styling of every slip's journey: light header, thin rules, ink text. */
export function tableStyle(): Partial<UserOptions> {
  return {
    theme: "grid",
    headStyles: {
      fillColor: PDF_COLORS.field,
      textColor: PDF_COLORS.ink,
      fontStyle: "bold",
      fontSize: 8,
      lineColor: PDF_COLORS.rule,
      lineWidth: 0.2,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: PDF_COLORS.ink,
      lineColor: PDF_COLORS.rule,
      lineWidth: 0.2,
    },
    styles: { cellPadding: 2.5, valign: "top", overflow: "linebreak" },
    margin: { left: MARGIN, right: MARGIN, bottom: FOOTER_SPACE },
  };
}

/** Where the last journey table ended. */
export function afterTable(doc: jsPDF, fallback: number): number {
  const end = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  return (end ?? fallback) + 10;
}

/** One signature box, as `SignatureBox` on screen. */
export interface PdfSignature {
  /** What it is for, above the box: "Requester's signature". */
  label: string;
  /** The person, under the box. */
  name?: string | null;
  /** A date or designation after the name. */
  detail?: string | null;
  image?: PdfImage | undefined;
  /** Text inside an empty box: "No signature on file" for a stored one, blank to sign by hand. */
  emptyText?: string;
}

/** Signature boxes side by side, each with its label above and the name under it. */
export function drawSignatures(doc: jsPDF, signatures: PdfSignature[], y: number): number {
  const step = SIGNATURE_W + 18;
  y = ensureSpace(doc, y, SIGNATURE_H + 18);

  signatures.forEach((signature, index) => {
    const x = MARGIN + index * step;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.muted);
    doc.text(signature.label, x, y);

    const boxY = y + 2;
    doc.setDrawColor(...PDF_COLORS.rule);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, boxY, SIGNATURE_W, SIGNATURE_H, 1.2, 1.2, "S");

    if (signature.image) {
      doc.addImage(
        signature.image.dataUrl,
        signature.image.format,
        x + 1,
        boxY + 1,
        SIGNATURE_W - 2,
        SIGNATURE_H - 2,
      );
    } else if (signature.emptyText) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.5);
      doc.text(signature.emptyText, x + SIGNATURE_W / 2, boxY + SIGNATURE_H / 2 + 1, {
        align: "center",
      });
    }

    const caption = [signature.name, signature.detail].filter(Boolean).join("  ·  ");
    if (caption) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.ink);
      const lines = doc.splitTextToSize(pdfText(caption), step - 4) as string[];
      doc.text(lines, x, boxY + SIGNATURE_H + 4.5);
    }
  });

  doc.setFont("helvetica", "normal");
  return y + SIGNATURE_H + 16;
}

interface FooterOptions {
  /** When the slip's data was taken (the server's time), not when the PDF was drawn. */
  generatedAt: string;
  /** Printed faintly across every page, e.g. "SUPERSEDED". */
  watermark?: string;
}

/** Footer on every page: system and generated time on the left, page x of y on the right. */
export function drawFooter(doc: jsPDF, { generatedAt, watermark }: FooterOptions) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();

  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    if (watermark) drawWatermark(doc, watermark);

    doc.setDrawColor(...PDF_COLORS.rule);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, pageHeight - 16, pageWidth - MARGIN, pageHeight - 16);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.muted);
    doc.text(`SUST Transit  ·  Generated ${formatDateTime(generatedAt)}`, MARGIN, pageHeight - 10);
    doc.text(`Page ${page} of ${total}`, pageWidth - MARGIN, pageHeight - 10, {
      align: "right",
    });
  }
}
