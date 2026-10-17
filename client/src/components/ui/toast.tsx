import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { useEffect, useState } from "react";

type ToastType = "success" | "error" | "info";
type ToastMessage = { id: number; message: string; type: ToastType };
type Listener = (message: ToastMessage) => void;
let nextId = 0;
const listeners = new Set<Listener>();

export function notify(message: string, type: ToastType = "info") {
  const toast = { id: ++nextId, message, type };
  for (const listener of listeners) listener(toast);
}

export function ToastViewport() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const listener: Listener = (toast) => {
      setToasts((items) => [...items, toast]);
      window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== toast.id)), 4500);
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  return (
    <div className="toast-viewport" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => {
        const Icon = toast.type === "success" ? CheckCircle2 : toast.type === "error" ? CircleAlert : Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.type}`} role={toast.type === "error" ? "alert" : "status"}>
            <Icon size={17} aria-hidden="true" />
            <span>{toast.message}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))}><X size={15} /></button>
          </div>
        );
      })}
    </div>
  );
}
