import { Directory, Paths } from 'expo-file-system';

const root = new Directory(Paths.cache, 'staff-private');
export const chatFiles = new Map<string, Promise<string>>();
let generation = 0;
let owner = '';

export function resetFiles(account: string) {
  generation++;
  owner = account;
  chatFiles.clear();
  try {
    if (root.exists) root.delete();
    // Remove legacy attachment names from earlier releases.
    for (const entry of Paths.cache.list()) {
      if (!(entry instanceof Directory) && /^(chat-[a-z0-9_]+\.[a-z0-9]{0,5}|\d{13}-.+)$/i.test(entry.name)) entry.delete();
    }
  } catch { /* A locked file is retried on the next session boundary. */ }
}

// Capture before starting a download. A stale completion cannot recreate a cleared directory.
export function privateDirectory() {
  const start = generation;
  return () => {
    if (!owner || start !== generation) throw new Error('SESSION_CHANGED');
    const dir = new Directory(root, owner);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return dir;
  };
}
