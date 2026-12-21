/** Markdown answers read as plain text in a one-line preview. */
export const plain = (text: string) => text.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`~|]|\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

const BRIEF_LIMIT = 160;
/**
 * A short description of the conversation: the opening of Pulse's answer
 * (its direct answer), one or two sentences and never more than about two
 * lines, so a long history stays easy to scan.
 */
export function briefPreview(answer: string) {
  const text = plain(answer);
  if (text.length <= BRIEF_LIMIT) return text;
  const sentences = text.match(/[^.!?]+[.!?]+["'”’)\]]*(?=\s|$)/g) ?? [];
  let brief = '';
  for (const sentence of sentences) {
    const next = (brief + ' ' + sentence.trim()).trim();
    if (next.length > BRIEF_LIMIT) break;
    brief = next;
  }
  if (brief) return brief;
  const cut = text.slice(0, BRIEF_LIMIT - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`;
}
