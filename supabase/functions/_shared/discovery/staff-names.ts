/**
 * The people a team or staff page lists: a name with a job title beside or
 * under it. Read by code, so no AI is needed and the quote is always the
 * page's own words. Who of them fits is decided elsewhere (pickSitePeople).
 */
import { commonWords, personName } from "./owner-names.ts";

export interface StaffPage { url: string; text: string; links?: string[] }
export interface StaffPerson { firstName: string; lastName: string; title: string; quote: string; sourceUrl: string }

const JOB = /(?<!\p{L})(director|directors?|manager|head of|head,|lead|coordinator|co-ordinator|officer|dean|founder|co-?founder|chief|ceo|coo|cto|president|partner|principal|owner|chair|specialist|advis[eo]r|consultant|associate|administrator|assistant|producer|designer|engineer|developer|strategist|leiter(?:in)?|leitung|geschäftsführer(?:in)?|referent(?:in)?|koordinator(?:in)?|projektmanager(?:in)?|directeur|directrice|responsable|director[ae]|coordinador[ae]?|gerente|direttore|direttrice|responsabile|coördinator|projectleider|manažer|ředitel(?:ka)?)(?!\p{L})/iu;
/** People on these pages do not work there. */
const VISITORS = /\/[^/]*(mentor|alumni|speaker|judge|jury|advisor|adviser|board|fellow|cohort|portfolio|startups?|founders|ventures|testimonial|stor(?:y|ies)|news|blog|event|student-|investor|partner|case-stud|clients?|work|projects?)[^/]*(\/|$)/i;
/** A heading after which the names are not staff any more. */
const VISITORS_HEADING = /^(?:our |the |meet (?:our |the )?)?(?:[\p{L}&-]+ ){0,3}(mentors?|alumni|speakers?|judges|jury|advisory (?:board|council)|advis[eo]rs|board(?: of (?:directors|advisors|trustees))?|fellows|entrepreneurs?[- ]in[- ]residence|testimonials?|success stories|portfolio|investors?|student ambassadors?)(?: network| & \p{L}+)?$/iu;
const STAFF_HEADING = /^(?:our |the |meet (?:our |the )?)?(?:[\p{L}&-]+ ){0,3}(team|staff|leadership|people|management|ansprechpartner(?:innen)?|équipe|equipo|contacts?|contact us)$/iu;
const NAME = /^(?:(?:Dr|Prof|Professor|Mr|Mrs|Ms|Mx|Herr|Frau|Dipl\.?-?\p{L}*|M\.?[AS]c?)\.? ?)*(\p{Lu}[\p{L}'’.-]*(?: (?:de|da|di|del|della|van|von|der|den|la|le|el|al|bin|ten|\p{Lu}[\p{L}'’.-]*|\(\p{Lu}\p{L}+\)|["“]\p{Lu}\p{L}+["”]))+)(?:,? (?:PhD|Ph\.D\.?|MBA|MSc|MA|BA|EdD|JD|MD|OBE|MBE|CBE|FRSA|she|he|they)\b.*)?$/u;
const cleanName = (value: string) => value.replace(/^(?:Professor|Associate Professor) /, '').replace(/\([^)]*\)|["“][^"”]*["”]/g, ' ').replace(/,? (?:PhD|Ph\.D\.?|MBA|MSc|EdD|JD|MD|OBE|MBE|CBE)\b.*$/, '').replace(/\s+/g, ' ').trim();
/** "Director, Innovation" is a title; a sentence about a director is not. */
const isTitle = (line: string) => !NAME_THEN_JOB.test(line) && line.length >= 3 && line.length <= 110 && line.split(' ').length <= 14 && /^[\p{Lu}"“(]/u.test(line) && JOB.test(line) && !/[.!?]$|\b(?:was|were|is|are|has|have|will|you|your|we|apply|contact|meet|read|view|learn)\b/i.test(line);
/** "Tom Clayton Head of Product": the job starts right after the name. */
const NAME_THEN_JOB = /^(\p{Lu}[\p{L}'’-]+(?: (?:de|da|di|van|von|der|la|le))* \p{Lu}[\p{L}'’-]+) ((?:Co-?founder|Founder|Founding|Owner|CEO|CTO|COO|CFO|CPO|Chief|Chair|President|Head of|Managing|Executive|Senior|Associate|Assistant|Deputy|Program(?:me)?|Operations|Creative|Technical|Product|Design|Growth|Commercial|Director|Partner|Principal|Manager|Lead)(?!\p{L}).{0,80})$/u;
/** Names of groups and places that look like a person's name. */
const NOT_PERSON = /\b(lab|labs|centre|center|framework|programs?|programmes?|polls|alley|network|hub|fund|ventures?|capital|university|college|school|institute|foundation|services?|innovation|career|careers|startups?|partners|award|prize|challenge|projects?|community|studio|space|campus|research|learn|explore|enter|past|upcoming|global|affairs|summer|winter|stipend|accelerator|incubator|internships?|workshops?)\b/i;
const FOUNDS = /^(?:(?:co-?)?founder|ceo|coo|cto|president|owner|director|partner|chief executive(?: officer)?)\b/i;
const sameWords = (text: string, business: string) => { const own = new Set(business.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2)); return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((word) => own.has(word)); };
/** "Founder of Tastehit" on an incubator's site runs Tastehit, not the incubator. */
const elsewhere = (title: string, business: string) => {
  const at = (/(?:^|\s)(?:of|at|@) (?:the )?(\p{Lu}[^,|]*)/u.exec(title) ?? /^(?:co-?)?founder(?: (?:&|and) ceo)?, (\p{Lu}[^,|]*)/iu.exec(title));
  return Boolean(at && FOUNDS.test(title) && (/(?:founder|ceo|owner)(?!\p{L})/iu.test(title) || /\bat\b|@/.test(title)) && !sameWords(at[1], business));
};
const PAST = /\b(former(?:ly)?|ex-|previous(?:ly)?|emeritus|emerita|retired|until \d{4}|visiting|guest|alumn\p{L}*|student|intern)(?!\p{L})/iu;

export function readStaff(pages: readonly StaffPage[], business = '', options: { owners?: boolean; limit?: number } = {}): StaffPerson[] {
  const found = new Map<string, StaffPerson>(), common = commonWords(pages), limit = options.limit ?? 40;
  for (const page of pages) {
    let path = '/';
    try { path = new URL(page.url).pathname; } catch { continue; }
    if (VISITORS.test(path) && !/\/(?:[^/]*-)?(?:team|staff|people)\/?$/i.test(path)) continue;
    const lines = page.text.split('\n').map((line) => line.replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/(\p{L}|\))[ :;,|–-]*(?: e\.)? *[\w.+-]+@[\w.-]+\.\w{2,}.*$/u, '$1').trim()).filter(Boolean);
    let visitors = false;
    const add = (rawName: string, title: string, quote: string) => {
      const person = JOB.test(rawName) || NOT_PERSON.test(rawName) ? null : personName(cleanName(rawName), business);
      title = title.replace(/[ :]+(?:e\.)?$/, '');
      if (!person || PAST.test(title) || elsewhere(title, business) || common.has(person.firstName.split(/[ -]/)[0].toLowerCase())) return;
      // On a program's site a bare "Founder" is usually a startup it helped.
      if (!options.owners && /founder|^(?:ceo|president|owner)$/i.test(title) && !STAFF_URL.test(path)) return;
      const id = `${person.firstName} ${person.lastName}`.toLowerCase();
      if (!found.has(id) && found.size < limit) found.set(id, { ...person, title: title.replace(/\s+/g, ' ').replace(/[ ,|–—-]+$/, '').trim().slice(0, 120), quote: quote.slice(0, 280), sourceUrl: page.url });
    };
    // Some pages print the job above the name. The order that fits more lines is the page's order.
    const jobFirst = lines.filter((line, at) => isTitle(line) && NAME.test(lines[at + 1] ?? '')).length > lines.filter((line, at) => NAME.test(line) && isTitle(lines[at + 1] ?? '')).length;
    for (const [index, line] of lines.entries()) {
      if (VISITORS_HEADING.test(line)) { visitors = true; continue; }
      if (STAFF_HEADING.test(line)) { visitors = false; continue; }
      if (visitors) continue;
      // "Jane Smith, Director of Innovation" or "Jane Smith – Director" on one line.
      const one = /^(.{5,60}?)(?:,| [|–—-]|:) ?(.{3,110})$/u.exec(line);
      if (one && NAME.test(one[1]) && isTitle(one[2].trim())) { add(one[1], one[2].trim(), line); continue; }
      const joined = NAME_THEN_JOB.exec(line);
      if (joined && isTitle(joined[2])) { add(joined[1], joined[2], line); continue; }
      if (!NAME.test(line) || line.length > 60) continue;
      if (jobFirst) { const above = lines[index - 1] ?? ''; if (isTitle(above)) add(line, above, `${above} ${line}`); continue; }
      const next = lines[index + 1] ?? '', after = lines[index + 2] ?? '';
      if (isTitle(next)) add(line, next, `${line} ${next}`);
      // A pronoun, a degree or a company line between the name and the job.
      else if (next.length < 30 && !NAME.test(next) && isTitle(after)) add(line, after, `${line} ${next} ${after}`);
    }
  }
  return [...found.values()];
}

