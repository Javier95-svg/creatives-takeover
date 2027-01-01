/**
 * Builds the open lists of businesses that PMF Lab and GTM Strategist start
 * from: {type}/{country}.json, rows of [name, website, town, phone]. Businesses
 * only: no people and no email addresses.
 *
 * Source: Overture Maps "places" (CDLA Permissive 2.0, Apache 2.0, CC0), which
 * allow commercial use. Run it again every few months with a newer release:
 *   1. npm i --no-save @duckdb/node-api
 *   2. node scripts/build-business-lists.mjs <release, e.g. 2026-12-16.0> <output folder>
 *   3. supabase storage cp -r <output folder>/. ss:///business-lists/v1 --experimental
 */
import fs from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { BUSINESS_TYPES } from '../supabase/functions/_shared/discovery/business-types.ts';

const [, , release, out, extract = path.join(out ?? '.', '..', 'places.parquet')] = process.argv;
if (!release || !out) { console.error('Usage: node scripts/build-business-lists.mjs <release> <output folder> [extract.parquet]'); process.exit(1); }
const PER_LIST = 400;

const db = await (await DuckDBInstance.create(':memory:')).connect();
await db.run("SET threads=6; SET memory_limit='4GB'; SET preserve_insertion_order=false");
const file = extract.replace(/\\/g, '/').replace(/'/g, "''");
if (!fs.existsSync(extract)) {
  await db.run("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'");
  await db.run(`COPY (SELECT names.primary AS name, websites[1] AS website, phones[1] AS phone, addresses[1].locality AS city, addresses[1].country AS country,
      taxonomy.primary AS cat, basic_category AS basic, confidence, brand.names.primary IS NOT NULL AS chain
    FROM read_parquet('s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*')
    WHERE websites[1] IS NOT NULL AND confidence >= 0.7 AND coalesce(operating_status, 'open') = 'open' AND addresses[1].country IS NOT NULL)
    TO '${file}' (FORMAT parquet, COMPRESSION zstd)`);
}

const known = (await db.runAndReadAll(`SELECT DISTINCT cat FROM '${file}' WHERE cat IS NOT NULL`)).getRows().map(([cat]) => cat);
const kinds = BUSINESS_TYPES.flatMap((item) => [...new Set(item.categories.flatMap((wanted) => (wanted.startsWith('*') ? known.filter((cat) => cat.endsWith(wanted.slice(1))) : [wanted])))].map((cat) => `('${item.key}', '${cat}')`));
await db.run('CREATE TABLE kinds (type VARCHAR, cat VARCHAR)');
await db.run(`INSERT INTO kinds VALUES ${kinds.join(',')}`);
// Social pages, shop platforms and booking sites are not a business's own website.
const SHARED = 'facebook|instagram|twitter|x|linkedin|youtube|tiktok|linktr|google|goo|business|tripadvisor|booking|airbnb|yelp|ubereats|deliveroo|just-eat|thefork|opentable|resy|treatwell|booksy|fresha|whatsapp|wa|t|bit|beacons|etsy|ebay|amazon|apple|pagesjaunes|yell|planity|doctolib|toasttab|square|eventbrite|issuu|vimeo|pinterest';
await db.run(`CREATE TABLE sites AS
  WITH rows AS (SELECT *, lower(regexp_extract(website, '^(?:https?://)?(?:www\\.)?([^/?#:]+)', 1)) AS domain FROM '${file}' WHERE NOT chain AND cat IN (SELECT cat FROM kinds) AND length(name) BETWEEN 2 AND 80 AND city IS NOT NULL),
  own AS (SELECT * FROM rows WHERE domain LIKE '%.%' AND NOT regexp_matches(domain, '(^|\\.)(${SHARED})\\.[a-z.]{2,8}$'))
  -- The same website at several addresses is a chain.
  SELECT any_value(name) AS name, any_value(website) AS website, any_value(phone) AS phone, any_value(city) AS city, any_value(country) AS country, any_value(cat) AS cat, max(confidence) AS confidence, domain
  FROM own GROUP BY domain HAVING count(*) <= 2`);
await db.run(`CREATE TABLE ranked AS
  WITH typed AS (SELECT DISTINCT k.type, s.* FROM sites s JOIN kinds k ON s.cat = k.cat),
  -- Towns take turns, so one capital city does not fill a list.
  turns AS (SELECT *, row_number() OVER (PARTITION BY type, country, city ORDER BY hash(domain)) AS turn FROM typed)
  SELECT *, row_number() OVER (PARTITION BY type, country ORDER BY turn, hash(domain || 'a')) AS position FROM turns`);

const rows = (await db.runAndReadAll(`SELECT type, country, name, website, city, phone FROM ranked WHERE position <= ${PER_LIST} ORDER BY type, country, position`)).getRows();
const lists = new Map();
for (const [type, country, name, website, city, phone] of rows) {
  if (!/^[A-Z]{2}$/.test(country)) continue;
  const key = `${type}/${country}`;
  if (!lists.has(key)) lists.set(key, []);
  lists.get(key).push([name, website.split(/[?#]/)[0].slice(0, 160), city.slice(0, 60), phone ?? '']);
}
let bytes = 0;
for (const [key, list] of lists) {
  const body = JSON.stringify(list);
  bytes += body.length;
  fs.mkdirSync(path.join(out, path.dirname(key)), { recursive: true });
  fs.writeFileSync(path.join(out, `${key}.json`), body);
}
console.log(`${lists.size} lists, ${rows.length} businesses, ${Math.round(bytes / 1e6)} MB`);
process.exit(0);
