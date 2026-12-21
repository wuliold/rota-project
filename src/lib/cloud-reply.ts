/**
 * 群聊「思考层」：浏览器端用 WorkBuddy 云服务 SDK 调托管大模型（流式），
 * 先想清楚用户在问什么，再按群友人设给出 JSON 回复。
 * 这里只做「云端优先」：限流/不可用时把原因交回调用方，由服务端兜底，不在这里硬撑。
 */
import { getCloud } from "@/lib/cloud";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import {
  asInput,
  nameMapFor,
  parseLines,
  promptFor,
  type CloudFallbackReason,
  type RawReplyLine,
  type ReplyInput,
  type ReplyLine,
} from "@/lib/group-prompt";

/** 优先挑有推理能力的模型；都不可用时退回列表里第一个可选的 */
const PREFERRED_MODELS = ["auto", "balanced-model", "deepseek-v4.1-flash", "fast-model", "hy4std"];
const TIMEOUT_MS = 28_000;

export type CloudFailureReason = CloudFallbackReason | "bad_input";

export type CloudReplyOutcome =
  | { status: "ok"; lines: ReplyLine[] }
  | { status: "failed"; reason: CloudFailureReason };

function apiUrl(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return `${prefix ?? ""}${path}`;
}

function classifyError(error: unknown): CloudFallbackReason {
  const record = (error ?? {}) as {
    status?: number;
    code?: string;
    error?: { code?: string; type?: string };
  };
  const code = record.error?.code ?? record.code ?? "";
  if (code === "quota_rate_limited" || record.status === 429) return "rate_limited";
  if (code.startsWith("quota_")) return "quota";
  if (code === "login_required") return "login_required";
  if (code === "capability_disabled") return "disabled";
  return "network";
}

/** 取当前可用的模型 id（只从 models.list() 里挑，不硬编码列表外的 id）；模型目录缓存 5 分钟 */
let modelCache: { id: string | null; at: number } | null = null;

async function pickModel(): Promise<string | null> {
  if (modelCache && Date.now() - modelCache.at < 5 * 60 * 1000) return modelCache.id;
  try {
    const models = await getCloud().llm.models.list();
    const usable = models.filter((item) => item.enabled !== false && item.disabled !== true);
    let picked: string | null = null;
    if (usable.length) {
      for (const id of PREFERRED_MODELS) {
        if (usable.some((item) => item.id === id)) {
          picked = id;
          break;
        }
      }
      if (!picked) picked = usable[0]?.id ?? null;
    }
    modelCache = { id: picked, at: Date.now() };
    return picked;
  } catch {
    return null;
  }
}

/** 被限流后先冷却一阵，别每轮自由聊都去撞 429（冷却期内直接走服务端兜底） */
const COOLDOWN_MS: Partial<Record<CloudFallbackReason, number>> = {
  rate_limited: 45_000,
  quota: 10 * 60_000,
  disabled: 10 * 60_000,
  login_required: 10 * 60_000,
};
let cooldownUntil = 0;
let cooldownReason: CloudFallbackReason | null = null;

function inCooldown(): CloudFallbackReason | null {
  if (cooldownReason && Date.now() < cooldownUntil) return cooldownReason;
  return null;
}

function rememberFailure(reason: CloudFallbackReason) {
  const ms = COOLDOWN_MS[reason];
  if (!ms) return;
  cooldownReason = reason;
  cooldownUntil = Date.now() + ms;
}

/** 表情包：走现有 /api/sticker 接口（角色专属包 + 兜底），取不到就只留文字 */
async function attachClientStickers(lines: RawReplyLine[]): Promise<ReplyLine[]> {
  const out: ReplyLine[] = [];
  for (const line of lines) {
    if (!line.sticker) {
      if (line.text) out.push({ who: line.who, text: line.text });
      continue;
    }
    const query = line.sticker.query;
    let sticker: ReplyLine["sticker"];
    try {
      const response = await fetch(
        apiUrl(`/api/sticker?q=${encodeURIComponent(query)}&persona=${encodeURIComponent(line.who)}`),
      );
      if (response.ok) {
        const data = (await response.json()) as {
          sticker?: { image?: string; alt?: string; query?: string };
        };
        const found = data.sticker;
        if (found?.image) {
          sticker = { image: found.image, alt: found.alt ?? query, query: found.query ?? query };
        }
      }
    } catch {
      sticker = undefined;
    }
    if (sticker) {
      out.push({ who: line.who, text: line.text.slice(0, 24), sticker });
    } else if (line.text) {
      out.push({ who: line.who, text: line.text });
    }
  }
  return out;
}

export async function cloudReplyToGroup(data: ReplyInput): Promise<CloudReplyOutcome> {
  if (typeof window === "undefined") return { status: "failed", reason: "bad_input" };
  const input = asInput(data);
  if (!input.text && !input.auto && !input.free) return { status: "failed", reason: "bad_input" };
  if (!input.memberIds.length) return { status: "failed", reason: "bad_input" };

  const cooled = inCooldown();
  if (cooled) return { status: "failed", reason: cooled };

  const model = await pickModel();
  if (!model) return { status: "failed", reason: "no_model" };

  const { system, user } = promptFor(input);
  const names = nameMapFor(input.apps);
  const allowed = new Set(input.memberIds);
  const threadId = typeof data.threadId === "string" ? data.threadId.trim().slice(0, 64) : "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let text = "";
  try {
    for await (const chunk of getCloud().llm.chat.completions.create({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      stream: true,
      temperature: 0.9,
      max_tokens: 420,
      conversationId: threadId ? `rota-${threadId}` : undefined,
      signal: controller.signal,
    })) {
      const delta = chunk.choices?.[0]?.delta;
      if (delta?.content) text += delta.content;
    }
  } catch (error) {
    const reason = classifyError(error);
    rememberFailure(reason);
    return { status: "failed", reason };
  } finally {
    clearTimeout(timer);
  }

  cooldownReason = null;
  const parsed = parseLines(text, allowed, input.mentionIds, names);
  if (!parsed) return { status: "failed", reason: "empty" };
  const sliced = input.auto || input.free ? parsed.slice(0, 1) : parsed;
  const lines = await attachClientStickers(sliced);
  if (!lines.length) return { status: "failed", reason: "empty" };
  return { status: "ok", lines };
}
