// Backup and restore: one JSON file with everything, vault papers included.
// The file is made and read on this device; nothing is uploaded.
import { VERSION } from '../state/seed';
import type { State } from '../state/types';
import { clearFiles, getFile, saveFile } from './files';

interface BackupFile {
  id: string;
  type: string;
  data: string; // data: URL
}

export interface Backup {
  app: 'lifeops';
  format: 1;
  exportedAt: number;
  state: State;
  files: BackupFile[];
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Build the backup and save it as a file. Resolves the number of papers included. */
export async function downloadBackup(state: State): Promise<number> {
  const files: BackupFile[] = [];
  for (const d of state.docs) {
    if (!d.hasFile) continue;
    const blob = await getFile(d.id);
    if (blob) files.push({ id: d.id, type: blob.type, data: await toDataUrl(blob) });
  }
  const papers = files.length;
  // the user's own notices behind AI-read plans
  for (const p of state.plans) {
    for (const f of p.read?.files ?? []) {
      const blob = await getFile(f.id);
      if (blob) files.push({ id: f.id, type: blob.type, data: await toDataUrl(blob) });
    }
  }
  const backup: Backup = { app: 'lifeops', format: 1, exportedAt: Date.now(), state, files };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
  const a = document.createElement('a');
  const day = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `lifeops-backup-${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return papers;
}

export type ReadResult = { ok: true; backup: Backup } | { ok: false; reason: 'invalid' | 'version' };

/** Read and check a backup file before anything is changed. */
export async function readBackup(file: File): Promise<ReadResult> {
  try {
    const data = JSON.parse(await file.text()) as Partial<Backup>;
    if (data?.app !== 'lifeops' || !data.state || !Array.isArray(data.files)) return { ok: false, reason: 'invalid' };
    if (data.state.v !== VERSION) return { ok: false, reason: 'version' };
    return { ok: true, backup: data as Backup };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** Put the backup's papers back in the vault store. Call before replacing the state. */
export async function restoreFiles(backup: Backup): Promise<void> {
  await clearFiles();
  for (const f of backup.files) {
    try {
      const blob = await (await fetch(f.data)).blob();
      await saveFile(f.id, blob);
    } catch {
      /* skip a damaged paper, keep the rest */
    }
  }
}
