import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BarChart3, FileText, FlaskConical, ShieldCheck, Users } from 'lucide-react';
import SEO from '@/components/SEO';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import '../ui/cohort-analytica.css';

const MODULES = [
  { icon: Users, title: 'Founders CRM', body: 'Every founder’s stage, status, evidence and next milestone in one table, a stage board and a milestone view.' },
  { icon: FlaskConical, title: 'Validation Intelligence', body: 'Interviews, surveys, demo signups and commitments, each marked platform-verified, customer-provided or founder-reported.' },
  { icon: AlertTriangle, title: 'Early warnings', body: 'Rules your program agrees on, not AI guesses. Each alert says why, since when, which milestone, and what to try.' },
  { icon: FileText, title: 'Reports', body: 'Weekly, founder, validation, at-risk and end-of-program reports, from the same records as the dashboard.' },
  { icon: BarChart3, title: 'Benchmarking', body: 'Compare cohorts at the same week, per founder, to see whether the program is improving.' },
  { icon: ShieldCheck, title: 'Founder consent', body: 'Founders choose what the program sees. Files, private ideas and messages are never shared.' },
];

/** /cohort-analytica: product entry. Signed-in program workspaces arrive in phase 2. */
export default function CohortAnalyticaHome() {
  return (
    <div className="ca">
      <SEO title="Cohort Analytica | Creatives Takeover" description="Cohort intelligence for accelerators, incubators and university programs: founder progress, validation evidence, early warnings and reports." url="/cohort-analytica" noindex />
      <Navigation />
      <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-28 sm:px-6">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--ca-accent-ink)]">Cohort Analytica</p>
        <h1 className="mt-3 text-[clamp(32px,4.6vw,54px)] font-semibold leading-[1.05]">See which founders are doing the work, and what they have proven.</h1>
        <p className="mt-4 text-lg text-muted-foreground">A workspace for program managers. It reads founders’ actual work on Creatives Takeover (customer profiles, demo pages, interviews, experiments and decisions), so you are not relying on self-reported updates alone.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/cohort-analytica/demo#/overview?c=fall-2026" className="inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--ca-accent)] px-5 font-semibold text-[var(--ca-on-accent)]">Open the live demo<ArrowRight className="h-4 w-4" /></Link>
          <Link to="/enterprise" className="inline-flex h-12 items-center rounded-xl border px-5 font-semibold">For programs</Link>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">The demo uses a fictional accelerator and synthetic data.</p>
        <div className="mt-12 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((item) => (
            <article key={item.title} className="ca-card p-5 transition hover:-translate-y-1">
              <item.icon className="h-6 w-6 text-[var(--ca-accent)]" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-semibold">{item.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
            </article>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
