import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { LEAD_SOURCE_LABEL, type PMFDiscoveryLeadSource } from '@/lib/pmfDiscoveryLeads';
import { ENOUGH, peopleSearchRows, pmfSuccessRows, type PeopleSearchSuccess, type PmfSuccess, type SuccessRow } from '@/lib/pmfSuccess';
import { KIND_LABEL, type CustomerKind } from '../../../supabase/functions/_shared/discovery/kinds';

const load = async () => {
  const { data, error } = await supabase.rpc('admin_pmf_success_v1' as never);
  if (error) throw error;
  return data as unknown as PmfSuccess;
};

const loadPeople = async () => {
  const { data, error } = await supabase.rpc('admin_pmf_discovery_v1' as never);
  if (error) throw error;
  return data as unknown as PeopleSearchSuccess;
};

function Measures({ rows }: { rows: SuccessRow[] }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Measure</TableHead><TableHead className="text-right">Now</TableHead><TableHead className="text-right">Target</TableHead><TableHead className="text-right">Result</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((row) => <TableRow key={row.label}>
        <TableCell><span className="font-medium">{row.label}</span><span className="block text-xs text-muted-foreground">{row.hint}</span></TableCell>
        <TableCell className="text-right tabular-nums">{row.value}</TableCell>
        <TableCell className="text-right tabular-nums">{row.target}</TableCell>
        <TableCell className="text-right">{row.met === null ? 'Too early' : row.met ? 'Met' : 'Below target'}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
  );
}

export function PmfSuccessCard() {
  const people = useQuery({ queryKey: ['admin-pmf-people'], queryFn: loadPeople });
  const { data, isPending, isError } = useQuery({ queryKey: ['admin-pmf-success'], queryFn: load });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Does PMF Lab work?</CardTitle>
        <CardDescription>All time, real founders only. A target is judged once at least {ENOUGH} are counted. The targets are first guesses, to be reset after the first ten founders.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isPending && <p role="status" className="text-sm text-muted-foreground">Loading the report…</p>}
        {isError && <p className="text-sm text-muted-foreground">This report could not load. Reload the page to try again.</p>}
        {data && <>
          <p><strong className="text-2xl tabular-nums">{data.decided}</strong> {data.decided === 1 ? 'founder has' : 'founders have'} made a decision based on at least five target-customer conversations.</p>
          <Measures rows={pmfSuccessRows(data)} />
          {data.outcomes && <p className="text-sm">For decisions at least 30 days old, founders reported a known outcome for {data.outcomes.reported} of {data.outcomes.eligible}. {data.outcomes.launched} launched, {data.outcomes.pivoted} pivoted and {data.outcomes.abandoned} stopped. Missing reports remain unknown.</p>}
        </>}
        {people.isError && <p className="text-sm text-muted-foreground">The people search report could not load. Reload the page to try again.</p>}
        {people.data && <div className="space-y-4 border-t border-border/60 pt-4">
          <h3 className="font-semibold">Does finding people work?</h3>
          <p className="text-sm text-muted-foreground">{people.data.founders} {people.data.founders === 1 ? 'founder has' : 'founders have'} completed a 21-day observation window. All-time search spend is ${Number(people.data.spentUsd).toFixed(2)}. {people.data.introductions.done} of {people.data.introductions.of} organisers asked made an introduction.</p>
          <p className="text-sm">Each person counts once per idea. Talked requires a linked target interview and reviewed evidence. Rates describe observed results. Incremental impact is unknown.</p>
          <Measures rows={peopleSearchRows(people.data)} />
          {people.data.bySource.length > 0 && <Table>
            <TableHeader><TableRow><TableHead>Found on, for</TableHead><TableHead className="text-right">Suggested</TableHead><TableHead className="text-right">Kept</TableHead><TableHead className="text-right">Contacted</TableHead><TableHead className="text-right">Said yes</TableHead><TableHead className="text-right">Talked</TableHead><TableHead className="text-right">Talked / suggested</TableHead></TableRow></TableHeader>
            <TableBody>{people.data.bySource.map((row) => <TableRow key={`${row.source}-${row.kind}`}>
              <TableCell>{LEAD_SOURCE_LABEL[row.source as PMFDiscoveryLeadSource] ?? row.source}, {KIND_LABEL[row.kind as CustomerKind] ?? 'unknown customers'}</TableCell>
              {[row.suggested, row.kept, row.contacted, row.agreed, row.held].map((value, index) => <TableCell key={index} className="text-right tabular-nums">{value}</TableCell>)}
              <TableCell className="text-right">{row.suggested ? Math.round(100 * row.held / row.suggested) + '%' : '—'}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </div>}
      </CardContent>
    </Card>
  );
}
