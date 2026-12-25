import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export const MAX_INPUT_PDF_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_OUTPUT_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

export interface CompressionResult {
  blob: Blob;
  originalSize: number;
  finalSize: number;
  compressed: boolean;
  passLabel: string;
  pageCount: number;
}

const COMPRESSION_LADDER: { scale: number; quality: number; label: string }[] = [
  { scale: 1.5, quality: 0.72, label: 'Kualitas tinggi (optimasi standar)' },
  { scale: 1.25, quality: 0.58, label: 'Kualitas sedang (kompresi seimbang)' },
  { scale: 1.0, quality: 0.45, label: 'Kompresi kuat' },
  { scale: 0.85, quality: 0.34, label: 'Kompresi maksimal' },
  { scale: 0.72, quality: 0.25, label: 'Kompresi ekstrem' },
];

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi halaman PDF ke JPEG.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressPdfToLimit(
  file: File,
  onProgress?: (message: string, percent: number) => void
): Promise<CompressionResult> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Berkas yang dipilih wajib berformat PDF (.pdf).');
  }
  if (file.size > MAX_INPUT_PDF_BYTES) {
    throw new Error('Ukuran berkas PDF melebihi batas input maksimum 20 MB.');
  }

  onProgress?.('Membaca berkas PDF...', 8);
  const inputBytes = new Uint8Array(await file.arrayBuffer());

  // Try lightweight pdf-lib metadata strip + object stream rewrite first
  try {
    const srcDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
    srcDoc.setTitle('');
    srcDoc.setAuthor('');
    srcDoc.setSubject('');
    srcDoc.setKeywords([]);
    srcDoc.setProducer('BPKAD Mamuju PDF Optimizer');
    srcDoc.setCreator('');
    const pageCount = srcDoc.getPageCount();

    if (file.size <= MAX_OUTPUT_PDF_BYTES) {
      onProgress?.('Mengoptimasi struktur PDF...', 80);
      const saved = await srcDoc.save({ useObjectStreams: true });
      const chosen = saved.byteLength < inputBytes.byteLength ? saved : inputBytes;
      onProgress?.('Selesai — PDF memenuhi batas maksimal 5 MB.', 100);
      const outBlob = new Blob([new Uint8Array(chosen)], { type: 'application/pdf' });
      return {
        blob: outBlob,
        originalSize: file.size,
        finalSize: chosen.byteLength,
        compressed: saved.byteLength < inputBytes.byteLength,
        passLabel: 'Optimasi struktur tanpa penurunan kualitas',
        pageCount,
      };
    }

    const lightBytes = await srcDoc.save({ useObjectStreams: true });
    if (lightBytes.byteLength <= MAX_OUTPUT_PDF_BYTES) {
      onProgress?.('Selesai — PDF berhasil dikompres di bawah 5 MB.', 100);
      const outBlob = new Blob([new Uint8Array(lightBytes)], { type: 'application/pdf' });
      return {
        blob: outBlob,
        originalSize: file.size,
        finalSize: lightBytes.byteLength,
        compressed: true,
        passLabel: 'Optimasi struktur objek PDF',
        pageCount,
      };
    }
  } catch {
    // Continue to rasterize-and-rebuild compression below
  }

  // Heavy multi-pass browser compression using pdfjs-dist + pdf-lib
  const loadingTask = pdfjsLib.getDocument({ data: inputBytes.slice() });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  for (let passIdx = 0; passIdx < COMPRESSION_LADDER.length; passIdx++) {
    const pass = COMPRESSION_LADDER[passIdx];
    const basePct = 15 + passIdx * 16;
    onProgress?.(`Mengompres (${pass.label}) — ${pageCount} halaman...`, basePct);

    const outDoc = await PDFDocument.create();

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const origViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: pass.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Kanvas browser tidak tersedia untuk kompresi PDF.');

      // Fill white background to avoid black transparent regions
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas,
      }).promise;

      const jpgBytes = await canvasToJpegBytes(canvas, pass.quality);
      const embedded = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([origViewport.width, origViewport.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });

      canvas.width = 0;
      canvas.height = 0;
      onProgress?.(
        `Kompresi tahap ${passIdx + 1}/${COMPRESSION_LADDER.length} (hlm. ${pageNum}/${pageCount})`,
        Math.min(95, basePct + Math.round((pageNum / pageCount) * 14))
      );
    }

    const compressedBytes = await outDoc.save({ useObjectStreams: true });
    if (compressedBytes.byteLength <= MAX_OUTPUT_PDF_BYTES) {
      await loadingTask.destroy();
      onProgress?.('Kompresi selesai — ukuran akhir di bawah 5 MB.', 100);
      return {
        blob: new Blob([new Uint8Array(compressedBytes)], { type: 'application/pdf' }),
        originalSize: file.size,
        finalSize: compressedBytes.byteLength,
        compressed: true,
        passLabel: pass.label,
        pageCount,
      };
    }
  }

  await loadingTask.destroy();
  throw new Error(
    'PDF tetap melebihi 5 MB setelah kompresi maksimal. Pecah dokumen atau turunkan resolusi pindai sebelum mengunggah kembali.'
  );
}
