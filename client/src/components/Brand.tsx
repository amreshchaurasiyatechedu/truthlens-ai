import { Link } from "react-router-dom";
import { ScanSearch } from "lucide-react";
import { ThemeToggle } from "./ThemeProvider";

export function Brand({ footer = false, showTheme = false }: { footer?: boolean; showTheme?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Link to="/" className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-ink" aria-label="TruthLens AI home">
        <span className="grid size-9 place-items-center rounded-xl bg-forest text-white shadow-sm"><ScanSearch size={21} strokeWidth={2.2} /></span>
        <span>truthlens<span className="ml-0.5 text-forest">AI</span>{footer && <span className="sr-only"> home</span>}</span>
      </Link>
      {showTheme && <ThemeToggle />}
    </div>
  );
}
