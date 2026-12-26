import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AuthUser, EkinerjaResponse } from '../types.ts';
import { formatDateTime, formatRupiah, ROLE_LABELS, sanitizeExcelCell } from './formatters.ts';

export const BULAN_OPTIONS = [
  { value: 0, label: 'Semua Bulan' },
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
];

export function getBulanLabel(bulan: number): string {
  return BULAN_OPTIONS.find((b) => b.value === bulan)?.label || 'Semua Bulan';
}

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

function sanitizeFilenamePart(str: string): string {
  return str
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Pegawai';
}

function sanitizePdfText(str: string): string {
  // Standard Helvetica supports WinAnsiEncoding; replace unsupported characters safely
  return String(str || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '-')
    .trim();
}

function wrapText(
  text: string,
  maxWidth: number,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number
): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Hard break if single word is wider than maxWidth
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

export async function exportEkinerjaToExcel(
  data: EkinerjaResponse,
  user: AuthUser
): Promise<void> {
  const bulanLabel = getBulanLabel(data.bulan);
  const periodeLabel =
    data.bulan === 0 ? `Tahun ${data.tahun}` : `${bulanLabel} ${data.tahun}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Pencairan Desa Kab. Mamuju';
  wb.created = new Date();

  const ws = wb.addWorksheet('Rekap e-Kinerja', {
    views: [{ state: 'frozen', ySplit: 12 }],
  });

  // Title Header
  ws.mergeCells('A1:F1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'LAPORAN REKAPITULASI AKTIVITAS E-KINERJA';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF4A2C2C' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 24;

  ws.mergeCells('A2:F2');
  const subCell = ws.getCell('A2');
  subCell.value = 'Pencairan Desa Kab. Mamuju — BPKAD Kabupaten Mamuju';
  subCell.font = { bold: true, size: 11, color: { argb: 'FF9D174D' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Identity block
  const metaRows: [string, string][] = [
    ['Nama Pegawai', sanitizeExcelCell(user.displayName || '-')],
    ['NIP', sanitizeExcelCell(user.nip || '-')],
    ['Jabatan', sanitizeExcelCell(user.jabatan || ROLE_LABELS[user.role])],
    ['Unit Kerja / Instansi', sanitizeExcelCell(user.instansi || 'BPKAD Kabupaten Mamuju')],
    ['Periode Laporan', periodeLabel],
    ['Dicetak Pada', formatDateTime(new Date().toISOString())],
  ];

  metaRows.forEach(([label, val], idx) => {
    const rIdx = 4 + idx;
    ws.getCell(rIdx, 1).value = label;
    ws.getCell(rIdx, 1).font = { bold: true, size: 10, color: { argb: 'FF6B4444' } };
    ws.mergeCells(`B${rIdx}:F${rIdx}`);
    ws.getCell(rIdx, 2).value = `: ${val}`;
    ws.getCell(rIdx, 2).font = { size: 10, color: { argb: 'FF4A2C2C' } };
  });

  // Summary row
  ws.mergeCells('A11:F11');
  const sumInfo = ws.getCell('A11');
  sumInfo.value = `Ringkasan: ${data.summary.total_aktivitas} Total Aktivitas | ${data.summary.pengajuan_dibuat} Pengajuan | ${data.summary.disetujui_verifikasi} Setuju/Verifikasi | ${data.summary.penolakan} Penolakan | Total Nominal: ${formatRupiah(data.summary.total_nominal)}`;
  sumInfo.font = { bold: true, size: 9.5, color: { argb: 'FF4A2C2C' } };
  sumInfo.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFDF2F2' },
  };
  sumInfo.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(11).height = 22;

  // Table headers
  const headers = [
    'No',
    'Tanggal & Waktu',
    'Jenis Aktivitas',
    'Desa / Rincian',
    'Uraian Kegiatan',
    'Nominal (Rp)',
  ];
  const headerRow = ws.getRow(12);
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
  headerRow.height = 26;

  // Data rows
  data.items.forEach((item, index) => {
    const row = ws.addRow([
      index + 1,
      formatDateTime(item.created_at),
      sanitizeExcelCell(item.label_aksi),
      sanitizeExcelCell([item.nama_desa, item.detail_singkat].filter(Boolean).join(' · ') || '-'),
      sanitizeExcelCell(item.deskripsi),
      item.nilai_pencairan > 0 ? item.nilai_pencairan : null,
    ]);
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
    row.getCell(2).alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
    row.getCell(3).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    row.getCell(4).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    row.getCell(5).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    if (item.nilai_pencairan > 0) {
      row.getCell(6).numFmt = '#,##0';
      row.getCell(6).alignment = { horizontal: 'right', vertical: 'top' };
    } else {
      row.getCell(6).value = '-';
      row.getCell(6).alignment = { horizontal: 'center', vertical: 'top' };
    }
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

  // Total Row
  const totalRow = ws.addRow([
    '',
    '',
    'TOTAL',
    `${data.items.length} aktivitas`,
    '',
    data.summary.total_nominal,
  ]);
  totalRow.font = { bold: true, color: { argb: 'FF4A2C2C' }, size: 10 };
  totalRow.getCell(6).numFmt = '#,##0';
  totalRow.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.eachCell((cell) => {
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

  // Signature block
  const sigStart = totalRow.number + 2;
  const dateText = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  ws.mergeCells(`E${sigStart}:F${sigStart}`);
  ws.getCell(`E${sigStart}`).value = `Mamuju, ${dateText}`;
  ws.getCell(`E${sigStart}`).alignment = { horizontal: 'center' };
  ws.mergeCells(`E${sigStart + 1}:F${sigStart + 1}`);
  ws.getCell(`E${sigStart + 1}`).value = 'Pegawai Yang Bersangkutan,';
  ws.getCell(`E${sigStart + 1}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`E${sigStart + 5}:F${sigStart + 5}`);
  ws.getCell(`E${sigStart + 5}`).value = sanitizeExcelCell(user.displayName || '-');
  ws.getCell(`E${sigStart + 5}`).font = { bold: true, underline: true, size: 10 };
  ws.getCell(`E${sigStart + 5}`).alignment = { horizontal: 'center' };

  ws.mergeCells(`E${sigStart + 6}:F${sigStart + 6}`);
  ws.getCell(`E${sigStart + 6}`).value = sanitizeExcelCell(
    user.nip ? `NIP. ${user.nip}` : (user.jabatan || ROLE_LABELS[user.role])
  );
  ws.getCell(`E${sigStart + 6}`).alignment = { horizontal: 'center' };

  // Footer
  ws.mergeCells(`A${sigStart + 8}:F${sigStart + 8}`);
  ws.getCell(`A${sigStart + 8}`).value = '© lenrong_ganteng · Pencairan Desa Kab. Mamuju';
  ws.getCell(`A${sigStart + 8}`).font = { italic: true, size: 8.5, color: { argb: 'FF9A7676' } };
  ws.getCell(`A${sigStart + 8}`).alignment = { horizontal: 'center' };

  const widths = [18, 20, 22, 24, 42, 18];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const nameSlug = sanitizeFilenamePart(user.displayName || user.username);
  const periodSlug = data.bulan === 0 ? `${data.tahun}` : `${data.tahun}_${String(data.bulan).padStart(2, '0')}`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Rekap_eKinerja_${nameSlug}_${periodSlug}.xlsx`
  );
}

export async function exportEkinerjaToPdf(
  data: EkinerjaResponse,
  user: AuthUser
): Promise<void> {
  const bulanLabel = getBulanLabel(data.bulan);
  const periodeLabel =
    data.bulan === 0 ? `Tahun ${data.tahun}` : `${bulanLabel} ${data.tahun}`;

  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Landscape A4: 841.89 x 595.28 pt
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const marginX = 36;
  const marginTop = 36;
  const marginBottom = 40;
  const contentWidth = pageWidth - marginX * 2;

  const colWidths = [28, 95, 112, 130, 305, 99.89]; // Sum = 769.89
  const colHeaders = [
    'No',
    'Tanggal & Waktu',
    'Jenis Aktivitas',
    'Desa / Rincian',
    'Uraian Kegiatan',
    'Nominal (Rp)',
  ];

  const brandColor = rgb(0.616, 0.09, 0.302); // pink-800
  const textDark = rgb(0.29, 0.173, 0.173); // #4a2c2c
  const textMuted = rgb(0.47, 0.33, 0.33); // #785454
  const borderLight = rgb(0.92, 0.85, 0.85);
  const headerTint = rgb(0.99, 0.95, 0.95);

  let page = doc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;

  const drawFooter = (p: typeof page, pageNum: number) => {
    p.drawLine({
      start: { x: marginX, y: 26 },
      end: { x: pageWidth - marginX, y: 26 },
      thickness: 0.5,
      color: borderLight,
    });
    p.drawText(
      sanitizePdfText('© lenrong_ganteng · Pencairan Desa Kab. Mamuju'),
      { x: marginX, y: 14, size: 7.5, font: fontRegular, color: textMuted }
    );
    const pgLabel = `Halaman ${pageNum}`;
    const w = fontRegular.widthOfTextAtSize(pgLabel, 7.5);
    p.drawText(pgLabel, {
      x: pageWidth - marginX - w,
      y: 14,
      size: 7.5,
      font: fontRegular,
      color: textMuted,
    });
  };

  let pageNumber = 1;
  drawFooter(page, pageNumber);

  const drawTableHeader = () => {
    const hHeight = 24;
    page.drawRectangle({
      x: marginX,
      y: cursorY - hHeight,
      width: contentWidth,
      height: hHeight,
      color: brandColor,
    });
    let x = marginX;
    colHeaders.forEach((title, idx) => {
      const cw = colWidths[idx];
      const textW = fontBold.widthOfTextAtSize(title, 8);
      const tx =
        idx === 0 || idx === 5
          ? x + (cw - textW) / 2
          : x + 6;
      page.drawText(title, {
        x: tx,
        y: cursorY - 15,
        size: 8,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      x += cw;
    });
    cursorY -= hHeight;
  };

  const addNewPage = () => {
    page = doc.addPage([pageWidth, pageHeight]);
    pageNumber += 1;
    cursorY = pageHeight - marginTop;
    drawFooter(page, pageNumber);
    drawTableHeader();
  };

  // Letterhead
  const h1 = 'PEMERINTAH KABUPATEN MAMUJU — BPKAD';
  const h1W = fontBold.widthOfTextAtSize(h1, 12);
  page.drawText(h1, {
    x: (pageWidth - h1W) / 2,
    y: cursorY - 12,
    size: 12,
    font: fontBold,
    color: textDark,
  });
  cursorY -= 18;

  const h2 = 'LAPORAN REKAPITULASI AKTIVITAS E-KINERJA';
  const h2W = fontBold.widthOfTextAtSize(h2, 13);
  page.drawText(h2, {
    x: (pageWidth - h2W) / 2,
    y: cursorY - 12,
    size: 13,
    font: fontBold,
    color: brandColor,
  });
  cursorY -= 18;

  const h3 = sanitizePdfText(`Pencairan Desa Kab. Mamuju · Periode: ${periodeLabel}`);
  const h3W = fontRegular.widthOfTextAtSize(h3, 9.5);
  page.drawText(h3, {
    x: (pageWidth - h3W) / 2,
    y: cursorY - 10,
    size: 9.5,
    font: fontRegular,
    color: textMuted,
  });
  cursorY -= 20;

  page.drawLine({
    start: { x: marginX, y: cursorY },
    end: { x: pageWidth - marginX, y: cursorY },
    thickness: 1.5,
    color: textDark,
  });
  cursorY -= 14;

  // Pegawai identity box
  const boxHeight = 56;
  page.drawRectangle({
    x: marginX,
    y: cursorY - boxHeight,
    width: contentWidth,
    height: boxHeight,
    color: headerTint,
    borderColor: borderLight,
    borderWidth: 0.8,
  });

  const leftInfo: [string, string][] = [
    ['Nama Pegawai', user.displayName || '-'],
    ['NIP', user.nip || '-'],
    ['Jabatan', user.jabatan || ROLE_LABELS[user.role]],
  ];
  const rightInfo: [string, string][] = [
    ['Unit Kerja', user.instansi || 'BPKAD Kabupaten Mamuju'],
    ['Periode Rekap', periodeLabel],
    ['Dicetak Pada', formatDateTime(new Date().toISOString())],
  ];

  leftInfo.forEach(([k, v], i) => {
    const yy = cursorY - 15 - i * 16;
    page.drawText(k, { x: marginX + 10, y: yy, size: 8.5, font: fontBold, color: textMuted });
    page.drawText(sanitizePdfText(`: ${v}`), {
      x: marginX + 86,
      y: yy,
      size: 8.5,
      font: fontRegular,
      color: textDark,
    });
  });
  rightInfo.forEach(([k, v], i) => {
    const yy = cursorY - 15 - i * 16;
    page.drawText(k, { x: marginX + 410, y: yy, size: 8.5, font: fontBold, color: textMuted });
    page.drawText(sanitizePdfText(`: ${v}`), {
      x: marginX + 485,
      y: yy,
      size: 8.5,
      font: fontRegular,
      color: textDark,
    });
  });
  cursorY -= boxHeight + 10;

  // Compact summary strip
  const summaryLine = sanitizePdfText(
    `Ringkasan: ${data.summary.total_aktivitas} Total Aktivitas   |   ${data.summary.pengajuan_dibuat} Pengajuan   |   ${data.summary.disetujui_verifikasi} Persetujuan/Verifikasi   |   ${data.summary.penolakan} Penolakan   |   Total Nominal: ${formatRupiah(data.summary.total_nominal)}`
  );
  page.drawText(summaryLine, {
    x: marginX,
    y: cursorY - 8,
    size: 8.5,
    font: fontBold,
    color: textDark,
  });
  cursorY -= 18;

  // Table
  drawTableHeader();

  if (data.items.length === 0) {
    const emptyH = 34;
    page.drawRectangle({
      x: marginX,
      y: cursorY - emptyH,
      width: contentWidth,
      height: emptyH,
      borderColor: borderLight,
      borderWidth: 0.6,
    });
    const msg = 'Tidak ada aktivitas tercatat pada periode ini.';
    const mw = fontRegular.widthOfTextAtSize(msg, 9);
    page.drawText(msg, {
      x: marginX + (contentWidth - mw) / 2,
      y: cursorY - 20,
      size: 9,
      font: fontRegular,
      color: textMuted,
    });
    cursorY -= emptyH;
  } else {
    const fontSize = 7.8;
    const lineHeight = 10.5;

    data.items.forEach((item, index) => {
      const cellLines = [
        [String(index + 1)],
        wrapText(formatDateTime(item.created_at), colWidths[1] - 10, fontRegular, fontSize),
        wrapText(item.label_aksi, colWidths[2] - 10, fontBold, fontSize),
        wrapText(
          [item.nama_desa, item.detail_singkat].filter(Boolean).join(' · ') || '-',
          colWidths[3] - 10,
          fontRegular,
          fontSize
        ),
        wrapText(item.deskripsi, colWidths[4] - 10, fontRegular, fontSize),
        [item.nilai_pencairan > 0 ? sanitizePdfText(formatRupiah(item.nilai_pencairan)) : '-'],
      ];

      const maxLines = Math.max(...cellLines.map((l) => l.length));
      const rowHeight = Math.max(20, maxLines * lineHeight + 10);

      if (cursorY - rowHeight < marginBottom + 20) {
        addNewPage();
      }

      if (index % 2 === 1) {
        page.drawRectangle({
          x: marginX,
          y: cursorY - rowHeight,
          width: contentWidth,
          height: rowHeight,
          color: rgb(0.996, 0.98, 0.98),
        });
      }

      // Row borders
      page.drawRectangle({
        x: marginX,
        y: cursorY - rowHeight,
        width: contentWidth,
        height: rowHeight,
        borderColor: borderLight,
        borderWidth: 0.5,
      });

      let x = marginX;
      cellLines.forEach((lines, cIdx) => {
        const cw = colWidths[cIdx];
        if (cIdx > 0) {
          page.drawLine({
            start: { x, y: cursorY },
            end: { x, y: cursorY - rowHeight },
            thickness: 0.4,
            color: borderLight,
          });
        }
        const f = cIdx === 2 ? fontBold : fontRegular;
        lines.forEach((ln, li) => {
          const ly = cursorY - 12 - li * lineHeight;
          const tw = f.widthOfTextAtSize(ln, fontSize);
          const lx =
            cIdx === 0
              ? x + (cw - tw) / 2
              : cIdx === 5
              ? x + cw - tw - 6
              : x + 5;
          page.drawText(ln, {
            x: lx,
            y: ly,
            size: fontSize,
            font: f,
            color: cIdx === 2 ? brandColor : textDark,
          });
        });
        x += cw;
      });

      cursorY -= rowHeight;
    });
  }

  // Total Row
  const totalH = 22;
  if (cursorY - totalH < marginBottom + 95) {
    addNewPage();
  }
  page.drawRectangle({
    x: marginX,
    y: cursorY - totalH,
    width: contentWidth,
    height: totalH,
    color: headerTint,
    borderColor: brandColor,
    borderWidth: 0.8,
  });
  page.drawText(
    sanitizePdfText(`TOTAL (${data.items.length} AKTIVITAS)`),
    { x: marginX + 10, y: cursorY - 14, size: 8.5, font: fontBold, color: textDark }
  );
  const totalLabel = sanitizePdfText(formatRupiah(data.summary.total_nominal));
  const totalW = fontBold.widthOfTextAtSize(totalLabel, 8.5);
  page.drawText(totalLabel, {
    x: pageWidth - marginX - totalW - 6,
    y: cursorY - 14,
    size: 8.5,
    font: fontBold,
    color: textDark,
  });
  cursorY -= totalH + 24;

  // Signature block on right side
  if (cursorY - 82 < marginBottom) {
    page = doc.addPage([pageWidth, pageHeight]);
    pageNumber += 1;
    cursorY = pageHeight - marginTop - 20;
    drawFooter(page, pageNumber);
  }
  const sigX = pageWidth - marginX - 220;
  const dateText = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  page.drawText(sanitizePdfText(`Mamuju, ${dateText}`), {
    x: sigX,
    y: cursorY,
    size: 9,
    font: fontRegular,
    color: textDark,
  });
  page.drawText('Pegawai Yang Bersangkutan,', {
    x: sigX,
    y: cursorY - 14,
    size: 9,
    font: fontRegular,
    color: textDark,
  });
  const sigName = sanitizePdfText(user.displayName || '-');
  page.drawText(sigName, {
    x: sigX,
    y: cursorY - 60,
    size: 9.5,
    font: fontBold,
    color: textDark,
  });
  const nameW = fontBold.widthOfTextAtSize(sigName, 9.5);
  page.drawLine({
    start: { x: sigX, y: cursorY - 62 },
    end: { x: sigX + Math.max(nameW, 110), y: cursorY - 62 },
    thickness: 0.7,
    color: textDark,
  });
  page.drawText(
    sanitizePdfText(user.nip ? `NIP. ${user.nip}` : (user.jabatan || ROLE_LABELS[user.role])),
    { x: sigX, y: cursorY - 75, size: 8.5, font: fontRegular, color: textMuted }
  );

  const bytes = await doc.save();
  const nameSlug = sanitizeFilenamePart(user.displayName || user.username);
  const periodSlug = data.bulan === 0 ? `${data.tahun}` : `${data.tahun}_${String(data.bulan).padStart(2, '0')}`;
  downloadBlob(
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    `Rekap_eKinerja_${nameSlug}_${periodSlug}.pdf`
  );
}
