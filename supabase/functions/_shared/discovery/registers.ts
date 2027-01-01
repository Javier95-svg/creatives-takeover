/**
 * Official company registers that are free to reuse: a last look for a
 * business whose own pages name nobody. Norway's register is open data
 * (NLOD 2.0). Birth dates in the answer are never read.
 */
export interface RegisteredPerson { firstName: string; lastName: string; title: string; quote: string; sourceUrl: string }
const API = 'https://data.brreg.no/enhetsregisteret/api/enheter';
const plain = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = (value: string) => plain(value).split(' ').filter((word) => word.length > 1 && !/^(as|asa|enk|da|ans|nuf|sa|og|the|avd|avdeling)$/.test(word));
/** Who runs it, most useful first. Chairs of the board and accountants are not asked about the kitchen. */
const ROLES: Array<[string, string]> = [['INNH', 'Owner'], ['DAGL', 'Managing director']];

/** Only the same name in the same town counts: a near miss would name a stranger. */
export function sameBusiness(listed: { name: string; city: string }, registered: { navn?: string; forretningsadresse?: { kommune?: string; poststed?: string } }): boolean {
  const ours = words(listed.name), theirs = words(registered.navn ?? ''), towns = plain(`${registered.forretningsadresse?.kommune ?? ''} ${registered.forretningsadresse?.poststed ?? ''}`);
  return ours.length > 0 && ours.length === theirs.length && ours.every((word) => theirs.includes(word)) && Boolean(listed.city) && towns.includes(plain(listed.city));
}

export async function norwayRunsIt(business: { name: string; city: string }): Promise<RegisteredPerson | null> {
  const get = async (url: string) => {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4_000) });
    if (!response.ok) { await response.body?.cancel(); return null; }
    return await response.json();
  };
  const found = await get(`${API}?${new URLSearchParams({ navn: business.name.slice(0, 80), size: '10', konkurs: 'false' })}`);
  const same = ((found?._embedded?.enheter ?? []) as Array<{ navn: string; organisasjonsnummer: string; forretningsadresse?: { kommune?: string; poststed?: string } }>).filter((item) => sameBusiness(business, item));
  if (same.length !== 1 || !/^\d{9}$/.test(same[0].organisasjonsnummer)) return null;
  const roles = await get(`${API}/${same[0].organisasjonsnummer}/roller`);
  const all = ((roles?.rollegrupper ?? []) as Array<{ roller?: Array<{ type?: { kode?: string }; fratraadt?: boolean; avregistrert?: boolean; person?: { navn?: { fornavn?: string; mellomnavn?: string; etternavn?: string }; erDoed?: boolean } }> }>).flatMap((group) => group.roller ?? []);
  for (const [code, title] of ROLES) {
    const row = all.find((item) => item.type?.kode === code && !item.fratraadt && !item.avregistrert && !item.person?.erDoed && item.person?.navn?.fornavn && item.person.navn.etternavn);
    const name = row?.person?.navn;
    if (name) return {
      firstName: [name.fornavn, name.mellomnavn].filter(Boolean).join(' ').slice(0, 60), lastName: name.etternavn!.slice(0, 60), title,
      quote: `${same[0].navn}: ${[name.fornavn, name.mellomnavn, name.etternavn].filter(Boolean).join(' ')}, ${title.toLowerCase()} (Norwegian business register)`, sourceUrl: `https://virksomhet.brreg.no/nb/oppslag/enheter/${same[0].organisasjonsnummer}`,
    };
  }
  return null;
}
