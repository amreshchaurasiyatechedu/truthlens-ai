import { BookOpenCheck, Fingerprint, SearchCheck, ShieldCheck } from "lucide-react";

const features = [
  {
    icon: SearchCheck,
    title: "Evidence you can inspect",
    description: "See real returned fact-checks and search results with direct links to the publisher.",
  },
  {
    icon: BookOpenCheck,
    title: "Context, not just a score",
    description: "Read original ratings, excerpts, and dates instead of trusting a black-box verdict.",
  },
  {
    icon: ShieldCheck,
    title: "Honest uncertainty",
    description: "Conflicting or missing evidence stays uncertain. No result is never presented as proof.",
  },
  {
    icon: Fingerprint,
    title: "Privacy by design",
    description: "Anonymous searches aren't stored. Account reports stay private, and images are opt-in.",
  },
];

export function FeatureGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {features.map(({ icon: Icon, title, description }, index) => (
        <article className="feature-card" key={title}>
          <span className="feature-icon"><Icon size={19} aria-hidden="true" /></span>
          <span className="feature-index">0{index + 1}</span>
          <h3>{title}</h3>
          <p>{description}</p>
        </article>
      ))}
    </div>
  );
}
