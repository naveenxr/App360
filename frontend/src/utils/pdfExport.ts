import { AssistantCsvExportBlock, AssistantReportBlock } from '../types/assistant';

const PAGE_WIDTH = 612; // US Letter 8.5in * 72pt
const PAGE_HEIGHT = 792; // US Letter 11in * 72pt
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const sanitizePdfText = (input: unknown): string => {
  const str = String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ');
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
};

const wrapText = (raw: string, maxCharsPerLine: number): string[] => {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return ['-'];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length > maxCharsPerLine) {
        lines.push(word.slice(0, maxCharsPerLine - 1) + '-');
        current = word.slice(maxCharsPerLine - 1);
      } else {
        current = word;
      }
      continue;
    }

    if ((current + ' ' + word).length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine - 1) + '-' : word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const truncateCell = (val: unknown, maxChars: number): string => {
  const str = String(val ?? '-').replace(/\s+/g, ' ').trim();
  if (str.length <= maxChars) return str;
  if (maxChars <= 3) return str.slice(0, maxChars);
  return `${str.slice(0, maxChars - 2)}..`;
};

const TONE_RGB: Record<string, { fill: string; border: string; text: string }> = {
  critical: { fill: '0.996 0.949 0.949', border: '0.937 0.267 0.267', text: '0.863 0.149 0.149' },
  major: { fill: '1.000 0.969 0.929', border: '0.976 0.451 0.086', text: '0.918 0.345 0.047' },
  warning: { fill: '1.000 0.984 0.922', border: '0.961 0.620 0.043', text: '0.851 0.467 0.024' },
  success: { fill: '0.925 0.992 0.961', border: '0.086 0.639 0.290', text: '0.086 0.639 0.290' },
  info: { fill: '0.957 0.941 0.992', border: '0.486 0.227 0.929', text: '0.427 0.157 0.851' },
  default: { fill: '0.969 0.965 0.988', border: '0.831 0.808 0.898', text: '0.129 0.106 0.208' },
};

/**
 * Builds a standards-compliant multi-page PDF 1.4 binary Uint8Array
 * from any App360 AI Copilot report payload without external runtime dependencies.
 */
