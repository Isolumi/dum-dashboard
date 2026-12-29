import { useEffect, useRef, useState } from "react";

import {
  CAMERA_PLAYBACK_EVENT,
  createCameraStreamElement,
  type CameraPlaybackState,
  type CameraStreamElement,
  type CameraStreamName,
} from "./-camera-player-element";

export type CameraPlayerProps = {
  stream: CameraStreamName;
  label: string;
  className?: string;
  elementFactory?: (stream: CameraStreamName) => Promise<CameraStreamElement>;
};

const stateText: Record<CameraPlaybackState, string> = {
  idle: "Camera idle",
  live: "Live",
  loading: "Loading camera",
  offline: "Camera offline",
};

export function CameraPlayer({
  stream,
  label,
  className,
  elementFactory = createCameraStreamElement,
}: CameraPlayerProps) {
  const [attempt, setAttempt] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const [playbackState, setPlaybackState] = useState<CameraPlaybackState>("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let player: CameraStreamElement | null = null;
    const handlePlaybackState = (event: Event) => {
      const state = (event as CustomEvent<CameraPlaybackState>).detail;
      if (state === "idle" || state === "loading" || state === "live" || state === "offline") {
        setPlaybackState(state);
      }
    };

    setPlaybackState("loading");
    void elementFactory(stream)
      .then((element) => {
        if (disposed) return;
        player = element;
        player.addEventListener(CAMERA_PLAYBACK_EVENT, handlePlaybackState);
        host.append(player);
      })
      .catch(() => {
        if (disposed) return;
        setPlaybackState("offline");
      });

    return () => {
      disposed = true;
      if (player) {
        player.removeEventListener(CAMERA_PLAYBACK_EVENT, handlePlaybackState);
        player.remove();
      }
    };
  }, [elementFactory, stream, attempt]);

  return (
    <section aria-label={label} className={className}>
      <div
        data-testid="camera-player-frame"
        className="relative aspect-video overflow-hidden rounded-lg border border-border bg-muted"
      >
        <div
          ref={hostRef}
          data-camera-host=""
          data-testid="camera-player-host"
          className="absolute inset-0"
        />
        <div
          className={
            playbackState === "live"
              ? "pointer-events-none absolute right-3 top-3 rounded-md bg-background/80 px-2 py-1 text-xs"
              : "pointer-events-none absolute inset-0 flex flex-col gap-3 items-center justify-center text-sm"
          }
        >
          <span
            aria-live="polite"
            className={playbackState === "live" ? "text-foreground" : "text-muted-foreground"}
          >
            {stateText[playbackState]}
          </span>
          {playbackState === "offline" && stream === "camera-high" && (
            <button
              type="button"
              className="pointer-events-auto rounded-md border bg-card px-4 py-2 text-sm hover:bg-accent"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Reconnect
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
