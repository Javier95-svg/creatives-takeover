import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import SEO, { createBreadcrumbSchema, createFAQSchema } from '@/components/SEO';
import { SlicePie } from '@/components/accelerator/terms/SlicePie';
import '@/components/accelerator/terms/accelerator-terms.css';
import {
  ACCELERATOR_TERMS,
  acceleratorProfilePath,
  formatCheckedAt,
  termsCheckedAt,
  type AcceleratorTerms,
} from '@/data/acceleratorTerms';
import {
  ACCELERATOR_TERMS_CITATION,
  ACCELERATOR_TERMS_COPY as COPY,
  ACCELERATOR_TERMS_FAQS,
  ACCELERATOR_TERMS_PATH,
  ACCELERATOR_TERMS_SEO,
  NOT_STATED,
  PROGRAMS_WITH_SLICE,
  acceleratorTermsCsv,
  acceleratorTermsDatasetSchema,
  chargesNoFee,
  equitySlice,
  takesNoEquity,
} from '@/data/acceleratorTermsPage';
import { usePageAnalytics } from '@/hooks/usePageAnalytics';
import { captureEvent } from '@/lib/analytics';

const FILTERS = {
  all: { label: 'All', keep: () => true },
  no_equity: { label: 'No equity', keep: takesNoEquity },
  percentage: { label: 'Percentage published', keep: (terms: AcceleratorTerms) => equitySlice(terms) !== null },
  no_fee: { label: 'No fee', keep: chargesNoFee },
} satisfies Record<string, { label: string; keep: (terms: AcceleratorTerms) => boolean }>;
type FilterKey = keyof typeof FILTERS;
type SortKey = 'listed' | 'equity' | 'name';

const ROWS: Array<[string, (terms: AcceleratorTerms) => string | undefined]> = [
  ['Equity', (terms) => terms.equity],
  ['Investment', (terms) => terms.investment],
  ['Fee', (terms) => terms.fee],
  ['Length', (terms) => terms.duration],
  ['Location', (terms) => terms.location],
];

/** The terms people compare: say so when one is missing. Length and location are simply left out. */
const ALWAYS_SHOWN = new Set(['Equity', 'Investment', 'Fee']);

/** Lowest published share first; programs that publish none go last. */
const equityOrder = (terms: AcceleratorTerms) => (takesNoEquity(terms) ? 0 : equitySlice(terms)?.low ?? Infinity);

const structuredData = [
  acceleratorTermsDatasetSchema(),
  createFAQSchema(ACCELERATOR_TERMS_FAQS),
  createBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Accelerator Hunt', url: '/accelerator-hunt' },
    { name: 'Accelerator terms compared', url: ACCELERATOR_TERMS_PATH },
  ]),
];

