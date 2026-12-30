import { useState } from 'react';
import { Activity, CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

interface HealthResult { checkedAt: string; sources: Array<{ name: string; ready: boolean }> }

export function PMFDiscoveryHealthCard() {
  const [result, setResult] = useState<HealthResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: functionError } = await supabase.functions.invoke('pmf-customer-discovery', { body: { action: 'health' } });
      if (functionError || !data?.success) throw functionError || new Error(data?.error || 'Health check failed');
      setResult(data as HealthResult);
    } catch (err) {
      console.error('PMF Lab people search check failed:', err);
      setError('Could not complete the source-health check.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex gap-3">
            <div className="rounded-lg bg-primary/10 p-3"><Activity className="h-6 w-6 text-primary" /></div>
            <div><h3 className="font-semibold">PMF discovery health</h3><p className="text-sm text-muted-foreground">Whether each source and the AI that reads the pages are working now.</p></div>
          </div>
          <Button size="sm" variant="outline" onClick={check} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Check
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {result && (
          <div className="space-y-3 rounded-xl border border-border/60 p-4">
            <ul className="space-y-1">{result.sources.map((source) => <li key={source.name} className="flex items-center gap-2 text-sm">
              {source.ready ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />}{source.name}: {source.ready ? 'working' : 'not working'}
            </li>)}</ul>
            <p className="text-caption text-muted-foreground">Checked {new Date(result.checkedAt).toLocaleString()}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

