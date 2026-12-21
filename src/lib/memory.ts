/**
 * AI 娘的养成记忆库：
 * - 每个 AI 有独立的亲密度（exp / 等级）和记忆条目，跨群聊共享；
 * - 记忆在聊天中慢慢积累（喜好、称呼、近况、约定），会被用于回复；
 * - 数据存在 localStorage（跟随 group-store 的 jiqun-2 一起持久化）。
 */

export type MemoryKind = "nickname" | "like" | "dislike" | "fact" | "promise";

export type MemoryItem = {
  id: string;
  /** 第二人称视角的短句：喜欢火锅 / 想被叫「阿明」/ 在杭州上班 */
  text: string;
  kind: MemoryKind;
  at: number;
  /** 在哪個群学到的（群名） */
  from?: string;
  /** 被提起 / 被重复说到的次数 */
  hits: number;
};

export type AiMemory = {
  exp: number;
  rounds: number;
  lastChatAt: number;
  memories: MemoryItem[];
};

export const MAX_MEMORIES_PER_AI = 40;

export type LevelInfo = {
  level: number;
  name: string;
  min: number;
  next: number | null;
  /** 距离下一级还差多少 exp */
  toNext: number;
  /** 当前等级内的进度 0~1 */
  progress: number;
};

const LEVEL_TABLE: { min: number; name: string }[] = [
  { min: 0, name: "初次见面" },
  { min: 8, name: "混了个脸熟" },
  { min: 20, name: "渐渐熟络" },
  { min: 40, name: "开始交心" },
  { min: 72, name: "老熟人了" },
  { min: 120, name: "自己人" },
  { min: 190, name: "离不开你了" },
];

export function emptyMemory(): AiMemory {
  return { exp: 0, rounds: 0, lastChatAt: 0, memories: [] };
}

export function levelOf(exp: number): LevelInfo {
  const value = Math.max(0, Math.floor(Number.isFinite(exp) ? exp : 0));
  let index = 0;
  for (let i = 0; i < LEVEL_TABLE.length; i += 1) {
    if (value >= LEVEL_TABLE[i]!.min) index = i;
  }
  const current = LEVEL_TABLE[index]!;
  const nextRow = LEVEL_TABLE[index + 1];
  const next = nextRow ? nextRow.min : null;
  const span = next !== null ? next - current.min : 0;
  const progress = next !== null ? Math.min(1, Math.max(0, (value - current.min) / span)) : 1;
  return {
    level: index + 1,
    name: current.name,
    min: current.min,
    next,
    toNext: next !== null ? Math.max(0, next - value) : 0,
    progress,
  };
}

