import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, CircleHelp, ExternalLink, FileImage, FileSearch, Link2, LockKeyhole, Menu, Search, ShieldCheck, Sparkles, Type, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Brand } from "../components/Brand";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { FieldError } from "../components/ui/input";
import { PageLayout } from "../layouts/PageLayout";
import { api, type Health, type Report, type Source } from "../services/api";
import type { ImageAnalysisResponse } from "../types/api";
import { claimSchema, type ClaimInput } from "../utils/schemas";
import { ThemeToggle } from "../components/ThemeProvider";
import { notify } from "../components/ui/toast";
import { Skeleton } from "../components/ui/skeleton";
import { FeatureGrid } from "../components/landing/FeatureGrid";
import { DemoReport } from "../components/landing/DemoReport";
import { FaqSection } from "../components/landing/FaqSection";
import { ReportAssistant } from "../components/report/ReportAssistant";
import { detectFacesInImage, isFaceDetectionSupported, type NormalizedFaceBox } from "../utils/face-detection";

type SubmissionMode = "text" | "url" | "image";
const articleUrlSchema = z.url().max(2048).refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "Use an HTTP or HTTPS article URL.");

function EvidenceCard({
  source,
  report,
}: {
  source: Source;
  report: Report;
}) {
  const relations = report.claimAssessments.flatMap((result) => result.sourceAssessments
    .filter((assessment) => assessment.url === source.url)
    .map((assessment) => ({ claim: result.claim, ...assessment })));
  return (
    <article className="evidence-card" id={`evidence-S${report.sources.indexOf(source) + 1}`}>
      <div className="evidence-card-heading">
        <div><p className="evidence-overline">RETRIEVED SOURCE · {source.provider}</p><h3>{source.title}</h3></div>
        {source.rating && <span className="evidence-rating"><span>Publisher fact-check rating</span>{source.rating}</span>}
      </div>
      <dl className="evidence-metadata">
        <div><dt>Publisher</dt><dd>{source.publisher ?? "Not identified by provider"}</dd></div>
        <div><dt>Publication/review date</dt><dd>{source.publishedAt ?? "Not provided"}</dd></div>
        <div><dt>Retrieved</dt><dd><time dateTime={report.checkedAt}>{new Date(report.checkedAt).toLocaleString()}</time></dd></div>
      </dl>
      <div className="evidence-excerpt">
        <p className="evidence-overline">PROVIDER-RETURNED TEXT · NOT AN INDEPENDENTLY CHECKED QUOTATION</p>
        {source.excerpt ? <blockquote>{source.excerpt}</blockquote> : <p className="evidence-missing">No excerpt was returned. The linked page was not fetched or read by TruthLens.</p>}
      </div>
      <section className="evidence-relations" aria-label={`Relationship to claim for ${source.title}`}>
        <p className="evidence-overline">RELATIONSHIP TO EXTRACTED CLAIMS</p>
        {relations.length ? <ul>{relations.map((relation, index) => <li key={`${relation.claim}-${index}`}>
          <p className="evidence-related-claim">{relation.claim}</p>
          <div className="evidence-relation-labels">
            <span className="evidence-relation">{relation.relevance === "irrelevant" ? "Relationship unclear" : relation.position === "supporting" ? "AI-assessed: may support" : relation.position === "contradicting" ? "AI-assessed: may contradict" : "Context, not a direct position"}</span>
            <span className="evidence-relevance">{relation.relevance.replace("-", " ")}</span>
          </div>
          <p className="evidence-ai-rationale"><strong>AI-generated explanation, not source text:</strong> {relation.whyItMatters}</p>
        </li>)}</ul> : <p className="evidence-missing">No claim-specific relationship was returned. This result is shown as retrieved context, not as evidence for or against a claim.</p>}
      </section>
      <div className="evidence-limitations">
        <p className="evidence-overline">LIMITATIONS</p>
        <p>TruthLens displays provider-returned metadata and text only; this may be a search snippet rather than the source's full text. The article may contain additional context. AI relationship labels are preliminary interpretations, not independently verified conclusions or proof that the source establishes the claim.</p>
        <ul>
          {!source.excerpt && <li>No evidence excerpt was returned by the provider.</li>}
          {!source.publisher && <li>Publisher identity was not included in provider metadata.</li>}
          {!source.publishedAt && <li>No publication or review date was included in provider metadata.</li>}
        </ul>
      </div>
      <div className="evidence-card-footer">
        <span className="evidence-url" title={source.url}>{source.url}</span>
        <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">Open original source <ExternalLink size={14} /></a>
      </div>
    </article>
  );
}

