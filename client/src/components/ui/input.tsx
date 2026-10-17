import type { InputHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none transition placeholder:text-muted/60 focus:border-forest/50 focus:ring-4 focus:ring-forest/10", className)} {...props} />;
}

export function FieldError({ children }: { children?: React.ReactNode }) {
  return children ? <p className="mt-1 text-xs text-red-700">{children}</p> : null;
}
