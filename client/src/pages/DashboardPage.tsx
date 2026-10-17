import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark, BookmarkCheck, CalendarDays, ChevronLeft, ChevronRight, Clock3, Download,
  ExternalLink, FileText, LogOut, Printer, Search, ShieldCheck, Trash2, X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Link, useNavigate } from "react-router-dom";
import { AccountSettings } from "../components/account/AccountSettings";
import { Brand } from "../components/Brand";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ThemeToggle } from "../components/ThemeProvider";
import { ReportSkeleton } from "../components/ui/skeleton";
import { notify } from "../components/ui/toast";
import { api } from "../services/api";
import type { Assessment, Report, Source, StoredEvidence } from "../types/api";

type HistoryItem = {
  _id: string;
  query: string;
  assessment: Assessment;
  evidenceCounts: { supporting: number; contradicting: number; other: number };
  createdAt: string;
  isSaved: boolean;
};
type VerdictCounts = Record<Assessment, number>;
type HistoryResponse = {
  analyses: HistoryItem[];
  total: number;
  page: number;
  limit: number;
  recent: HistoryItem[];
  overview: { totalReports: number; savedReports: number; verdictDistribution: VerdictCounts };
};
type DashboardReport = Report & { _id: string; isSaved: boolean; evidence?: StoredEvidence[] };
type FilterValues = { q: string; from: string; to: string; verdict: string; saved: string };

const verdictLabels: Record<Assessment, string> = {
  supported: "Supported",
  contradicted: "Contradicted",
  mixed: "Mixed Evidence",
  inconclusive: "Insufficient Evidence",
};
const verdictColors: Record<Assessment, string> = {
  supported: "#15845d",
  contradicted: "#d14c52",
  mixed: "#d39b31",
  inconclusive: "#7b899c",
};
const emptyOverview: HistoryResponse["overview"] = {
  totalReports: 0,
  savedReports: 0,
  verdictDistribution: { supported: 0, contradicted: 0, mixed: 0, inconclusive: 0 },
};

function assessmentLabel(value: Assessment): string {
  return verdictLabels[value];
}

