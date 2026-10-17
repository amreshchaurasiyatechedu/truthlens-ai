import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "secondary" | "ghost";
};

export function Button({ className, variant = "default", ...props }: ButtonProps) {
  const variants = {
    default: "bg-forest text-white hover:bg-forest-dark shadow-sm",
    secondary: "border border-line bg-white text-ink hover:bg-paper",
    ghost: "text-muted hover:bg-green-50",
  };
  return <button className={cn("inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-55", variants[variant], className)} {...props} />;
}
