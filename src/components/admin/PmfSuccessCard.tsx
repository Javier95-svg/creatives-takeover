import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { ENOUGH, pmfSuccessRows, type PmfSuccess } from '@/lib/pmfSuccess';

const load = async () => {
  const { data, error } = await supabase.rpc('admin_pmf_success_v1' as never);
  if (error) throw error;
  return data as unknown as PmfSuccess;
};

export function PmfSuccessCard() {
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
          <Table>
            <TableHeader><TableRow><TableHead>Measure</TableHead><TableHead className="text-right">Now</TableHead><TableHead className="text-right">Target</TableHead><TableHead className="text-right">Result</TableHead></TableRow></TableHeader>
            <TableBody>{pmfSuccessRows(data).map((row) => <TableRow key={row.label}>
              <TableCell><span className="font-medium">{row.label}</span><span className="block text-xs text-muted-foreground">{row.hint}</span></TableCell>
              <TableCell className="text-right tabular-nums">{row.value}</TableCell>
              <TableCell className="text-right tabular-nums">{row.target}</TableCell>
              <TableCell className="text-right">{row.met === null ? 'Too early' : row.met ? 'Met' : 'Below target'}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </>}
      </CardContent>
    </Card>
  );
}
