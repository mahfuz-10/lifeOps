// Removes everything LifeOps keeps on this device (the app state itself is
// reset by the caller). A cloud copy, if any, is not touched.
import { clearFiles } from './files';

const KEYS = [
  'lifeops.queue', // notices waiting for the internet
  'lifeops.sync', // this device stops syncing
  'lifeops.donor',
  'lifeops.fired',
];

export async function clearDevice(opts: { keepFired?: boolean } = {}): Promise<void> {
  await clearFiles();
  for (const k of KEYS) if (!(opts.keepFired && k === 'lifeops.fired')) localStorage.removeItem(k);
}