/** The lines that mention a job, with their neighbours: what the AI needs from a page that is mostly menus. */
export function aroundJobs(text: string, limit = 2_400): string {
  const lines = text.split('\n'), keep = new Set<number>();
  for (const [index, line] of lines.entries()) if (JOB.test(line)) for (let at = Math.max(0, index - 2); at <= index + 1; at += 1) keep.add(at);
  const picked = [...keep].sort((a, b) => a - b).map((index) => lines[index]).filter((line) => line !== undefined).join('\n');
  return (picked.length > 120 ? picked : text).slice(0, limit);
}

const STAFF_PATH = /(?:^|[/-])(?:our-?|the-?|meet-?(?:the-?|our-?)?)?(team|staff|people|leadership|management|who-we-are|about|about-us|contact|contact-us|kontakt|contacts|ansprechpartner(?:innen)?|ansprechpersonen|mitarbeiter(?:innen)?|mitarbeitende|personen|personal|ueber-uns|uber-uns|equipo|nuestro-equipo|quienes-somos|equipe|notre-equipe|chi-siamo|over-ons|staff-directory|directory)(?:[-_][\p{L}-]{2,20})?(?:\.\p{L}{3,5})?\/?$/iu;
const STAFF_URL = /(team|staff|people|leadership|about|management|mitarbeit|equipo|equipe)[^/]*\/?$/i;
const BEST_PATH = /(team|staff|people|leadership|ansprechpartner|ansprechpersonen|mitarbeit|equipo|equipe|directory)/i;
const key = (value: string) => value.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/** The staff pages to read next, best first. Inside a larger site only the program's own section counts. */
export function staffPages(pages: readonly StaffPage[], domain: string, programUrl: string | null | undefined, limit = 3): string[] {
  const read = new Set(pages.map((page) => key(page.url)));
  let section = '';
  try { section = programUrl ? new URL(programUrl).pathname.replace(/\/+$/, '').replace(/\.\w{3,5}$/, '') : ''; } catch { section = ''; }
  const scored = new Map<string, { url: string; score: number }>();
  for (const link of pages.flatMap((page) => page.links ?? [])) {
    let url: URL;
    try { url = new URL(link); } catch { continue; }
    if (url.hostname.replace(/^www\./, '').toLowerCase() !== domain.replace(/^www\./, '').toLowerCase()) continue;
    const path = url.pathname, at = key(link);
    if (read.has(at) || !STAFF_PATH.test(path) || VISITORS.test(path.replace(/[^/]+\/?$/, '')) || /\.(pdf|jpe?g|png|webp|docx?)$/i.test(path)) continue;
    if (section && !path.startsWith(`${section}/`)) continue;
    const score = (BEST_PATH.test(path) ? 4 : /contact|kontakt/i.test(path) ? 1 : 2) - path.split('/').length * 0.1;
    if ((scored.get(at)?.score ?? -9) < score) scored.set(at, { url: link.replace(/[?#].*$/, ''), score });
  }
  return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.url);
}
