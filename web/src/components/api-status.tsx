"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";

type Status = "ok" | "waking" | "down";

const SLOW_AFTER_MS = 2500;
const GIVE_UP_AFTER_MS = 90_000;
const OFFER_WAKE_AFTER_MS = 12_000;
/** Render checks for robots while the free server sleeps. Background requests cannot answer that check, but a person opening this page can. */
const WAKE_URL = `${(process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "")}/health`;
const RETRY_MS = 3000;

/**
 * Free hosts put the API to sleep. When `/health` is slow or failing, say so instead of showing empty pages.
 * Renders nothing on mock data or once the API has answered.
 */
export function ApiStatus() {
  const [status, setStatus] = useState<Status>("ok");
  const [offerWake, setOfferWake] = useState(false);

  useEffect(() => {
    if (api.isMock) return;
    let cancelled = false;
    const started = Date.now();
    const slow = setTimeout(() => !cancelled && setStatus((s) => (s === "ok" ? "waking" : s)), SLOW_AFTER_MS);
    const offer = setTimeout(() => !cancelled && setOfferWake(true), OFFER_WAKE_AFTER_MS);
    let retry: ReturnType<typeof setTimeout> | undefined;

    const attempt = () => {
      api.health().then(
        () => {
          if (cancelled) return;
          clearTimeout(slow);
          clearTimeout(offer);
          // Pages that already failed while the server slept do not refetch on their own: start them again.
          if (Date.now() - started > SLOW_AFTER_MS) window.location.reload();
          else setStatus("ok");
        },
        () => {
          if (cancelled) return;
          setStatus(Date.now() - started > GIVE_UP_AFTER_MS ? "down" : "waking");
          retry = setTimeout(attempt, RETRY_MS);
        },
      );
    };
    attempt();
    return () => {
      cancelled = true;
      clearTimeout(slow);
      clearTimeout(offer);
      clearTimeout(retry);
    };
  }, []);

  if (status === "ok") return null;
  return (
    <div role="status" className="no-print flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-surface px-4 py-2 text-sm">
      <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-muted-foreground" />
      <p className="min-w-0 flex-1 basis-60">
        {status === "waking"
          ? "The server is waking up. On the free plan this can take up to a minute; the page will fill in by itself."
          : "The server is still asleep. Wake it with the button, then come back here: this page fills in by itself."}
      </p>
      {offerWake && (
        <a href={WAKE_URL} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Wake the server
          <ExternalLink aria-hidden data-icon="inline-end" />
        </a>
      )}
    </div>
  );
}
