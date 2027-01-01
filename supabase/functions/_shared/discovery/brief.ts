/** What a search looks for, in words a source can use. No server imports: tests load it. */
import { listCountries, pairQueries } from "./targets.ts";
import { typesFor } from "./business-types.ts";
import { countryByCode } from "../../../../src/lib/researchCountries.ts";
import type { PmfSetup } from "../pmf-claims.ts";
import { guessKind, isHarmful, isSensitive, KIND_LABEL, type CustomerKind } from "./kinds.ts";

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
  /** The few countries this search looks in, best first. Never empty. */
  targets: string[];
  /** Keys of the business types table. */
  businessTypes: string[];
  companyQueries: string[];
  /** The same search in the language of one country. */
  localQueries: Array<{ country: string; query: string }>;
  hnQueries: string[];
  placeQueries: string[];
  /** Websites earlier searches for this idea already read. */
  skipSites?: string[];
}
/** Every web search names one country, never a list of them. */
export function webQueries(brief: Pick<SearchBrief, "companyQueries" | "localQueries" | "targets" | "countries">, limit = 8): Array<{ query: string; country: string | null }> {
  const where = brief.countries.length ? brief.targets : [];
  const local = brief.localQueries.filter((item) => !where.length || where.includes(item.country));
  const pairs = [...local.map((item) => ({ query: item.query, country: item.country as string | null })), ...pairQueries(brief.companyQueries, where, limit)];
  const seen = new Set<string>();
  return pairs.map(({ query, country }) => {
    const name = country ? countryByCode(country)?.name ?? "" : "";
    return { country, query: name && !query.toLowerCase().includes(name.toLowerCase()) ? `${query} ${name}` : query };
  }).filter((item) => !seen.has(item.query.toLowerCase()) && Boolean(seen.add(item.query.toLowerCase()))).slice(0, limit);
}
/** For an instruction to the AI or a person to read: at most six names. */
export const whereText = (brief: Pick<SearchBrief, "countries" | "targets">) => (brief.countries.length ? listCountries(brief.targets) : "");


const list = (value: unknown, max: number, length: number) => (Array.isArray(value) ? value : [])
  .map((item) => (typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, length) : "")).filter((item) => item.length > 2).slice(0, max);

const plain = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** Never searched by name, wherever the words appear in who we look for. */
const NEVER = /\b(minors?|teens?|teenagers?|underage|under.?18s?|high.?school(ers)?|schoolchildren|adolescen\w*|menores?|mineurs?|schuler\w*|minderjahrig\w*|newlyweds?|recien casados|personas con|diabet\w*|sexual\w*|deudas?|endeudad\w*|abuso|violencia|depresion|ansiedad|discapacidad|inmigrantes?|immigrants?|migrants?)\b|\b(?:[1-9]|1[0-7])[- ](?:year[- ]olds?|years old|anos)\b/;
/** Private people, when the phrase is about them: "students at a university", not "student housing managers". */
const PRIVATE_PERSON = new RegExp('\\b(students?|children|child|kids?|ninos?|ninas?|estudiantes?|alumnos?|enfants?|etudiants?|studenten|patients?|pacientes?|consumers?|consumidores?|people|persons?|individuals?|personas?|users?|adults?|women|men|parents?|padres|madres|mothers?|fathers?|moms?|dads?|families|familias|gamers?|travell?ers?|tourists?|renters?|tenants?|retirees|pensioners|job.?seekers?|hobbyists?|runners?|cyclists?|(pet|cat|dog|home|car) owners?|home.?buyers?)'
  + "(?=\\s*$|\\s*[,;.()/]|\\s+(who|with|without|in|at|from|of|and|or|that|under|aged|over|on|for|to|looking|seeking|trying|living|que|con|de|en|y|qui|avec|mit|und)\\b)");
/** "Student founders" and "kid entrepreneurs" may be young, whatever the job. */
const YOUNG_WORKER = /\b(students?|kids?|child|young)\s+(founders?|entrepreneurs?|developers?|programmers?|creators?|coders?|artists?|influencers?|youtubers?|owners?)\b/;
const RUNS_SOMETHING = /\b(people|persons?|individuals?|women|men|adults?|personas?|parents?|mothers?|fathers?)\s+(who|that|que)\s+(own|run|manage|lead|work|teach|sell|build|operate|dirigen|gestionan|trabajan)\b/;

/**
 * Names need two yeses: the model says plainly that these are adults known for
 * their work, and nothing in who we look for says otherwise. Any profession
 * passes, because no list of jobs is ever complete. The problem's own words do
 * not decide who the person is: a dentist may talk about patients.
 */
export function permitsNames(answer: Record<string, unknown> | null, setup: PmfSetup, group: string | null): boolean {
  if (!answer || answer.sensitive !== false || answer.professionalAdults !== true ||
      typeof answer.kind !== 'string' || !['job_role', 'software', 'local_owner', 'founder_creator'].includes(answer.kind)) return false;
  const words = (...values: unknown[]) => values.flat().filter((value): value is string => typeof value === 'string' && value.trim() !== '').map(plain);
  const who = words(setup.customer, group, answer.roles);
  const looked = words(answer.companyQueries, answer.hnQueries, answer.organisation);
  // These checks read Latin letters only. Anything else keeps the places.
  if (who.some((text) => /[^\p{Script=Latin}\p{Script=Common}]/u.test(text))) return false;
  if (isSensitive(...who) || isHarmful(setup.problem, setup.topic, ...looked)) return false;
  if ([...who, ...looked].some((text) => NEVER.test(text))) return false;
  return !who.some((text) => YOUNG_WORKER.test(text) || (PRIVATE_PERSON.test(text) && !RUNS_SOMETHING.test(text)));
}

/** The AI's plan with every gap filled by code, so a search runs even when no model answers. */
export function toBrief(answer: Record<string, unknown> | null, setup: PmfSetup, group: string | null, countries: string[], targets: string[] = countries.slice(0, 6)): { brief: SearchBrief; sensitive: boolean; namesAllowed: boolean } {
  const customer = group || setup.customer;
  const kinds = Object.keys(KIND_LABEL) as CustomerKind[];
  const kind = kinds.find((item) => item === answer?.kind) ?? guessKind(customer);
  const roles = list(answer?.roles, 6, 60), companyQueries = list(answer?.companyQueries, 3, 120), placeQueries = list(answer?.placeQueries, 3, 120);
  return {
    namesAllowed: permitsNames(answer, setup, group),
    // Either one is enough: a wrong "sensitive" costs a few names, a missed one could hurt somebody.
    sensitive: answer?.sensitive === true || isSensitive(customer) || isHarmful(setup.problem, setup.topic),
    brief: {
      customer, problem: setup.problem, topic: setup.topic, kind, countries, targets,
      businessTypes: typesFor(answer?.businessTypes, customer, setup.customer, answer?.organisation as string),
      localQueries: (Array.isArray(answer?.localQueries) ? answer.localQueries as Array<Record<string, unknown>> : []).flatMap((item) => {
        const country = targets.find((code) => code === item?.country), [query] = list([item?.query], 1, 120);
        return country && query ? [{ country, query }] : [];
      }).slice(0, 8),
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
