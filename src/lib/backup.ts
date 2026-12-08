import { parseBackup } from './domain';
import { readLibrary, restoreLibrary } from './storage';
import { readWishes, mergeWishes } from './seasonal-wishes';
import { preparePhoto } from './image';

export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
export type PhotoPreparer = (file: File) => Promise<string>;

export async function createBackup(now = new Date(), target: 'file' | 'transfer' = 'file'): Promise<{ blob: Blob; filename: string; observations: number }> {
  const data = await readLibrary();
  const wishes = target === 'file' && typeof window !== 'undefined' ? readWishes() : [];
  const blob = new Blob([JSON.stringify({ version: 1, observations: data.observations, collections: data.collections, ...(wishes.length ? { seasonalWishes: wishes } : {}) })], { type: 'application/json' });
  if (blob.size > MAX_BACKUP_BYTES) throw new Error('백업 파일이 50MB를 초과합니다.');
  return { blob, filename: `nature-lens-backup-${now.toISOString().slice(0, 10)}.json`, observations: data.observations.length };
}

export function downloadBackupFile(blob: Blob, filename: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url; link.download = filename; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function restoreBackupFile(file: File, prepare: PhotoPreparer = preparePhoto, target: 'file' | 'transfer' = 'file'): Promise<number> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('50MB 이하의 파일을 선택해 주세요.');
  const data = parseBackup(await file.text());
  for (const observation of data.observations) {
    const blob = await (await fetch(observation.photo)).blob();
    observation.photo = await prepare(new File([blob], 'imported-photo', { type: blob.type }));
  }
  const added = await restoreLibrary(data);
  if (target === 'file' && data.seasonalWishes?.length) {
    try { await mergeWishes(data.seasonalWishes); }
    catch { throw new Error('관찰 기록은 복원했지만 미션을 저장하지 못했어요. 기기 저장소를 확인하고 같은 파일로 다시 시도해 주세요.'); }
  }
  return added;
}

export function backupErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.length < 150 && !error.name.includes('Zod')
    ? error.message
    : '올바른 Nature Lens 백업 파일이 아닙니다. 기존 기록은 변경하지 않았습니다.';
}