export function buildReportPdfBytes(report: AssistantReportBlock): Uint8Array {
  const pages: string[][] = [[]];
  let pageIdx = 0;
  let y = PAGE_HEIGHT;

  const pushCmd = (cmd: string) => {
    pages[pageIdx].push(cmd);
  };

  const drawText = (
    text: unknown,
    x: number,
    posY: number,
    size: number,
    bold = false,
    rgb = '0.114 0.094 0.188'
  ) => {
    const font = bold ? '/F2' : '/F1';
    pushCmd(
      `BT ${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(2)} ${posY.toFixed(2)} Tm (${sanitizePdfText(
        text
      )}) Tj ET`
    );
  };

  const drawRect = (
    x: number,
    bottomY: number,
    w: number,
    h: number,
    fillRgb?: string,
    strokeRgb?: string,
    lineWidth = 0.6
  ) => {
    pushCmd('q');
    if (fillRgb) pushCmd(`${fillRgb} rg`);
    if (strokeRgb) {
      pushCmd(`${strokeRgb} RG`);
      pushCmd(`${lineWidth} w`);
    }
    pushCmd(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) pushCmd('B');
    else if (fillRgb) pushCmd('f');
    else if (strokeRgb) pushCmd('S');
    pushCmd('Q');
  };

  const startFirstPageHeader = () => {
    // Deep Violet Enterprise Header Banner
    drawRect(0, PAGE_HEIGHT - 76, PAGE_WIDTH, 76, '0.090 0.082 0.169');
    drawRect(0, PAGE_HEIGHT - 79, PAGE_WIDTH, 3, '0.486 0.227 0.929');

    drawText('APP360  |  CARRIER-GRADE NOC & AIOPS', MARGIN_X, PAGE_HEIGHT - 25, 8.5, true, '0.769 0.710 0.992');
    drawText(truncateCell(report.title, 68), MARGIN_X, PAGE_HEIGHT - 46, 15.5, true, '1 1 1');
    drawText(
      truncateCell(report.scopeSummary || 'Verified App360 Telemetry Report', 96),
      MARGIN_X,
      PAGE_HEIGHT - 64,
      9,
      false,
      '0.816 0.792 0.902'
    );

    const tsLabel = report.generatedAt
      ? new Date(report.generatedAt).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
      : new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
    drawText(tsLabel, PAGE_WIDTH - MARGIN_X - 115, PAGE_HEIGHT - 25, 8, false, '0.769 0.710 0.992');

    y = PAGE_HEIGHT - 96;
  };

  const addNewPage = (continuationHeading?: string) => {
    pages.push([]);
    pageIdx += 1;
    drawRect(0, PAGE_HEIGHT - 38, PAGE_WIDTH, 38, '0.090 0.082 0.169');
    drawRect(0, PAGE_HEIGHT - 40, PAGE_WIDTH, 2, '0.486 0.227 0.929');
    drawText(
      `APP360 REPORT  -  ${truncateCell(report.title, 65)}`,
      MARGIN_X,
      PAGE_HEIGHT - 24,
      9.5,
      true,
      '1 1 1'
    );
    y = PAGE_HEIGHT - 60;
    if (continuationHeading) {
      drawText(continuationHeading, MARGIN_X, y, 10, true, '0.486 0.227 0.929');
      y -= 16;
    }
  };

  startFirstPageHeader();

  // Summary Metrics Cards Grid (2 columns or up to 4 cards per row)
  const metrics = report.summaryMetrics || [];
  if (metrics.length > 0) {
    const cols = Math.min(metrics.length, 4);
    const gap = 8;
    const cardW = (CONTENT_WIDTH - gap * (cols - 1)) / cols;
    const cardH = 44;

    metrics.slice(0, 8).forEach((m, idx) => {
      const colIndex = idx % cols;
      if (idx > 0 && colIndex === 0) {
        y -= cardH + gap;
      }
      if (y - cardH < 56) {
        addNewPage('Summary Metrics (continued)');
      }

      const cardX = MARGIN_X + colIndex * (cardW + gap);
      const tone = TONE_RGB[m.tone || 'default'] || TONE_RGB.default;
      drawRect(cardX, y - cardH, cardW, cardH, tone.fill, tone.border, 0.7);
      drawText(truncateCell(m.label, 22), cardX + 8, y - 16, 7.5, true, '0.396 0.376 0.490');
      drawText(truncateCell(String(m.value), 16), cardX + 8, y - 33, 12.5, true, tone.text);
    });

    y -= cardH + 18;
  }

  // Telemetry Table
  const columns = report.columns || [];
  const rows = report.rows || [];

  if (columns.length > 0 && rows.length > 0) {
    if (y < 120) addNewPage();

    drawText(
      `Verified Telemetry Records (${rows.length} row${rows.length === 1 ? '' : 's'})`,
      MARGIN_X,
      y,
      10.5,
      true,
      '0.114 0.094 0.188'
    );
    y -= 10;

    const colWidth = CONTENT_WIDTH / columns.length;
    const approxChars = Math.max(7, Math.floor((colWidth - 8) / 4.3));
    const headerH = 20;
    const rowH = 18;

    const drawTableHeader = () => {
      drawRect(MARGIN_X, y - headerH, CONTENT_WIDTH, headerH, '0.945 0.937 0.976', '0.824 0.796 0.902', 0.6);
      columns.forEach((col, cIdx) => {
        drawText(
          truncateCell(col.toUpperCase(), approxChars),
          MARGIN_X + cIdx * colWidth + 5,
          y - 13,
          7.2,
          true,
          '0.357 0.337 0.451'
        );
      });
      y -= headerH;
    };

    drawTableHeader();

    rows.forEach((row, rIdx) => {
      if (y - rowH < 52) {
        addNewPage('Verified Telemetry Records (continued)');
        drawTableHeader();
      }

      const bg = rIdx % 2 === 1 ? '0.980 0.978 0.996' : '1 1 1';
      drawRect(MARGIN_X, y - rowH, CONTENT_WIDTH, rowH, bg, '0.902 0.886 0.941', 0.4);
      columns.forEach((col, cIdx) => {
        drawText(
          truncateCell(row[col], approxChars),
          MARGIN_X + cIdx * colWidth + 5,
          y - 12,
          7.8,
          false,
          '0.114 0.094 0.188'
        );
      });
      y -= rowH;
    });

    y -= 16;
  }

  // Executive Sections & Recommendations
  const sections = report.sections || [];
  for (const sec of sections) {
    if (!sec?.bullets || sec.bullets.length === 0) continue;
    if (y < 90) addNewPage();

    drawText(truncateCell(sec.heading, 82), MARGIN_X, y, 10.5, true, '0.427 0.157 0.851');
    y -= 14;

    for (const bullet of sec.bullets) {
      const wrapped = wrapText(bullet, 92);
      for (let li = 0; li < wrapped.length; li += 1) {
        if (y < 52) addNewPage(sec.heading);
        const prefix = li === 0 ? '* ' : '  ';
        drawText(`${prefix}${wrapped[li]}`, MARGIN_X + 6, y, 8.8, false, '0.240 0.220 0.340');
        y -= 12.5;
      }
      y -= 2;
    }

    y -= 8;
  }

  // Add Footers to all pages
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i += 1) {
    pageIdx = i;
    drawRect(MARGIN_X, 34, CONTENT_WIDTH, 0.5, '0.831 0.808 0.898');
    drawText(
      'App360 NOC Platform  -  Generated from Verified System Data',
      MARGIN_X,
      20,
      7.5,
      false,
      '0.420 0.400 0.502'
    );
    drawText(
      `Page ${i + 1} of ${totalPages}`,
      PAGE_WIDTH - MARGIN_X - 48,
      20,
      7.5,
      true,
      '0.420 0.400 0.502'
    );
  }

  // Assemble PDF Object Graph
  // Objects:
  // 1: Catalog
  // 2: Pages
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5..5+N*2-1: Alternating Page obj & Content stream obj
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // Placeholder indices for 1..4 filled after page count known
  const firstPageObjNum = 5;
  for (let i = 0; i < totalPages; i += 1) {
    pageObjNums.push(firstPageObjNum + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);

  for (let i = 0; i < totalPages; i += 1) {
    const pNum = firstPageObjNum + i * 2;
    const cNum = pNum + 1;
    const streamBody = pages[i].join('\n');
    const encoder = new TextEncoder();
    const streamByteLen = encoder.encode(streamBody).length;

    objects.push(
      `${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${cNum} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );
  }

  const encoder = new TextEncoder();
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  let offset = chunks[0].length;
  const xrefOffsets: number[] = [0];

  for (const objStr of objects) {
    xrefOffsets.push(offset);
    const bytes = encoder.encode(objStr);
    chunks.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  const totalObjects = objects.length + 1;
  let xrefStr = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
  for (let i = 1; i < xrefOffsets.length; i += 1) {
    xrefStr += `${String(xrefOffsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xrefStr += `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  chunks.push(encoder.encode(xrefStr));

  const totalByteLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(totalByteLength);
  let cursor = 0;
  for (const chunk of chunks) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }

  return result;
}

const triggerBlobDownload = (bytes: Uint8Array, filename: string, mimeType: string) => {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export function downloadReportAsPdf(report: AssistantReportBlock): void {
  const baseSlug = (
    report.exportMetadata?.suggestedFilename ||
    `${report.reportType.toLowerCase().replace(/_/g, '-')}-${new Date().toISOString().slice(0, 10)}`
  ).replace(/\.(csv|pdf)$/i, '');

  const pdfBytes = buildReportPdfBytes(report);
  triggerBlobDownload(pdfBytes, `${baseSlug}.pdf`, 'application/pdf');
}

export function downloadCsvExportAsPdf(csvExport: AssistantCsvExportBlock): void {
  const parseCsvLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current);
    return cells;
  };

  const rawLines = csvExport.csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows = rawLines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const obj: Record<string, string | number> = {};
    csvExport.headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? '-';
    });
    return obj;
  });

  const syntheticReport: AssistantReportBlock = {
    reportType: 'DAILY_ALERT_SUMMARY',
    title: csvExport.filename.replace(/\.csv$/i, '').replace(/-/g, ' ').toUpperCase(),
    generatedAt: new Date().toISOString(),
    scopeSummary: `App360 Telemetry Export • ${rows.length} record(s)`,
    summaryMetrics: [
      { label: 'Exported Rows', value: rows.length, tone: 'info' },
      { label: 'Columns', value: csvExport.headers.length, tone: 'default' },
    ],
    columns: csvExport.headers,
    rows,
    sections: [],
    exportMetadata: {
      exportable: true,
      suggestedFilename: csvExport.filename.replace(/\.csv$/i, ''),
      supportedFormats: ['CSV', 'PDF'],
    },
  };

  downloadReportAsPdf(syntheticReport);
}
