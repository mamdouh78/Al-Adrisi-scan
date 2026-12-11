// Pure TypeScript OpenXML (.xlsx) workbook generator (Store-mode ZIP) + tabular text parser

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16(view: DataView, offset: number, val: number) {
  view.setUint16(offset, val, true);
}

function writeU32(view: DataView, offset: number, val: number) {
  view.setUint32(offset, val, true);
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

function createZipUint8Array(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    // Local File Header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    writeU32(lv, 0, 0x04034b50);
    writeU16(lv, 4, 20); // version needed
    writeU16(lv, 6, 0x0800); // UTF-8 filename flag
    writeU16(lv, 8, 0); // compression: store
    writeU16(lv, 10, dosTime);
    writeU16(lv, 12, dosDate);
    writeU32(lv, 14, crc);
    writeU32(lv, 18, data.length);
    writeU32(lv, 22, data.length);
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0);
    local.set(nameBytes, 30);

    localParts.push(local, data);

    // Central Directory Header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    writeU32(cv, 0, 0x02014b50);
    writeU16(cv, 4, 20);
    writeU16(cv, 6, 20);
    writeU16(cv, 8, 0x0800);
    writeU16(cv, 10, 0);
    writeU16(cv, 12, dosTime);
    writeU16(cv, 14, dosDate);
    writeU32(cv, 16, crc);
    writeU32(cv, 20, data.length);
    writeU32(cv, 24, data.length);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0);
    writeU16(cv, 32, 0);
    writeU16(cv, 34, 0);
    writeU16(cv, 36, 0);
    writeU32(cv, 38, 0);
    writeU32(cv, 42, offset);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50);
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, entries.length);
  writeU16(ev, 10, entries.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const cPart of centralParts) {
    out.set(cPart, pos);
    pos += cPart.length;
  }
  out.set(eocd, pos);
  return out;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseTabularText(rawText: string): string[][] {
  const cleaned = rawText
    .replace(/^```(?:csv|tsv|markdown|md)?\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  if (!cleaned) return [];

  const rawLines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) return [];

  // Check if markdown pipe table
  const pipeLines = rawLines.filter((l) => l.includes('|'));
  if (pipeLines.length >= Math.max(1, Math.floor(rawLines.length * 0.6))) {
    const rows: string[][] = [];
    for (const line of rawLines) {
      const stripped = line.trim().replace(/^\|/, '').replace(/\|$/, '');
      // Skip markdown divider row like --- | :---: | ---
      if (/^[\s|:\-]+$/.test(stripped)) continue;
      rows.push(stripped.split('|').map((c) => c.trim()));
    }
    if (rows.length > 0) return rows;
  }

  // Detect delimiter (tab, semicolon, or comma)
  const sample = rawLines.slice(0, 8).join('\n');
  const tabCount = (sample.match(/\t/g) || []).length;
  const semiCount = (sample.match(/;/g) || []).length;
  const commaCount = (sample.match(/,/g) || []).length;

  let delimiter: string | null = null;
  if (tabCount >= rawLines.length - 1 && tabCount > 0) {
    delimiter = '\t';
  } else if (commaCount >= semiCount && commaCount > 0) {
    delimiter = ',';
  } else if (semiCount > 0) {
    delimiter = ';';
  }

  if (delimiter) {
    return rawLines.map((line) => parseDelimitedLine(line, delimiter!));
  }

  // Multi-space or colon-separated fallback (helpful when plain OCR text is converted to Excel)
  return rawLines.map((line) => {
    if (/\s{2,}/.test(line)) {
      return line.split(/\s{2,}/).map((c) => c.trim());
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < line.length - 1 && colonIdx < 36) {
      return [line.slice(0, colonIdx).trim(), line.slice(colonIdx + 1).trim()];
    }
    return [line.trim()];
  });
}

export function rowsToCsvText(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const val = String(cell ?? '');
          if (/[",\n\r]/.test(val)) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        })
        .join(',')
    )
    .join('\n');
}

function normalizeArabicDigits(val: string): string {
  return val
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.');
}

function parseExcelNumericValue(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const normalized = normalizeArabicDigits(trimmed);
  if (/^0\d+/.test(normalized)) return null;
  if (/^-?\d+(?:\.\d+)?$/.test(normalized) && Number.isFinite(Number(normalized)) && normalized.length <= 15) {
    return normalized;
  }
  return null;
}

function measureDisplayWidth(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    width += code >= 0x0600 && code <= 0x06ff ? 1.25 : 1;
  }
  return width;
}

function sanitizeSheetName(raw: string, fallback: string, used: Set<string>): string {
  const base =
    (raw || fallback)
      .replace(/[\\/?*:]/g, ' ')
      .split('[')
      .join(' ')
      .split(']')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || fallback;

  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheetXml(rows: string[][], isRtl: boolean): string {
  const safeRows = rows.length > 0 ? rows : [['']];
  const maxCols = Math.max(1, ...safeRows.map((r) => r.length));

  const colWidths = Array.from({ length: maxCols }, (_, colIdx) => {
    let maxLen = 12;
    for (const r of safeRows) {
      const cell = String(r[colIdx] ?? '');
      maxLen = Math.max(maxLen, Math.min(52, measureDisplayWidth(cell) + 5));
    }
    return maxLen;
  });

  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w.toFixed(1)}" customWidth="1"/>`
    )
    .join('');

  const sheetDataRows = safeRows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0 && safeRows.length > 1;
      const cellsXml = Array.from({ length: maxCols }, (_, cIdx) => {
        const rawVal = String(row[cIdx] ?? '');
        const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
        const styleAttr = isHeader ? ' s="1"' : ' s="2"';
        const numericVal = !isHeader ? parseExcelNumericValue(rawVal) : null;
        if (numericVal !== null) {
          return `<c r="${ref}"${styleAttr}><v>${numericVal}</v></c>`;
        }
        return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(
          rawVal
        )}</t></is></c>`;
      }).join('');
      return `<row r="${rowNum}"${isHeader ? ' ht="24" customHeight="1"' : ''}>${cellsXml}</row>`;
    })
    .join('');

  const lastRef = `${colIndexToLetter(maxCols - 1)}${safeRows.length}`;
  const autoFilterXml = safeRows.length > 1 ? `<autoFilter ref="A1:${lastRef}"/>` : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastRef}"/>
  <sheetViews>
    <sheetView workbookViewId="0"${isRtl ? ' rightToLeft="1"' : ''}/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${colsXml}</cols>
  <sheetData>${sheetDataRows}</sheetData>
  ${autoFilterXml}
</worksheet>`;
}

export function buildMultiSheetXlsxBlob(
  sheets: { name: string; rows: string[][]; isRtl?: boolean }[],
  options?: { isRtl?: boolean }
): { blob: Blob; sizeBytes: number } {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']] }];
  const defaultRtl = options?.isRtl ?? false;
  const usedNames = new Set<string>();

  const normalizedSheets = safeSheets.map((s, idx) => ({
    name: sanitizeSheetName(s.name, `Sheet${idx + 1}`, usedNames),
    rows: s.rows,
    isRtl: s.isRtl ?? defaultRtl,
    partName: `/xl/worksheets/sheet${idx + 1}.xml`,
    target: `worksheets/sheet${idx + 1}.xml`,
    rId: `rId${idx + 1}`,
    sheetId: idx + 1,
  }));

  const sheetOverridesXml = normalizedSheets
    .map(
      (s) =>
        `  <Override PartName="${s.partName}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverridesXml}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetsListXml = normalizedSheets
    .map(
      (s) =>
        `    <sheet name="${escapeXml(s.name)}" sheetId="${s.sheetId}" r:id="${s.rId}"/>`
    )
    .join('\n');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetsListXml}
  </sheets>
</workbook>`;

  const sheetRelsXml = normalizedSheets
    .map(
      (s) =>
        `  <Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${s.target}"/>`
    )
    .join('\n');
  const stylesRelId = `rId${normalizedSheets.length + 1}`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRelsXml}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE6F4F1"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FF94A3B8"/></left><right style="thin"><color rgb="FF94A3B8"/></right><top style="thin"><color rgb="FF0F766E"/></top><bottom style="medium"><color rgb="FF0F766E"/></bottom><diagonal/></border>
    <border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

  const enc = new TextEncoder();
  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(relsXml) },
    { name: 'xl/workbook.xml', data: enc.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: enc.encode(stylesXml) },
    ...normalizedSheets.map((s) => ({
      name: `xl/${s.target}`,
      data: enc.encode(buildWorksheetXml(s.rows, s.isRtl)),
    })),
  ];

  const zipBytes = createZipUint8Array(entries);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return { blob, sizeBytes: blob.size };
}

export function buildXlsxBlob(
  rows: string[][],
  options?: { sheetName?: string; isRtl?: boolean }
): { blob: Blob; sizeBytes: number } {
  const safeRows = rows.length > 0 ? rows : [['']];
  const rawSheetName = (options?.sheetName || 'Al-Idrisi Data')
    .replace(/[\\/?*\[\]:]/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet1';
  const isRtl = options?.isRtl ?? false;

  return buildMultiSheetXlsxBlob([{ name: rawSheetName, rows: safeRows, isRtl }], { isRtl });
}
