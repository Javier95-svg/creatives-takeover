import { ACQUISITION_CONCEPT } from "@/data/enterpriseApplicantAcquisitionPage";

/**
 * Visuals for the Applicant Acquisition page (offer B, early access), in the
 * page's "Pipeline" look (acquisition.css). The tool is not built, so these are
 * concept previews with fictional numbers, each carrying the
 * "Concept preview · Fictional data" label (never a screenshot). Both are
 * marked data-crawler-skip so crawler capture doesn't read the fake numbers as
 * page copy.
 */

const DECISION_LABEL = { keep: "Keep", test: "Retest", drop: "Drop" } as const;

const rows = ACQUISITION_CONCEPT.rows;
const total = (key: "visits" | "started" | "submitted") => rows.reduce((sum, row) => sum + row[key], 0);
const format = (value: number) => value.toLocaleString("en-US");

/**
 * The ribbons from each channel into the visits column. Each channel owns an
 * equal slot on the left (its ribbon as thick as its share of the biggest
 * channel) and a stacked share of the visits bar on the right.
 */
const VIEW_W = 200;
const VIEW_H = 500;
const ribbons = (() => {
  const slot = VIEW_H / rows.length;
  const maxVisits = Math.max(...rows.map((row) => row.visits));
  const all = total("visits");
  const stackHeight = VIEW_H * 0.62;
  let stackTop = (VIEW_H - stackHeight) / 2;
  return rows.map((row, index) => {
    const thickness = Math.max(10, (slot - 16) * (row.visits / maxVisits));
    const leftTop = index * slot + 8;
    const leftBottom = leftTop + thickness;
    const share = stackHeight * (row.visits / all);
    const rightTop = stackTop;
    const rightBottom = stackTop + share;
    stackTop = rightBottom;
    const mid = VIEW_W / 2;
    return {
      key: row.channel,
      decision: row.decision,
      d: `M0 ${leftTop} C ${mid} ${leftTop}, ${mid} ${rightTop}, ${VIEW_W} ${rightTop} L ${VIEW_W} ${rightBottom} C ${mid} ${rightBottom}, ${mid} ${leftBottom}, 0 ${leftBottom} Z`,
    };
  });
})();

/** The hero board: one intake's channels flowing into visits, started and submitted applications. */
export const FunnelBoard = () => (
  <figure className="acq-funnel" data-crawler-skip aria-label="Concept preview with fictional data: five channels bring 1,240 visits, 86 started applications and 41 submitted">
    <figcaption className="acq-funnel__bar">
      <span>Spring intake · Channel to application</span>
      <span className="acq-concept">{ACQUISITION_CONCEPT.label}</span>
    </figcaption>
    <div className="acq-funnel__grid">
      <ol className="acq-funnel__channels">
        {rows.map((row, index) => (
          <li key={row.channel} className={`acq-funnel__channel acq-shade-${index + 1}`}>
            <span>
              <strong>{row.channel}</strong>
              <small>{row.kind}</small>
            </span>
            <b className="acq-funnel__n">{format(row.visits)}</b>
          </li>
        ))}
      </ol>
      <svg className="acq-funnel__flow" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" aria-hidden="true">
        {ribbons.map((ribbon, index) => (
          <path key={ribbon.key} d={ribbon.d} className={ribbon.decision === "drop" ? "is-drop" : `is-${index + 1}`} />
        ))}
      </svg>
      <dl className="acq-funnel__totals">
        <div>
          <dt>Visits</dt>
          <dd>{format(total("visits"))}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{format(total("started"))}</dd>
        </div>
        <div className="is-accent">
          <dt>Submitted</dt>
          <dd>{format(total("submitted"))}</dd>
        </div>
      </dl>
    </div>
  </figure>
);

/** The weekly read: every channel on one row, with the call on each. */
export const ChannelTable = () => (
  <div className="acq-table" data-crawler-skip>
    <div className="acq-table__bar">
      <span>Weekly report · {ACQUISITION_CONCEPT.title}</span>
      <span className="acq-concept">{ACQUISITION_CONCEPT.label}</span>
    </div>
    <table>
      <caption className="sr-only">Concept preview of a weekly channel report, with fictional data</caption>
      <thead>
        <tr>
          {ACQUISITION_CONCEPT.columns.map((column) => (
            <th key={column} scope="col">{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.channel}>
            <th scope="row">
              <strong>{row.channel}</strong>
              <small>{row.kind}</small>
            </th>
            <td>{row.posts}</td>
            <td>{format(row.visits)}</td>
            <td>{row.started}</td>
            <td>{row.submitted}</td>
            <td>
              <span className={`acq-decision acq-decision--${row.decision}`}>{DECISION_LABEL[row.decision]}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
