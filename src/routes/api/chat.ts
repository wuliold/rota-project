import { createFileRoute } from "@tanstack/react-router";
import { replyToGroup, type ReplyInput } from "@/lib/group-reply";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let data: ReplyInput;
        try {
          data = (await request.json()) as ReplyInput;
        } catch {
          return Response.json({ ok: false, error: "先写一句再发。" });
        }
        return Response.json(await replyToGroup(data));
      },
    },
  },
});
