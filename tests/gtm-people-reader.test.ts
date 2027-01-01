import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { aroundJobs, readStaff, staffPages } from '../supabase/functions/_shared/discovery/staff-names.ts';

const page = (text: string, url = 'https://lab.example.edu/team', links: string[] = []) => ({ url, text, links });
const names = (text: string, business = 'Example Lab', options = {}, url?: string) => readStaff([page(text, url)], business, options).map((person) => `${person.firstName} ${person.lastName} | ${person.title}`);

test('reads the four ways staff pages print a name and a job', () => {
  assert.deepEqual(names('Our team\nRachel Davis\nDirector of Enterprise\nSimon Finley\nAssociate Director'), ['Rachel Davis | Director of Enterprise', 'Simon Finley | Associate Director']);
  assert.deepEqual(names('Jon French, Director of Entrepreneurship'), ['Jon French | Director of Entrepreneurship']);
  assert.deepEqual(names('Tom Clayton Head of Product\nRebecca Foy Head of Strategy'), ['Tom Clayton | Head of Product', 'Rebecca Foy | Head of Strategy']);
  assert.deepEqual(names('Meet the people\nDirector, Entrepreneurship\nJon French\nJon looks after the centre.\nProgram Manager, Founders Fund\nEfosa Obano\nEfosa joined in 2020.'),
    ['Jon French | Director, Entrepreneurship', 'Efosa Obano | Program Manager, Founders Fund']);
});

test('leaves out people who do not work there, and words that are not people', () => {
  assert.deepEqual(names('Paolo Trifoni\nCo-Founder of Badger', 'EHL Innovation Hub', { owners: true }), []);
  assert.deepEqual(names('Tom Sargent\nFounder, OhMyPod', 'Standen', { owners: true }), []);
  assert.deepEqual(names('Tomas Jones\nFounder, Standen', 'Standen', { owners: true }), ['Tomas Jones | Founder, Standen']);
  assert.deepEqual(names('Plum Carter\nFounder and CEO', 'Example Lab', {}, 'https://lab.example.edu/'), []);
  assert.deepEqual(names('Advisory Board\nMary Stone\nDirector, Big Bank\nTeam\nAnn Armstrong\nDirector'), ['Ann Armstrong | Director']);
  assert.deepEqual(names('Summer Stipend\nProgram Director\nDCS Innovation Lab\nFounder and Director\nSarah Chen\nAlumna & Founder'), []);
  assert.deepEqual(names('Jane Roe\nFormer Director'), []);
});

test('an address printed after the job is not part of the job', () => {
  assert.deepEqual(names('Michelle Jones\nProgram Director michelle@example.edu in'), ['Michelle Jones | Program Director']);
  assert.deepEqual(names('Rachael Rose , Head of Careers: r.rose@uea.ac.uk'), ['Rachael Rose | Head of Careers']);
});

test('staff pages: own section only, mentors and news never, staff before contact', () => {
  const links = ['https://uni.edu/lab/contact', 'https://uni.edu/lab/our-team', 'https://uni.edu/about/team', 'https://uni.edu/lab/mentors/team', 'https://other.com/team'];
  assert.deepEqual(staffPages([page('', 'https://uni.edu/lab', links)], 'uni.edu', 'https://uni.edu/lab'), ['https://uni.edu/lab/our-team', 'https://uni.edu/lab/contact']);
});

test('the AI gets the lines about jobs, not the menu', () => {
  const text = `${'Menu item\n'.repeat(500)}Jane Roe\nProgramme manager for founders and early-stage companies in the region\nShe runs the spring programme and answers every application herself, with the team.`;
  assert.match(aroundJobs(text, 1_500), /Jane Roe\nProgramme manager/);
});

test('the business lists join company discovery, never for programs or universities', () => {
  const code = readFileSync(new URL('../supabase/functions/_shared/gtm-research-pipeline.ts', import.meta.url), 'utf8');
  const rule = new RegExp(/const NOT_LISTED = \/(.+)\/i;/.exec(code)![1], 'i');
  assert.ok(rule.test('University Entrepreneurship Centres') && rule.test('Early-Stage Startup Incubators'));
  assert.ok(!rule.test('Independent dental practices') && !rule.test('Family restaurants in Spain'));
});
