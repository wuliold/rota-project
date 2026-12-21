import { createFileRoute } from "@tanstack/react-router";
import { emojiImageResponse, proxyStickerImage, resolveSticker } from "@/lib/stickers";

export const Route = createFileRoute("/api/sticker")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);

        // 1) 图片代理：/api/sticker?img=<base64url>&t=关键词
        const img = url.searchParams.get("img");
        if (img) return proxyStickerImage(img, url.searchParams.get("t") || "开心");

        // 2) emoji 表情图：/api/sticker?e=😄&t=开心
        const emoji = url.searchParams.get("e");
        if (emoji) return emojiImageResponse(emoji);

        // 3) 取一张表情包：/api/sticker?q=干饭&persona=deepseek（有角色专属包时优先本地包）
        if (url.searchParams.has("q")) {
          const sticker = await resolveSticker(
            url.searchParams.get("q") || "",
            url.searchParams.get("persona") || undefined,
          );
          return Response.json({ ok: true, sticker });
        }

        return Response.json({ ok: false, error: "缺少参数" }, { status: 400 });
      },
    },
  },
});
