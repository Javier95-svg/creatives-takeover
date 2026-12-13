/**
 * /enterprise: the overview of the enterprise offer test (2026-12-12). It
 * presents both offers with equal weight (cards from src/config/enterpriseOffers.ts)
 * and sends visitors to each offer's page, where the forms and FAQs live, so
 * every lead is counted against one offer. SEO mirrors scripts/seo-route-config.mjs.
 */
import { ENTERPRISE_OVERVIEW_PATH } from "../config/enterpriseOffers.ts";

export const OVERVIEW_PATH = ENTERPRISE_OVERVIEW_PATH;

export const OVERVIEW_SEO = {
  title: 'Enterprise: Solutions for Accelerators and Incubators | Creatives Takeover',
  description: 'Two ways we help accelerators, incubators and university programs: track every startup in your cohort, or find and measure the channels that bring you applicants.',
  keywords: 'accelerator software, incubator software, cohort tracking, accelerator applicants, university entrepreneurship programs, program management',
};

export const OVERVIEW_HERO = {
  eyebrow: 'For cohort-based programs',
  titleLead: 'Two ways we help',
  titleAccent: 'cohort-based programs.',
  copy: 'For accelerators, incubators, universities and every program that runs founders in cohorts. Pick the problem you want solved first.',
};

export const OVERVIEW_UNDECIDED = {
  prompt: 'Not sure which fits?',
  link: 'Book a call',
};

/** Who the offers are for, under the cards. */
export const OVERVIEW_AUDIENCE = ['Accelerators', 'Incubators', 'University programs', 'Donor-funded programs'];
