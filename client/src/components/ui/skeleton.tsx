import { cn } from "../../utils/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton", className)} />;
}

export function ReportSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading reports" role="status">
      <span className="sr-only">Loading reports…</span>
      {[0, 1, 2].map((item) => (
        <div key={item} className="flex items-center gap-4 border-b border-line p-5">
          <Skeleton className="size-9 rounded-lg" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-3 w-2/5" /></div>
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
      ))}
    </div>
  );
}
