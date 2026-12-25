/** Copy rules shared by the Demo Studio generator and its draft cleanup. */
export const forbiddenCopyTerms = [
  "revolutionary",
  "game-changing",
  "innovative",
  "powerful",
  "seamless",
  "effortless",
  "cutting-edge",
  "next-level",
  "disruptive",
  "world-class",
  "best-in-class",
  "synergy",
];

// Explicit placeholder forms only. The previous pattern included `\[.*?\]`,
// which rejected ANY bracketed text (e.g. "[2024]") and threw away otherwise
// good generations — a major source of template fallbacks on the draft path.
export const placeholderCopyPattern = /\{\{|\[\s*(your|insert|company|product|name|placeholder|tbd|xx?x?|n)\b/i;

export function isCleanCopy(text: string): boolean {
  if (placeholderCopyPattern.test(text)) return false;
  const lower = text.toLowerCase();
  return !forbiddenCopyTerms.some((term) => lower.includes(term));
}

export function cleanString(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
