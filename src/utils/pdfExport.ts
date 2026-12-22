import { jsPDF } from 'jspdf';
import type { RulesetItem } from '../types';

export interface PdfExportOptions {
  edition: 'All' | 'V06' | 'V07-Draft';
  includeDrafts: boolean;
  includeEnglish: boolean;
  includeCoverSummary: boolean;
}

export interface PdfExportResult {
  filename: string;
  pageCount: number;
  itemCount: number;
}

function drawVectorVaCrest(doc: jsPDF, x: number, y: number, w: number): void {
  const h = w * 1.15;
  const cx = x + w / 2;
  const midY = y + h * 0.62;
  const botY = y + h;

  // Outer crest accent rim (#A52A2A)
  doc.setFillColor(165, 42, 42);
  doc.triangle(x, y, x + w, y, x + w, midY, 'F');
  doc.triangle(x, y, x + w, midY, x, midY, 'F');
  doc.triangle(x, midY, x + w, midY, cx, botY, 'F');

  // Inner left half (#800020)
  const pad = w * 0.08;
  const ix = x + pad;
  const iy = y + pad;
  const iw = w - pad * 2;
  const imidY = y + h * 0.6;
  const ibotY = botY - pad * 1.1;

  doc.setFillColor(128, 0, 32);
  doc.rect(ix, iy, iw / 2, imidY - iy, 'F');
  doc.triangle(ix, imidY, cx, imidY, cx, ibotY, 'F');

  // Inner right half (#650016)
  doc.setFillColor(101, 0, 22);
  doc.rect(cx, iy, iw / 2, imidY - iy, 'F');
  doc.triangle(cx, imidY, ix + iw, imidY, cx, ibotY, 'F');

  // Crisp inner white shield contour
  const cPad = w * 0.14;
  const cx1 = x + cPad;
  const cx2 = x + w - cPad;
  const cy1 = y + cPad;
  const cmidY = y + h * 0.58;
  const cbotY = botY - cPad * 1.25;

  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.35);
  doc.line(cx1, cy1, cx2, cy1);
  doc.line(cx2, cy1, cx2, cmidY);
  doc.line(cx2, cmidY, cx, cbotY);
  doc.line(cx, cbotY, cx1, cmidY);
  doc.line(cx1, cmidY, cx1, cy1);

  // Bold calligraphic VA monogram in center
  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(w * 0.95);
  doc.text('VA', cx, y + h * 0.53, { align: 'center' });
}

export function publishRulesToPdf(
  items: RulesetItem[],
  options: PdfExportOptions,
  authorName: string
): PdfExportResult {
  const filtered = items.filter((item) => {
    const editionMatch = options.edition === 'All' || item.version === options.edition;
    const draftMatch = options.includeDrafts || (item.status !== 'Draft' && item.status !== 'Under Review');
    return editionMatch && draftMatch;
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage();
      y = 20;
    }
  };

  // Document Header
  drawVectorVaCrest(doc, margin, 14, 13);

  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(128, 0, 32);
  doc.text('CODEX — VORTEX ADVENTURES', margin + 17, 21.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(68, 68, 68);
  doc.text(
    `Edition: ${options.edition}  •  Compiled by: ${authorName}  •  Date: ${new Date().toISOString().slice(0, 10)}`,
    margin + 17,
    27.5
  );

  doc.setDrawColor(128, 0, 32);
  doc.setLineWidth(0.5);
  doc.line(margin, 33, pageWidth - margin, 33);
  y = 40;

  if (options.includeCoverSummary) {
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(28, 25, 23);
    doc.text('Official Ruleset Publication Summary', margin, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(68, 68, 68);
    const intro =
      'Codex is the Vortex Adventures ruleset hub for versioned rulings, committee reviews, reference calculators, and campaign records. This compiled rulebook respects Regel en Uitzondering (specific rulings supersede general mechanics).';
    const introLines = doc.splitTextToSize(intro, maxWidth);
    doc.text(introLines, margin, y);
    y += introLines.length * 4.5 + 4;

    const publishedCount = filtered.filter((i) => i.status === 'Published').length;
    const approvedCount = filtered.filter((i) => i.status === 'Approved').length;
    const reviewOrDraftCount = filtered.filter(
      (i) => i.status === 'Draft' || i.status === 'Under Review'
    ).length;

    doc.setFillColor(250, 249, 247);
    doc.setDrawColor(235, 230, 223);
    doc.rect(margin, y, maxWidth, 14, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(28, 25, 23);
    doc.text(
      `Total Rulings: ${filtered.length}   |   Published Canon: ${publishedCount}   |   Approved: ${approvedCount}   |   Draft/Review: ${reviewOrDraftCount}`,
      margin + 4,
      y + 8.5
    );
    y += 22;
  }

  // Group by category
  const categories = Array.from(new Set(filtered.map((item) => item.category)));

  if (filtered.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(120, 113, 108);
    doc.text('No ruleset items matched the selected edition and draft filter criteria.', margin, y);
  }

  for (const category of categories) {
    const groupItems = filtered.filter((i) => i.category === category);
    ensureSpace(16);

    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(128, 0, 32);
    doc.text(category.toUpperCase(), margin, y);
    y += 2.5;
    doc.setDrawColor(165, 42, 42);
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;

    for (const item of groupItems) {
      const nlLines = doc.splitTextToSize(item.contentNl, maxWidth);
      const enLines = options.includeEnglish ? doc.splitTextToSize(`EN: ${item.contentEn}`, maxWidth) : [];
      const blockHeight = 14 + nlLines.length * 4.4 + (enLines.length > 0 ? enLines.length * 4.1 + 3 : 0);
      ensureSpace(Math.min(blockHeight, 48));

      // Code + Status + Edition line
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(128, 0, 32);
      doc.text(`${item.code}  •  ${item.version}  •  [${item.status.toUpperCase()}]  •  ${item.sourceBook}`, margin, y);
      y += 4.5;

      // Dutch Title
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(28, 25, 23);
      doc.text(item.titleNl, margin, y);
      y += 5;

      // Dutch Rule Body
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(68, 68, 68);
      for (const line of nlLines) {
        ensureSpace(5.5);
        doc.text(line, margin, y);
        y += 4.4;
      }

      if (options.includeEnglish && item.contentEn) {
        y += 1.5;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.8);
        doc.setTextColor(100, 95, 90);
        for (const line of enLines) {
          ensureSpace(5);
          doc.text(line, margin, y);
          y += 4.1;
        }
      }

      y += 5;
    }
  }

  // Footers on all pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(235, 230, 223);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 113, 108);
    doc.text('Codex • Vortex Adventures Ruleset Hub', margin, pageHeight - 8);
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `Codex_VA_Ruleset_${options.edition}_${stamp}.pdf`;
  doc.save(filename);

  return {
    filename,
    pageCount,
    itemCount: filtered.length,
  };
}
