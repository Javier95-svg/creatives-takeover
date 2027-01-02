import assert from 'node:assert/strict';
import { pulseScope } from '../../src/lib/pulseScope.ts';

// In-memory service stub. All data is synthetic; no accounts or network touched.
export class PulseDatabase {
  failures = new Set<string>();
  reads: string[] = [];
  tables: Record<string, Record<string, any>[]> = {
    chatbot_conversations: [{ id: 'conv', session_id: '11111111-1111-4111-8111-111111111111', user_id: 'owner', purpose: 'pulse_home', business_context: { pulseScope: pulseScope('founder', null) } }],
    chatbot_messages: [], mentors: [], projects: [], daily_tasks: [], traction_engine_experiments: [], stories_articles: [],
    profiles: [{ id: 'owner', user_type: 'founder', approval_status: 'approved', quiz_answers_v2: { answers: { goal: 'Validate demand' } } }],
    prebuild_validation_contexts: [], pmf_interviews: [], pmf_evidence_items: [],
    icp_analysis_results: [], pmf_analysis_results: [], mvp_projects: [], gtm_plans: [], demo_studio_projects: [], traction_engine_sprints: [],
    pulse_knowledge_settings: [], pulse_memories: [], journey_assumptions: [], pulse_insights: [],
    pulse_mentor_recommendation_impressions: [],
    subscribers: [], user_credits: [], cohort_members: [], launch_cohorts: [],
    gtm_research_runs: [], gtm_prospect_companies: [],
    journey_outcomes: [], profile_posts: [],
  };
  // User-scoped RPC results by function name (e.g. get_dashboard_snapshot_v4).
  // A name that is not here fails like a missing function would.
  rpcs: Record<string, unknown> = {};
  rpcCalls: { name: string; args?: Record<string, unknown> }[] = [];
  async rpc(name: string, args?: Record<string, unknown>) {
    this.reads.push(`rpc:${name}`);
    this.rpcCalls.push({ name, args });
    if (this.failures.has(`rpc:${name}`) || !(name in this.rpcs)) return { data: null, error: { message: `Synthetic unavailable rpc ${name}` } };
    return { data: structuredClone(this.rpcs[name]), error: null };
  }
  from(table: string) {
    assert.ok(table in this.tables, `Unexpected table/action: ${table}`);
    this.reads.push(table);
    const filters: ((row: Record<string, any>) => boolean)[] = [];
    let insert: Record<string, any> | undefined, update: Record<string, any> | undefined, descending = false, offset = 0, limit = Infinity, countOnly = false;
    // Supports 'column' and one-level JSON paths like 'metadata->>model'.
    const read = (row: Record<string, any>, key: string) => {
      const [column, field] = key.split('->>');
      return field === undefined ? row[column] : row[column]?.[field];
    };
    const execute = () => {
      if (this.failures.has(table)) return { data: [], error: { message: 'Synthetic unavailable source' }, count: null };
      if (insert) this.tables[table].push({ ...insert, id: `row-${this.tables[table].length}`, created_at: insert.created_at ?? this.tables[table].length });
      let rows = this.tables[table].filter(row => filters.every(filter => filter(row)));
      if (update) rows.forEach(row => Object.assign(row, update));
      if (descending) rows = [...rows].reverse();
      return { data: countOnly ? null : rows.slice(offset, limit), error: null, count: rows.length };
    };
    const query = {
      abortSignal: (_signal: AbortSignal) => query,
      select: (_fields: string, options?: { count?: string; head?: boolean }) => { countOnly = Boolean(options?.head); return query; },
      eq: (key: string, value: unknown) => { filters.push(row => read(row, key) === value); return query; },
      in: (key: string, values: unknown[]) => { filters.push(row => values.includes(read(row, key))); return query; },
      // SQL LIKE with % wildcards only, as Pulse uses it.
      like: (key: string, pattern: string) => { const re = new RegExp(`^${pattern.split('%').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`); filters.push(row => re.test(String(read(row, key) ?? ''))); return query; },
      gte: (key: string, value: string | number) => { filters.push(row => String(read(row, key) ?? '') >= String(value)); return query; },
      is: (key: string, value: unknown) => { filters.push(row => (row[key] ?? null) === value); return query; },
      not: (key: string, operator: string, value: unknown) => { filters.push(row => (operator === 'is' ? (row[key] ?? null) !== value : read(row, key) !== value)); return query; },
      contains: (key: string, value: Record<string, unknown>) => { filters.push(row => Object.entries(value).every(([k, v]) => JSON.stringify(row[key]?.[k]) === JSON.stringify(v))); return query; },
      order: (_key: string, opts: { ascending: boolean } = {ascending:true}) => { descending = !opts.ascending; return query; },
      range: (start:number,end:number) => { offset=start;limit=end+1;return query; },
      limit: (value: number) => { limit = value; return query; },
      insert: (value: Record<string, any>) => { insert = value; return query; },
      update: (value: Record<string, any>) => { update = value; return query; },
      maybeSingle: async () => {
        const result = execute();
        const rows = result.data ?? [];
        if (rows.length > 1) return { data: null, error: { message: 'More than one current result' } };
        return { ...result, data: rows[0] ?? null };
      },
      then: (resolve: (value: ReturnType<typeof execute>) => unknown) => Promise.resolve(execute()).then(resolve),
    };
    return query;
  }
}
