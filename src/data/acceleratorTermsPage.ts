// /accelerator-terms: the public comparison of every program in
// acceleratorTerms.ts. Pure data, no "@/" imports: the prerender and the React
// page both read this file, so crawlers and visitors see the same table.
// Nothing here restates a program's terms; everything is derived.
import {
  ACCELERATOR_TERMS,
  ACCELERATOR_TERMS_CHECKED_AT,
  formatCheckedAt,
  termsCheckedAt,
  type AcceleratorTerms,
} from "./acceleratorTerms.ts";

/** Shown where the official pages we read don't give a term. Not a claim that the program hides it. */
export const NOT_STATED = "Not stated";

export const ACCELERATOR_TERMS_PATH = "/accelerator-terms";

export interface EquitySlice {
  /** The percentage exactly as the program writes it, such as "10–12%". */
  label: string;
  /** The figure, or the low end of a range. */
  low: number;
  /** The high end of a range; equal to low otherwise. */
  high: number;
}

/** The first percentage in a program's published equity terms, or null when it publishes none. */
export const equitySlice = (terms: Pick<AcceleratorTerms, "equity">): EquitySlice | null => {
  const match = terms.equity?.match(/(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))?%/);
  if (!match) return null;
  return { label: match[0], low: Number(match[1]), high: Number(match[2] ?? match[1]) };
};

export const takesNoEquity = (terms: Pick<AcceleratorTerms, "equity">) => /^None\b/.test(terms.equity ?? "");

/** Exact match: "None for gBETA…" covers one track, not the whole program. */
export const chargesNoFee = (terms: Pick<AcceleratorTerms, "fee">) => terms.fee === "None";

export const PROGRAMS_WITH_SLICE = ACCELERATOR_TERMS.flatMap((terms) => {
  const slice = equitySlice(terms);
  return slice ? [{ terms, slice }] : [];
}).sort((a, b) => a.slice.low - b.slice.low || a.slice.high - b.slice.high);

export const PROGRAMS_WITHOUT_EQUITY = ACCELERATOR_TERMS.filter(takesNoEquity);

export const TERMS_COUNTS = {
  total: ACCELERATOR_TERMS.length,
  slice: PROGRAMS_WITH_SLICE.length,
  noEquity: PROGRAMS_WITHOUT_EQUITY.length,
  unpublished: ACCELERATOR_TERMS.length - PROGRAMS_WITH_SLICE.length - PROGRAMS_WITHOUT_EQUITY.length,
};

const checkedDates = ACCELERATOR_TERMS.map(termsCheckedAt).sort();
export const TERMS_FIRST_CHECKED = checkedDates[0] ?? ACCELERATOR_TERMS_CHECKED_AT;
export const TERMS_LAST_CHECKED = checkedDates[checkedDates.length - 1] ?? ACCELERATOR_TERMS_CHECKED_AT;
export const TERMS_CHECKED_RANGE =
  TERMS_FIRST_CHECKED === TERMS_LAST_CHECKED
    ? `on ${formatCheckedAt(TERMS_LAST_CHECKED)}`
    : `between ${formatCheckedAt(TERMS_FIRST_CHECKED)} and ${formatCheckedAt(TERMS_LAST_CHECKED)}`;

export const ACCELERATOR_TERMS_SEO = {
  title: "Accelerator Terms Compared: Equity, Investment and Fees",
  description: `Compare ${TERMS_COUNTS.total} startup programs by the equity they take, the money they invest and the fees they charge, each checked on the program's own website.`,
};

export const ACCELERATOR_TERMS_COPY = {
  heading: "How much of your company does an accelerator take?",
  lead: `We checked ${TERMS_COUNTS.total} startup programs on their own websites. ${TERMS_COUNTS.slice} publish the percentage they take, ${TERMS_COUNTS.noEquity} take no equity, and for the other ${TERMS_COUNTS.unpublished} we found no published percentage.`,
  chartNote:
    "The slice each program publishes for its standard deal. Where a program gives a range, the paler part runs up to the higher figure. Some deals add more later, such as an uncapped SAFE that converts at your next round.",
  tableHeading: `Compare all ${TERMS_COUNTS.total} programs`,
  methodHeading: "How we checked",
  method: `We read each program's own website ${TERMS_CHECKED_RANGE} and kept its wording as closely as possible. "Not stated" means the official pages we read don't give that term; the program may share it elsewhere or when you apply. The list mixes accelerators, incubators, venture studios and early-stage funds, and shows the type of each. Terms change between cohorts, so confirm them with the program before you sign.`,
};

const nameList = (names: string[]) => `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const feeOf = (slug: string) => ACCELERATOR_TERMS.find((terms) => terms.slug === slug);

export const ACCELERATOR_TERMS_FAQS = [
  {
    question: "How much equity do startup accelerators take?",
    answer: `Of the ${TERMS_COUNTS.total} programs we checked, ${TERMS_COUNTS.slice} publish a percentage: ${nameList(PROGRAMS_WITH_SLICE.map(({ terms, slice }) => `${terms.name} (${slice.label})`))}. These figures cover the published standard deal. An uncapped SAFE or a later investment can add to them.`,
  },
  {
    question: "Which programs take no equity?",
    answer: `${TERMS_COUNTS.noEquity} of the programs we checked say they take none: ${nameList(PROGRAMS_WITHOUT_EQUITY.map((terms) => terms.name))}.`,
  },
  {
    question: "Which programs say they charge no fee?",
    answer: `${nameList(ACCELERATOR_TERMS.filter(chargesNoFee).map((terms) => terms.name))}. Others publish a fee, including Berkeley SkyDeck (${feeOf("berkeley-skydeck")?.fee}). If a program doesn't mention fees, ask for the answer in writing.`,
  },
];

/** One spreadsheet cell, quoted when it needs to be. */
const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export const acceleratorTermsCsv = (rows: AcceleratorTerms[] = ACCELERATOR_TERMS) =>
  [
    ["Program", "Type", "Investment", "Equity", "Program fee", "Length", "Location", "Checked on", "Official source"],
    ...rows.map((terms) => [
      terms.name,
      terms.model,
      terms.investment ?? NOT_STATED,
      terms.equity ?? NOT_STATED,
      terms.fee ?? NOT_STATED,
      terms.duration ?? NOT_STATED,
      terms.location ?? NOT_STATED,
      termsCheckedAt(terms),
      terms.sources.join(" "),
    ]),
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");

export const ACCELERATOR_TERMS_CITATION = `Creatives Takeover, "${ACCELERATOR_TERMS_COPY.heading}", updated ${formatCheckedAt(TERMS_LAST_CHECKED)}, https://creatives-takeover.com${ACCELERATOR_TERMS_PATH}`;

/** schema.org Dataset, the same object in the prerendered page and the React page. */
export const acceleratorTermsDatasetSchema = () => ({
  "@context": "https://schema.org",
  "@type": "Dataset",
  "@id": `https://creatives-takeover.com${ACCELERATOR_TERMS_PATH}#dataset`,
  name: ACCELERATOR_TERMS_SEO.title,
  description: `${ACCELERATOR_TERMS_COPY.lead} Investment, equity, fee, length and location as stated on each program's own website.`,
  url: `https://creatives-takeover.com${ACCELERATOR_TERMS_PATH}`,
  dateModified: TERMS_LAST_CHECKED,
  isAccessibleForFree: true,
  creator: { "@id": "https://creatives-takeover.com/#organization" },
  variableMeasured: ["Investment", "Equity", "Program fee", "Length", "Location"],
});