function assessmentLabel(assessment: Report["assessment"]): string {
  if (assessment === "mixed") return "Mixed Evidence";
  if (assessment === "inconclusive") return "Insufficient Evidence";
  return assessment === "supported" ? "Supported" : "Contradicted";
}

function strengthLabel(level: Report["evidenceStrength"]["level"]): string {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function ReportView({ report }: { report: Report }) {
  const assessmentStyle: Record<Report["assessment"], string> = {
    supported: "bg-green-100 text-green-800",
    contradicted: "bg-red-100 text-red-800",
    mixed: "bg-amber-100 text-amber-800",
    inconclusive: "bg-slate-100 text-slate-700",
  };
  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-8 scroll-mt-10 space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">YOUR EVIDENCE REPORT</p><h2 className="font-display text-2xl font-bold tracking-tight">{report.sources.length ? `${report.sources.length} provider record${report.sources.length === 1 ? "" : "s"} retrieved` : "No matching sources found"}</h2></div>
        <span className="text-xs text-muted">Searched {new Date(report.checkedAt).toLocaleString()}</span>
      </div>
      <Card className="p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Original submitted material</p>
        {report.article ? <>
          <h3 className="mt-2 font-display text-lg font-bold">{report.article.title}</h3>
          <a className="mt-1 block break-all text-xs font-semibold text-forest underline" href={report.article.url} target="_blank" rel="noopener noreferrer nofollow">{report.article.url}</a>
          {report.article.publisher && <p className="mt-1 text-xs text-muted">Publisher/site: {report.article.publisher}</p>}
          <p className="mt-2 text-xs leading-relaxed text-muted">Safely retrieved {new Date(report.article.retrievedAt).toLocaleString()} · Publication date: {report.article.publishedAt ? new Date(report.article.publishedAt).toLocaleDateString() : "not provided"}</p>
          {report.article.description && <p className="mt-2 text-sm leading-relaxed text-muted">{report.article.description}</p>}
          <p className="mt-2 text-[10px] leading-relaxed text-muted">Claims were extracted from the readable article text. The article itself is not presented as independent corroborating evidence; retrieval was limited to public page content.</p>
        </> : <p className="mt-2 text-sm leading-relaxed">“{report.query}”</p>}
      </Card>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><Sparkles size={17} className="text-forest" /><h3 className="font-bold">AI-assisted evidence assessment</h3></div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${assessmentStyle[report.assessment]}`}>{assessmentLabel(report.assessment)}</span>
        </div>
        {report.explanation
          ? <p className="mt-3 text-sm leading-relaxed text-muted">{report.explanation}</p>
          : <p className="mt-3 text-sm leading-relaxed text-muted">{report.assessmentStatus === "unavailable" ? "AI comparison is temporarily unavailable." : report.assessmentStatus === "not-configured" ? "AI comparison is not configured." : "There is not enough accessible evidence to compare this claim."} No independent determination is made. Review the original sources below.</p>}
        <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">AI-assisted classification is not a definitive verdict. Evidence may be incomplete or conflicting; open the original sources and judge their context.</p>
        <div className="evidence-strength-summary" aria-label={`Overall evidence strength: ${strengthLabel(report.evidenceStrength.level)}`}>
          <span className={`evidence-strength-badge evidence-strength-${report.evidenceStrength.level}`}>Evidence strength: {strengthLabel(report.evidenceStrength.level)}</span>
          <p>{report.evidenceStrength.explanation}</p>
        </div>
        {report.sourceCoverage && <p className="mt-3 text-xs leading-relaxed text-muted">Source coverage: {report.sourceCoverage.distinctPublisherCount} distinct publishers, {report.sourceCoverage.excerptCount} records with excerpts, {report.sourceCoverage.datedSourceCount} dated records{report.sourceCoverage.newestPublishedAt ? `; newest dated source ${new Date(report.sourceCoverage.newestPublishedAt).toLocaleDateString()}` : ""}. These are coverage indicators, not an accuracy score.</p>}
        <details className="evidence-strength-rubric">
          <summary>How evidence strength is determined</summary>
          <p><strong>Low:</strong> no relevant excerpt-backed evidence. <strong>Moderate:</strong> at least one relevant excerpt-backed record, but the strong-evidence criteria are not met. <strong>Strong:</strong> at least three relevant excerpt-backed records, at least two distinct publisher/domain identities, no conflicting relevant positions, and—when the claim explicitly describes current conditions—at least two dated excerpts within two years of retrieval.</p>
          <p>Relevance and positions are preliminary AI assessments of retrieved provider records. Distinct identities are only a limited corroboration proxy; they do not establish independent ownership or reliability. Missing dates are not treated as current. This qualitative indicator is separate from the verdict and is not a probability or accuracy score. Popularity, domain name, and reputation alone do not increase strength.</p>
        </details>
      </Card>
      {report.warnings?.map((warning) => <p key={warning} role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{warning}</p>)}
      {report.claimAssessments?.length
        ? <div className="space-y-3"><div><h3 className="font-display text-lg font-bold">Claim-by-claim findings</h3><p className="mt-1 text-xs text-muted">AI-generated interpretations of retrieved provider records; not independent source verification.</p></div>{report.claimAssessments.map((result, index) => <Card className="p-5" key={`${index}-${result.claim}`}>
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Claim {index + 1}</p><p className="mt-2 text-sm font-semibold leading-relaxed">{result.claim}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${assessmentStyle[result.assessment]}`}>{assessmentLabel(result.assessment)}</span></div>
          <div className="claim-strength">
            <span className={`evidence-strength-badge evidence-strength-${result.evidenceStrength.level}`}>Evidence strength: {strengthLabel(result.evidenceStrength.level)}</span>
            <p>{result.evidenceStrength.explanation}</p>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted">{result.explanation}</p>
          <p className="mt-2 text-xs text-muted">Source signals: {result.evidenceBalance.supporting} supporting, {result.evidenceBalance.contradicting} contradicting; {result.consistency} evidence pattern. These are AI-assigned labels, not a measure of truth.</p>
          <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-muted">Searches: {result.searchQueries.join(" · ")}</p>
          {result.sourceAssessments.length > 0 && <ul className="mt-3 space-y-2 border-t border-line pt-3">{result.sourceAssessments.map((item) => {
            const source = report.sources.find((candidate) => candidate.url === item.url);
            if (!source) return null;
            return <li className="flex flex-wrap items-center gap-2 text-xs" key={`${item.url}-${item.position}`}>
              <a className="min-w-0 flex-1 truncate font-semibold text-forest underline" href={item.url} target="_blank" rel="noopener noreferrer nofollow">{source.publisher ?? source.title}</a>
              <span className="rounded bg-paper px-2 py-1 capitalize text-muted">{item.position}</span>
              <span className="rounded bg-paper px-2 py-1 capitalize text-muted">{item.relevance.replace("-", " ")}</span>
            </li>;
          })}</ul>}
        </Card>)}</div>
        : report.claims.length > 0 && <Card className="p-5"><h3 className="mb-3 font-bold">Extracted checkable claims</h3><ul className="list-inside list-disc space-y-2 text-sm text-muted">{report.claims.map((claim, index) => <li key={`${index}-${claim}`}>{claim}</li>)}</ul></Card>}
      <section className="evidence-explorer" aria-labelledby="evidence-explorer-title">
        <div className="evidence-explorer-heading"><div><p className="eyebrow">TRACEABLE MATERIAL</p><h3 id="evidence-explorer-title">Evidence explorer</h3></div><p>Only records returned by configured providers are listed. Retrieval time: <time dateTime={report.checkedAt}>{new Date(report.checkedAt).toLocaleString()}</time>.</p></div>
        {report.sources.length
          ? <div className="grid gap-4">{report.sources.map((source) => <EvidenceCard key={`${source.url}-${source.title}`} source={source} report={report} />)}</div>
          : <div className="rounded-xl border border-line bg-white p-5 text-sm leading-relaxed text-muted"><CircleHelp size={17} className="mb-2 text-forest" />The configured providers returned no sources for this wording. No result is not proof that the claim is true or false. Try another phrase or provide an additional source provider.</div>}
      </section>
      {report.id
        ? <ReportAssistant reportId={report.id} />
        : <Card className="report-assistant-gate"><div><p className="eyebrow">REPORT Q&amp;A</p><h3>Ask questions about this evidence</h3><p>Save this report to your account to ask follow-up questions grounded in its retrieved evidence.</p></div><Link to="/auth" className="assistant-signin-link">Sign in to save reports <ArrowUpRight size={15} /></Link></Card>}
    </motion.section>
  );
}

