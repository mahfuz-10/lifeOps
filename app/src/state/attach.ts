import { useToast } from '../components/Toast';
import { pickFile } from '../lib/device';
import { deleteFile, saveFile } from '../lib/files';
import { tr } from '../lib/i18n';
import { uid, useStore } from './store';

/**
 * Pick a file and keep it in the vault, on this device.
 * `slot` fills an existing paper slot; otherwise a new paper is added under `title`.
 */
export function useAttach() {
  const { dispatch } = useStore();
  const toast = useToast();
  return async (opts: { slot?: { id: string; title: string }; title?: string; camera?: boolean } = {}) => {
    const f = await pickFile(opts.camera ? { accept: 'image/*', capture: 'environment' } : { accept: 'application/pdf,image/*' });
    if (!f) return false;
    const id = opts.slot?.id ?? uid();
    const saved = await saveFile(id, f.file);
    dispatch({
      type: 'addDoc',
      id: opts.slot?.id,
      newId: opts.slot ? undefined : id,
      title: opts.slot?.title ?? opts.title,
      format: f.format,
      fileName: f.name,
      hasFile: saved,
    });
    const name = opts.slot?.title ?? opts.title ?? f.name;
    toast(
      saved ? tr(`${name} ভল্টে রাখা হলো`, `${name} saved to your vault`) : tr(`${name} যোগ হলো (ফাইলটা এই browser-এ রাখা গেল না)`, `${name} added (this browser could not store the file)`),
      saved ? 'ok' : 'warn',
    );
    return true;
  };
}

/** Remove a paper and its stored file. */
export function useRemoveDoc() {
  const { dispatch } = useStore();
  return async (id: string) => {
    await deleteFile(id);
    dispatch({ type: 'removeDoc', id });
  };
}
