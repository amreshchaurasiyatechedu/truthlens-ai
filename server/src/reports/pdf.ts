import PDFDocument from "pdfkit";
import type { Response } from "express";

type PdfReport = {
  query: string;
  article?: {
    url: string;
    title: string;
    publisher?: string | null;
    publishedAt?: string | null;
    retrievedAt: string;
  } | null;
  checkedAt?: string;
  assessment: string;
  evidenceStrength?: {
    level: "low" | "moderate" | "strong";
    explanation: string;
  } | null;
  explanation?: string | null;
  claimAssessments?: Array<{
    claim: string;
    assessment: string;
    explanation: string;
    evidenceStrength?: {
      level: "low" | "moderate" | "strong";
      explanation: string;
    } | null;
    sourceAssessments?: Array<{
      url: string;
      position: string;
      relevance: string;
      whyItMatters: string;
    }>;
  }>;
  sourceCoverage?: {
    distinctPublisherCount: number;
    datedSourceCount: number;
    newestPublishedAt?: string | null;
  } | null;
  sources: Array<{
    title: string;
    publisher?: string | null;
    provider: string;
    rating?: string | null;
    url: string;
    excerpt?: string | null;
    publishedAt?: string | null;
  }>;
};

export function writePdfReport(report: PdfReport, response: Response): void {
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", 'attachment; filename="truthlens-report.pdf"');
  const pdf = new PDFDocument({ margin: 54, info: { Title: "TruthLens Evidence Report", Author: "TruthLens AI" } });
  pdf.pipe(response);
  pdf.fontSize(22).fillColor("#176b4d").text("TruthLens AI");
  pdf.moveDown(0.4).fontSize(10).fillColor("#68776d").text("Evidence report · publisher assessments are not an independent verdict");
  pdf.moveDown().fontSize(15).fillColor("#142822").text("Claim");
  if (report.article) {
    pdf.fontSize(11).text(report.article.title);
    pdf.fontSize(9).fillColor("#176b4d").text(report.article.url, { link: report.article.url, underline: true });
    if (report.article.publisher) pdf.fontSize(9).fillColor("#65736d").text(`Publisher/site reported by page: ${report.article.publisher}`);
    pdf.fontSize(9).fillColor("#65736d").text(`Article retrieved: ${new Date(report.article.retrievedAt).toLocaleString()} · Publication date: ${report.article.publishedAt ?? "not provided"}`);
  } else {
    pdf.fontSize(11).text(report.query);
  }
  if (report.checkedAt) pdf.moveDown(0.4).fontSize(9).fillColor("#65736d").text(`Evidence retrieved: ${new Date(report.checkedAt).toLocaleString()}`);
  pdf.moveDown().fontSize(12).text(`Assessment: ${report.assessment}`);
  if (report.evidenceStrength) {
    pdf.moveDown(0.35).fontSize(10).text(`Qualitative evidence strength (separate from verdict): ${report.evidenceStrength.level}`);
    pdf.fontSize(9).fillColor("#65736d").text(report.evidenceStrength.explanation);
  }
  if (report.explanation) pdf.moveDown(0.5).fontSize(11).text(report.explanation);
  if (report.claimAssessments?.length) {
    pdf.moveDown().fontSize(15).text("Claim-by-claim findings");
    for (const result of report.claimAssessments) {
      pdf.moveDown(0.5).fontSize(11).fillColor("#142822").text(result.claim);
      pdf.fontSize(10).fillColor("#65736d").text(`Assessment: ${result.assessment}`);
      if (result.evidenceStrength) {
        pdf.fontSize(9).text(`Qualitative evidence strength: ${result.evidenceStrength.level}. ${result.evidenceStrength.explanation}`);
      }
      pdf.fontSize(10).text(result.explanation);
      for (const relation of result.sourceAssessments ?? []) {
        pdf.fontSize(9).fillColor("#65736d").text(`AI-assessed ${relation.position} / ${relation.relevance}: ${relation.whyItMatters}`);
        pdf.fillColor("#176b4d").text(relation.url, { link: relation.url, underline: true });
      }
    }
  }
  if (report.sourceCoverage) {
    pdf.moveDown(0.5).fontSize(9).fillColor("#65736d").text(
      `Coverage context: ${report.sourceCoverage.distinctPublisherCount} distinct publishers; ${report.sourceCoverage.datedSourceCount} dated source records${report.sourceCoverage.newestPublishedAt ? `; newest dated source ${report.sourceCoverage.newestPublishedAt}` : ""}. These are not confidence scores.`,
    );
  }
  pdf.moveDown().fontSize(15).text("Sources");
  for (const source of report.sources) {
    pdf.moveDown(0.5).fontSize(11).fillColor("#142822").text(source.title);
    pdf.fontSize(9).fillColor("#65736d").text(`${source.publisher ?? source.provider}${source.rating ? ` · ${source.rating}` : ""}`);
    if (source.publishedAt) pdf.fontSize(9).text(`Publication/review date reported by provider: ${source.publishedAt}`);
    pdf.fontSize(8).fillColor("#65736d").text("Provider-returned text (not an independently checked quotation):");
    if (source.excerpt) pdf.fontSize(9).fillColor("#142822").text(source.excerpt);
    else pdf.fontSize(9).fillColor("#65736d").text("No excerpt returned; linked page not fetched by TruthLens.");
    pdf.fillColor("#176b4d").text(source.url, { link: source.url, underline: true });
  }
  pdf.moveDown().fontSize(8).fillColor("#65736d").text("AI-generated relationship explanations are preliminary interpretations of provider-returned metadata, not independent verification or proof that a source establishes a claim.");
  pdf.fontSize(8).text("Evidence strength is a qualitative rubric, not a probability or accuracy score. Distinct publisher/domain identities are only a limited corroboration proxy and do not establish independent ownership or reliability.");
  pdf.end();
}
