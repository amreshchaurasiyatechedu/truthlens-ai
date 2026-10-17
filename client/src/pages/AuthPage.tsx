import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { Brand } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeProvider";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { FieldError, Input } from "../components/ui/input";
import { notify } from "../components/ui/toast";
import { api } from "../services/api";
import { authSchema, type AuthInput } from "../utils/schemas";

export function AuthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [registerMode, setRegisterMode] = useState(searchParams.get("mode") === "register");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<AuthInput>({ resolver: zodResolver(authSchema) });
  function submitAuth(values: AuthInput) {
    if (registerMode && !values.name?.trim()) {
      setError("name", { type: "required", message: "Enter your name." });
      return;
    }
    mutation.mutate(values);
  }
  const mutation = useMutation({
    mutationFn: (values: AuthInput) => api<{ authenticated: boolean }>("/auth/" + (registerMode ? "register" : "login"), { method: "POST", body: JSON.stringify(values) }),
    onSuccess: async () => {
      notify(registerMode ? "Your account is ready." : "You are signed in.", "success");
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      navigate("/dashboard");
    },
    onError: (error) => notify(error.message, "error"),
  });
  return (
    <main className="mx-auto grid min-h-screen max-w-5xl items-center gap-12 px-5 py-10 md:grid-cols-2">
      <section className="hidden md:block"><Brand showTheme /><p className="eyebrow mt-12">YOUR PRIVATE INVESTIGATION SPACE</p><h1 className="font-display text-5xl font-bold tracking-tight">Keep the<br /><span className="text-forest">evidence close.</span></h1><p className="mt-5 max-w-sm text-sm leading-7 text-muted">Save reports to revisit later, and keep your investigations connected to their original sources.</p></section>
      <Card className="mx-auto w-full max-w-md p-7 sm:p-9">
        <Link to="/" className="mb-8 inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-forest"><ArrowLeft size={14} /> Back to TruthLens</Link>
        <div className="mb-6 flex items-center justify-between md:hidden"><Brand /><ThemeToggle /></div>
        <div className="mb-6 grid size-11 place-items-center rounded-xl bg-green-50 text-forest"><LockKeyhole size={19} /></div>
        <h2 className="font-display text-2xl font-bold">{registerMode ? "Create your account" : "Welcome back"}</h2>
        <p className="mt-2 text-sm text-muted">{registerMode ? "Save and revisit your evidence reports." : "Sign in to open your saved reports."}</p>
        <form className="mt-7 space-y-4" onSubmit={handleSubmit(submitAuth)} noValidate>
          {registerMode && <div><label className="mb-1.5 block text-xs font-semibold" htmlFor="name">Name</label><Input id="name" type="text" autoComplete="name" maxLength={100} {...register("name")} /><FieldError>{errors.name?.message}</FieldError></div>}
          <div><label className="mb-1.5 block text-xs font-semibold" htmlFor="email">Email</label><Input id="email" type="email" autoComplete="email" {...register("email")} /><FieldError>{errors.email?.message}</FieldError></div>
          <div><label className="mb-1.5 block text-xs font-semibold" htmlFor="password">Password</label><Input id="password" type="password" autoComplete={registerMode ? "new-password" : "current-password"} {...register("password")} /><FieldError>{errors.password?.message}</FieldError><p className="mt-1 text-[10px] text-muted">At least 10 characters.</p></div>
          {mutation.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{mutation.error.message}</p>}
          <Button className="w-full" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Please wait…" : registerMode ? "Create account" : "Sign in"}</Button>
        </form>
        <p className="mt-5 text-center text-xs text-muted">{registerMode ? "Already have an account?" : "New to TruthLens?"}{" "}<button type="button" onClick={() => { const nextMode = !registerMode; setRegisterMode(nextMode); setSearchParams(nextMode ? { mode: "register" } : {}); mutation.reset(); }} className="font-bold text-forest hover:underline">{registerMode ? "Sign in" : "Create account"}</button></p>
        <p className="mt-6 border-t border-line pt-4 text-[10px] leading-relaxed text-muted">Reports are private to your account. Use a unique password. Account authentication uses HTTP-only, same-site cookies.</p>
      </Card>
    </main>
  );
}
