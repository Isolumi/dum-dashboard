import { createFileRoute } from "@tanstack/react-router";

import { useEffect, useRef, useState } from "react";
import { answerAgent, handoffId } from "#/lib/agent-handoff";
import { Button } from "#/components/ui/button";
import type { CameraStreamElement } from "./-camera-player-element";
import { CameraPlayer } from "./-CameraPlayer";

export const Route = createFileRoute("/_layout/cameras/")({
  component: CamerasPage,
});

function CamerasPage() {
  const root = useRef<HTMLElement>(null);
  const [request, setRequest] = useState<string>();
  const [message, setMessage] = useState("");
  useEffect(() => {
    const sync = () => {
      setRequest(handoffId());
      setMessage("");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  async function answer(share: boolean) {
    if (!request) return;
    try {
      let jpeg = "";
      if (share) {
        const player = root.current?.querySelector("[data-camera-host]")
          ?.firstElementChild as CameraStreamElement | null;
        const video = player?.video;
        if (!video || !video.videoWidth || video.paused || video.readyState < 2) {
          setMessage("Wait for live video before sharing.");
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(960, video.videoWidth);
        canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
        jpeg = canvas.toDataURL("image/jpeg", 0.76).split(",")[1];
      }
      const ok = await answerAgent({
        data: share
          ? { id: request, type: "camera", status: "shared", jpeg }
          : { id: request, type: "camera", status: "declined" },
      });
      setMessage(!ok ? "This request expired." : share ? "One frame shared." : "Sharing declined.");
      setRequest(undefined);
    } catch {
      setMessage("Could not confirm the request. Check with your agent.");
    }
  }
  return (
    <main ref={root} className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <h1 className="text-xl font-semibold">Cameras</h1>
      {request && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <p className="mr-auto text-sm">
            Send one current frame to your agent and its model? Only approve a request you made.
          </p>
          <Button variant="outline" onClick={() => void answer(false)}>
            Decline
          </Button>
          <Button onClick={() => void answer(true)}>Share one frame</Button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <CameraPlayer stream="camera-high" label="Camera" className="w-full" />
    </main>
  );
}
