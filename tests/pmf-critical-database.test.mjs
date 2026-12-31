import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/migrations/20261231160000_pmf_critical_privacy.sql', import.meta.url), 'utf8');
const lead = '00000000-0000-4000-8000-000000000001';
const keep = '00000000-0000-4000-8000-000000000002';
const profile = 'https://sample.test/staff';
const snapshot = JSON.stringify([{ leadId: lead, username: 'Removed' }, { leadId: keep, username: 'Keep' }]);

test('PMF privacy migration protects verdicts, removes copies and permits safe replay', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = (sql) => db.exec(sql);
  const read = async (sql) => (await db.query(sql)).rows;
  await exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE pmf_analysis_results (id int, verdict text, analysis_data jsonb, actual_outcome text,
      outcome_date date, outcome_details jsonb, user_accuracy_rating int, user_feedback_text text, feedback_submitted_at date);
    GRANT ALL ON pmf_analysis_results TO authenticated;
    INSERT INTO pmf_analysis_results(id, verdict) VALUES (1, 'stop');
    CREATE TABLE gtm_suppressions (domain text, email text, profile_url text, source text);
    CREATE TABLE gtm_domain_cache (domain text PRIMARY KEY);
    CREATE TABLE gtm_prospect_contacts (email text);
    CREATE TABLE pmf_discovery_leads (id uuid PRIMARY KEY, user_id int DEFAULT 1, validation_context_id int DEFAULT 1,
      source text, person_key text, normalized_username text, profile_url text, score_version int);
    CREATE TABLE pmf_lead_evidence (lead_id uuid REFERENCES pmf_discovery_leads ON DELETE CASCADE);
    CREATE TABLE pmf_customer_discovery (user_id int DEFAULT 1, validation_context_id int DEFAULT 1,
      engine int DEFAULT 2, people jsonb);
    CREATE TABLE founder_customer_contacts (pmf_discovery_lead_id uuid REFERENCES pmf_discovery_leads ON DELETE SET NULL,
      gtm_pipeline_entry_id uuid, display_name text, profile_url text, notes text);
    CREATE TABLE customer_evidence_events (contact_id int, user_id int, source_entity_type text, metadata jsonb);
    INSERT INTO pmf_discovery_leads (id, source, person_key, profile_url, score_version) VALUES
      ('${lead}', 'company', 'former|sample.test', '${profile}/', 1),
      ('${keep}', 'company', 'keep|sample.test', 'https://sample.test/other', 1),
      (gen_random_uuid(), 'network', NULL, '${profile}', NULL);
    INSERT INTO pmf_lead_evidence VALUES ('${lead}');
    INSERT INTO founder_customer_contacts VALUES ('${lead}', NULL, 'Removed', '${profile}', 'Remove'),
      (NULL, NULL, 'Manual', '${profile}', 'Keep'), ('${keep}', gen_random_uuid(), 'Keep', NULL, '');
    ALTER TABLE founder_customer_contacts ADD COLUMN id serial, ADD COLUMN user_id int DEFAULT 1,
      ADD COLUMN source text DEFAULT 'manual', ADD COLUMN creation_key text;
    INSERT INTO founder_customer_contacts (id,source,display_name,profile_url) VALUES (99,'imported','Previous copy','https://sample.test/staff');
    INSERT INTO customer_evidence_events VALUES (99,1,'pmf_discovery_lead','{"source":"company"}');
    INSERT INTO pmf_customer_discovery(people) VALUES ('${snapshot}');
    INSERT INTO gtm_domain_cache VALUES ('sample.test');
    INSERT INTO gtm_prospect_contacts VALUES ('contact@sample.test'), ('contact@elsewhere.test');
  `);
  await exec(migration);
  await exec("SET ROLE authenticated; UPDATE pmf_analysis_results SET actual_outcome='pivoted' WHERE id=1");
  await assert.rejects(exec("UPDATE pmf_analysis_results SET verdict='build'"), /permission denied/);
  await assert.rejects(exec("INSERT INTO pmf_analysis_results(id) VALUES (2)"), /permission denied/);
  await assert.rejects(exec("SELECT purge_pmf_research_v1('sample.test',NULL)"), /permission denied/);
  await exec('RESET ROLE');
  await assert.rejects(exec("SELECT purge_pmf_research_v1('sample.test',NULL)"), /suppression required/);
  await exec(`INSERT INTO gtm_suppressions VALUES ('sample.test', NULL, '${profile}', 'optout_form');
    CREATE FUNCTION simulate_failure() RETURNS trigger LANGUAGE plpgsql AS $trigger$
    BEGIN RAISE EXCEPTION 'temporary storage failure'; END $trigger$;
    CREATE TRIGGER failed_cleanup BEFORE DELETE ON gtm_domain_cache FOR EACH ROW EXECUTE FUNCTION simulate_failure();
  `);
  await assert.rejects(exec(`SELECT purge_pmf_research_v1('sample.test','${profile}')`), /temporary storage failure/);
  assert.equal((await read('SELECT * FROM pmf_lead_evidence')).length, 1, 'the entire cleanup rolled back');
  assert.equal((await read('SELECT * FROM gtm_suppressions')).length, 1, 'suppression remained durable');
  await exec(`DROP TRIGGER failed_cleanup ON gtm_domain_cache;
    SET ROLE service_role;
    SELECT purge_pmf_research_v1('sample.test','${profile}');
    SELECT purge_pmf_research_v1('sample.test','${profile}');
    RESET ROLE;
    UPDATE pmf_customer_discovery SET people = '${snapshot}';
    INSERT INTO gtm_domain_cache VALUES ('sample.test');
  `);
  assert.deepEqual(await read('SELECT people FROM pmf_customer_discovery'), [{ people: [{ leadId: keep, username: 'Keep' }] }]);
  assert.deepEqual(await read('SELECT * FROM pmf_lead_evidence'), []);
  assert.deepEqual(await read('SELECT * FROM gtm_domain_cache'), []);
  assert.deepEqual(await read('SELECT display_name FROM founder_customer_contacts ORDER BY 1'), [{ display_name: 'Keep' }, { display_name: 'Manual' }]);
  await assert.rejects(exec(`INSERT INTO pmf_discovery_leads(id,source,person_key,profile_url,score_version)
    VALUES ('${lead}', 'company','former|sample.test','${profile}',1)`), /withdrawn/);
  await exec("INSERT INTO gtm_suppressions VALUES ('sample.test', NULL, NULL, 'optout_form'); SELECT purge_pmf_research_v1('sample.test',NULL)");
  assert.deepEqual(await read('SELECT people FROM pmf_customer_discovery'), [{ people: [] }]);
  assert.deepEqual(await read('SELECT source FROM pmf_discovery_leads'), [{ source: 'network' }]);
  assert.deepEqual(await read('SELECT email FROM gtm_prospect_contacts'), [{ email: 'contact@elsewhere.test' }]);
  assert.deepEqual(await read('SELECT display_name FROM founder_customer_contacts ORDER BY 1'), [{ display_name: 'Manual' }, { display_name: 'Research contact removed' }]);
});
