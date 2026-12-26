import ExcelJS from 'exceljs';
import type { DesaPencairan } from '../types.ts';
import {
  cleanKecamatanName,
  cleanVillageName,
  formatDateTime,
  sanitizeExcelCell,
  STATUS_LABELS,
} from './formatters.ts';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPengajuanToExcel(items: DesaPencairan[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BPKAD Kabupaten Mamuju';
  wb.created = new Date();

  const ws = wb.addWorksheet('Pencairan Desa', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  ws.mergeCells('A1:L1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'PENCAIRAN DESA KAB. MAMUJU';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF4A2C2C' } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells('A2:L2');
  const subCell = ws.getCell('A2');
  subCell.value = `BPKAD Kabupaten Mamuju · Dicetak: ${formatDateTime(new Date().toISOString())}`;
  subCell.font = { size: 10, color: { argb: 'FF785454' } };

  const headers = [
    'No',
    'Nama Desa',
    'Kecamatan',
    'Jenis',
    'Tahap',
    'Nilai Pencairan (Rp)',
    'Status',
    'Catatan Pengajuan',
    'Catatan Kaban',
    'Catatan PPTK',
    'Tautan Dokumen PDF',
    'Tanggal Pengajuan',
  ];

  const headerRow = ws.getRow(4);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF9D174D' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF831843' } },
      bottom: { style: 'thin', color: { argb: 'FF831843' } },
      left: { style: 'thin', color: { argb: 'FF831843' } },
      right: { style: 'thin', color: { argb: 'FF831843' } },
    };
  });
  headerRow.height = 28;

  let totalNilai = 0;
  items.forEach((item, index) => {
    totalNilai += item.nilai_pencairan;
    const row = ws.addRow([
      index + 1,
      sanitizeExcelCell(item.nama_desa),
      sanitizeExcelCell(item.kecamatan || '-'),
      item.jenis_pencairan,
      `Tahap ${item.tahap_pencairan}`,
      item.nilai_pencairan,
      STATUS_LABELS[item.status],
      sanitizeExcelCell(item.catatan || '-'),
      sanitizeExcelCell(item.kaban_note || '-'),
      sanitizeExcelCell(item.pptk_note || '-'),
      sanitizeExcelCell(item.dokumen_pdf),
      formatDateTime(item.created_at),
    ]);
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(6).numFmt = '#,##0';
    row.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
    row.eachCell((cell) => {
      cell.font = { size: 9.5, color: { argb: 'FF4A2C2C' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFEBD8D8' } },
        bottom: { style: 'thin', color: { argb: 'FFEBD8D8' } },
        left: { style: 'thin', color: { argb: 'FFEBD8D8' } },
        right: { style: 'thin', color: { argb: 'FFEBD8D8' } },
      };
    });
  });

  const sumRow = ws.addRow([
    '',
    'TOTAL KESELURUHAN',
    '',
    '',
    `${items.length} berkas`,
    totalNilai,
    '',
    '',
    '',
    '',
    '',
    '',
  ]);
  sumRow.font = { bold: true, color: { argb: 'FF4A2C2C' }, size: 10 };
  sumRow.getCell(6).numFmt = '#,##0';
  sumRow.getCell(6).alignment = { horizontal: 'right' };
  sumRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFDF2F2' },
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF9D174D' } },
      bottom: { style: 'medium', color: { argb: 'FF9D174D' } },
    };
  });

  const widths = [6, 24, 20, 10, 11, 20, 22, 26, 24, 24, 34, 20];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Pencairan_Desa_Kab_Mamuju_${dateStamp}.xlsx`
  );
}

export async function downloadMasterDesaTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Template Master Desa');

  const headerRow = ws.addRow(['NAMA_DESA', 'KECAMATAN']);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF9D174D' },
    };
  });

  ws.addRow(['Desa Bambu', 'Kec. Mamuju']);
  ws.addRow(['Desa Botteng', 'Kec. Simboro']);
  ws.addRow(['Desa Kalukku', 'Kec. Kalukku']);

  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 28;

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'Template_Master_Desa_Mamuju.xlsx'
  );
}

export interface ParsedVillagePreviewRow {
  nama_desa: string;
  kecamatan: string;
  raw_nama: string;
  raw_kecamatan: string;
  isDuplicateInFile: boolean;
  alreadyExistsInDb: boolean;
}

function parseCsvLines(text: string): string[][] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const sample = lines[0];
  const delimiter = sample.split(';').length >= sample.split(',').length ? ';' : ',';

  return lines.map((line) => {
    const cols: string[] = [];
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
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  });
}

function isHeaderRow(row: string[]): boolean {
  const c0 = (row[0] || '').toLowerCase();
  return c0.includes('nama_desa') || c0 === 'nama desa' || c0 === 'desa';
}

export async function parseVillageImportFile(
  file: File,
  existingVillageNames: Set<string>
): Promise<{
  rows: ParsedVillagePreviewRow[];
  uniqueValid: { nama_desa: string; kecamatan: string }[];
  duplicateCount: number;
}> {
  const lower = file.name.toLowerCase();
  let rawPairs: { nama: string; kec: string }[] = [];

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const grid = parseCsvLines(text);
    const startIdx = grid.length > 0 && isHeaderRow(grid[0]) ? 1 : 0;
    for (let i = startIdx; i < grid.length; i++) {
      const nama = grid[i][0] || '';
      const kec = grid[i][1] || '';
      if (nama.trim()) rawPairs.push({ nama, kec });
    }
  } else if (lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    const buf = await file.arrayBuffer();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error('Lembar kerja Excel kosong.');

    ws.eachRow((row, rowNumber) => {
      const v1 = String(row.getCell(1).text || '').trim();
      const v2 = String(row.getCell(2).text || '').trim();
      if (!v1) return;
      if (rowNumber === 1 && isHeaderRow([v1, v2])) return;
      rawPairs.push({ nama: v1, kec: v2 });
    });
  } else {
    throw new Error('Format berkas tidak didukung. Gunakan berkas .xlsx atau .csv.');
  }

  return normalizeVillageRows(rawPairs, existingVillageNames);
}

export function normalizeVillageRows(
  rawPairs: { nama: string; kec: string }[],
  existingVillageNames: Set<string>
): {
  rows: ParsedVillagePreviewRow[];
  uniqueValid: { nama_desa: string; kecamatan: string }[];
  duplicateCount: number;
} {
  const seenMap = new Map<string, ParsedVillagePreviewRow>();
  const allRows: ParsedVillagePreviewRow[] = [];
  let duplicateCount = 0;

  for (const pair of rawPairs) {
    const cleanedDesa = cleanVillageName(pair.nama);
    if (!cleanedDesa) continue;
    const cleanedKec = cleanKecamatanName(pair.kec);
    const existsInDb = existingVillageNames.has(cleanedDesa);

    if (seenMap.has(cleanedDesa)) {
      duplicateCount += 1;
      const existingEntry = seenMap.get(cleanedDesa)!;
      if (!existingEntry.kecamatan && cleanedKec) {
        existingEntry.kecamatan = cleanedKec;
      }
      allRows.push({
        nama_desa: cleanedDesa,
        kecamatan: cleanedKec,
        raw_nama: pair.nama,
        raw_kecamatan: pair.kec,
        isDuplicateInFile: true,
        alreadyExistsInDb: existsInDb,
      });
    } else {
      const rec: ParsedVillagePreviewRow = {
        nama_desa: cleanedDesa,
        kecamatan: cleanedKec,
        raw_nama: pair.nama,
        raw_kecamatan: pair.kec,
        isDuplicateInFile: false,
        alreadyExistsInDb: existsInDb,
      };
      seenMap.set(cleanedDesa, rec);
      allRows.push(rec);
    }
  }

  const uniqueValid = Array.from(seenMap.values()).map((r) => ({
    nama_desa: r.nama_desa,
    kecamatan: r.kecamatan,
  }));

  return { rows: allRows, uniqueValid, duplicateCount };
}
