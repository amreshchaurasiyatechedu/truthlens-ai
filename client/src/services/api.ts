export type { Health, Report, Source } from "../types/api";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const apiBase = import.meta.env.VITE_API_URL ?? "";
  const response = await fetch(`${apiBase}/api${path}`, {
    ...init,
    credentials: "include",
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json();
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "error" in data
      ? String(data.error)
      : "The request could not be completed.";
    throw new Error(message);
  }
  return data as T;
}
