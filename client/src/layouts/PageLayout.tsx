import type { PropsWithChildren } from "react";

export function PageLayout({ children }: PropsWithChildren) {
  return <div className="min-h-screen">{children}</div>;
}
