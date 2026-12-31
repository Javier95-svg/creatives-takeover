/** Stable order and identical paging on both sides of the decision. */
export async function pmfPages(query: () => any) {
  const data: unknown[] = [];
  for (;;) {
    const page: { data: unknown[]; error: unknown } = await query().order('id').range(data.length, data.length + 249);
    if (page.error) throw page.error;
    data.push(...page.data);
    if (page.data.length < 250) return { data, error: null };
  }
}
