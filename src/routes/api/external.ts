import { createFileRoute } from "@tanstack/react-router";
import { callExternalApi, type ProxyRequest } from "@/lib/api-proxy";

export const Route = createFileRoute("/api/external")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let data: Partial<ProxyRequest>;
        try {
          data = (await request.json()) as Partial<ProxyRequest>;
        } catch {
          return Response.json({ ok: false, error: "请求没传过来" }, { status: 400 });
        }
        if (typeof data.url !== "string" || !data.url.trim()) {
          return Response.json({ ok: false, error: "没有接口地址" }, { status: 400 });
        }
        try {
          const result = await callExternalApi({
            url: data.url,
            method: typeof data.method === "string" ? data.method : "GET",
            headers: data.headers && typeof data.headers === "object" ? data.headers : undefined,
            body: typeof data.body === "string" ? data.body : undefined,
            resultPath: typeof data.resultPath === "string" ? data.resultPath : undefined,
          });
          return Response.json(result, { status: result.ok ? 200 : 400 });
        } catch {
          return Response.json({ ok: false, error: "接口调用失败" }, { status: 500 });
        }
      },
    },
  },
});
