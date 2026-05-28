import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

export default defineManifest({
  manifest_version: 3,
  name: 'Karel Copilot',
  description:
    'Copilot-style AI assistant sidebar for Karel programming challenges. Analyzes the page, captures the world, and sends it to the assistant automatically.',
  version: pkg.version,
  minimum_chrome_version: '116',
  action: {
    default_title: 'Open Karel Copilot',
  },
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  permissions: [
    'sidePanel',
    'scripting',
    'activeTab',
    'tabs',
    'storage',
    'declarativeNetRequestWithHostAccess',
  ],
  host_permissions: ['<all_urls>', 'https://gemini.google.com/*'],
  declarative_net_request: {
    rule_resources: [
      {
        id: 'gemini_iframe',
        enabled: true,
        path: 'rules/gemini-iframe.json',
      },
    ],
  },
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/page-analyzer.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
    {
      matches: ['<all_urls>'],
      js: ['src/content/hint-overlay.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
    {
      matches: ['https://gemini.google.com/*'],
      js: ['src/content/gemini-automation.ts'],
      run_at: 'document_idle',
      all_frames: true,
    },
  ],
  web_accessible_resources: [
    {
      resources: ['icons/*', 'assets/*', 'rules/*'],
      matches: ['<all_urls>'],
    },
  ],
  icons: {
    '16': 'icons/icon16.png',
    '48': 'icons/icon48.png',
    '128': 'icons/icon128.png',
  },
});
