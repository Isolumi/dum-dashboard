import { answerAgent, handoffId } from "#/lib/agent-handoff";
import { Check, Copy, ExternalLink, KeyRound, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "#/components/ui/dialog";
import type { ReconnectStatus } from "#/routes/api/homelab/codex";

const storageKey = "uwumi:codex:session";
const messages = {
  busy: "A sign-in is already open. Return to the original tab or wait for the code to expire.",
  wrong_account: "Use the same ChatGPT account you previously connected to Uwumi.",
  expired: "This code expired. Request a new one to continue.",
  failed: "Couldn't finish signing in. Wait a moment and try again.",
  offline: "Can't reach Uwumi. Check your connection and try again.",
};

type Status = ReconnectStatus | { state: "offline" };

function sessionKey() {
  // Only the random session handle survives a reload. Never persist the device code.
  try {
    const previous = sessionStorage.getItem(storageKey);
    if (previous) return previous;
  } catch {
    /* Storage can be disabled. */
  }
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  try {
    sessionStorage.setItem(storageKey, key);
  } catch {
    /* In-memory only. */
  }
  return key;
}

export function ReconnectCodex() {
  const [session, setSession] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ state: "starting" });
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const [attempt, setAttempt] = useState(0);
  const [handoff, setHandoff] = useState<string>();
  useEffect(() => {
    const sync = () => {
      if (handoffId()) document.getElementById("reconnect-codex")?.focus();
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function start() {
    setHandoff(handoffId());
    setStatus({ state: "starting" });
    setCopy("idle");
    setSession(sessionKey());
    setAttempt((n) => n + 1);
  }

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    async function poll(key: string, action: "start" | "status") {
      try {
        const response = await fetch("/api/homelab/codex", {
          method: "POST",
          cache: "no-store",
          signal,
          headers: { "X-Reconnect-Session": key, "X-Reconnect-Action": action },
        });
        if (!response.ok) throw new Error();
        const result: ReconnectStatus = await response.json();
        if (signal.aborted) return;
        failures = 0;
        setStatus(result);
        if (result.state === "starting" || result.state === "waiting") {
          timer = setTimeout(() => poll(key, "status"), result.state === "starting" ? 700 : 2500);
        } else {
          try {
            if (handoff)
              void answerAgent({
                data: { id: handoff, type: "codex", status: result.state },
              }).catch(() => {});
            sessionStorage.removeItem(storageKey);
          } catch {
            /* Storage disabled. */
          }
        }
      } catch {
        if (signal.aborted) return;
        if (++failures < 3) timer = setTimeout(() => poll(key, action), 2000);
        else setStatus({ state: "offline" });
      }
    }
    void poll(session, "start");
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [session, attempt, handoff]);

  function close() {
    if (handoff && ["starting", "waiting", "offline"].includes(status.state))
      void answerAgent({ data: { id: handoff, type: "codex", status: "declined" } }).catch(
        () => {},
      );
    setSession(null);
    setHandoff(undefined);
  }

  return (
    <Dialog open={session !== null} onOpenChange={(open) => (open ? start() : close())}>
      <DialogTrigger
        render={
          <Button id="reconnect-codex" variant="outline" className="h-10 w-fit gap-2 px-3 sm:h-9" />
        }
      >
        <KeyRound aria-hidden />
        Reconnect Codex
      </DialogTrigger>
      <DialogContent className="p-5" closeButtonSize="touch">
        <DialogTitle className="pr-9 text-base">Reconnect Codex</DialogTitle>
        {status.state === "starting" ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
            Getting a code for Uwumi…
          </p>
        ) : status.state === "waiting" ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Copy this code, then sign in to OpenAI with Uwumi’s ChatGPT account and paste it
              there.
            </p>
            <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/60 p-3">
              <code className="select-all font-mono text-lg tracking-wider">{status.code}</code>
              <Button
                variant="secondary"
                className="h-10"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(status.code);
                    setCopy("copied");
                  } catch {
                    setCopy("manual");
                  }
                }}
              >
                {copy === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copy === "copied" ? "Copied" : "Copy code"}
              </Button>
            </div>
            {copy === "manual" && (
              <p role="alert" className="mb-3 text-sm">
                Select the code above to copy it manually.
              </p>
            )}
            <a
              href="https://auth.openai.com/codex/device"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Open OpenAI <ExternalLink aria-hidden className="size-4" />
            </a>
            <p className="mt-3 text-center text-xs text-muted-foreground" role="status">
              Waiting for approval…
            </p>
          </>
        ) : status.state === "connected" ? (
          <div>
            <p role="status" className="my-4 flex items-center gap-2 text-sm">
              <Check className="size-4 text-primary" aria-hidden />
              Uwumi is connected to Codex.
            </p>
            <Button className="h-10 w-full" onClick={() => setSession(null)}>
              Done
            </Button>
          </div>
        ) : (
          <div>
            <p className="my-4 text-sm" role="alert">
              {messages[status.state]}
            </p>
            <Button className="h-10 w-full" onClick={start}>
              Try again
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
