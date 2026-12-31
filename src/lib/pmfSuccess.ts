/** Does PMF Lab work? Rows for the admin report, from admin_pmf_success_v1() (20261231100000). */
export interface Share { done: number; of: number }
export interface PmfSuccess {
  outcomes?: { eligible:number; reported:number; launched:number; pivoted:number; abandoned:number };
  generatedAt: string; decided: number; confirmed: Share; agreed: Share; agreedWarm: Share; agreedCold: Share;
  fiveTalks: Share; verdict: Share; medianDays: number | null; quoted: Share; acted: Share;
}
export interface SuccessRow { label: string; hint: string; value: string; target: string; met: boolean | null }

/** Under this many, a percentage says nothing, so the target is not judged. */
export const ENOUGH = 5;
const percent = ({ done, of }: Share) => (of ? Math.round((done / of) * 100) : null);
const shown = (share: Share) => (share.of ? `${percent(share)}% (${share.done} of ${share.of})` : 'Nobody yet');

export function pmfSuccessRows(data: PmfSuccess): SuccessRow[] {
  const row = (label: string, hint: string, share: Share, target: number): SuccessRow =>
    ({ label, hint, value: shown(share), target: `${target}%`, met: share.of >= ENOUGH ? percent(share)! >= target : null });
  const median = data.medianDays === null ? null : Number(data.medianDays);
  return [
    row('Confirmed what they are testing', 'Founders with an ICP who confirmed their claims', data.confirmed, 40),
    row('Agreed to talk', `Contacts with a full 14-day window who agreed within it. Known or introduced: ${shown(data.agreedWarm)}. Strangers: ${shown(data.agreedCold)}`, data.agreed, 20),
    row('Held five conversations', 'Founders with at least one conversation who reached five target customers', data.fiveTalks, 30),
    row('Reached a verdict', 'Ideas being tested that got Build, Narrow, Pivot or Stop', data.verdict, 25),
    { label: 'Time to a first verdict', hint: 'Middle value, from confirmed claims', value: median === null ? 'Nobody yet' : `${median} days`, target: '21 days or less', met: median !== null && data.verdict.done >= ENOUGH ? median <= 21 : null },
    row('Backed by a real quote', 'Accepted findings found word for word in a transcript', data.quoted, 60),
    row('Acted within 14 days', 'Founders who finished the task their verdict gave them', data.acted, 50),
  ];
}

/** Does finding people work? From admin_pmf_discovery_v1() (20261231140000). */
export interface PeopleSearchSuccess {
  founders: number; interviewsPerFounder: number | null; enough: Share; kept: Share; contacted: Share; agreed: Share; held: Share; introductions: Share; spentUsd: number;
  bySource: Array<{ source: string; kind: string | null; suggested: number; kept: number; contacted: number; agreed: number; held: number }>;
}
export function peopleSearchRows(data: PeopleSearchSuccess): SuccessRow[] {
  const row = (label: string, hint: string, share: Share, target: number): SuccessRow =>
    ({ label, hint, value: shown(share), target: `${target}%`, met: share.of >= ENOUGH ? percent(share)! >= target : null });
  const perFounder = data.interviewsPerFounder === null ? null : Number(data.interviewsPerFounder);
  return [
    { label: 'Interviews per founder who searched', hint: 'Distinct linked target interviews with reviewed findings across ideas with 21 days of follow-up', value: perFounder === null ? 'Nobody yet' : String(perFounder), target: '3', met: data.founders >= ENOUGH && perFounder !== null ? perFounder >= 3 : null },
    row('Searches with enough people', 'Searches that suggested five or more', data.enough, 70),
    row('Kept', 'Suggested people the founder did not dismiss', data.kept, 50),
    row('Contacted', 'People kept who were written to', data.contacted, 40),
    row('Said yes', 'Contacted prospects who booked or completed an interview', data.agreed, 10),
    row('Talked', 'Bookings followed by a reviewed target interview within the 21-day window', data.held, 75),
  ];
}
