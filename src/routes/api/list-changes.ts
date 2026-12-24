import { createFileRoute } from "@tanstack/react-router";
import { listStream } from "#/lib/listChanges.server";
import { getOwnerUser } from "#/lib/server-auth";

export const Route = createFileRoute("/api/list-changes")({
  server: {
    handlers: {
      GET: ({ request }) => {
        getOwnerUser();
        return listStream(request);
      },
    },
  },
});
