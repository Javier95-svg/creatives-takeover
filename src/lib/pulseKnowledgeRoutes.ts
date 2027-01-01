import { PULSE_GUIDES } from './pulseGuides.ts';
import { validateHomeActions } from './pulseHome.ts';
import { PEDIA_SLUGS } from '../data/startupPedia/slugs.ts';
import { PULSE_UUID } from './pulseScope.ts';

const destinations: Record<string,string> = {
  'founder-id':'/founder-id', 'project-setup': '/project-setup', cohort: '/dashboard', settings: '/dashboard',
  'become-mentor-provider': '/dashboard',
};
export function knowledgeRoute(kind:string, id:string, slug=''):string | null {
  if (kind === 'pedia') return PEDIA_SLUGS.has(id) ? '/startup-pedia/'+encodeURIComponent(id) : null;
  if (kind === 'guide') {
    const guide = PULSE_GUIDES.find(g => g.id === id);
    return guide?.card ? validateHomeActions([guide.card])[0]?.route ?? null : guide ? destinations[id] ?? null : null;
  }
  if (!PULSE_UUID.test(id)) return null;
  if (kind === 'podcast') return '/podcast?episode='+id;
  if (kind === 'article' && /^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return '/newspaper/'+slug;
  return null;
}