function ReportDetails({ report, onClose }: { report: DashboardReport; onClose: () => void }) {
  const storedEvidence = report.evidence ?? [];
  const evidenceByUrl = new Map<string, { source: Source; relations: Array<{ position: "supporting" | "contradicting" | "other"; relevance: string; whyItMatters: string; claim: string; verdict: Assessment; claimIndex: number }> }>();
  if (storedEvidence.length) {
    for (const item of storedEvidence) {
      const existing = evidenceByUrl.get(item.url) ?? {
        source: { provider: item.provider, publisher: item.publisher, title: item.title, url: item.url, rating: item.rating, excerpt: item.excerpt, publishedAt: item.publishedAt },
        relations: [],
      };
      if (item.claimIndex !== null) {
        const claim = report.claimAssessments[item.claimIndex];
        if (claim) existing.relations.push({
          position: item.relationship === "context" || item.relationship === "unassessed" ? "other" : item.relationship,
          relevance: item.relevance,
          whyItMatters: item.whyItMatters ?? "No source-specific rationale was stored.",
          claim: claim.claim,
          verdict: claim.assessment,
          claimIndex: item.claimIndex + 1,
        });
      }
      evidenceByUrl.set(item.url, existing);
    }
  } else {
    for (const source of report.sources) {
      const relations = report.claimAssessments.flatMap((claim, index) => claim.sourceAssessments
        .filter((relation) => relation.url === source.url)
        .map((relation) => ({ ...relation, claim: claim.claim, verdict: claim.assessment, claimIndex: index + 1 })));
      evidenceByUrl.set(source.url, { source, relations });
    }
  }
  return (
    <section id="dashboard-report-print" className="dashboard-report-detail dashboard-printable" aria-labelledby="report-detail-title">
      <div className="dashboard-report-toolbar dashboard-print-controls">
        <p className="eyebrow">SAVED REPORT · {new Date(report.checkedAt).toLocaleString()}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" type="button" onClick={() => window.print()}><Printer size={15} />Print report</Button>
          <a className="dashboard-action-link" href={`/api/history/${encodeURIComponent(report._id)}/report.pdf`}><Download size={15} />Export PDF</a>
          <Button variant="ghost" type="button" aria-label="Close report details" onClick={onClose}><X size={16} />Close</Button>
        </div>
      </div>
      <Card className="dashboard-detail-card">
        <p className="eyebrow">ORIGINAL SUBMISSION</p>
        <h2 id="report-detail-title">{report.article?.title ?? report.query}</h2>
        {report.article ? (
          <div className="dashboard-article-meta">
            <a href={report.article.url} target="_blank" rel="noopener noreferrer nofollow">{report.article.url} <ExternalLink size={13} /></a>
            <p>{report.article.publisher ?? "Publisher not provided"} · Retrieved {new Date(report.article.retrievedAt).toLocaleString()} · Published {report.article.publishedAt ? new Date(report.article.publishedAt).toLocaleDateString() : "date unavailable"}</p>
            {report.article.description && <p>{report.article.description}</p>}
          </div>
        ) : <p className="dashboard-muted">Submitted claim or material</p>}
        <div className="dashboard-verdict-summary">
          <span className={`dashboard-verdict verdict-${report.assessment}`}>{assessmentLabel(report.assessment)}</span>
          <span className={`evidence-strength-badge evidence-strength-${report.evidenceStrength.level}`}>Evidence strength: {report.evidenceStrength.level}</span>
          <span className="dashboard-muted">{report.assessmentStatus.replaceAll("-", " ")}</span>
        </div>
        <p className="dashboard-detail-explanation">{report.explanation ?? "No AI explanation was available for this report. Review the retrieved evidence below; no conclusion has been fabricated."}</p>
        <p className="dashboard-detail-caveat">Verdict and source-relationship labels are AI-assisted interpretations, not independent proof. Evidence strength is a qualitative indicator and is separate from the verdict.</p>
      </Card>

      {report.claimAssessments.length > 0 && <section className="dashboard-claims" aria-labelledby="detail-claims-title">
        <h3 id="detail-claims-title">Claim-by-claim findings</h3>
        {report.claimAssessments.map((claim, index) => (
          <Card className="dashboard-claim-card" key={`${index}-${claim.claim}`}>
            <div className="dashboard-claim-heading"><span>Claim {index + 1}</span><span className={`dashboard-verdict verdict-${claim.assessment}`}>{assessmentLabel(claim.assessment)}</span></div>
            <p className="dashboard-claim-text">{claim.claim}</p>
            <p className="dashboard-detail-explanation">{claim.explanation}</p>
            <p className="dashboard-muted">Evidence strength: {claim.evidenceStrength.level} · {claim.consistency.replaceAll("-", " ")}</p>
          </Card>
        ))}
      </section>}

      <section className="dashboard-evidence" aria-labelledby="detail-evidence-title">
        <div className="dashboard-section-heading">
          <div><p className="eyebrow">SOURCE TRAIL</p><h3 id="detail-evidence-title">Evidence explorer</h3></div>
          <span>{report.sources.length} retrieved source{report.sources.length === 1 ? "" : "s"}</span>
        </div>
        {evidenceByUrl.size === 0 ? <Card className="dashboard-empty-evidence"><p>No sources were returned for this report. This is not evidence for or against the claim.</p></Card> : [...evidenceByUrl.values()].map(({ source, relations }, index) => {
          return <article className="evidence-card dashboard-evidence-card" key={`${source.url}-${index}`}>
            <header className="evidence-card-heading">
              <div><p className="evidence-overline">RETRIEVED SOURCE · {source.provider}</p><h3>{source.title}</h3></div>
              {source.rating && <span className="evidence-rating"><span>Provider rating</span>{source.rating}</span>}
            </header>
            <dl className="evidence-metadata">
              <div><dt>Publisher</dt><dd>{source.publisher ?? "Not provided"}</dd></div>
              <div><dt>Publication date</dt><dd>{source.publishedAt ? new Date(source.publishedAt).toLocaleDateString() : "Not provided"}</dd></div>
              <div><dt>Retrieved</dt><dd>{new Date(report.checkedAt).toLocaleString()}</dd></div>
            </dl>
            <div className="evidence-excerpt">
              <p className="evidence-overline">PROVIDER-RETURNED TEXT · NOT AN INDEPENDENTLY VERIFIED QUOTATION</p>
              {source.excerpt ? <blockquote>{source.excerpt}</blockquote> : <p className="evidence-missing">No excerpt was returned; the linked page was not fetched or read by TruthLens.</p>}
            </div>
            {relations.length > 0 && <div className="evidence-relations"><p className="evidence-overline">AI-ASSESSED RELATIONSHIP</p><ul>{relations.map((relation) => <li key={`${relation.claimIndex}-${relation.position}`}><p className="evidence-related-claim">Claim {relation.claimIndex}: {relation.claim}</p><div className="evidence-relation-labels"><span className="evidence-relation">{relation.position}</span><span className="evidence-relevance">{relation.relevance}</span><span className="evidence-relation">{assessmentLabel(relation.verdict)}</span></div><p className="evidence-ai-rationale">{relation.whyItMatters}</p></li>)}</ul></div>}
            <div className="evidence-limitations"><p className="evidence-overline">LIMITATIONS</p><p>TruthLens displays provider-returned metadata and excerpts; the excerpt may be a search snippet and may omit context. Relationship labels are preliminary AI interpretations.</p><ul>{!source.publisher && <li>Publisher identity was not included in the provider metadata.</li>}{!source.publishedAt && <li>No publication or review date was included in the provider metadata.</li>}{!source.excerpt && <li>No evidence excerpt was returned.</li>}</ul></div>
            <footer className="evidence-card-footer"><span className="evidence-url" title={source.url}>{source.url}</span><a href={source.url} target="_blank" rel="noopener noreferrer nofollow">Open original source <ExternalLink size={14} /></a></footer>
          </article>;
        })}
      </section>
      <p className="dashboard-print-footnote">TruthLens evidence assessments are informational and may be incomplete. Review original sources and context. Evidence strength is qualitative, not a probability.</p>
    </section>
  );
}

