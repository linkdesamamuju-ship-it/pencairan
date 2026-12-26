import { isValidHttpsUrl } from './formatters.ts';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink,size';

export const DRIVE_API_ENABLE_FALLBACK_URL =
  'https://console.cloud.google.com/apis/library/drive.googleapis.com?project=gen-lang-client-0083943890';

interface DriveFileResponse {
  id: string;
  name: string;
  webViewLink?: string;
  webContentLink?: string;
  size?: string;
}

export class DriveApiError extends Error {
  status: number;
  code?: string;
  actionUrl?: string;
  constructor(message: string, status: number, code?: string, actionUrl?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.code = code;
    this.actionUrl = actionUrl;
  }
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function parseDriveError(status: number, rawText: string, actionLabel: string): DriveApiError {
  if (status === 401) {
    return new DriveApiError(
      'Token Google Drive berakhir. Silakan hubungkan kembali akun Google Drive resmi.',
      status,
      'AUTH_EXPIRED'
    );
  }

  let parsedMsg = '';
  let reason = '';
  let activationUrl = '';

  try {
    const json = JSON.parse(rawText) as {
      error?: {
        message?: string;
        errors?: { reason?: string }[];
        details?: { reason?: string; metadata?: { activationUrl?: string; consumer?: string } }[];
      };
    };
    parsedMsg = json.error?.message || '';
    reason =
      json.error?.errors?.[0]?.reason ||
      json.error?.details?.[0]?.reason ||
      '';
    const detailWithUrl = json.error?.details?.find((d) => d.metadata?.activationUrl);
    if (detailWithUrl?.metadata?.activationUrl && isValidHttpsUrl(detailWithUrl.metadata.activationUrl)) {
      activationUrl = detailWithUrl.metadata.activationUrl;
    }
    if (!activationUrl) {
      const urlMatch = parsedMsg.match(/https:\/\/console\.(?:developers\.)?google\.com[^\s"']+/);
      if (urlMatch && isValidHttpsUrl(urlMatch[0])) {
        activationUrl = urlMatch[0];
      }
    }
  } catch {
    parsedMsg = rawText.slice(0, 180);
  }

  const isApiDisabled =
    status === 403 &&
    (reason === 'accessNotConfigured' ||
      reason === 'SERVICE_DISABLED' ||
      /Google Drive API has not been used|is disabled/i.test(parsedMsg));

  if (isApiDisabled) {
    return new DriveApiError(
      'Google Drive API belum diaktifkan pada proyek Google Cloud ini. Aktifkan "Google Drive API" di Google Cloud Console, tunggu 1–2 menit, lalu klik "Cek Folder" atau coba lagi.',
      status,
      'SERVICE_DISABLED',
      activationUrl || DRIVE_API_ENABLE_FALLBACK_URL
    );
  }

  if (status === 403 && /insufficientPermissions|insufficient/i.test(reason + parsedMsg)) {
    return new DriveApiError(
      'Izin akses Google Drive belum lengkap. Silakan putuskan lalu hubungkan ulang akun Google Drive resmi dan setujui izin pengelolaan berkas.',
      status,
      'INSUFFICIENT_SCOPE'
    );
  }

  return new DriveApiError(
    `Gagal ${actionLabel} (${status}): ${parsedMsg || 'Terjadi kendala pada layanan Google Drive.'}`,
    status,
    reason || undefined,
    activationUrl || undefined
  );
}

export async function ensureDriveFolder(
  accessToken: string,
  folderName: string,
  existingFolderId?: string
): Promise<{ id: string; name: string }> {
  // 1) Verify existing folder ID if provided
  if (existingFolderId) {
    try {
      const checkRes = await fetch(
        `${DRIVE_FILES_URL}/${encodeURIComponent(existingFolderId)}?fields=id,name,trashed,mimeType`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (checkRes.ok) {
        const meta = (await checkRes.json()) as {
          id: string;
          name: string;
          trashed?: boolean;
          mimeType?: string;
        };
        if (meta.id && !meta.trashed && meta.mimeType === 'application/vnd.google-apps.folder') {
          return { id: meta.id, name: meta.name };
        }
      } else if (checkRes.status === 403 || checkRes.status === 401) {
        const txt = await checkRes.text();
        throw parseDriveError(checkRes.status, txt, 'memeriksa folder di Google Drive');
      }
    } catch (err) {
      if (err instanceof DriveApiError) throw err;
      // Fallback to search/create on transient lookup miss
    }
  }

  // 2) Search folder created by this app (within drive.file scope)
  const cleanName = folderName.trim() || 'Pencairan Desa 2027 - BPKAD Mamuju';
  const q = `name = '${escapeDriveQueryValue(cleanName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchRes = await fetch(
    `${DRIVE_FILES_URL}?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as { files?: { id: string; name: string }[] };
    if (searchData.files && searchData.files.length > 0) {
      return searchData.files[0];
    }
  } else if (searchRes.status === 403 || searchRes.status === 401) {
    const txt = await searchRes.text();
    throw parseDriveError(searchRes.status, txt, 'mencari folder di Google Drive');
  }

  // 3) Create new official folder
  const createRes = await fetch(DRIVE_FILES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: cleanName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    const txt = await createRes.text();
    throw parseDriveError(createRes.status, txt, 'membuat folder di Google Drive');
  }
  const created = (await createRes.json()) as { id: string; name: string };
  return { id: created.id, name: created.name };
}

export async function uploadPdfToGoogleDrive(params: {
  accessToken: string;
  fileBlob: Blob;
  fileName: string;
  folderName: string;
  folderId?: string;
  shareReadOnly: boolean;
}): Promise<{ id: string; name: string; webViewLink: string; folderId: string }> {
  const { accessToken, fileBlob, fileName, folderName, folderId, shareReadOnly } = params;

  const folder = await ensureDriveFolder(accessToken, folderName, folderId);

  const safeName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const metadata = {
    name: safeName,
    mimeType: 'application/pdf',
    parents: [folder.id],
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', new File([fileBlob], safeName, { type: 'application/pdf' }));

  const uploadRes = await fetch(DRIVE_UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw parseDriveError(uploadRes.status, errText, 'mengunggah PDF ke Google Drive');
  }

  const uploaded = (await uploadRes.json()) as DriveFileResponse;

  // Apply read-only link sharing if enabled in admin settings
  if (shareReadOnly && uploaded.id) {
    const permRes = await fetch(
      `${DRIVE_FILES_URL}/${encodeURIComponent(uploaded.id)}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      }
    );
    if (!permRes.ok) {
      console.warn('Tidak dapat mengatur izin publik tautan hanya-baca:', permRes.status);
    }
  }

  const webViewLink =
    uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`;

  return {
    id: uploaded.id,
    name: uploaded.name,
    webViewLink,
    folderId: folder.id,
  };
}
