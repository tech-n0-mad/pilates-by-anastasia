"use client";

import { useEffect } from "react";
import type { AdminFeedbackTone } from "@/lib/admin-feedback";

export function AdminToast({
  message,
  tone,
}: {
  message: string | null;
  tone: AdminFeedbackTone;
}) {
  useEffect(() => {
    if (!message) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("action")) return;
    url.searchParams.delete("action");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next);
  }, [message]);

  if (!message) return null;
  return (
    <p className={`adminToast ${tone}`} role="status" aria-live="polite">
      {message}
    </p>
  );
}
