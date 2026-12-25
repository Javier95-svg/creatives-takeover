import { useState } from 'react';
import { Check, Code2, Copy, Download, ExternalLink, Linkedin, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { captureEvent } from '@/lib/analytics';
import { buildEmbedSnippet, getShareIntentUrl } from '@/lib/demoStudio/share';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';

interface WorkingDemoShareProps {
  demo: WorkingDemoV1;
  publicId: string;
  demoId: string;
  showWatermark: boolean;
}

/** Everything needed to send a published demo to someone. */
export default function WorkingDemoShare({ demo, publicId, demoId, showWatermark }: WorkingDemoShareProps) {
  const url = `${window.location.origin}/demo/${publicId}`;
  const [post, setPost] = useState(`I'm working on ${demo.productName}. ${demo.tagline}\n\nHere is a short demo you can click through. What would stop you from using it?`);
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState<'mp4' | 'gif' | null>(null);

  const shared = (surface: string) => captureEvent('working_demo_shared', { demo_id: demoId, surface });
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 1800);
      shared(what);
    } catch { toast.error('Could not copy. Select the text and copy it instead.'); }
  };
  const download = async (format: 'mp4' | 'gif') => {
    setBusy(format);
    try {
      await (await import('@/lib/demoStudio/workingDemoExport')).downloadWorkingDemo(demo, format, { showWatermark });
      shared(format);
    } catch (error) {
      console.warn('Demo export failed', error);
      toast.error(format === 'mp4' ? 'This browser could not make the video. Try the GIF, or open this page in Chrome.' : 'The GIF did not finish. Please try again.');
    } finally { setBusy(null); }
  };
  const Mark = ({ what }: { what: string }) => (copied === what ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="demo-link">Link</Label>
        <div className="flex gap-2">
          <Input id="demo-link" readOnly value={url} onFocus={(event) => event.target.select()} />
          <Button onClick={() => void copy('link', url)}><Mark what="link" />{copied === 'link' ? 'Copied' : 'Copy'}</Button>
        </div>
        <p className="text-sm text-muted-foreground">Anyone with the link can play it. No account needed. <a className="underline underline-offset-4" href={url} target="_blank" rel="noopener noreferrer">Open it<ExternalLink className="ml-1 inline h-3 w-3" /></a></p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="demo-post">Post</Label>
        <Textarea id="demo-post" rows={5} value={post} onChange={(event) => setPost(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void copy('post', `${post}\n\n${url}`)}><Mark what="post" />{copied === 'post' ? 'Copied' : 'Copy with link'}</Button>
          <Button variant="outline" asChild><a href={getShareIntentUrl('x', url, post)} target="_blank" rel="noopener noreferrer" onClick={() => shared('x')}>Post on X</a></Button>
          <Button variant="outline" asChild><a href={getShareIntentUrl('linkedin', url, post)} target="_blank" rel="noopener noreferrer" onClick={() => shared('linkedin')}><Linkedin className="mr-2 h-4 w-4" />LinkedIn</a></Button>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Take it elsewhere</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy !== null} onClick={() => void download('mp4')}>{busy === 'mp4' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Video</Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void download('gif')}>{busy === 'gif' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}GIF</Button>
          <Button variant="outline" onClick={() => void copy('embed', buildEmbedSnippet(publicId, `${demo.productName} demo`))}>{copied === 'embed' ? <Check className="mr-2 h-4 w-4" /> : <Code2 className="mr-2 h-4 w-4" />}{copied === 'embed' ? 'Copied' : 'Embed code'}</Button>
        </div>
      </div>
    </div>
  );
}
