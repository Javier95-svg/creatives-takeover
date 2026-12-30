/** What a search looks for, in words a source can use. No server imports: tests load it. */
import { describeCountries } from "../../../../src/lib/researchCountries.ts";
import type { PmfSetup } from "../pmf-claims.ts";
import { guessKind, isSensitive, KIND_LABEL, type CustomerKind } from "./kinds.ts";

/** What a source needs to know. No name, email or idea of the founder. */
export interface SearchBrief {
  customer: string;
  problem: string;
  topic: string;
  kind: CustomerKind;
  roles: string[];
  organisation: string;
  /** ISO codes; empty means anywhere. */
  countries: string[];
  companyQueries: string[];
  hnQueries: string[];
  placeQueries: string[];
  /** Websites earlier searches for this idea already read. */
  skipSites?: string[];
}
export const whereText = (brief: Pick<SearchBrief, "countries">) => (brief.countries.length ? describeCountries(brief.countries) : "");


const list = (value: unknown, max: number, length: number) => (Array.isArray(value) ? value : [])
  .map((item) => (typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, length) : "")).filter((item) => item.length > 2).slice(0, max);

/** The AI's plan with every gap filled by code, so a search runs even when no model answers. */
export function toBrief(answer: Record<string, unknown> | null, setup: PmfSetup, group: string | null, countries: string[]): { brief: SearchBrief; sensitive: boolean } {
  const customer = group || setup.customer;
  const kinds = Object.keys(KIND_LABEL) as CustomerKind[];
  const kind = kinds.find((item) => item === answer?.kind) ?? guessKind(customer);
  const roles = list(answer?.roles, 6, 60), companyQueries = list(answer?.companyQueries, 3, 120), placeQueries = list(answer?.placeQueries, 3, 120);
  return {
    // Either one is enough: a wrong "sensitive" costs a few names, a missed one could hurt somebody.
    sensitive: answer?.sensitive === true || isSensitive(customer, setup.problem, setup.topic),
    brief: {
      customer, problem: setup.problem, topic: setup.topic, kind, countries,
      roles: roles.length ? roles : [customer.replace(/s$/i, "")],
      organisation: (typeof answer?.organisation === "string" && answer.organisation.trim().slice(0, 160)) || `an organisation run by or employing ${customer}`,
      companyQueries: companyQueries.length ? companyQueries : [`${customer} about us meet the team`, `${customer} our story`],
      placeQueries: placeQueries.length ? placeQueries : [`association for ${customer}`, `${customer} forum community`, `${customer} conference event`],
      // Every word must match on Hacker News, so two or three words at most.
      hnQueries: list(answer?.hnQueries, 4, 40).map((query) => query.split(" ").slice(0, 3).join(" ")).concat(answer ? [] : [setup.topic.split(" ").slice(0, 2).join(" ")]),
    },
  };
}

/** Three failures in a row: leave the source alone for an hour. */
export function isResting(steps: ReadonlyArray<{ status: string; finished_at: string | null }>, now = Date.now()): boolean {
  const last = steps.slice(0, 3);
  return last.length === 3 && last.every((step) => step.status === "failed") && now - Date.parse(last[0].finished_at ?? "") < 3_600_000;
}
