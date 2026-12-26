import { ACQUISITION_CONCEPT } from "@/data/enterpriseApplicantAcquisitionPage";

/**
 * Visuals for the Applicant Acquisition page (offer B, early access), in the
 * page's "Pipeline" look (acquisition.css). The tool is not built, so these are
 * concept previews with fictional numbers, each carrying the
 * "Concept preview · Fictional data" label (never a screenshot). Both are
 * marked data-crawler-skip so crawler capture doesn't read the fake numbers as
 * page copy.
 */

const rows = ACQUISITION_CONCEPT.rows;
const total = (key: "contacted" | "applied" | "qualified") => rows.reduce((sum, row) => sum + row[key], 0);
const format = (value: number) => value.toLocaleString("en-US");

/**
 * The ribbons from each source into the contacted column. Each source owns an
 * equal slot on the left (its ribbon as thick as its share of the biggest
 * source) and a stacked share of the contacted bar on the right.
 */
const VIEW_W = 200;
const VIEW_H = 500;
const ribbons = (() => {
  const slot = VIEW_H / rows.length;
  const maxContacted = Math.max(...rows.map((row) => row.contacted));
  const all = total("contacted");
  const stackHeight = VIEW_H * 0.62;
  let stackTop = (VIEW_H - stackHeight) / 2;
  return rows.map((row, index) => {
    const thickness = Math.max(10, (slot - 16) * (row.contacted / maxContacted));
    const leftTop = index * slot + 8;
    const leftBottom = leftTop + thickness;
    const share = stackHeight * (row.contacted / all);
    const rightTop = stackTop;
    const rightBottom = stackTop + share;
    stackTop = rightBottom;
    const mid = VIEW_W / 2;
    return {
      key: row.source,
      d: `M0 ${leftTop} C ${mid} ${leftTop}, ${mid} ${rightTop}, ${VIEW_W} ${rightTop} L ${VIEW_W} ${rightBottom} C ${mid} ${rightBottom}, ${mid} ${leftBottom}, 0 ${leftBottom} Z`,
    };
  });
})();

/** The hero board: where one intake's applicants were found, flowing into contacted, applied and qualified. */
export const FunnelBoard = () => (
  <figure className="acq-funnel" data-crawler-skip aria-label="Concept preview with fictional data: 240 people contacted from five sources, 22 applied and 12 qualified">
    <figcaption className="acq-funnel__bar">
      <span>Spring intake · First contact to qualified</span>
      <span className="acq-concept">{ACQUISITION_CONCEPT.label}</span>
    </figcaption>
    <div className="acq-funnel__grid">
      <ol className="acq-funnel__channels">
        {rows.map((row, index) => (
          <li key={row.source} className={`acq-funnel__channel acq-shade-${index + 1}`}>
            <span>
              <strong>{row.source}</strong>
              <small>{row.kind}</small>
            </span>
            <b className="acq-funnel__n">{format(row.contacted)}</b>
          </li>
        ))}
      </ol>
      <svg className="acq-funnel__flow" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" aria-hidden="true">
        {ribbons.map((ribbon, index) => (
          <path key={ribbon.key} d={ribbon.d} className={`is-${index + 1}`} />
        ))}
      </svg>
      <dl className="acq-funnel__totals">
        <div>
          <dt>Contacted</dt>
          <dd>{format(total("contacted"))}</dd>
        </div>
        <div>
          <dt>Applied</dt>
          <dd>{format(total("applied"))}</dd>
        </div>
        <div className="is-accent">
          <dt>Qualified</dt>
          <dd>{format(total("qualified"))}</dd>
        </div>
      </dl>
    </div>
  </figure>
);

/** The weekly update: every source on one row, from contacted to qualified. */
export const ChannelTable = () => (
  <div className="acq-table" data-crawler-skip>
    <div className="acq-table__bar">
      <span>Weekly update · {ACQUISITION_CONCEPT.title}</span>
      <span className="acq-concept">{ACQUISITION_CONCEPT.label}</span>
    </div>
    <table>
      <caption className="sr-only">Concept preview of a weekly update, with fictional data</caption>
      <thead>
        <tr>
          {ACQUISITION_CONCEPT.columns.map((column) => (
            <th key={column} scope="col">{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.source}>
            <th scope="row">
              <strong>{row.source}</strong>
              <small>{row.kind}</small>
            </th>
            <td>{format(row.contacted)}</td>
            <td>{row.replied}</td>
            <td>{row.applied}</td>
            <td>{row.qualified}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
