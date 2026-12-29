/**
 * The text of a PDF, for AI providers that cannot read the file itself.
 * Pitch Deck Analyzer uses it only when Gemini, which sees the slides, is down.
 */

/** Room for a long deck inside the smallest backup's per-minute limit. */
const MAX_DECK_CHARS = 20_000;
/** Below this the deck is images, and an analysis of its text would be a guess. */
const MIN_DECK_CHARS = 300;

export async function pdfPages(pdfBase64: string): Promise<string[]> {
  // Loaded only when needed, so a normal analysis does not pay for it.
  const { extractText, getDocumentProxy } = await import("npm:unpdf@2.2.3");
  const bytes = Uint8Array.from(atob(pdfBase64), (character) => character.charCodeAt(0));
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false });
  return text;
}

/** The slides as numbered text, or null when there is too little to judge. */
export function deckTextForBackup(pages: string[]): string | null {
  const slides = pages.map((page) => page.replace(/\s+/g, " ").trim());
  if (slides.join("").length < MIN_DECK_CHARS) return null;
  // Every slide keeps a fair share: cutting the end would drop the team and the ask.
  const total = slides.reduce((sum, slide) => sum + slide.length, 0);
  const keep = Math.min(1, MAX_DECK_CHARS / total);
  return slides.map((slide, index) => `Slide ${index + 1}: ${slide.slice(0, Math.floor(slide.length * keep)) || "(no text)"}`).join("\n");
}