function uid(): string {
  return `m-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 40);
}

const VALID_KINDS: MemoryKind[] = ["nickname", "like", "dislike", "fact", "promise"];

export function sanitizeMemories(raw: unknown): Record<string, AiMemory> {
  const out: Record<string, AiMemory> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || id.length > 40) continue;
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const exp = Number(row.exp);
    const rounds = Number(row.rounds);
    const lastChatAt = Number(row.lastChatAt);
    const items: MemoryItem[] = [];
    const seen = new Set<string>();
    if (Array.isArray(row.memories)) {
      for (const entry of row.memories) {
        if (!entry || typeof entry !== "object") continue;
        const item = entry as Record<string, unknown>;
        const text = cleanText(item.text);
        if (!text || seen.has(text)) continue;
        const kind = VALID_KINDS.includes(item.kind as MemoryKind) ? (item.kind as MemoryKind) : "fact";
        const at = Number(item.at);
        const hits = Number(item.hits);
        seen.add(text);
        items.push({
          id: typeof item.id === "string" && item.id ? item.id : uid(),
          text,
          kind,
          at: Number.isFinite(at) && at > 0 ? at : Date.now(),
          from: typeof item.from === "string" ? item.from.slice(0, 16) : undefined,
          hits: Number.isFinite(hits) && hits > 0 ? Math.min(99, Math.floor(hits)) : 1,
        });
        if (items.length >= MAX_MEMORIES_PER_AI) break;
      }
    }
    out[id] = {
      exp: Number.isFinite(exp) && exp > 0 ? Math.min(9999, Math.floor(exp)) : 0,
      rounds: Number.isFinite(rounds) && rounds > 0 ? Math.min(99999, Math.floor(rounds)) : 0,
      lastChatAt: Number.isFinite(lastChatAt) && lastChatAt > 0 ? lastChatAt : 0,
      memories: items,
    };
  }
  return out;
}

/* ==================== 从用户消息里提取记忆 ==================== */

export type MemoryDraft = { text: string; kind: MemoryKind };

const CALL_BLOCKLIST = /外卖|车|醒|人|上|你|他|她|大家|什么|个|了|吧|号|名字/;
const TAIL_TRIM = /(?:了|的|啊|呀|吧|呢|哦|啦|哈|嘛|就行|就好|就可以|可以吗|行吗|好不好|ok)$/i;

function trimTail(value: string): string {
  let out = value.trim();
  for (let i = 0; i < 3; i += 1) {
    const next = out.replace(TAIL_TRIM, "").trim();
    if (next === out || next.length < 1) break;
    out = next;
  }
  return out;
}

export function extractMemories(rawText: string): MemoryDraft[] {
  const text = String(rawText ?? "")
    .replace(/@\S+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.length < 3) return [];
  const drafts: MemoryDraft[] = [];
  const push = (value: string, kind: MemoryKind) => {
    const clean = cleanText(value);
    if (!clean || clean.length < 2 || clean.length > 32) return;
    if (drafts.some((item) => item.text === clean)) return;
    drafts.push({ text: clean, kind });
  };

  // 称呼：叫我阿明 / 喊我小名就行
  for (const m of text.matchAll(/(?:叫我|喊我|称呼我)\s*([\u4e00-\u9fa5A-Za-z0-9]{1,6})/g)) {
    const name = trimTail(m[1]!);
    if (name && !CALL_BLOCKLIST.test(name)) push(`想被叫「${name}」`, "nickname");
  }
  // 自报姓名：我叫阿明 / 我是小林
  for (const m of text.matchAll(/我(?:叫|名字是|名字叫)\s*([\u4e00-\u9fa5A-Za-z0-9]{1,6})/g)) {
    const name = trimTail(m[1]!);
    if (name && !CALL_BLOCKLIST.test(name) && !/^(外卖|车|人|朋友)$/.test(name)) {
      push(`名字是「${name}」`, "fact");
    }
  }
  // 喜好：我喜欢吃火锅 / 最近迷上了…
  for (const m of text.matchAll(
    /我(?:最|超|很|真的|特别|有点|挺)?(?:喜欢|爱吃|爱喝|爱看|爱玩|迷上了?|偏爱吃?)\s*(?:了|上了?)?\s*([^，。,.!?！？\s]{1,14})/g,
  )) {
    const like = trimTail(m[1]!);
    if (like) push(`喜欢${like}`, "like");
  }
  // 不喜欢 / 讨厌 / 怕
  for (const m of text.matchAll(
    /我(?:最|很|真的|特别|有点|挺)?(?:不喜欢|讨厌|不爱吃?|不爱喝?|受不了|害怕|怕)\s*([^，。,.!?！？\s]{1,14})/g,
  )) {
    const hate = trimTail(m[1]!);
    if (hate) push(`不喜欢${hate}`, "dislike");
  }
  // 近况：我在杭州上班 / 我是程序员 / 我最近在学车
  for (const m of text.matchAll(
    /我(?:是|在|住在|来自|今年|最近在|正在|平时在|上班在|现在在)\s*([^，。,.!?！？\s]{1,16})/g,
  )) {
    const body = trimTail(m[1]!);
    const prefix = m[0].slice(1).replace(/\s+/g, "").replace(body, "");
    const sentence = `${prefix}${body}`.replace(/^我/, "");
    if (body && sentence.length >= 2 && !/^(想说|觉得|看看|问问|去|要|在忙|去忙)/.test(sentence)) {
      push(sentence, "fact");
    }
  }
  // 约定：说好周末去爬山 / 答应了帮我改简历
  for (const m of text.matchAll(/(?:说好了?|约好了?|答应我?)\s*(?:要|会|一起)?\s*([^，。,.!?！？\s]{2,16})/g)) {
    const thing = trimTail(m[1]!);
    if (thing) push(`说好${thing}`, "promise");
  }
  return drafts.slice(0, 5);
}

/** 合并一条新记忆：重复提到只加 hits，条数满了挤掉最旧且最少被提到的 */
export function mergeMemory(
  items: MemoryItem[],
  draft: MemoryDraft,
  meta: { from?: string; at?: number },
): MemoryItem[] {
  const at = meta.at ?? Date.now();
  const existing = items.find((item) => item.text === draft.text);
  if (existing) {
    return items.map((item) =>
      item.text === draft.text ? { ...item, hits: Math.min(99, item.hits + 1), at } : item,
    );
  }
  const next: MemoryItem[] = [
    ...items,
    { id: uid(), text: draft.text, kind: draft.kind, at, from: meta.from, hits: 1 },
  ];
  if (next.length <= MAX_MEMORIES_PER_AI) return next;
  const sorted = [...next].sort((a, b) => b.hits - a.hits || b.at - a.at);
  return sorted.slice(0, MAX_MEMORIES_PER_AI);
}

/** 从记忆里找用户希望被怎么称呼（取最新的一条） */
export function mergeMemoryText(
  items: MemoryItem[],
  text: string,
  kind: MemoryKind,
  meta: { from?: string; at?: number },
): MemoryItem[] {
  return mergeMemory(items, { text, kind }, meta);
}

export function nicknameFrom(memories: Record<string, AiMemory>): string {
  let best = "";
  let bestAt = 0;
  for (const memory of Object.values(memories)) {
    for (const item of memory.memories) {
      if (item.kind !== "nickname") continue;
      if (item.at >= bestAt) {
        const m = item.text.match(/「(.+?)」/);
        if (m) {
          best = m[1]!;
          bestAt = item.at;
        }
      }
    }
  }
  return best;
}
