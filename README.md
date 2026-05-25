# Karel Copilot

Copilot-style **side-panel AI assistant** for any webpage. It analyzes the page, captures screenshots, runs OCR, opens your **Gemini Gem**, and drives the chat UI to send the structured prompt automatically. **No Gemini API key — pure browser automation.**

> Built for Karel programming and custom programming-language exercises, but works on LeetCode / HackerRank / Codeforces / any educational IDE too.

---

## Features

- **Side panel** powered by `chrome.sidePanel` (persistent, resizable, dark mode).
- **Page analysis** — heuristic DOM extraction with platform detection (Karel, LeetCode, HackerRank, Codeforces, Codingame, Codewars, AtCoder, Stepik, edX, Coursera, Monaco/CodeMirror/Ace IDEs).
- **Screenshot capture** — `chrome.tabs.captureVisibleTab` + automatic canvas readouts.
- **OCR** — Tesseract.js (loaded on demand) so the assistant can read text in Karel world images.
- **Gemini automation** — opens your Gem, types the prompt, uploads the screenshots, clicks send. Resilient selectors + MutationObserver-based waits.
- **Structured prompt builder** — token-aware truncation across question / code / OCR / visible-text sections.
- **One-click Auto Solve** — runs the entire workflow.
- **Logs panel + status bar** so you can see exactly what the extension is doing.
- **Strongly typed TypeScript** end-to-end.

---

## Tech stack

- Chrome Extension **Manifest V3**
- **React 18** + **TypeScript**
- **Vite** + `@crxjs/vite-plugin`
- **TailwindCSS** (dark theme)
- **tesseract.js** for OCR

---

## Project layout

```
karel-copilot/
├── manifest.config.ts
├── vite.config.ts
├── tailwind.config.js
├── postcss.config.js
├── tsconfig.json
├── package.json
├── scripts/
│   └── generate-icons.mjs        # writes PNGs into public/icons
├── public/icons/                 # generated icon16/48/128 PNGs
└── src/
    ├── background/index.ts       # service worker — message router + orchestration
    ├── content/
    │   ├── page-analyzer.ts      # extracts question/code/images on any page
    │   └── gemini-automation.ts  # drives gemini.google.com (inject + upload + send)
    ├── automation/               # (reserved for future scripted flows)
    ├── capture/screenshot.ts     # captureVisibleTab wrapper
    ├── ocr/ocr-service.ts        # tesseract.js wrapper (lazy worker)
    ├── prompt/prompt-builder.ts  # structured Gem prompt with budget-aware clamps
    ├── messaging/messages.ts     # typed Message union + helpers
    ├── storage/storage.ts        # chrome.storage.sync settings + last extraction
    ├── sidepanel/
    │   ├── index.html
    │   ├── main.tsx
    │   ├── App.tsx
    │   ├── index.css
    │   ├── hooks/
    │   │   ├── useExtensionState.ts
    │   │   └── useLogs.ts
    │   └── components/
    │       ├── ActionButtons.tsx
    │       ├── ExtractionSummary.tsx
    │       ├── LogsPanel.tsx
    │       ├── PromptPreview.tsx
    │       ├── ScreenshotPreview.tsx
    │       ├── Settings.tsx
    │       └── StatusBar.tsx
    ├── types/index.ts
    └── utils/
        ├── async.ts              # waitFor / waitForSelector / withRetry
        ├── dom.ts                # safe HTML → text, dataUrl <-> File
        └── logger.ts             # cross-context log broadcaster
```

---

## Build & install

```bash
# 1. Install deps
npm install

# 2. Build the extension (writes ./dist)
npm run build
```

Then load it in Chrome:

1. Open `chrome://extensions`
2. Toggle **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `karel-copilot/dist` folder
5. Pin the extension and click its icon — the **side panel** opens.

For an HMR dev experience:

```bash
npm run dev
# then "Load unpacked" pointing at ./dist (crxjs writes it during dev)
```

---

## Configure your Gem

1. Open the side panel and click the **⚙ Settings** icon.
2. Paste your **Gemini Gem URL** — it must look like:

   ```
   https://gemini.google.com/gem/<your-gem-id>
   ```

3. Save. That's it. The Auto Solve button is now enabled.

> **Where to paste it:** in the side panel's Settings drawer, in the field labelled **Gemini Gem URL** (the same value is persisted in `chrome.storage.sync` so it syncs across your signed-in Chromes).

---

## Using it

| Button | What it does |
| --- | --- |
| **Analyze Page** | Runs the page analyzer in the active tab and shows the parsed result. |
| **Capture Screenshot** | Grabs the visible viewport of the active tab. |
| **Preview Prompt** | Builds the structured prompt (incl. OCR) so you can inspect it before sending. |
| **Send to Gem** | Sends the current prompt + screenshots to your Gem and (optionally) auto-presses Send. |
| **Auto Solve** | Does everything: analyze → capture → OCR → open Gem → inject → upload → send. |

The Karel world image is treated as **part of the executable problem definition**, not as context — the system prompt instructs Gemini to analyze it spatially before generating code.

---

## Permissions used (and why)

| Permission | Reason |
| --- | --- |
| `sidePanel` | Persistent side bar UI. |
| `activeTab` | Capture/analyze the tab the user is currently on. |
| `tabs` | Open / focus / find the Gemini tab. |
| `scripting` | Fallback injection of the page analyzer if the auto-injected script hasn't loaded. |
| `storage` | Save Gem URL + preferences. |
| `host_permissions: <all_urls>` | Page-analyzer content script needs to read any educational page. Only DOM is read; nothing is exfiltrated. |
| `host_permissions: gemini.google.com` | The automation content script that drives the chat UI. |

No API keys, no remote servers, no analytics.

---

## Notes & limits

- Gemini's DOM changes occasionally; the automation uses multiple ranked selectors + `MutationObserver`-based waits to stay robust. If the layout changes drastically, the **Logs panel** will show exactly which step failed.
- OCR via Tesseract.js downloads a ~10MB WASM bundle the first time you run it. It's cached afterwards.
- You must already be signed in to `gemini.google.com` in this Chrome profile.
- Some pages (chrome://, the Chrome Web Store, signed PDF viewers) cannot be analyzed — Chrome blocks content scripts there.

---

## Troubleshooting

- **"No Gem URL configured"** → Open Settings and paste your Gem URL.
- **"This tab is a privileged page"** → Switch to a regular http(s) tab.
- **Send button doesn't fire** → Check the Logs panel. If Gemini renamed something, you can adjust the selector arrays in `src/content/gemini-automation.ts`.
- **Screenshot is blank / black on a webgl canvas** → Karel renderers sometimes taint the canvas; the extension falls back to `captureVisibleTab`, which is what you want anyway.
