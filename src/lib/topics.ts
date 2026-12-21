export type TopicMemory = { word: string; at: number };

export const MAX_TOPICS = 8;

/** 话题关键词词典：命中即记为「最近聊过的话题」。 */
const KEYWORDS: string[] = [
  // 吃
  "火锅",
  "烧烤",
  "外卖",
  "奶茶",
  "咖啡",
  "早餐",
  "午餐",
  "晚餐",
  "夜宵",
  "面条",
  "盖饭",
  "小炒",
  "青菜",
  "零食",
  // 出行与休闲
  "爬山",
  "露营",
  "徒步",
  "旅行",
  "旅游",
  "周末",
  "电影",
  "逛街",
  "健身",
  "跑步",
  "骑车",
  "公园",
  "拍照",
  // 工作学习
  "周报",
  "加班",
  "开会",
  "会议",
  "老板",
  "需求",
  "上线",
  "代码",
  "项目",
  "面试",
  "跳槽",
  "考试",
  "deadline",
  "bug",
  // 生活
  "租房",
  "搬家",
  "宠物",
  "猫咪",
  "游戏",
  "追剧",
  "减肥",
  "失眠",
  "感冒",
  "购物",
  "省钱",
  "预算",
  "优惠",
  "天气",
  "下雨",
  "降温",
  "通勤",
  "地铁",
];

const LOWER_KEYWORDS = KEYWORDS.map((word) => word.toLowerCase());

const RECALL_RE =
  /刚才|刚刚|之前|上次|前面|还记得|记得|那个话题|聊到哪|接着聊|继续说|刚说|刚聊/;

export function extractKeywords(text: string): string[] {
  const raw = String(text ?? "");
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const hits: { word: string; index: number }[] = [];
  LOWER_KEYWORDS.forEach((word, i) => {
    const index = lower.indexOf(word);
    if (index >= 0) hits.push({ word: KEYWORDS[i]!, index });
  });
  hits.sort((a, b) => a.index - b.index || b.word.length - a.word.length);
  const out: string[] = [];
  for (const hit of hits) {
    if (!out.includes(hit.word)) out.push(hit.word);
  }
  return out.slice(0, 4);
}

export function mergeTopics(existing: TopicMemory[], words: string[], at = Date.now()): TopicMemory[] {
  const map = new Map<string, TopicMemory>();
  for (const word of words) {
    const clean = String(word ?? "").trim().slice(0, 12);
    if (clean) map.set(clean, { word: clean, at });
  }
  for (const topic of existing) {
    if (!map.has(topic.word)) map.set(topic.word, topic);
  }
  return [...map.values()].slice(0, MAX_TOPICS);
}

export function cleanTopics(raw: unknown): TopicMemory[] {
  if (!Array.isArray(raw)) return [];
  const out: TopicMemory[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as { word?: unknown; at?: unknown };
    const word = typeof row.word === "string" ? row.word.trim().slice(0, 12) : "";
    if (!word || out.some((t) => t.word === word)) continue;
    const at = typeof row.at === "number" && Number.isFinite(row.at) ? row.at : 0;
    out.push({ word, at });
  }
  return out.slice(0, MAX_TOPICS);
}

export function recallTopic(text: string, topics: TopicMemory[]): string | undefined {
  if (!topics.length) return undefined;
  if (!RECALL_RE.test(text)) return undefined;
  const direct = topics.find((topic) => text.includes(topic.word));
  if (direct) return direct.word;
  return topics[0]?.word;
}

export function topicsFromMessages(
  messages: { kind: string; text?: string; caption?: string; at?: number }[],
): TopicMemory[] {
  let topics: TopicMemory[] = [];
  for (const message of messages) {
    if (message.kind !== "user" && message.kind !== "ai" && message.kind !== "sticker") continue;
    const words = extractKeywords(message.text ?? message.caption ?? "");
    if (words.length) topics = mergeTopics(topics, words, message.at ?? Date.now());
  }
  return topics;
}
