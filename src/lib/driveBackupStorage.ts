import type { BackupProtectionMode, BackupSelection, DriveBackupFile } from '../types';
import { BASTONYX_BACKUP_EXTENSION, BASTONYX_BACKUP_MIME } from './backupCrypto';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const BACKUP_FOLDER_NAME = 'Bastonyx Encrypted Backups';

async function driveJsonFetch<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { error?: { message?: string } };
      if (err?.error?.message) detail = err.error.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(`Google Drive error: ${detail}`);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function escapeQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function ensureBackupFolder(token: string): Promise<string> {
  const q = `'root' in parents and mimeType='application/vnd.google-apps.folder' and name='${escapeQuery(
    BACKUP_FOLDER_NAME
  )}' and trashed=false`;
  const existing = await driveJsonFetch<{ files?: Array<{ id: string }> }>(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5`
  );
  if (existing.files && existing.files.length > 0) {
    return existing.files[0].id;
  }

  const created = await driveJsonFetch<{ id: string }>(token, `${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  return created.id;
}

export async function uploadEncryptedBackupToDrive(params: {
  token: string;
  filename: string;
  blob: Blob;
  mode: BackupProtectionMode;
  selection: BackupSelection;
}): Promise<DriveBackupFile> {
  const folderId = await ensureBackupFolder(params.token);
  const boundary = `bastonyx_vault_${crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = {
    name: params.filename,
    mimeType: BASTONYX_BACKUP_MIME,
    parents: [folderId],
    appProperties: {
      bastonyxVault: 'true',
      protectionMode: params.mode,
      includesChats: String(params.selection.includeChats),
      includesMedia: String(params.selection.includeMedia),
      includesWorkspace: String(params.selection.includeWorkspace),
    },
  };

  const preamble =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${BASTONYX_BACKUP_MIME}\r\n\r\n`;
  const epilogue = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([preamble, params.blob, epilogue], {
    type: `multipart/related; boundary=${boundary}`,
  });

  return driveJsonFetch<DriveBackupFile>(
    params.token,
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,size,modifiedTime,appProperties`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    }
  );
}

export async function listEncryptedBackupsFromDrive(token: string): Promise<DriveBackupFile[]> {
  const q = `trashed=false and mimeType!='application/vnd.google-apps.folder' and name contains '${escapeQuery(
    BASTONYX_BACKUP_EXTENSION
  )}'`;
  const res = await driveJsonFetch<{ files?: DriveBackupFile[] }>(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(
      q
    )}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,size,modifiedTime,appProperties)`
  );
  return (res.files || []).filter((f) =>
    f.name.toLowerCase().endsWith(BASTONYX_BACKUP_EXTENSION)
  );
}

export async function downloadEncryptedBackupFromDrive(
  token: string,
  fileId: string
): Promise<ArrayBuffer> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to download encrypted backup from Google Drive (HTTP ${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function deleteEncryptedBackupFromDrive(
  token: string,
  fileId: string
): Promise<void> {
  await driveJsonFetch<void>(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}