export function DashboardPage({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<FilterValues>({ q: "", from: "", to: "", verdict: "all", saved: "all" });
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), limit: "20" });
    Object.entries(appliedFilters).forEach(([key, value]) => { if (value && value !== "all") query.set(key, value); });
    return query.toString();
  }, [appliedFilters, page]);
  const history = useQuery({
    queryKey: ["history", email, params],
    queryFn: () => api<HistoryResponse>(`/history?${params}`),
  });
  const report = useQuery({
    queryKey: ["history-report", email, selectedId],
    queryFn: () => api<DashboardReport>(`/history/${encodeURIComponent(selectedId!)}`),
    enabled: Boolean(selectedId),
  });
  useEffect(() => {
    if (report.data) document.querySelector("#dashboard-report-print")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report.data]);
  const refreshHistory = () => queryClient.invalidateQueries({ queryKey: ["history", email] });
  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => { queryClient.removeQueries({ queryKey: ["history"] }); notify("You have signed out.", "success"); navigate("/auth", { replace: true }); queryClient.setQueryData(["auth"], { authenticated: false }); },
    onError: (error) => notify(error.message, "error"),
  });
  const saveReport = useMutation({
    mutationFn: ({ id, isSaved }: { id: string; isSaved: boolean }) => api<{ id: string; isSaved: boolean }>(`/history/${encodeURIComponent(id)}/saved`, { method: "PATCH", body: JSON.stringify({ isSaved }) }),
    onSuccess: async (_result, variables) => {
      await refreshHistory();
      await queryClient.invalidateQueries({ queryKey: ["history-report", email, variables.id] });
      notify(variables.isSaved ? "Report saved to your dashboard." : "Report removed from saved reports; it remains in history.", "success");
    },
    onError: (error) => notify(error.message, "error"),
  });
  const deleteReport = useMutation({
    mutationFn: (id: string) => api<void>(`/history/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: async (_result, id) => {
      if (selectedId === id) setSelectedId(null);
      await refreshHistory();
      notify("Report and stored evidence were permanently deleted.", "success");
    },
    onError: (error) => notify(error.message, "error"),
  });
  const data = history.data;
  const overview = data?.overview ?? emptyOverview;
  const rows = data?.analyses ?? [];
  const recent = data?.recent ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.limit ?? 20)));
  const chartData = (Object.keys(verdictLabels) as Assessment[]).map((verdict) => ({
    name: verdictLabels[verdict],
    count: overview.verdictDistribution[verdict],
    fill: verdictColors[verdict],
  }));

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters(filters);
  }

  function confirmDelete(item: HistoryItem | DashboardReport) {
    if (window.confirm("Permanently delete this report and its stored evidence? This cannot be undone.")) {
      deleteReport.mutate(item._id);
    }
  }

  return (
    <div className="dashboard-page">
      <header className="mx-auto flex h-[76px] max-w-6xl items-center justify-between border-b border-ink/10 px-5 sm:px-8 dashboard-print-controls">
        <Brand />
        <div className="flex items-center gap-2 sm:gap-4"><ThemeToggle /><span className="hidden text-xs text-muted sm:inline">{email}</span><Button variant="ghost" onClick={() => logout.mutate()} disabled={logout.isPending}><LogOut size={15} />{logout.isPending ? "Signing out…" : "Sign out"}</Button></div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 dashboard-print-controls">
          <div><p className="eyebrow">YOUR PRIVATE WORKSPACE</p><h1 className="font-display text-3xl font-bold tracking-tight">Verification dashboard</h1><p className="mt-2 text-sm text-muted">Your real report history, source trail, and account controls.</p></div>
          <Link to="/"><Button>New investigation</Button></Link>
        </div>

        {history.isLoading ? <div className="mt-7"><ReportSkeleton /></div> : history.error ? <p role="alert" className="mt-7 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{history.error.message}</p> : <>
          <section className="dashboard-metrics dashboard-print-controls" aria-label="Your report metrics">
            <Card className="dashboard-metric-card"><span>Total verification reports</span><strong>{overview.totalReports}</strong><small>All reports currently stored in your account</small></Card>
            <Card className="dashboard-metric-card"><span>Saved reports</span><strong>{overview.savedReports}</strong><small>Saved for quick access · unsaved reports remain in history</small></Card>
            <Card className="dashboard-metric-card"><span>Latest report</span><strong className="dashboard-latest-metric">{recent[0] ? new Date(recent[0].createdAt).toLocaleDateString() : "—"}</strong><small>{recent[0] ? "From your stored report history" : "No reports stored yet"}</small></Card>
          </section>

          <div className="dashboard-overview-grid dashboard-print-controls">
            <Card className="dashboard-chart-card">
              <div className="dashboard-card-title"><div><p className="eyebrow">STORED RECORDS</p><h2>Verdict distribution</h2></div><span>Actual report counts</span></div>
              {overview.totalReports === 0 ? <div className="dashboard-chart-empty">Your chart will reflect your reports after an investigation is saved.</div> : <div className="dashboard-chart-content">
                <div className="dashboard-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={chartData} dataKey="count" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={2} stroke="none">{chartData.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}</Pie><Tooltip formatter={(value) => [`${value} report${value === 1 ? "" : "s"}`, "Stored records"]} contentStyle={{ background: "var(--surface)", borderColor: "var(--line)", borderRadius: 12, color: "var(--ink)" }} /></PieChart></ResponsiveContainer><div className="dashboard-chart-total"><strong>{overview.totalReports}</strong><span>reports</span></div></div>
                <ul className="dashboard-legend">{chartData.map((entry) => <li key={entry.name}><span><i style={{ background: entry.fill }} />{entry.name}</span><strong>{entry.count}</strong></li>)}</ul>
              </div>}
              <p className="dashboard-chart-note"><ShieldCheck size={15} />Verdicts are AI-assisted labels, not measures of truth or accuracy.</p>
            </Card>
            <Card className="dashboard-recent-card">
              <div className="dashboard-card-title"><div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent analyses</h2></div><Clock3 size={17} /></div>
              {recent.length === 0 ? <p className="dashboard-muted dashboard-recent-empty">No completed analyses are stored for this account.</p> : <ul className="dashboard-recent-list">{recent.map((item) => <li key={item._id}><button type="button" onClick={() => setSelectedId(item._id)}><span className={`dashboard-recent-dot verdict-${item.assessment}`} /><span className="dashboard-recent-text"><strong>{item.query}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></span><span className={`dashboard-verdict verdict-${item.assessment}`}>{assessmentLabel(item.assessment)}</span></button></li>)}</ul>}
            </Card>
          </div>

          <section className="dashboard-history-section dashboard-print-controls" aria-labelledby="history-title">
            <div className="dashboard-section-heading"><div><p className="eyebrow">YOUR RECORDS</p><h2 id="history-title">Verification history</h2></div><span>{data?.total ?? 0} matching report{data?.total === 1 ? "" : "s"}</span></div>
            <Card className="dashboard-history-card">
              <form className="dashboard-filter-form" onSubmit={applyFilters}>
                <label className="dashboard-search-field"><span>Search reports</span><div><Search size={16} /><input aria-label="Search reports" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Search submitted claims…" maxLength={200} /></div></label>
                <label><span>From date</span><div className="dashboard-date-input"><CalendarDays size={15} /><input aria-label="From date" type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></div></label>
                <label><span>To date</span><div className="dashboard-date-input"><CalendarDays size={15} /><input aria-label="To date" type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></div></label>
                <label><span>Verdict</span><select aria-label="Filter by verdict" value={filters.verdict} onChange={(event) => setFilters({ ...filters, verdict: event.target.value })}><option value="all">All verdicts</option><option value="supported">Supported</option><option value="contradicted">Contradicted</option><option value="mixed">Mixed Evidence</option><option value="inconclusive">Insufficient Evidence</option></select></label>
                <label><span>Saved status</span><select aria-label="Filter by saved status" value={filters.saved} onChange={(event) => setFilters({ ...filters, saved: event.target.value })}><option value="all">All reports</option><option value="saved">Saved</option><option value="unsaved">Unsaved</option></select></label>
                <Button type="submit"><Search size={14} />Apply filters</Button>
                <Button type="button" variant="ghost" onClick={() => { const cleared = { q: "", from: "", to: "", verdict: "all", saved: "all" }; setFilters(cleared); setAppliedFilters(cleared); setPage(1); }}>Clear</Button>
              </form>
              {rows.length === 0 ? <div className="dashboard-history-empty"><FileText size={22} /><strong>{data?.total === 0 && overview.totalReports === 0 ? "No reports yet" : "No reports match these filters"}</strong><p>{overview.totalReports === 0 ? "Run an investigation while signed in to add a real report to your dashboard." : "Try changing your search, dates, verdict, or saved status."}</p>{overview.totalReports === 0 && <Link to="/">Start an investigation <ChevronRight size={14} /></Link>}</div> : <>
                <div className="dashboard-history-list">{rows.map((item) => <article className="dashboard-history-row" key={item._id}>
                  <div className="dashboard-report-icon"><FileText size={17} /></div>
                  <div className="dashboard-history-main"><strong>{item.query}</strong><span>{new Date(item.createdAt).toLocaleString()} · {item.evidenceCounts.supporting + item.evidenceCounts.contradicting + item.evidenceCounts.other} evidence relationship{item.evidenceCounts.supporting + item.evidenceCounts.contradicting + item.evidenceCounts.other === 1 ? "" : "s"}</span></div>
                  <span className={`dashboard-verdict verdict-${item.assessment}`}>{assessmentLabel(item.assessment)}</span>
                  <div className="dashboard-row-actions">
                    <Button variant="secondary" type="button" onClick={() => setSelectedId(item._id)}>View report</Button>
                    <Button variant="ghost" type="button" aria-label={item.isSaved ? "Unsave report" : "Save report"} title={item.isSaved ? "Unsave report" : "Save report"} disabled={saveReport.isPending} onClick={() => saveReport.mutate({ id: item._id, isSaved: !item.isSaved })}>{item.isSaved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}{item.isSaved ? "Saved" : "Save"}</Button>
                    <Button variant="ghost" type="button" className="dashboard-delete-action" aria-label="Delete report" onClick={() => confirmDelete(item)} disabled={deleteReport.isPending}><Trash2 size={16} /></Button>
                    <a className="dashboard-pdf-icon" aria-label="Download PDF report" href={`/api/history/${encodeURIComponent(item._id)}/report.pdf`}><Download size={16} /></a>
                  </div>
                </article>)}</div>
                <div className="dashboard-pagination"><span>Page {data?.page ?? 1} of {totalPages}</span><div><Button type="button" variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} />Previous</Button><Button type="button" variant="secondary" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next<ChevronRight size={15} /></Button></div></div>
              </>}
            </Card>
          </section>

          {report.isLoading && <p className="dashboard-loading" role="status">Loading the selected report…</p>}
          {report.error && <p role="alert" className="dashboard-error">{report.error.message}</p>}
          {report.data && <ReportDetails report={report.data} onClose={() => setSelectedId(null)} />}

          <section className="dashboard-privacy-section dashboard-print-controls" aria-labelledby="privacy-controls-title">
            <div className="dashboard-section-heading"><div><p className="eyebrow">YOUR DATA, YOUR CHOICE</p><h2 id="privacy-controls-title">Privacy controls</h2></div></div>
            <Card className="dashboard-privacy-card">
              <ShieldCheck size={19} />
              <div><strong>Manage report retention</strong><p>Reports created while signed in are stored in your account. Unsave a report to remove it from saved reports while retaining it in history, or permanently delete it and its evidence from the dashboard. Account deletion removes all of your stored reports. Uploaded image bytes are not saved by TruthLens; separately consented third-party image checks are subject to those providers' retention policies.</p><a href="#account-settings-title">Review account and deletion settings <ChevronRight size={14} /></a></div>
            </Card>
          </section>
          <section className="mt-8 dashboard-print-controls" aria-labelledby="account-settings-title">
            <div className="mb-4"><p className="eyebrow">ACCOUNT</p><h2 id="account-settings-title" className="font-display text-2xl font-bold">Account settings</h2></div>
            <AccountSettings email={email} />
          </section>
        </>}
      </main>
    </div>
  );
}
