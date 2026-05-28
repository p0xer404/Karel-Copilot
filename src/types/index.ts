export type DetectedPlatform =
  | 'karel'
  | 'codelearn'
  | 'leetcode'
  | 'hackerrank'
  | 'codeforces'
  | 'codingame'
  | 'codewars'
  | 'atcoder'
  | 'stepik'
  | 'edx'
  | 'coursera'
  | 'generic-ide'
  | 'unknown';

export interface ExtractedImage {
  src: string;
  alt?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
}

export interface ExtractedScreenshot {
  dataUrl: string;
  source: 'visible-tab' | 'canvas' | 'cropped';
  width: number;
  height: number;
  capturedAt: number;
  label?: string;
}

export interface ExtractedPage {
  title: string;
  url: string;
  detectedPlatform: DetectedPlatform;
  question: string;
  instructions: string;
  code: string;
  visibleText: string;
  images: ExtractedImage[];
  screenshots: ExtractedScreenshot[];
  diagnostics: {
    questionScore: number;
    codeScore: number;
    imageCount: number;
    canvasCount: number;
  };
}

export interface OcrResult {
  text: string;
  confidence: number;
  durationMs: number;
}

export type UiLocale = 'ca' | 'es' | 'en';
export type UiTheme = 'light' | 'dark';

/** User-tunable settings — kept deliberately minimal. */
export interface ExtensionSettings {
  /** UI language for the side panel. */
  locale: UiLocale;
  /** Light or dark theme for the side panel. */
  theme: UiTheme;
  /** Whether to auto-send the prompt after injection. */
  autoSend: boolean;
  /** When true, after Gemini finishes generating, the largest code block
   * from the response is auto-typed into the Karel page's code editor. */
  autoApply: boolean;
  /** When true, auto-solve pauses on the page so the user can draw a path /
   * mark beepers / mark walls. The annotated screenshot + final code are then
   * uploaded to the hardcoded Supabase project (see src/config.ts) for AI
   * training. The upload is mandatory when this mode is on. */
  hintMode: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  locale: 'ca',
  theme: 'light',
  autoSend: true,
  autoApply: true,
  hintMode: false,
};

/** A user-drawn waypoint / annotation on top of the Karel world. Coordinates
 * are expressed in normalized [0..1] space relative to the captured rect so
 * the data is independent of the user's screen size. */
export interface HintPoint {
  x: number;
  y: number;
}

export type Direction = 'N' | 'E' | 'S' | 'W';

/** Optional Karel starting pose: a single arrow placed by the user that
 * pins down both Karel's initial cell and the direction he is facing. */
export interface KarelStart {
  x: number;
  y: number;
  direction: Direction;
}

/** Annotated hint payload produced by the page overlay. Coordinates are
 * normalized [0..1] floats relative to the rect; resolution is up to the
 * consumer (the prompt builder rounds to two decimals). */
export interface HintData {
  /** Always 'free' for now — grid mode was removed because the overlay
   * cannot detect the host page's actual Karel grid. Kept as a literal so
   * the Supabase column doesn't need a migration. */
  mode: 'free';
  /** Where Karel starts + the direction the arrow points. Optional — when
   * absent, the AI infers initial pose from the screenshot. */
  karelStart?: KarelStart;
  /** Ordered waypoints Karel should follow. */
  path: HintPoint[];
  /** Positions where Karel should pick a beeper up off the ground. */
  beepers: HintPoint[];
  /** Positions where Karel should put a beeper down (from the tray). */
  putBeepers: HintPoint[];
  /** Positions where Karel should break a wall. */
  walls: HintPoint[];
  /** Optional free-text note from the user. */
  note?: string;
  /** Bounding rect of the overlay in CSS pixels, used to scale coords back
   * to image pixels when uploading. */
  rect: { x: number; y: number; width: number; height: number };
}

/** Non-user-tunable constants used internally. */
export const INTERNAL = {
  /** Tesseract language code. OCR is off in the shipped build, but kept so
   * the prompt-builder type-checks. */
  ocrLang: 'eng',
  /** Max chars of extracted text included in the prompt. */
  maxPromptChars: 12000,
} as const;

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'debug';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  source: 'sidepanel' | 'background' | 'content' | 'automation' | 'ocr';
  message: string;
  data?: unknown;
}

export type AutomationStep =
  | 'idle'
  | 'analyzing'
  | 'capturing'
  | 'ocr'
  | 'awaiting-hint'
  | 'uploading-hint'
  | 'opening-gem'
  | 'waiting-gem'
  | 'injecting-prompt'
  | 'uploading-images'
  | 'sending'
  | 'done'
  | 'error';

export interface AutomationStatus {
  step: AutomationStep;
  message: string;
  progress: number;
  error?: string;
}
