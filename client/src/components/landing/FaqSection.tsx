const questions = [
  {
    question: "Does TruthLens decide whether a claim is true?",
    answer: "No. TruthLens helps you discover published fact-checks and source material. Optional AI can compare returned evidence, but its assessment is informational and may be incomplete or wrong.",
  },
  {
    question: "What does it mean when no results are found?",
    answer: "Only that the configured providers returned no matching sources for that wording. It is not proof that the claim is true or false. Try a shorter phrase or another wording.",
  },
  {
    question: "Can I submit an article URL?",
    answer: "Yes. TruthLens safely retrieves readable public HTTP/HTTPS article pages, extracts available metadata and article text, and searches evidence about its claims. Private/internal addresses, non-standard ports, unsafe redirects, and inaccessible pages are blocked; paste the relevant text when retrieval is unavailable. TruthLens does not bypass logins, paywalls, or access controls.",
  },
  {
    question: "Are my searches saved?",
    answer: "Anonymous searches aren't stored by TruthLens. If you are signed in, reports are saved to your private account so you can revisit and export them.",
  },
  {
    question: "What happens to an image I submit?",
    answer: "Image inspection requires sign-in. Local file integrity, dimensions, and available metadata checks run first. OCR is sent to the configured LLM only if you separately consent, and reverse-image search or image-forensics services receive the image only with separate external-analysis consent. Images are processed in memory and not stored by TruthLens; a third-party provider's own retention policy applies if you consent to send it. Provider checks may be unavailable or wrong. Metadata does not establish authenticity, and no detector can reliably identify every AI-generated or manipulated image. Review OCR text before use.",
  },
];

export function FaqSection() {
  return (
    <div className="faq-list">
      {questions.map(({ question, answer }) => (
        <details className="faq-item" key={question}>
          <summary>{question}<span aria-hidden="true">+</span></summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}