export default function AcceleratorTermsPage() {
  usePageAnalytics(ACCELERATOR_TERMS_PATH, ACCELERATOR_TERMS_SEO.title);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sort, setSort] = useState<SortKey>('listed');
  const [query, setQuery] = useState('');

  const programs = useMemo(() => {
    const words = query.trim().toLowerCase();
    const kept = ACCELERATOR_TERMS.filter(
      (terms) =>
        FILTERS[filter].keep(terms) &&
        `${terms.name} ${terms.model} ${terms.location ?? ''}`.toLowerCase().includes(words),
    );
    if (sort === 'name') kept.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'equity') {
      kept.sort((a, b) => {
        const [first, second] = [equityOrder(a), equityOrder(b)];
        return first === second ? 0 : first - second;
      });
    }
    return kept;
  }, [filter, query, sort]);

  const downloadCsv = () => {
    // The byte order mark makes Excel read the currency symbols correctly.
    const url = URL.createObjectURL(new Blob(['\uFEFF', acceleratorTermsCsv()], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'accelerator-terms.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    captureEvent('accelerator_terms_csv_downloaded');
  };

  const copyCitation = async () => {
    try {
      await navigator.clipboard.writeText(ACCELERATOR_TERMS_CITATION);
      toast.success('Citation copied.');
      captureEvent('accelerator_terms_citation_copied');
    } catch {
      toast.error('Copying is blocked in this browser. Select the text and copy it.');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={ACCELERATOR_TERMS_SEO.title}
        description={ACCELERATOR_TERMS_SEO.description}
        url={ACCELERATOR_TERMS_PATH}
        structuredData={structuredData}
      />
      <Navigation />
      <main className="slice-page">
        <div className="slice-inner">
          <h1>{COPY.heading}</h1>
          <p className="slice-lead">{COPY.lead}</p>

          <ul className="slice-chart" style={{ '--slice-columns': PROGRAMS_WITH_SLICE.length } as CSSProperties}>
            {PROGRAMS_WITH_SLICE.map(({ terms, slice }) => (
              <li key={terms.slug}>
                <Link to={acceleratorProfilePath(terms.slug)}>
                  <SlicePie slice={slice} />
                  <strong>{slice.label}</strong>
                  <span>{terms.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="slice-note">{COPY.chartNote}</p>

          <section aria-labelledby="slice-compare">
            <h2 id="slice-compare">{COPY.tableHeading}</h2>
            <div className="slice-controls">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search a program, type or place"
                aria-label="Search programs"
              />
              {(Object.keys(FILTERS) as FilterKey[]).map((key) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {FILTERS[key].label}
                </button>
              ))}
              <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort programs">
                <option value="listed">Default order</option>
                <option value="equity">Lowest equity first</option>
                <option value="name">Name, A to Z</option>
              </select>
            </div>
            <p className="slice-count" role="status">
              {programs.length === 0
                ? 'No program matches. Try a shorter search or choose All.'
                : `${programs.length} ${programs.length === 1 ? 'program' : 'programs'}`}
            </p>
            <ul className="slice-list">
              {programs.map((terms) => (
                <li key={terms.slug}>
                  <SlicePie slice={equitySlice(terms)} whole={takesNoEquity(terms)} />
                  <div>
                    <h3>{terms.name}</h3>
                    <p className="slice-type">{terms.model}</p>
                    <dl>
                      {ROWS.filter(([label, read]) => read(terms) || ALWAYS_SHOWN.has(label)).map(([label, read]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd className={read(terms) ? undefined : 'slice-missing'}>{read(terms) ?? NOT_STATED}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="slice-sources">
                      <a href={terms.sources[0]} target="_blank" rel="noopener noreferrer" aria-label={`${terms.name} official source`}>
                        Official source
                      </a>
                      <Link to={acceleratorProfilePath(terms.slug)} aria-label={`${terms.name} profile`}>Profile</Link>
                      <span className="slice-missing">Checked {formatCheckedAt(termsCheckedAt(terms))}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="slice-foot">
            <section aria-labelledby="slice-method">
              <h2 id="slice-method">{COPY.methodHeading}</h2>
              <p>{COPY.method}</p>
            </section>
            <section aria-labelledby="slice-cite">
              <h2 id="slice-cite">Use this data</h2>
              <p className="slice-cite">{ACCELERATOR_TERMS_CITATION}</p>
              <div className="slice-actions">
                <button type="button" className="slice-action" onClick={() => void copyCitation()}>Copy citation</button>
                <button type="button" className="slice-action" onClick={downloadCsv}>Download CSV</button>
              </div>
            </section>
          </div>

          <section className="slice-faq" aria-labelledby="slice-faq">
            <h2 id="slice-faq">Common questions</h2>
            {ACCELERATOR_TERMS_FAQS.map((faq) => (
              <div key={faq.question}>
                <h3>{faq.question}</h3>
                <p>{faq.answer}</p>
              </div>
            ))}
          </section>

          <section aria-labelledby="slice-next">
            <h2 id="slice-next">Before you sign</h2>
            <ul className="slice-next">
              <li><Link to="/startup-pedia/accelerator-terms-explained">How to read accelerator terms</Link></li>
              <li><Link to="/startup-pedia/equity-vs-no-equity-accelerator">Equity vs no-equity accelerators</Link></li>
              <li><Link to="/accelerator-hunt">Search accelerators by stage and location</Link></li>
            </ul>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
