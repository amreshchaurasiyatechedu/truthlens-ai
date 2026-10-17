import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Suspense, lazy } from "react";
import { useAuthSession } from "./hooks/useAuthSession";
import { HomePage } from "./pages/HomePage";
import { AnimatePresence, motion } from "framer-motion";

const AuthPage = lazy(() => import("./pages/AuthPage").then((module) => ({ default: module.AuthPage })));
const DashboardPage = lazy(() => import("./pages/DashboardPage").then((module) => ({ default: module.DashboardPage })));

export default function App() {
  const auth = useAuthSession();
  const location = useLocation();
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-muted"><div className="w-52 space-y-3" role="status"><span className="sr-only">Loading TruthLens…</span><div className="skeleton h-5 w-32" /><div className="skeleton h-20 w-full" /></div></div>}>
      <AnimatePresence mode="wait">
      <motion.div key={location.pathname} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
      <Routes location={location}>
        <Route path="/" element={<HomePage authenticated={Boolean(auth.data?.authenticated)} />} />
        <Route path="/auth" element={auth.isPending ? <SessionLoading /> : auth.error ? <SessionError onRetry={() => void auth.refetch()} /> : auth.data?.authenticated ? <Navigate to="/dashboard" replace /> : <AuthPage />} />
        <Route path="/dashboard" element={auth.isPending ? <SessionLoading /> : auth.error ? <SessionError onRetry={() => void auth.refetch()} /> : auth.data?.authenticated ? <DashboardPage email={auth.data.email ?? ""} /> : <Navigate to="/auth" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </motion.div>
      </AnimatePresence>
    </Suspense>
  );
}

function SessionLoading() {
  return <div className="grid min-h-screen place-items-center text-sm text-muted" role="status">Checking your secure session…</div>;
}

function SessionError({ onRetry }: { onRetry: () => void }) {
  return <main className="grid min-h-screen place-items-center px-5"><div className="max-w-md text-center"><p role="alert" className="text-sm text-muted">We could not verify your session. Check your connection and try again.</p><button className="mt-4 rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white" type="button" onClick={onRetry}>Retry</button></div></main>;
}
