import { useCallback, useEffect, useState } from 'react';
import { sendMessage } from '@/messaging/messages';
import { subscribeSettings } from '@/storage/storage';
import {
  DEFAULT_SETTINGS,
  type AutomationStatus,
  type ExtensionSettings,
  type ExtractedPage,
  type ExtractedScreenshot,
} from '@/types';

export function useExtensionState() {
  const [settings, setSettingsState] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [extraction, setExtraction] = useState<ExtractedPage | null>(null);
  const [screenshots, setScreenshots] = useState<ExtractedScreenshot[]>([]);
  const [status, setStatus] = useState<AutomationStatus>({
    step: 'idle',
    message: 'Ready.',
    progress: 0,
  });

  // Load settings + last extraction on mount.
  useEffect(() => {
    void (async () => {
      const s = await sendMessage<ExtensionSettings>({ type: 'GET_SETTINGS' });
      if (s?.ok) setSettingsState(s.data);
      const last = await sendMessage<ExtractedPage | null>({ type: 'GET_LAST_EXTRACTION' });
      if (last?.ok && last.data) setExtraction(last.data);
    })();
  }, []);

  // Subscribe to settings changes (sync across windows).
  useEffect(() => subscribeSettings(setSettingsState), []);

  // Listen for status + extraction broadcasts from the background.
  useEffect(() => {
    const listener = (msg: unknown) => {
      const m = msg as {
        type?: string;
        status?: AutomationStatus;
        extraction?: ExtractedPage;
      };
      if (m?.type === 'STATUS_UPDATE' && m.status) setStatus(m.status);
      if (m?.type === 'EXTRACTION_UPDATE' && m.extraction) setExtraction(m.extraction);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<ExtensionSettings>) => {
      const res = await sendMessage<ExtensionSettings>({ type: 'SET_SETTINGS', settings: patch });
      if (res?.ok) setSettingsState(res.data);
      return res;
    },
    [],
  );

  return {
    settings,
    updateSettings,
    extraction,
    setExtraction,
    screenshots,
    setScreenshots,
    status,
    setStatus,
  };
}
