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

export const CHAT_NAME_LIMIT = 80;

/** A saved chat's name: one line, trimmed, at most 80 characters. */
export function cleanChatName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, CHAT_NAME_LIMIT).trim();
}

/** The suggested name: the founder's first question, cut at a word. */
export function defaultChatName(question: string) {
  const text = cleanChatName(plain(question));
  if (text.length <= 60) return text;
  const cut = text.slice(0, 60);
  const space = cut.lastIndexOf(' ');
  return `${(space > 30 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`;
}

/** The name a saved conversation was given, if it was given one. */
export function savedChatName(context: unknown) {
  const name = (context as { savedTitle?: unknown } | null)?.savedTitle;
  return typeof name === 'string' && cleanChatName(name) ? cleanChatName(name) : null;
}
