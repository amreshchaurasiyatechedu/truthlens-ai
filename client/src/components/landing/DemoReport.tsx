import { BadgeCheck, CircleAlert, ExternalLink, FlaskConical } from "lucide-react";

const demoRows = [
  { publisher: "Example Fact Check", rating: "Mixed context", kind: "mixed" },
  { publisher: "Example News Review", rating: "Not independently assessed", kind: "neutral" },
];

export function DemoReport() {
  return (
    <section className="demo-report" aria-labelledby="sample-report-title">
      <div className="demo-report-heading">
        <span className="demo-icon"><FlaskConical size={18} aria-hidden="true" /></span>
        <div>
          <p className="eyebrow">ILLUSTRATIVE UI ONLY</p>
          <h3 id="sample-report-title">What a transparent report looks like</h3>
        </div>
        <span className="demo-badge">DEMO · NOT LIVE EVIDENCE</span>
      </div>
      <div className="demo-claim">
        <span>EXAMPLE CLAIM</span>
        <p>“A made-up sample statement used to demonstrate the report layout.”</p>
      </div>
      <div className="demo-status"><CircleAlert size={16} /><span>Illustrative only — no real sources or verdicts are shown in this example.</span></div>
      <div className="demo-sources">
        {demoRows.map((row) => (
          <div className="demo-source" key={row.publisher}>
            <span className="demo-source-icon"><BadgeCheck size={16} /></span>
            <span className="demo-source-name">{row.publisher}</span>
            <span className={`demo-rating demo-rating-${row.kind}`}>{row.rating}</span>
            <span className="demo-link" aria-hidden="true"><ExternalLink size={14} /></span>
          </div>
        ))}
      </div>
      <p className="demo-disclaimer">These names and labels are fictional placeholders. This demo contains no factual sources, URLs, research, or verification result.</p>
    </section>
  );
}
