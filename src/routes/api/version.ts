import { createFileRoute } from "@tanstack/react-router";
import { RELEASE } from "@/lib/release";

export const Route = createFileRoute("/api/version")({
  server: {
    handlers: {
      GET: async () =>
        Response.json(RELEASE, {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            Pragma: "no-cache",
          },
        }),
    },
  },
});
