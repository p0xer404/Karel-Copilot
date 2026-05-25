import type { ExtractedPage, OcrResult } from '@/types';

interface BuildPromptInput {
  extraction: ExtractedPage;
  ocr?: OcrResult | null;
  maxChars: number;
}

/** Truncate a long string in the middle, keeping head and tail. */
function clamp(s: string, max: number): string {
  if (!s) return '';
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.7);
  const tail = max - head - 32;
  return `${s.slice(0, head)}\n\n…[${s.length - max} chars omitted]…\n\n${s.slice(-tail)}`;
}

function section(title: string, body: string): string {
  return [
    '==================================================',
    title.toUpperCase(),
    '==================================================',
    '',
    body.trim() || '(none)',
    '',
  ].join('\n');
}

/** Build the structured Gem prompt. Token-aware via maxChars budget. */
export function buildPrompt({ extraction, ocr, maxChars }: BuildPromptInput): string {
  // Allocate budget across sections. Largest slice goes to the question, then
  // code, then visibleText fallback, then OCR.
  const budget = {
    question: Math.floor(maxChars * 0.45),
    code: Math.floor(maxChars * 0.25),
    visible: Math.floor(maxChars * 0.15),
    ocr: Math.floor(maxChars * 0.15),
  };

  const question = clamp(extraction.question || extraction.instructions, budget.question);
  const code = clamp(extraction.code, budget.code);
  const visible = clamp(extraction.visibleText, budget.visible);
  const ocrText = ocr?.text ? clamp(ocr.text, budget.ocr) : '';

  return [
    section(
      'SYSTEM CONTEXT',
      `You are an expert Karel programming assistant and expert in the custom programming language defined inside your Gem knowledge base.

The attached image represents the actual Karel world/environment.

Analyze the image spatially before generating code.`,
    ),
    section('TASK', 'Solve the programming challenge accurately.'),
    section(
      'PAGE META',
      `Title: ${extraction.title}
URL: ${extraction.url}
Detected platform: ${extraction.detectedPlatform}`,
    ),
    section('WEBPAGE QUESTION', question),
    section('VISIBLE CODE', code),
    section('OCR CONTENT', ocrText),
    section('VISIBLE TEXT (fallback context)', visible),
    section(
      'IMAGE CONTEXT',
      `The attached image(s) represent the Karel world/environment.

Analyze:
- Karel position
- orientation
- walls
- paths
- beepers
- obstacles
- goal states
- maze structure
- movement restrictions

The image is part of the executable problem definition.`,
    ),
    section(
      'INSTRUCTIONS',
      `1. Understand the challenge carefully
2. Analyze the image before solving
3. Use the language rules from your knowledge base
4. Produce a valid solution
5. Avoid hallucinations
6. Respect movement constraints
7. Generate concise and correct code
8. Explain briefly if necessary`,
    ),
  ].join('\n');
}
