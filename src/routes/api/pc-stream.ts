import { createFileRoute } from "@tanstack/react-router";
import { pcStream } from "#/pc/stream.server";
import { getOwnerUser } from "#/lib/server-auth";

export const Route = createFileRoute("/api/pc-stream")({
  server: {
    handlers: {
      GET: ({ request }) => {
        getOwnerUser();
        return pcStream(request);
      },
    },
  },
});
