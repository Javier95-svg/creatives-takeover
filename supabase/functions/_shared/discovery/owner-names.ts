/**
 * Names and jobs read from a business's own pages by code alone: no AI, no
 * waiting, nothing invented. Many countries require a legal page that names
 * who runs the business (Impressum, mentions légales, aviso legal). Import-free.
 */

export interface PageText { url: string; text: string; title?: string; links?: readonly string[] }
/** firstName + lastName, the job in the page's own words, and those words. */
export interface NamedPerson { firstName: string; lastName: string; title: string; quote: string; sourceUrl: string; rank: number }

/** Legal pages by their usual addresses and link names, best first. */
const LEGAL_PATH = /(impressum|imprint|legal-?notice|legal-?disclosure|mentions?-?_?l[eé]gales?|informations?-legales|aviso-?_?legal|nota-?legal|informacion-legal|note-?_?legali|informazioni-legali|colofon|disclaimer|aviso-lega|informacoes-legais|datos-legales|om-oss|om-os|kontakta?-oss|bedrijfsgegevens)/i;
const PEOPLE_PATH = /\/[^/]*(about|our-story|the-story|history|who-we-are|meet-|founder|owner|team|staff|people|ueber-uns|uber-uns|%c3%bcber-uns|wir-ueber|equipe|%c3%a9quipe|notre-histoire|a-propos|qui-sommes|nosotros|quienes-somos|equipo|historia|chi-siamo|la-storia|over-ons|ons-team|om-oss|om-os|sobre|quem-somos|o-nas|contact|kontakt|contacto|contatti)[^/]*\/?$/i;
const NOT_PEOPLE = /\/(products?|collections?|blogs?|news|shop|events?|recipes?|tag|category|wp-json|feed)\//i;
/** Where a business prints its registration number when its menu has nothing better. */
const NUMBER_PATH = /(terms|privacy|legal|conditions|podmink|podmienk|gdpr|personvern|osobn[iy]ch-udaj)/i;
const key = (value: string) => value.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/** The legal page first, then the pages that introduce people. */
export function namePages(pages: readonly PageText[], limit = 3, numbers = false): string[] {
  const home = pages[0] ? key(pages[0].url).split('/')[0] : '';
  const read = new Set(pages.map((page) => key(page.url)));
  const found = new Map<string, { url: string; score: number }>();
  for (const link of pages.flatMap((page) => page.links ?? [])) {
    let path: string;
    try { const url = new URL(link); path = `${url.pathname}${url.search}`; } catch { continue; }
    const at = key(link);
    if (at.split('/')[0] !== home || read.has(at) || path.length > 90 || /\.(pdf|jpe?g|png|webp|docx?)$/i.test(path)) continue;
    const score = LEGAL_PATH.test(path) ? 3 : PEOPLE_PATH.test(path) && !NOT_PEOPLE.test(path) ? (/contact|kontakt|contatti/i.test(path) ? 1 : 2) : numbers && NUMBER_PATH.test(path) ? 0.5 : 0;
    if (score && (found.get(at)?.score ?? 0) < score) found.set(at, { url: link.replace(/#.*$/, ''), score });
  }
  const sorted = [...found.values()].sort((a, b) => b.score - a.score);
  // One legal page is enough; the other reads go to pages about people.
  const legal = sorted.filter((item) => item.score === 3).slice(0, 1);
  return [...legal, ...sorted.filter((item) => item.score < 3)].slice(0, limit).map((item) => item.url);
}

const U = '\\p{Lu}', L = "[\\p{L}'’-]";
const PARTICLE = '(?:de|del|della|di|da|dos|van|von|der|den|ter|ten|la|le|el|al|bin|ben|af|zu)';
const WORD = `${U}${L}*${L}`;
/** Two to four words of a name on one line, with small words such as "van der" inside. */
const NAME = `${WORD}(?:[ ]${U}\\.)?(?:[ ]+(?:${PARTICLE}[ ]+){0,2}${WORD}){1,3}`;
const HONORIFIC = '(?:(?:Herrn?|Frau|Hr\\.|Fr\\.|Dr\\.|Prof\\.|Dipl\\.-?\\p{L}*\\.?|Mag\\.|Ing\\.|Mr\\.?|Mrs\\.?|Ms\\.?|M\\.|Mme\\.?|Mlle|Monsieur|Madame|Sig\\.(?:ra)?|Sr\\.|Sra\\.|D\\.|Dña\\.|Don|Doña|Chef|Rechtsanw[aä]lt(?:in)?|RA)[ ]+){0,2}';

/** Words that say "this person owns or runs the business". */
const OWNER_LABEL = [
  'Inhaber(?:in)?(?:\\s*(?:und|&)\\s*(?:Geschäftsführer(?:in)?|Betreiber(?:in)?))?', 'Geschäftsführende[rn]?\\s+Gesellschafter(?:in)?', 'Geschäftsführer(?:in|innen)?', 'Geschäftsführung', 'Geschäftsinhaber(?:in)?', 'Betreiber(?:in)?', 'Einzelunternehmer(?:in)?',
  'Vertreten durch(?: (?:den|die) Geschäftsführer(?:in)?| (?:den|die) Inhaber(?:in)?)?', 'Vertretungsberechtigte?r?(?:\\s+(?:Geschäftsführer(?:in)?|Gesellschafter(?:in)?|Person))?', 'Gesellschafter(?:in)?',
  'Gérante?s?', 'Président(?:e)?', 'Exploitante?', 'Chef d[’\']entreprise', 'Fondat(?:eur|rice)',
  'Titular(?:\\s+(?:del? (?:sitio|web|la web|negocio)))?', 'Propietari[oa]', 'Gerente', 'Administrador(?:a)?(?:\\s+[uú]nic[oa])?', 'Fundador(?:a)?', 'Responsable legal',
  'Titolare(?!\\s+del\\s+tr)', 'Proprietari[oa]', 'Legale rappresentante', 'Amministrat(?:ore|rice)(?:\\s+unic[oa])?', 'Fondat(?:ore|rice)',
  '(?:Praktijk)?[Ee]igenaar', 'Eigenaresse', 'Oprichter', 'Daglig leder', 'Innehaver', 'Innehavare', 'Ägare', 'Grundare', 'Indehaver', '(?:Klinik)?[Ee]jer', 'Stifter', 'Verkställande direktör', 'Omistaja', 'Yrittäjä', 'Toimitusjohtaja',
  'Właściciel(?:ka)?', 'Proprietári[oa]', 'S[oó]ci[oa][- ]gerente', 'Majitel(?:ka)?', 'Majiteľ(?:ka)?', 'Jednatel(?:ka)?', 'Konateľ(?:ka)?', 'Provozovatel(?:ka)?', 'Prevádzkovateľ', 'Tulajdonos', 'Ügyvezető', 'Vlasni(?:k|ca)', 'Lastni(?:k|ca)',
  'Founding Partners?', 'Owner[- ]Directors?', '(?:Practice |Clinic |Business )[Oo]wners?', '(?:Practice |Clinical )[Pp]rincipal',
  '(?:(?:Veterinary|Dental) (?:Surgeon|Nurse) (?:&|and) )?(?:Clinical |Practice |Company |Founding |Creative )?[Dd]irectors?(?! (?:of|for|general)\\b)',
  'Co-?owner', 'Owner(?:[ ]?(?:&|and|/)[ ]?(?:Head Chef|Chef|Founder|Manager|Director|Operator))?', 'Co-?founder', 'Founder(?:[ ]?(?:&|and|/)[ ]?(?:CEO|Owner|Director))?', 'Proprietor', 'Managing Director', 'Managing Partner', 'Chef[- ]patron', 'CEO', 'Principal',
];
/** The person the law holds responsible for the site: in a small business nearly always who runs it. */
const SITE_LABEL = [
  '(?:Inhaltlich |Redaktionell )?[Vv]erantwortliche?r?(?:\\s+(?:für(?! den Datenschutz)|im|i\\.|nach|gemäß|gem\\.|gem|iSd|i\\.S\\.d\\.P\\.?)[^\\n:]{0,70})?', 'Direct(?:eur|rice)(?: de(?: la)?| de la)? publication', 'Responsable(?: de(?: la)?)? (?:publication|rédaction)', 'Propriétaire(?:\\s+du site)?', 'Redaktionsverantwortliche?r?',
];
const PROSE = [
  `(?:[Oo]wned(?: and (?:run|operated|managed))?|[Ff]ounded|[Rr]un|[Oo]pened|[Ss]tarted|[Ss]et up|[Ee]stablished|[Ll]ed) by(?: (?:husband[- ]and[- ]wife(?: team)?|brothers|sisters|chef(?:[- ](?:owner|patron))?|friends|local|couple|owner))?`,
  '(?:[Ff]ounded|[Oo]pened|[Ee]stablished|[Ss]tarted|[Ss]et up)(?: [\\p{L}\\d]+){1,4} by',
  `(?:Our|The|Your|by) (?:owner|founder|proprietor|chef[- ]patron|chef[- ]owner)(?:,| is)?`,
  '(?:fondée?|créée?|tenue?|dirigée?|gérée?)(?: en \\d{4})? par', '(?:fundad[oa]|cread[oa]|dirigid[oa]|regentad[oa])(?: en \\d{4})? por', '(?:fondat[oa]|gestit[oa]|dirett[oa])(?: nel \\d{4})? da',
  '(?:gegründet|geführt|geleitet|betrieben)(?: \\d{4})? von', '(?:opgericht|gerund)(?: in \\d{4})? door', '(?:startades|drivs|grundades|drives|startet|eies|ejes|drevet|grundlagt)(?: \\d{4})? a[vf]',
];
/** "Soy Iñigo Zarrabeitia": counts only when the next words say the business is theirs. */
const SELF = ['I am', 'I[’\']m', 'My name is', 'Ich bin', 'Mein Name ist', 'Je suis', 'Je m[’\']appelle', 'Soy', 'Me llamo', 'Mi nombre es', 'Sono', 'Mi chiamo', 'Ik ben', 'Mijn naam is', 'Jag heter', 'Jeg heter', 'Jeg hedder', 'Nazywam się', 'Jmenuji se', 'Sou (?:o|a)', 'Chamo-me'];
const THEIRS = /\b(owner|founder|creator of|founded|opened (my|the|this)|started (my|the|this)|i run|my (own )?(studio|shop|salon|clinic|practice|business|restaurant|café|cafe|bakery|gym|company)|inhaberin?|gründerin?|mein(e|em|en)? (studio|salon|praxis|betrieb|laden)|gérante?|fondat(eur|rice|ore)|créat(eur|rice)|mon (atelier|salon|restaurant|cabinet)|propietari[oa]|dueñ[oa]|fundador|creador|mi (propio )?(estudio|negocio|centro|taller|restaurante)|titolare|proprietari[oa]|il mio (studio|negozio|salone)|eigenaar|eigenaresse|oprichter|mijn (eigen )?(praktijk|salon|studio|zaak)|ägare|driver|innehaver|indehaver|ejer|właściciel|majitel)/i;

const JOINED = '(?:&|and|und|et|y|e|og|och|en|i|a)';
const join = (items: readonly string[]) => items.join('|');
const GAP = '[ \\t]*(?:[:：–—,-]|ist|is|est|es|è|war|:)?[ \\t]*(?:\\n[ \\t]*){0,2}(?:(?:den|die|der|le|la|el|Name)[ :]+)?';
const LABEL_NAME = new RegExp(`(?<![\\p{L}-])(${join(OWNER_LABEL)})(?:\\s*\\([^)\\n]{0,40}\\))?${GAP}(${HONORIFIC})(${NAME})`, 'gu');
const SITE_NAME = new RegExp(`(?<![\\p{L}-])(${join(SITE_LABEL)})${GAP}(${HONORIFIC})(${NAME})`, 'gu');
/** "Amy Clough – Owner", "Amy Clough, founder", or the job on the next line. */
const NAME_LABEL = new RegExp(`(?<=^|[\\n.•|»] ?|, )(${HONORIFIC})(${NAME})[ \\t]*(?:[,|–—:(-]|\\n|&raquo;|»)[ \\t\\n]*(?:the |our |is (?:the|our) )?(${join(OWNER_LABEL)})(?![\\p{L}])`, 'giu');
/** "Inhaber Jasmin & Herbert Hochreiter": two people with one surname. */
const COUPLE_NAME = new RegExp(`(?<![\\p{L}-])(${join([...OWNER_LABEL, PROSE[0]])})${GAP}(${WORD})[ ]${JOINED}[ ](${WORD}[ ]+(?:${PARTICLE}[ ]+){0,2}${WORD})(?![\\p{L}]|[ ]+\\p{Lu}\\p{Ll})`, 'gu');
const SELF_NAME = new RegExp(`(?<![\\p{L}-])(${join(SELF)})[ ]+(${HONORIFIC})(${NAME})`, 'gu');
const PROSE_NAME = new RegExp(`(?<![\\p{L}-])(${join(PROSE)})[ ]+(${HONORIFIC})(${NAME})`, 'gu');

/** Words found in headings, company names and addresses, never in a person's name. */
const NOT_NAME = new Set(('gmbh ug ag kg ohg gbr mbh co ev sas sarl sa eurl sasu sci srl srls spa snc sl slu cb ltd limited llp plc inc llc bv nv as ab aps oy restaurant ristorante restaurante pizzeria trattoria osteria bistro brasserie café cafe bar hotel hostel salon studio praxis klinik clinic dental dentist zahnarzt zahnarztpraxis group gruppe groupe holding company firma unternehmen società societe société verwaltung verwaltungs gastronomie gastro catering service services shop store praxen'
  + ' der die das den dem des ein eine einer ihr ihre unser unsere wir sie und oder mit für bei auf aus von-der-firma anbieter name adresse anschrift straße strasse platz weg allee telefon tel fax email e-mail mail kontakt impressum datenschutz datenschutzerklärung haftung haftungsausschluss angaben gemäß umsatzsteuer steuernummer ust-id ust handelsregister registergericht amtsgericht registernummer website webseite internet verantwortlich inhalt inhalte hosting host webdesign design grafik foto fotos bilder konzept umsetzung urheberrecht aufsichtsbehörde berufsbezeichnung sitz gesellschaft öffnungszeiten startseite'
  + ' the our your this that we you they is are was for with and of by from in at on to an all new home about contact menu story team welcome book now read more view follow facebook instagram privacy policy terms conditions cookie cookies copyright rights reserved address phone street road lane avenue square house kitchen food family business owner owners operated director manager founder founders founded chef head'
  + ' le la les du des une un notre nos votre vous nous est et ou avec pour sur site siège social siret siren rcs tva capital adresse téléphone hébergeur hébergement éditeur directeur directrice publication responsable conception réalisation crédits photos mentions légales propriété intellectuelle données personnelles rue avenue boulevard place'
  + ' el los las una uno nuestro nuestra del y o con para por calle plaza avenida domicilio nif cif nie correo teléfono titular denominación razón registro mercantil aviso legal política privacidad'
  + ' il lo gli i nostro nostra e con per via piazza viale corso sede legale partita iva p.iva codice fiscale telefono titolare trattamento dati'
  + ' portal login links resident residents tenant tenants available units sales marketing executive non-executive assistant associate agent land case studies informationen detaillierte weitere mehr archbishop bishop saint sir king queen uk usa mrcvs rcvs bvsc bvetmed bds gdc vetmb phd msc bsc certavp veterinary surgeon nurse practice medical data protection officer customer care support online booking register registered number vat charity head-office branch managing sign up meet thai muay yoga pilates boxing karate slovenia denmark norway sweden poland belgium netherlands senior junior casino analyst lifestyle printing kommune gemeinde municipality council comune ayuntamiento mairie parish'
  + ' monday tuesday wednesday thursday friday saturday sunday montag dienstag mittwoch donnerstag freitag samstag sonntag lundi mardi mercredi jeudi vendredi samedi dimanche lunes martes viernes january march april may june july august september october november december'
  + ' germany deutschland france españa spain italia italy london berlin paris madrid münchen hamburg wien österreich zürich schweiz united kingdom england scotland wales ireland europe european union street').split(' '));
/** German joins words: "Inhabergeführtes Einzelunternehmen" is not a person. */
const NOT_NAME_PART = /unternehmen|geführt|betrieb|gesellschaft|restaurant|gasthof|gasthaus|inhaber|hauptmannschaft|magistrat|behörde|geschäft|verantwort|impressum|datenschutz|handwerk|kammer|entreprise|société|servizi|empresa/i;
const COMPANY = /\b(gmbh|ug|e\.?\s?k\.?|ag|kg|ohg|gbr|s\.?a\.?s\.?u?|s\.?a\.?r\.?l\.?|s\.?l\.?u?|s\.?r\.?l\.?s?|s\.?p\.?a|ltd|limited|llp|inc|llc|b\.?v|haftungsbeschränkt)\b\.?/i;
const PAST = /\b(former|formerly|ehemalig\w*|ancien(ne)?|antigu[oa]|anterior|tidligere|tidigare|voormalig\w*|dawny|bývalý|late(?! \d)|retired|passed away|in memory|1[0-9]\d\d)\b/i;
const OUTSIDER = /\b(hosting|host(ed)? by|hébergeur|hébergement|webdesign|web ?design|website by|design(ed)? by|realisierung|umsetzung|programmierung|agentur|agency|fotograf\w*|photo ?credits?|datenschutzbeauftragte\w*|data protection officer|delegado de protección|testimonial|review(ed)? by|proudly|powered by|©|automattic|wordpress|squarespace|wix|shopify|privacidad|datenschutz\w*)\b/i;

/** "Annie Steiner CEO, Greenprint" under a review on a stable's site works for Greenprint. */
const elsewhere = (after: string, business = '') => { const other = /^, ((?:\p{Lu}[\p{L}&.'’-]+ ?){1,4})[ ]*(?:\n|$)/u.exec(after)?.[1]; return Boolean(other && business && !sharesWord(other, business) && !/(Director|Manager|Chef|Designer|Dentist|Trainer|Founder|Owner|Realtor|CEO|Florist|Stylist|Therapist)/i.test(other)); };
/** Right after the name: a mayor or a manager acting for somebody else does not run this business. */
const NOT_THEIRS = /^[ ,–-]{0,3}(?:maire\b|président(?:e)? (?:CN|du|de la|des)|bürgermeister|alcalde|sindaco|mayor\b|im auftrag|of the original)/i;
const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const niceWord = (word: string, shout: boolean) => (word.length > (shout ? 1 : 3) && word === word.toUpperCase() ? word.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()) : word);

/** A person's name, or null for a heading, a company, a place or the business itself. */
export function personName(raw: string, business = ''): { firstName: string; lastName: string } | null {
  const words = raw.replace(/\s+/g, ' ').trim().split(' ');
  // "Meet Dr Najeeb Hussain": the name starts after the title.
  const titled = words.map((word) => /^(dr|prof|mr|mrs|ms|miss|mme|mlle|madame|monsieur|herrn?|frau|hi|hello|hallo|hola|i['’]m)[.!,]?$/i.test(word)).lastIndexOf(true);
  if (titled >= 0) words.splice(0, titled + 1);
  // A line that runs on into the next field: "Huong Nguyen Telefon".
  while (words.length > 2 && NOT_NAME.has(words[words.length - 1].toLowerCase().replace(/[.,:;]+$/, ''))) if (COMPANY.test(words.pop() ?? '')) return null;
  if (words.length < 2 || words.length > 5) return null;
  if (words.some((word, index) => NOT_NAME.has(word.toLowerCase()) && !(index > 0 && new RegExp(`^${PARTICLE}$`).test(word)))) return null;
  if (words.some((word) => NOT_NAME_PART.test(word))) return null;
  // "BVetMed", "GmbH": letters in capitals inside a word, unless it is McDonald, O'Brien or Smith-Jones.
  if (words.some((word) => /\p{Ll}\p{Lu}/u.test(word.replace(/^(Mc|Mac|De|Di|Da|La|Le|Van|Fitz|Del|D|O)(?=\p{Lu})/u, '')))) return null;
  const real = words.filter((word) => !/^\p{Lu}\.$/u.test(word));
  if (real.length < 2 || /^\p{Lu}{2}$/u.test(real[0]) || real[0].length < 2 || real.some((word) => /\d/.test(word))) return null;
  const business_ = new Set(plain(business).split(' ').filter((word) => word.length > 2));
  // "La Mère Jean" on the site of La Mère Jean is the restaurant. One shared word is fine: many owners give it their name.
  const own = plain(real.join(' ')).split(' ');
  if (business_.size && own.every((word) => business_.has(word))) return null;
  const split = words.length > 2 && new RegExp(`^${PARTICLE}$`).test(words[1]) ? 1 : words.findIndex((word, index) => index > 0 && (new RegExp(`^${PARTICLE}$`).test(word) || index === words.length - 1));
  const at = split < 1 ? words.length - 1 : split;
  const shout = words.every((word) => word === word.toUpperCase());
  const nice = (word: string) => niceWord(word, shout);
  return { firstName: words.slice(0, at).map(nice).join(' '), lastName: words.slice(at).map(nice).join(' ') };
}

/** Legal pages print identity numbers and birth dates next to the name: never stored. */
export const withoutIds = (quote: string) => quote.replace(/\b(?:[XYZ]?\d{7,8}[ -]?[A-Z]|[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]|\d{2}[./-]\d{2}[./-](?:19|20)\d{2}|\d{6}[-/]\d{3,4})\b/gi, '')
  .replace(/[\s,;(–-]*\b(?:DNI|NIF|NIE|C\.?F\.?|codice fiscale|geb(?:oren)?\.?(?: am)?|born|nacid[oa](?: el)?)[ .:]*$/i, '').replace(/[\s,;:–-]+$/, '').trim();
const quoteAround = (text: string, from: number, to: number) => {
  const start = Math.max(text.lastIndexOf('\n', from - 1) + 1, from - 60);
  const stop = text.indexOf('\n', to);
  return text.slice(start, Math.min(stop < 0 ? text.length : stop, to + 80)).replace(/\s+/g, ' ').trim().slice(0, 280);
};

const sharesWord = (name: string, business = '') => { const own = new Set(plain(business).split(' ').filter((word) => word.length > 3)); return plain(name).split(' ').some((word) => own.has(word)); };
/** "Candice Flamand – hello@webstudio.fr" on a restaurant's site is the web designer. */
const otherCompany = (after: string, url: string) => {
  const mail = /@([a-z0-9-]+)\./i.exec(after)?.[1].toLowerCase();
  return Boolean(mail && !/^(gmail|googlemail|outlook|hotmail|yahoo|icloud|gmx|web|t-online|orange|wanadoo|free|laposte|sfr|live|aol|libero|proton)/.test(mail) && !new URL(url).hostname.replace(/[^a-z0-9]/g, '').includes(mail.replace(/-/g, '').slice(0, 8)));
};
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Job titles the founder looks for ("Practice manager"), next to a name on a team page. */
function roleMatcher(roles: readonly string[]): RegExp[] {
  const wanted = roles.map((role) => role.trim()).filter((role) => role.length > 3).map((role) => escape(role).replace(/\s+/g, '[ -]'));
  if (!wanted.length) return [];
  const title = `((?:${U}[\\p{L}&/-]*[ ]+){0,3}(?:${join(wanted)})(?:[ ]+(?:&|and|und|et)[ ]+${U}[\\p{L} -]{2,30})?)`;
  return [
    new RegExp(`(?<=^|[\\n.•|»] ?)(${HONORIFIC})(${NAME})[ \\t]*(?:[,|–—:(-]|\\n|»)[ \\t\\n]*${title}(?![\\p{L}])`, 'giu'),
  ];
}

/** "Portal", "Agent" or "Carpets" also appear without a capital somewhere on the site. A first name does not. */
export function commonWords(pages: readonly PageText[]): Set<string> {
  const common = new Set<string>();
  for (const page of pages) for (const match of page.text.matchAll(/(?<![\p{L}\p{N}@./_-])\p{Ll}{3,}(?![\p{L}\p{N}@_/-]|\.\p{L})/gu)) common.add(match[0]);
  return common;
}
/** "Sales & Marketing Director" and "Non-Executive Director" do not run the business. */
const NARROW_DIRECTOR = /(?:\p{L}|&)[ -]$/u;
const PLAIN_DIRECTOR = /\b(our|the|current|two|three|four|joint|is|and|are|by|with|company|practice|clinical)[ -]$/i;

/**
 * Everyone a page names as running the business, or with one of the jobs
 * looked for. `owners` off means only the asked jobs count.
 */
export function readNames(pages: readonly PageText[], options: { roles?: readonly string[]; owners?: boolean; site?: boolean; business?: string } = {}): NamedPerson[] {
  const found = new Map<string, NamedPerson>();
  const common = commonWords(pages);
  for (const page of pages) {
    const text = page.text;
    const take = (match: RegExpMatchArray, title: string, name: string, rank: number) => {
      const at = match.index ?? 0, end = at + match[0].length;
      const person = personName(name, options.business);
      const near = text.slice(Math.max(0, at - 70), at);
      if (person && common.has(person.firstName.split(/[ -]/)[0].toLowerCase())) return;
      if (/^directors?$/i.test(title) && match[0].startsWith(title) && NARROW_DIRECTOR.test(near) && !PLAIN_DIRECTOR.test(near)) return;
      // Prose about long ago: "established in 1911. The practice was created by …".
      if (rank === 2 && /\b1\d\d\d\b/.test(near + match[0])) return;
      // A label that often names the company or the web designer needs a second look.
      if (rank === 1 && (sharesWord(name, options.business) || otherCompany(text.slice(end, end + 70), page.url))) return;
      if (!person || COMPANY.test(text.slice(end, end + 45).split(/[\n,;(]/)[0]) || /^[^\n]{0,45}, ?S\.?[LA]\.?\b/.test(text.slice(end, end + 55)) || NOT_THEIRS.test(text.slice(end, end + 40)) || elsewhere(text.slice(end, end + 70), options.business) || PAST.test(`${near.split(/[.\n]/).pop()} ${match[0]} ${text.slice(end, end + 25)}`) || OUTSIDER.test(near)) return;
      const id = plain(`${person.firstName} ${person.lastName}`);
      const row = { ...person, title: title.replace(/\s+/g, ' ').trim().slice(0, 80), quote: withoutIds(quoteAround(text, at, end)), sourceUrl: page.url, rank };
      const before = found.get(id);
      if (!before || before.rank < rank) found.set(id, row);
    };
    for (const pattern of roleMatcher(options.roles ?? [])) for (const match of text.matchAll(pattern)) {
      // The flag that ignores case also accepts small letters, so the capitals are checked here.
      if (new RegExp(`^${NAME}$`, 'u').test(match[2])) take(match, match[3], match[2], 4);
    }
    if (options.owners === false) continue;
    for (const match of text.matchAll(LABEL_NAME)) take(match, match[1], match[3], 3);
    for (const match of text.matchAll(NAME_LABEL)) if (new RegExp(`^${NAME}$`, 'u').test(match[2])) take(match, match[3], match[2], 3);
    for (const match of text.matchAll(PROSE_NAME)) take(match, /found|start|set up|establish|creat|open|fond|cré|fund|grün|opgericht|grund/i.test(match[1]) ? 'Founder' : 'Owner', match[3], 2);
    for (const match of text.matchAll(COUPLE_NAME)) take(match, /^\p{Lu}/u.test(match[1]) ? match[1] : 'Owner', `${match[2]} ${match[3].split(/ +/).slice(1).join(' ')}`, 3);
    for (const match of text.matchAll(SELF_NAME)) {
      const end = (match.index ?? 0) + match[0].length;
      if (THEIRS.test(text.slice(end, end + 160)) && !/testimonial|review|blog/i.test(page.url)) take(match, 'Owner', match[3], 2);
    }
    if (options.site) for (const match of text.matchAll(SITE_NAME)) take(match, match[1], match[3], 1);
  }
  return [...found.values()].sort((a, b) => b.rank - a.rank);
}

const ENGLISH: Array<[RegExp, string]> = [
  [/gesellschafter/i, 'Managing partner'], [/inhaber|eigenaar|eigenaresse|innehav|ägare|indehaver|ejer|właściciel|majite[lľ]|provozovatel|prevádzkovateľ|omistaja|yrittäjä|tulajdonos|vlasni|lastni|owner[- ]director|titular|titolare|propri|propiet|exploitant|betreiber|einzelunternehmer/i, 'Owner'],
  [/geschäftsführ|gérant|gerente|amministrat|administrador|daglig leder|verkställande|jednatel|konateľ|toimitusjohtaja|ügyvezető|chef d.entreprise/i, 'Managing director'], [/président/i, 'President'],
  [/fondat|fundador|oprichter|grundare|stifter|founding/i, 'Founder'], [/^directors?$/i, 'Director'], [/vertret|legale rappresentante|responsable legal/i, 'Legal representative'],
  [/verantwort|publication|rédaction/i, 'Responsible for the website'],
];
/** The job in English for the founder; the page's own words stay in the quote. */
export const jobInEnglish = (raw: string): string => { const title = raw.replace(/^(?:the|a|an) /i, '').split(/ (?:of|in|at|with|behind) /i)[0].replace(/[ ,&-]+$/, '').slice(0, 60); return inEnglish(title); };
const inEnglish = (title: string): string => ENGLISH.find(([pattern]) => pattern.test(title))?.[1]
  ?? (title.length > 3 && title === title.toUpperCase() ? title.charAt(0) + title.slice(1).toLowerCase() : title.charAt(0).toUpperCase() + title.slice(1));

/** Is this really the business's own site? Expired addresses show someone else's, and a town's directory page lists many businesses. */
export function isOwnPage(business: string, domain: string, pages: readonly PageText[], listedUrl = ''): boolean {
  if (/\b(casino|betting|gambling|slots)\b/i.test(pages[0]?.text.slice(0, 2_000) ?? '') && !/casino/i.test(business)) return false;
  const words = plain(business).split(' ').filter((word) => word.length > 2 && !NOT_NAME.has(word));
  if (!words.length) return true;
  const address = domain.replace(/[^a-z0-9]/g, ''), german = plain(business.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')).split(' ').filter((word) => word.length > 2 && !NOT_NAME.has(word));
  if ([...words, ...german].some((word) => address.includes(word))) return true;
  // Another name in the address: only its front page can be the business's own.
  if (/^(?:https?:\/\/)?[^/]+\/[^/]+\/[^/]+/i.test(listedUrl)) return false;
  const where = plain(pages.map((page) => `${page.title ?? ''} ${page.text.slice(0, 4_000)}`).join(' '));
  return words.some((word) => where.includes(word));
}
