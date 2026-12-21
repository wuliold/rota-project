import { createFileRoute } from "@tanstack/react-router";
import { recognizeImage, type VisionInput } from "@/lib/vision";

export const Route = createFileRoute("/api/vision")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let data: Partial<VisionInput>;
        try {
          data = (await request.json()) as Partial<VisionInput>;
        } catch {
          return Response.json({ ok: false, error: "图片没传过来" }, { status: 400 });
        }
        const image = typeof data.image === "string" ? data.image : "";
        if (!image.startsWith("data:image/") || image.length > 4_000_000) {
          return Response.json({ ok: false, error: "图片太大或格式不对" }, { status: 400 });
        }
        const avg = Array.isArray(data.avg) && data.avg.length === 3
          ? data.avg.map((n) => Math.max(0, Math.min(255, Number(n) || 0))) as [number, number, number]
          : undefined;
        try {
          const result = await recognizeImage(
            {
              image,
              text: typeof data.text === "string" ? data.text.slice(0, 40) : "",
              avg,
              who: typeof data.who === "string" ? data.who.slice(0, 40) : "",
            },
            process.env.XAI_API_KEY ?? "",
          );
          return Response.json({ ok: true, ...result });
        } catch {
          return Response.json({ ok: false, error: "没看清，再发一次" }, { status: 500 });
        }
      },
    },
  },
});
