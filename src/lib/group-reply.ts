import { type AppId } from "@/data/apps";
import { localReplyToGroup } from "@/lib/local-reply";
import { emojiForTerm, resolveSticker } from "@/lib/stickers";
import {
  asInput,
  contentToString,
  nameMapFor,
  parseLines,
  promptFor,
  type RawReplyLine,
  type ReplyInput,
  type ReplyLine,
  type ReplyResult,
  type ReplySticker,
} from "@/lib/group-prompt";

export type { ReplyInput, RawReplyLine, ReplyLine, ReplyResult, ReplySticker } from "@/lib/group-prompt";

const stamps: number[] = [];

function allowCall(): boolean {
  const now = Date.now();
  while (stamps.length && now - stamps[0]! > 60_000) stamps.shift();
  if (stamps.length >= 20) return false;
  stamps.push(now);
  return true;
}

async function complete(apiKey: string, system: string, user: string, jsonMode: boolean) {
  const payload: Record<string, unknown> = {
    model: "grok-4.5",
    temperature: 0.85,
    max_tokens: 420,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  if (jsonMode) payload.response_format = { type: "json_object" };
  return fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(28_000),
  });
}

async function attachStickers(lines: RawReplyLine[], allowSticker: boolean): Promise<ReplyLine[]> {
  return Promise.all(
    lines.map(async (line) => {
      if (!line.sticker) return { who: line.who, text: line.text };
      const query = line.sticker.query;
      if (!allowSticker) {
        // 旧版客户端不认识表情包消息：转成「配文 + emoji」的文字回复，保证它能显示出来
        const emoji = emojiForTerm(query);
        const caption = line.text.trim();
        return { who: line.who, text: caption ? `${caption} ${emoji}` : `${emoji} ${query}` };
      }
      // 带上角色 id，优先找这个 AI 娘自己的二创梗图（大肥鱼 / 豆姐 / 大小姐…）
      const sticker = await resolveSticker(query, line.who);
      return { who: line.who, text: line.text.slice(0, 24), sticker };
    }),
  );
}

/**
 * 服务端兜底：思考层由浏览器端直接走云端大模型（见 src/lib/cloud-reply.ts）。
 * 这里只在「云端限流/不可用」时接手：先试用户自己配的 xAI Key，最后用本地拟声引擎，
 * 保证群聊不会卡住。
 */
export async function replyToGroup(data: ReplyInput): Promise<ReplyResult> {
  const input = asInput(data);
  if (!input.text && !input.auto && !input.free) return { ok: false, error: "先写一句再发。" };
  if (!input.memberIds.length) return { ok: false, error: "群里还没有 App。先从手机里拉一个进来。" };
  if (!allowCall()) return { ok: false, error: "群里说得太密了，等一分钟再发。" };

  const { system, user } = promptFor(input);
  const names = nameMapFor(input.apps);
  const allowed = new Set(input.memberIds);
  const apiKey = process.env.XAI_API_KEY;

  // 1) 用户自己配的 xAI Key
  if (apiKey) {
    try {
      let response = await complete(apiKey, system, user, true);
      if (!response.ok && response.status === 400) {
        response = await complete(apiKey, system, user, false);
      }
      if (response.ok) {
        const body = (await response.json()) as {
          choices?: { message?: { content?: unknown } }[];
        };
        const lines = parseLines(
          contentToString(body.choices?.[0]?.message?.content),
          allowed,
          input.mentionIds,
          names,
        );
        if (lines) {
          const sliced = input.auto || input.free ? lines.slice(0, 1) : lines;
          return { ok: true, via: "xai", lines: await attachStickers(sliced, input.stickers) };
        }
      } else {
        console.error("group reply status", response.status);
      }
    } catch (error) {
      console.error("group reply failed", error instanceof Error ? error.name : "error");
    }
  }

  // 2) 兜底：本地「读懂问题 → 给出观点」的拟声引擎（不联网，也不会复读同一句）
  const local = localReplyToGroup(input);
  return { ok: true, via: "local", lines: await attachStickers(local.lines, input.stickers) };
}
