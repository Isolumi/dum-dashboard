import { createFileRoute } from "@tanstack/react-router";
import { requireServerEnv } from "#/lib/runtime-env";
import { handleAgent } from "./-agent.server";
export const Route = createFileRoute("/api/tools/agent")({
  server: {
    handlers: { POST: ({ request }) => handleAgent(request, requireServerEnv("DUMQ_TOOL_TOKEN")) },
  },
});
