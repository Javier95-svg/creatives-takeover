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

// Both an explicit model decision and an independent professional signal are
// required. Unknown languages or ambiguous audiences still get places.
export function permitsNames(answer: Record<string, unknown> | null, setup: PmfSetup, group: string | null): boolean {
  if (!answer || answer.sensitive !== false || answer.professionalAdults !== true ||
      typeof answer.kind !== 'string' || !['job_role', 'software', 'local_owner', 'founder_creator'].includes(answer.kind)) return false;
  const audience = [setup.customer, group].filter(Boolean).join(' ');
  const generated = [answer.roles, answer.companyQueries, answer.hnQueries, answer.organisation]
    .flat().filter((v): v is string => typeof v === 'string');
  const text = [audience, setup.problem, setup.topic, ...generated].join(' ').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  if (isSensitive(text) || guessKind(audience) === 'consumer') return false;
  if (/\b(minors?|children|kids?|teens?|teenagers?|under.?18|students?|high.school|underage|schoolchildren|adolescen\w*|menores?|ninos?|ninas?|estudiantes?|enfants?|mineurs?|schuler|minderjahrig\w*|newlyweds|consumidores?|pacientes?|personas con|diabet\w*|salud|health|medical|religio\w*|sexual\w*|deuda\w*|debt|abuso|violencia|depresion|ansiedad|discapacidad|inmigrantes?)\b|\b(?:[1-9]|1[0-7])[- ](?:year[- ]olds?|years old|anos)\b/.test(text)) return false;
  return /\b(owners?|managers?|directors?|founders?|developers?|engineers?|programmers?|designers?|operators?|administrators?|consultants?|accountants?|retailers?|entrepreneurs?|freelancers?|marketers?|creators?|professionals?|executives?|ceos?|ctos?|sysadmins?|gerentes?|directores?|fundadores?|empresarios?|desarrolladores?|ingenieros?|propietarios?)\b/i.test(group || setup.customer);
}

/** The AI's plan with every gap filled by code, so a search runs even when no model answers. */
export function toBrief(answer: Record<string, unknown> | null, setup: PmfSetup, group: string | null, countries: string[]): { brief: SearchBrief; sensitive: boolean; namesAllowed: boolean } {
  const customer = group || setup.customer;
  const kinds = Object.keys(KIND_LABEL) as CustomerKind[];
  const kind = kinds.find((item) => item === answer?.kind) ?? guessKind(customer);
  const roles = list(answer?.roles, 6, 60), companyQueries = list(answer?.companyQueries, 3, 120), placeQueries = list(answer?.placeQueries, 3, 120);
  return {
    namesAllowed: permitsNames(answer, setup, group),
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

/** The answer as an object. Models sometimes send the bare list, or a trailing comma, instead of what was asked. */
export function parseAnswer(answer: string, prompt: string): Record<string, unknown> | null {
  const text = answer.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  const object = text.indexOf("{"), array = text.indexOf("[");
  const bare = array >= 0 && (object < 0 || array < object);
  const part = bare ? text.slice(array, text.lastIndexOf("]") + 1) : object >= 0 ? text.slice(object, text.lastIndexOf("}") + 1) : "";
  for (const candidate of [part, part.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const value = JSON.parse(candidate);
      if (!Array.isArray(value)) return value && typeof value === "object" ? value : null;
      const key = /Return \{"(\w+)":\s*\[/.exec(prompt)?.[1];
      // A list holding the whole answer, or the list that belongs under the asked key.
      if (key && value.length === 1 && value[0] && typeof value[0] === "object" && Array.isArray(value[0][key])) return value[0];
      return key ? { [key]: value } : null;
    } catch { /* The repaired text is next. */ }
  }
  return null;
}

/** Three failures in a row: leave the source alone for an hour. */
export function isResting(steps: ReadonlyArray<{ status: string; finished_at: string | null }>, now = Date.now()): boolean {
  const last = steps.slice(0, 3);
  return last.length === 3 && last.every((step) => step.status === "failed") && now - Date.parse(last[0].finished_at ?? "") < 3_600_000;
}
