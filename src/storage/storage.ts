import { DEFAULT_SETTINGS, type ExtensionSettings, type ExtractedPage } from '@/types';

const KEY_SETTINGS = 'karel-copilot.settings';
const KEY_LAST_EXTRACTION = 'karel-copilot.lastExtraction';

export async function getSettings(): Promise<ExtensionSettings> {
  const out = await chrome.storage.sync.get(KEY_SETTINGS);
  const stored = (out?.[KEY_SETTINGS] ?? {}) as Partial<ExtensionSettings>;
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function setSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.sync.set({ [KEY_SETTINGS]: next });
  return next;
}

export function subscribeSettings(
  cb: (settings: ExtensionSettings) => void,
): () => void {
  const listener = (
    changes: { [k: string]: chrome.storage.StorageChange },
    area: chrome.storage.AreaName,
  ) => {
    if (area !== 'sync' || !changes[KEY_SETTINGS]) return;
    const newValue = changes[KEY_SETTINGS].newValue as Partial<ExtensionSettings>;
    cb({ ...DEFAULT_SETTINGS, ...(newValue ?? {}) });
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function getLastExtraction(): Promise<ExtractedPage | null> {
  const out = await chrome.storage.local.get(KEY_LAST_EXTRACTION);
  return (out?.[KEY_LAST_EXTRACTION] as ExtractedPage | undefined) ?? null;
}

export async function setLastExtraction(extraction: ExtractedPage): Promise<void> {
  await chrome.storage.local.set({ [KEY_LAST_EXTRACTION]: extraction });
}
