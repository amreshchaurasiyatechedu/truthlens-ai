import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";

export function useAuthSession() {
  return useQuery({
    queryKey: ["auth"],
    queryFn: () => api<{ authenticated: boolean; email?: string }>("/auth/me"),
  });
}