export function HomePage({ authenticated }: { authenticated: boolean }) {
  const [report, setReport] = useState<Report | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [submissionMode, setSubmissionMode] = useState<SubmissionMode>("text");
  const [articleUrl, setArticleUrl] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [faceDetection, setFaceDetection] = useState<{
    status: "idle" | "checking" | "complete" | "unsupported" | "error";
    faces: NormalizedFaceBox[];
    message: string;
  }>({ status: "idle", faces: [], message: "" });
  const [transcriptionConsent, setTranscriptionConsent] = useState(false);
  const [externalImageConsent, setExternalImageConsent] = useState(false);
  const [imageResult, setImageResult] = useState<ImageAnalysisResponse | null>(null);
  const [imageMessage, setImageMessage] = useState("");
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/health") });
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<ClaimInput>({
    resolver: zodResolver(claimSchema),
    defaultValues: { claim: "" },
  });
  const mutation = useMutation({
    mutationFn: (body: ClaimInput) => api<Report>("/analyze", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (data) => {
      setReport(data);
      notify("Evidence search complete.", "success");
      window.setTimeout(() => document.querySelector("#report")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    },
    onError: (error) => notify(error.message, "error"),
  });
  const imageMutation = useMutation({
    mutationFn: async (input: { file: File; transcriptionConsented: boolean; externalAnalysisConsented: boolean }) => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Image could not be read.")));
        reader.addEventListener("error", () => reject(new Error("Image could not be read.")));
        reader.readAsDataURL(input.file);
      });
      return api<ImageAnalysisResponse>("/extract-image", {
        method: "POST",
        body: JSON.stringify({
          image: dataUrl,
          transcriptionConsented: input.transcriptionConsented,
          externalAnalysisConsented: input.externalAnalysisConsented,
        }),
      });
    },
    onSuccess: (result) => {
      setImageResult(result);
      if (result.error) {
        setImageMessage(result.error);
        notify(result.error, "error");
        return;
      }
      if (!result.text.trim()) {
        setImageMessage(result.transcription.status === "completed"
          ? "No legible text was found. Review the checks below or enter the claim manually."
          : "Image checks complete. No OCR text was requested or returned; enter a claim manually if needed.");
        notify("Image checks complete.", "info");
        return;
      }
      reset({ claim: result.text.slice(0, 1200) });
      setImageMessage("OCR text is ready in the Text claim tab. Review it before submitting.");
      notify("Image checks complete. Review the OCR draft before searching.", "success");
    },
    onError: (error) => notify(error.message, "error"),
  });
  const claim = watch("claim") ?? "";
  const providersReady = Boolean(health.data?.providers.factCheck || health.data?.providers.webSearch);
  const maxImageBytes = health.data?.maxImageBytes ?? 4 * 1024 * 1024;
  const maxImageSizeMb = (maxImageBytes / (1024 * 1024)).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const faceDetectionSupported = isFaceDetectionSupported();

  useEffect(() => () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  async function detectSelectedImageFaces() {
    if (!imagePreviewUrl) return;
    setFaceDetection({ status: "checking", faces: [], message: "Checking the selected image locally in this browser…" });
    try {
      const preview = new Image();
      preview.src = imagePreviewUrl;
      await preview.decode();
      const result = await detectFacesInImage(preview);
      if (!result.supported) {
        setFaceDetection({ status: "unsupported", faces: [], message: "Local face detection is unavailable in this browser." });
        return;
      }
      const engine = result.engine === "chrome-experimental"
        ? "the experimental browser API"
        : "the locally loaded MediaPipe model";
      setFaceDetection({
        status: "complete",
        faces: result.faces,
        message: result.faces.length
          ? `${engine} marked ${result.faces.length} possible face${result.faces.length === 1 ? "" : "s"}. This detects regions only; it does not identify people or verify the image.`
          : `No faces were detected by ${engine}. This does not establish that the image contains no person or that it is authentic.`,
      });
    } catch (error) {
      const reason = error instanceof Error
        ? error.message
        : error instanceof Event && error.target instanceof HTMLScriptElement
          ? `Failed to load the local runtime script at ${error.target.src}`
          : String(error);
      setFaceDetection({
        status: "error",
        faces: [],
        message: `Local face detection could not initialize or run: ${reason}. The image was not uploaded for this check.`,
      });
    }
  }

  function onSubmit(values: ClaimInput) {
    setReport(null);
    mutation.mutate(values);
  }

  function submitArticleUrl(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedUrl = articleUrlSchema.safeParse(articleUrl.trim());
    if (!parsedUrl.success) {
      const message = parsedUrl.error.issues[0]?.message ?? "Enter a valid HTTP or HTTPS article URL.";
      setImageMessage(message);
      notify(message, "error");
      return;
    }
    setImageMessage("");
    setReport(null);
    mutation.mutate({ claim: parsedUrl.data });
  }

  return (
    <PageLayout>
      <header className="site-nav">
        <div className="site-nav-inner">
          <Brand />
          <nav className={`nav-links ${menuOpen ? "nav-links-open" : ""}`} aria-label="Main navigation">
            <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
            <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#privacy" onClick={() => setMenuOpen(false)}>Privacy</a>
            <span className="provider-state"><i className={`size-2 rounded-full ${providersReady ? "bg-emerald-500" : "bg-amber-500"}`} />{health.isError ? "Services unavailable" : health.isLoading ? "Checking services" : providersReady ? "Search ready" : "Provider key needed"}</span>
            <Link to={authenticated ? "/dashboard" : "/auth"} onClick={() => setMenuOpen(false)}>{authenticated ? "My reports" : "Sign in"} <ArrowUpRight className="inline" size={15} /></Link>
            {!authenticated && <Link className="nav-register" to="/auth?mode=register" onClick={() => setMenuOpen(false)}>Create account</Link>}
          </nav>
          <div className="nav-actions"><ThemeToggle /><button className="icon-button mobile-menu-toggle" type="button" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button></div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <section className="grid min-h-[390px] items-center gap-7 py-12 md:grid-cols-[1.05fr_.95fr] md:px-8">
          <div>
            <p className="eyebrow"><span className="mr-2 inline-block h-px w-5 bg-forest/70 align-middle" />EVIDENCE-FIRST VERIFICATION</p>
            <h1 className="max-w-xl font-display text-5xl font-bold leading-[1.04] tracking-[-.055em] sm:text-6xl lg:text-7xl">See beyond<br />the <span className="text-forest">claim.</span></h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-muted">A claim is only the beginning. Find the reporting, context, and evidence that help you make up your own mind.</p>
            <div className="mt-6 flex items-center gap-3 text-xs leading-5 text-muted"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-green-100 text-forest"><Check size={15} /></span><span>Real sources. Clear context.<br /><strong className="font-semibold text-ink">No invented evidence. No false certainty.</strong></span></div>
          </div>
          <div className="relative grid h-64 place-items-center md:h-80" aria-hidden="true">
            <div className="absolute size-64 rounded-full border border-forest/10 [transform:rotate(-20deg)_scaleX(1.2)]" />
            <div className="absolute size-48 rounded-full border border-forest/10 [transform:rotate(32deg)_scaleX(1.2)]" />
            <motion.div animate={{ y: [0, -7, 0] }} transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }} className="grid size-36 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-forest text-white shadow-[0_22px_44px_rgba(32,93,65,.23)]"><Search size={68} strokeWidth={1.6} /></motion.div>
            <div className="absolute bottom-4 right-2 rounded-xl border border-line bg-white/90 px-4 py-3 text-xs leading-5 text-muted shadow-card"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-green-100 text-forest"><Check size={13} /></span>Follow the evidence<br /><strong className="ml-8 text-ink">not the noise</strong></div>
          </div>
        </section>

        <section className="border-t border-ink/10 py-9" aria-labelledby="investigate-title">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="eyebrow mb-1">YOUR INVESTIGATION</p><h2 id="investigate-title" className="font-display text-2xl font-bold tracking-tight">What would you like to verify?</h2></div><span className="text-[10px] font-bold tracking-widest text-muted">01 / SUBMIT A CLAIM</span></div>
          <div className="grid gap-4 lg:grid-cols-[1.7fr_.8fr]">
            <Card className="p-5 sm:p-6">
              <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest text-muted"><FileSearch size={17} className="text-forest" />START WITH A CLAIM<span className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium tracking-normal text-muted"><LockKeyhole size={12} /> Private by design</span></div>
              <div className="submission-tabs" role="group" aria-label="Choose submission type">
                <button type="button" aria-pressed={submissionMode === "text"} className={submissionMode === "text" ? "submission-tab is-active" : "submission-tab"} onClick={() => { setSubmissionMode("text"); setImageMessage(""); }}><Type size={15} /> Text claim</button>
                <button type="button" aria-pressed={submissionMode === "url"} className={submissionMode === "url" ? "submission-tab is-active" : "submission-tab"} onClick={() => { setSubmissionMode("url"); setImageMessage(""); }}><Link2 size={15} /> Article URL</button>
                <button type="button" aria-pressed={submissionMode === "image"} className={submissionMode === "image" ? "submission-tab is-active" : "submission-tab"} onClick={() => { setSubmissionMode("image"); setImageMessage(""); }}><FileImage size={15} /> Image</button>
              </div>
              {health.data && !providersReady && <p role="status" className="mt-3 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">Live verification is unavailable until a search provider is configured. Add <code>GOOGLE_FACT_CHECK_API_KEY</code> or <code>WEB_SEARCH_API_KEY</code> to the backend <code>.env</code> file and restart the API. TruthLens will not substitute demo sources.</p>}
              <form onSubmit={submissionMode === "text" ? handleSubmit(onSubmit) : submissionMode === "url" ? submitArticleUrl : (event) => event.preventDefault()} noValidate>
              {submissionMode === "text" && <>
                <label htmlFor="claim" className="sr-only">Claim to verify</label>
                <textarea id="claim" maxLength={12000} rows={5} placeholder="Paste a factual claim, headline, social post, or article text to investigate..." className="mt-4 w-full resize-y rounded-xl border border-line bg-paper/65 p-4 text-sm leading-6 outline-none placeholder:text-muted/60 focus:border-forest/50 focus:ring-4 focus:ring-forest/10" {...register("claim")} />
                <div className="mt-1 flex justify-between text-[10px] text-muted"><FieldError>{errors.claim?.message}</FieldError><span>{claim.length} / 12,000</span></div>
              </>}
              {submissionMode === "url" && <div className="url-submission">
                <label className="mb-2 block text-xs font-semibold" htmlFor="article-url">Article URL</label>
                <input id="article-url" type="url" inputMode="url" autoComplete="url" maxLength={2048} placeholder="https://example.com/article" value={articleUrl} onChange={(event) => setArticleUrl(event.target.value)} />
                <p>Public article pages are retrieved with SSRF protections and read-only text extraction. Pages that are blocked, unavailable, too large, or not readable require you to paste the relevant text instead. No sign-in, paywall, or access control is bypassed.</p>
              </div>}
              {submissionMode === "image" && <>
                <div className="image-upload-heading"><strong>Inspect an image</strong><span>Local metadata and integrity checks run first; OCR and external checks are optional.</span></div>
                <div className="my-4 flex items-center gap-3 text-[9px] font-bold tracking-widest text-muted/80"><span className="h-px flex-1 bg-line" />IMAGE INSPECTION<span className="h-px flex-1 bg-line" /></div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line p-3">
                  <label className="flex cursor-pointer items-center gap-3 text-xs"><span className="grid size-9 place-items-center rounded-lg bg-paper text-forest"><FileSearch size={17} /></span><span><strong className="block">Choose image</strong><small className="text-[10px] text-muted">JPG, PNG, WebP · up to {maxImageSizeMb} MB · sign in required for image inspection</small></span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => { const file = event.target.files?.[0] ?? null; setImageMessage(""); setImageResult(null); setFaceDetection({ status: "idle", faces: [], message: "" }); setTranscriptionConsent(false); setExternalImageConsent(false); if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > maxImageBytes)) { setImage(null); setImagePreviewUrl(null); setImageMessage(`Choose a JPG, PNG, or WebP image up to ${maxImageSizeMb} MB.`); event.target.value = ""; return; } setImage(file); setImagePreviewUrl(file ? URL.createObjectURL(file) : null); }} /></label>
                  <Button type="button" variant="secondary" disabled={!authenticated || !image || imageMutation.isPending} onClick={() => image && imageMutation.mutate({ file: image, transcriptionConsented: transcriptionConsent, externalAnalysisConsented: externalImageConsent })}>{imageMutation.isPending ? "Inspecting…" : "Inspect image"} <ArrowUpRight size={14} /></Button>
                  {image && <span className="w-full truncate text-[10px] text-muted">{image.name}</span>}
                  {image && <div className="w-full">
                    <Button type="button" variant="secondary" disabled={!faceDetectionSupported || faceDetection.status === "checking"} onClick={detectSelectedImageFaces}>
                      {faceDetection.status === "checking" ? "Detecting locally…" : "Detect possible faces locally"} <Search size={14} />
                    </Button>
                    <p className="mt-2 text-[10px] leading-relaxed text-muted">Uses Chrome’s experimental face API when available, otherwise a local MediaPipe model loaded from this app. Face detection runs on the selected image in your browser only; no camera, image upload for this check, or identity recognition. This is not an authenticity check.</p>
                    {!faceDetectionSupported && <p className="mt-1 text-[10px] text-muted">This browser does not support the local WebAssembly fallback or experimental face API; other image checks remain available.</p>}
                    {faceDetection.message && <p className="mt-2 text-xs text-muted" role="status">{faceDetection.message}</p>}
                    {imagePreviewUrl && faceDetection.faces.length > 0 && <div className="face-detection-preview">
                      <div className="face-detection-image-wrap">
                        <img src={imagePreviewUrl} alt="Selected image with locally detected possible face regions highlighted" />
                        {faceDetection.faces.map((face, index) => <span
                          className="face-detection-box"
                          key={`${face.left}-${face.top}-${index}`}
                          style={{ left: `${face.left}%`, top: `${face.top}%`, width: `${face.width}%`, height: `${face.height}%` }}
                          aria-label={`Possible face region ${index + 1}`}
                        />)}
                      </div>
                    </div>}
                  </div>}
                  <label className="flex w-full items-start gap-2 text-[10px] leading-relaxed text-muted"><input className="mt-0.5 accent-forest" type="checkbox" checked={transcriptionConsent} onChange={(event) => setTranscriptionConsent(event.target.checked)} />Send image to the configured LLM for text transcription{health.data?.providers.ai ? "" : " (not configured)"}; that provider's retention policy applies. Review any OCR text before using it.</label>
                  <label className="flex w-full items-start gap-2 text-[10px] leading-relaxed text-muted"><input className="mt-0.5 accent-forest" type="checkbox" checked={externalImageConsent} onChange={(event) => setExternalImageConsent(event.target.checked)} />I separately consent to send this image to configured external services for reverse-image search and/or image-forensics analysis{health.data?.providers.imageReverseSearch || health.data?.providers.imageForensics ? "" : " (none configured)"}; those providers' retention policies apply.</label>
                  {!authenticated && <p className="w-full text-xs text-muted">Sign in is required for image extraction. <Link className="image-signin-link font-semibold text-forest underline" to="/auth">Sign in</Link>.</p>}
                </div>
                {(imageMessage || imageMutation.error) && <p role="status" className="mt-2 text-xs text-amber-800">{imageMessage || imageMutation.error?.message}</p>}
                {imageResult && <section className="image-results" aria-labelledby="image-results-title">
                  <h3 id="image-results-title">Image checks actually run</h3>
                  <p className="image-results-summary">{imageResult.inspection.format} · {imageResult.inspection.width ?? "?"} × {imageResult.inspection.height ?? "?"} px · {Math.ceil(imageResult.inspection.fileSizeBytes / 1024)} KB</p>
                  <ul className="image-check-list">{imageResult.inspection.checks.map((check) => <li key={check.name}><span className={`image-check-status image-check-${check.status}`}>{check.status.replace("-", " ")}</span><div><strong>{check.name}</strong><p>{check.details}</p></div></li>)}</ul>
                  <div className="image-metadata"><strong>Embedded metadata (editable, not proof of authenticity)</strong><p>Camera: {[imageResult.inspection.metadata.cameraMake, imageResult.inspection.metadata.cameraModel].filter(Boolean).join(" ") || "not found"} · Captured: {imageResult.inspection.metadata.capturedAt ?? "not found"} · Software: {imageResult.inspection.metadata.software ?? "not found"}</p></div>
                  <div className="image-provider-results">
                    <section><h4>Reverse-image search</h4><p>{imageResult.reverseSearch.message}</p>{imageResult.reverseSearch.results.length > 0 && <ul>{imageResult.reverseSearch.results.map((item) => <li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer nofollow">{item.title}</a>{item.matchType && <span> · {item.matchType}</span>}</li>)}</ul>}</section>
                    <section><h4>Synthetic-media / image-forensics</h4><p>{imageResult.forensics.message}</p>{imageResult.forensics.finding && <p><strong>Provider finding: {imageResult.forensics.finding.replace("-", " ")}</strong>{imageResult.forensics.details ? ` — ${imageResult.forensics.details}` : ""}</p>}</section>
                    <section><h4>Text transcription</h4><p>{imageResult.transcription.message}</p></section>
                  </div>
                  {imageResult.text && <button className="image-review-draft" type="button" onClick={() => setSubmissionMode("text")}>Review extracted text before searching <ArrowRight size={14} /></button>}
                  <p className="image-authenticity-notice">{imageResult.authenticityNotice} {imageResult.retention}</p>
                </section>}
              </>}
              {submissionMode !== "image" && <div className="my-4 flex items-center gap-3 text-[9px] font-bold tracking-widest text-muted/80"><span className="h-px flex-1 bg-line" />EVIDENCE SEARCH<span className="h-px flex-1 bg-line" /></div>}
              {submissionMode !== "image" && <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="mb-0 inline-flex items-center gap-2 text-[10px] text-muted"><ShieldCheck size={14} className="text-forest" />Claim sent to configured search providers.</p>
                  <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Searching sources…" : "Verify Claim"} {mutation.isPending ? <ArrowDown className="animate-bounce" size={15} /> : <ArrowRight size={15} />}</Button>
              </div>}
              </form>
              {imageMessage && submissionMode !== "image" && <p role="alert" className="form-error">{imageMessage}</p>}
              {mutation.error && <p role="alert" className="form-error">{mutation.error.message}</p>}
            </Card>
            <Card className="bg-gradient-to-br from-green-50 to-white p-6">
              <p className="eyebrow flex items-center gap-2"><Sparkles size={15} className="text-forest" />BUILT FOR CLARITY</p>
              <h3 className="mt-5 font-display text-2xl font-bold leading-tight">Context over<br />clickbait.</h3>
              <p className="mt-3 text-xs leading-6 text-muted">See returned fact-checks and search results with publisher details and direct links. AI summaries stay grounded in those records.</p>
              <div className="my-5 h-px bg-line" />
              <div className="space-y-4 text-xs"><p><strong className="mr-2 text-forest">01</strong><strong>Sources you can open</strong><span className="mt-1 block pl-7 text-muted">Every item links back to its publisher.</span></p><p><strong className="mr-2 text-forest">02</strong><strong>Uncertainty, not guesses</strong><span className="mt-1 block pl-7 text-muted">No match doesn't mean true or false.</span></p></div>
            </Card>
          </div>
          {mutation.isPending && <div className="report-loading" role="status" aria-label="Searching sources"><div className="progress-track"><div className="progress-bar" /></div><p className="text-sm text-muted">Searching configured providers and preparing your report…</p><div className="space-y-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-28 w-full" /></div></div>}
          {report && <div id="report"><ReportView report={report} /></div>}
        </section>

        <section id="features" className="landing-section">
          <div className="landing-section-heading"><div><p className="eyebrow">DESIGNED FOR PEOPLE WHO ASK WHY</p><h2>Signal, context, and sources.</h2></div><p>TruthLens helps you investigate a claim without pretending uncertainty can be reduced to a magic number.</p></div>
          <FeatureGrid />
        </section>

        <section id="how-it-works" className="grid gap-9 border-t border-ink/10 py-11 md:grid-cols-[.8fr_1.5fr] md:px-8">
          <div><p className="eyebrow">A BETTER WAY TO CHECK</p><h2 className="font-display text-3xl font-bold leading-tight">Evidence first.<br /><span className="text-forest">Always.</span></h2></div>
          <div className="grid gap-6 sm:grid-cols-3">{[
            ["01", "Submit the claim", "Use original wording. Specific claims work best."],
            ["02", "Find published sources", "Search real fact-checks and web results from configured providers."],
            ["03", "Read the source", "AI summaries are not a verdict. Check each publisher's evidence."],
          ].map(([number, title, copy]) => <article key={number}><span className="font-display text-xs font-bold text-forest">{number}</span><h3 className="mt-2 font-display text-sm font-bold">{title}</h3><p className="mt-2 text-xs leading-5 text-muted">{copy}</p></article>)}</div>
        </section>

        <section className="landing-section sample-section"><div className="landing-section-heading"><div><p className="eyebrow">TRANSPARENCY BY DESIGN</p><h2>See how a report is presented.</h2></div><p>The example below illustrates layout only. It is not based on a real claim or real sources.</p></div><DemoReport /></section>

        <section id="privacy" className="privacy-section">
          <div className="privacy-callout"><ShieldCheck className="mt-0.5 shrink-0 text-forest" size={20} /><div><strong>Privacy and responsible AI</strong><p>Anonymous searches are processed without storage. Signed-in reports are private to your account. Optional AI only sees retrieved records, and an AI assessment is not a verdict. Image text extraction is opt-in; the page itself is never presented as verified solely from its URL.</p><div className="responsible-pills"><span>Provider sources linked</span><span>No invented citations</span><span>Uncertainty stays visible</span></div></div></div>
          <div className="faq-section"><div><p className="eyebrow">GOOD QUESTIONS</p><h2>Frequently asked questions</h2></div><FaqSection /></div>
        </section>
      </main>
      <footer className="landing-footer"><div className="footer-main"><div><Brand /><p>See Beyond the Claim. Discover the Truth.</p></div><div className="footer-links"><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#privacy">Privacy &amp; FAQ</a><Link to="/auth">Sign in</Link><Link to="/auth?mode=register">Create account</Link></div><Link className="footer-cta" to={authenticated ? "/dashboard" : "/auth?mode=register"}>{authenticated ? "My reports" : "Create a free account"} <ArrowUpRight size={15} /></Link></div><div className="footer-bottom"><span>© TruthLens AI · Evidence over assertion.</span><span>Search results are not a definitive verdict.</span></div></footer>
    </PageLayout>
  );
}
