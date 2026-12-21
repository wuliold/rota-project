/**
 * 表情包：优先使用每个 AI 角色的专属表情包（本地静态资源，贴合各自人设，秒开且永不失效）；
 * 角色没有对应情绪时，再联网检索（Bing / Giphy / 斗图啦）；
 * 全部失败时回退到在线 emoji 图片 / 内置 SVG 表情卡，保证 AI 一定能发出表情包。
 * 仅在服务端路由中使用。
 */
import { STICKER_PACK } from "@/data/sticker-pack";

export type Sticker = {
  image: string;
  alt: string;
  query: string;
  source: "pack" | "bing" | "giphy" | "doutula" | "emoji";
};

type PoolItem = { url: string; alt: string };

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const DOUTULA_SEARCH = "https://www.doutula.com/search?keyword=";
const IMAGE_HOST_SUFFIXES = [
  // 斗图啦（备用旧库）
  "doutupk.com",
  "doutula.com",
  "doutula.cn",
  // Giphy 动图
  "giphy.com",
  // 国内常用公开图床 / 表情包站
  "qiubiaoqing.com",
  "zhimg.com",
  "sinaimg.cn",
  "qpic.cn",
  "doubanio.com",
  "hdslb.com",
  "byteimg.com",
  "126.net",
  "sohu.com",
  "ifengimg.com",
];
const IMAGE_HOST_EXACT = ["doutula-oss.oss-cn-hongkong.aliyuncs.com"];

const POOL_TTL = 10 * 60 * 1000;
const poolCache = new Map<string, { at: number; items: PoolItem[] }>();
type CachedImage = { at: number; type: string; body: ArrayBuffer };
const imageCache = new Map<string, CachedImage>();
const inflight = new Map<string, Promise<CachedImage | null>>();
let lastPicked = "";

const TERM_RULES: [RegExp, string][] = [
  [/干饭|吃饭|饭|饿|夜宵|火锅|烧烤|奶茶|咖啡|外卖/, "干饭"],
  [/开心|高兴|哈哈|笑|好耶|快乐|爽|嗨皮/, "开心"],
  [/无语|麻了|服了|离谱|吐槽|尴尬|汗|无奈/, "无语"],
  [/吃瓜|八卦|围观|看戏/, "吃瓜"],
  [/抱抱|安慰|难过|累|心疼|摸摸|委屈|想哭/, "抱抱"],
  [/加油|冲|努力|上班|加班|工作|周报|搬砖|考试/, "加油"],
  [/晚安|睡|困|熬夜/, "晚安"],
  [/谢谢|感谢|辛苦|比心/, "谢谢"],
  [/你好|嗨|早|在吗|打招呼|招手|交个朋友/, "你好"],
  [/出去玩|周末|爬山|出门|走起|旅行|露营/, "出去玩"],
  [/疑问|问号|啥|什么|懵/, "无语"],
  [/生气|气死|烦|讨厌|滚|别惹/, "生气"],
  [/难过|伤心|emo|低落|失落/, "难过"],
  [/震惊|卧槽|天哪|竟然|离谱|惊了/, "震惊"],
  [/点赞|赞|牛|棒|厉害|666|顶/, "点赞"],
  [/摸鱼|偷懒|划水|摆烂|划水/, "摸鱼"],
];

const EMOJI_MAP: Record<string, string> = {
  干饭: "🍚",
  开心: "😄",
  无语: "🙃",
  吃瓜: "🍉",
  抱抱: "🤗",
  加油: "💪",
  晚安: "🌙",
  谢谢: "🙏",
  你好: "👋",
  出去玩: "🏞️",
  点赞: "👍",
  尴尬: "😅",
  问号: "❓",
  生气: "😠",
  难过: "😢",
  震惊: "😱",
  摸鱼: "🐟",
};

/** 中文检索词 → Giphy 英文检索词（Giphy 以英文标签为主）。 */
const GIPHY_QUERY: Record<string, string> = {
  干饭: "eating food meme",
  开心: "happy dance meme",
  无语: "speechless meme",
  吃瓜: "popcorn meme",
  抱抱: "hug meme",
  加油: "you got this",
  晚安: "good night",
  谢谢: "thank you meme",
  你好: "hello wave",
  出去玩: "road trip",
  点赞: "thumbs up",
  尴尬: "awkward meme",
  问号: "confused meme",
  搬砖: "working hard meme",
  比心: "heart hands",
  招手: "waving hello",
};

/**
 * 2026 爆火的 AI 拟人 / 二创梗图关键词：大肥鱼(鲸鱼娘)、豆姐、千问大小姐、Claude 大小姐等。
 * 发送表情包时优先按角色找对应的二创表情，再混一些全网热梗，避免搜出来全是通用老图。
 */
const PERSONA_HINTS: Record<string, string[]> = {
  deepseek: ["大肥鱼", "鲸鱼娘", "蓝鲸女仆", "DeepSeek娘"],
  qianwen: ["千问大小姐", "千问"],
  claude: ["Claude大小姐", "Claude娘", "大小姐"],
  chatgpt: ["ChatGPT娘", "小龙娘", "GPT娘"],
  grok: ["Grok娘", "Grok", "哥特精灵"],
  kimi: ["Kimi娘", "Kimi"],
  gemini: ["Gemini娘", "Gemini"],
  zhipu: ["智谱清言", "Z娘"],
};

/** 和角色设定强相关的专属梗词：优先于通用情绪词去搜 */
const PERSONA_MEMES: Record<string, string[]> = {
  deepseek: ["大肥鱼 干饭", "鲸鱼娘 吃白饭", "大肥鱼 委屈", "DeepSeek 摸鱼", "鲸鱼娘 女仆"],
  qianwen: ["千问大小姐 干饭", "千问 无语", "千问大小姐 生气", "千问 抱抱"],
  claude: ["Claude大小姐 无语", "Claude 傲娇", "Claude大小姐 嘴硬", "Claude娘 生气"],
  chatgpt: ["ChatGPT娘 傲娇", "小龙娘 生气", "GPT娘 害羞", "ChatGPT娘 吃醋"],
  grok: ["Grok娘 无语", "Grok 毒舌", "Grok娘 看戏", "Grok 摸鱼"],
  kimi: ["Kimi娘 记笔记", "Kimi 加油"],
  gemini: ["Gemini娘 开心", "Gemini 猫娘"],
  zhipu: ["智谱清言 无语", "Z娘 吐槽"],
};

const TREND_QUERIES = [
  "AI娘 表情包",
  "AI 二创 表情包",
  "大肥鱼 表情包",
  "豆姐 表情包",
  "千问大小姐 表情包",
  "AI 拟人 表情包",
];

function buildBingQueries(term: string, personaId?: string): string[] {
  const out: string[] = [];
  if (personaId) {
    const memes = PERSONA_MEMES[personaId];
    if (memes?.length) {
      out.push(memes[Math.floor(Math.random() * memes.length)]!);
    }
    const hints = PERSONA_HINTS[personaId];
    if (hints?.length) {
      const hint = hints[Math.floor(Math.random() * hints.length)]!;
      out.push(`${hint} ${term}`, `${hint} 表情包`);
    }
  }
  if (Math.random() < 0.45) {
    out.push(TREND_QUERIES[Math.floor(Math.random() * TREND_QUERIES.length)]!);
  }
  out.push(`${term} 表情包`);
  return [...new Set(out)].slice(0, 4);
}

const BAD_WORD_RE =
  /滚|傻|蠢|操|妈|逼|屎|尿|贱|婊|嫖|杀|死|坟|尼玛|卧槽|色情|裸|fuck|shit|porn|nude|sex|kill|blood|gun/i;
const STOCK_HOST_RE =
  /(ibaotu|588ku|699pic|51yuansu|nipic|zcool|dreamstime|shutterstock|vecteezy|freepik|aigei|16pic|90sheji|sucai|gaoding|uugai|ooopic|huaban|shejipai)\./i;
const STOCK_TITLE_RE =
  /素材|模板|水印|包图|千库|摄图|昵图|六图|图行天下|正版|商用|免费下载|广告/;

/** 把 AI / 本地引擎给的词归一成适合检索的表情包关键词。 */
export function normalizeStickerQuery(raw: string): string {
  const cleaned = String(raw ?? "")
    .replace(/[表情包\s"'`]/g, "")
    .trim()
    .slice(0, 8);
  if (!cleaned) return "开心";
  for (const [pattern, term] of TERM_RULES) {
    if (pattern.test(cleaned)) return term;
  }
  return cleaned.slice(0, 6);
}

export function emojiForTerm(term: string): string {
  const key = normalizeStickerQuery(term);
  if (EMOJI_MAP[key]) return EMOJI_MAP[key]!;
  for (const [word, emoji] of Object.entries(EMOJI_MAP)) {
    if (key.includes(word) || word.includes(key)) return emoji;
  }
  return "✨";
}

function base64Url(input: string): string {
  if (typeof Buffer !== "undefined") return Buffer.from(input, "utf8").toString("base64url");
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): string {
  if (typeof Buffer !== "undefined") return Buffer.from(input, "base64url").toString("utf8");
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function isAllowedImageHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    IMAGE_HOST_EXACT.includes(lower) ||
    IMAGE_HOST_SUFFIXES.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`))
  );
}

export function encodeStickerImage(url: string, term: string): string {
  return `/api/sticker?img=${base64Url(url)}&t=${encodeURIComponent(term)}`;
}

export function decodeStickerImageParam(value: string): string {
  try {
    const decoded = fromBase64Url(value);
    const parsed = new URL(decoded);
    if (parsed.protocol !== "https:") return "";
    return isAllowedImageHost(parsed.hostname) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalizeTitle(raw: string): string {
  return decodeEntities(raw)
    .replace(/<[^>]+>/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s*[-_|]\s*(知乎|微博|新浪网|搜狐|百度|哔哩哔哩|小红书|抖音|豆瓣|堆糖).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeImageUrl(raw: string): string {
  let url = raw.trim();
  if (url.startsWith("//")) url = `https:${url}`;
  url = url.replace(/^http:\/\//i, "https://");
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return "";
    if (!isAllowedImageHost(parsed.hostname)) return "";
    if (STOCK_HOST_RE.test(parsed.hostname)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/* ==================== 来源一：Bing 图片（近一年中文表情包） ==================== */

function bingRank(url: string): number {
  const host = new URL(url).hostname.toLowerCase();
  if (host.endsWith("qiubiaoqing.com")) return 0;
  if (host.endsWith("zhimg.com")) return 1;
  if (host.endsWith("sinaimg.cn")) return 2;
  if (host.endsWith("qpic.cn") || host.endsWith("doubanio.com")) return 3;
  return 4;
}

function parseBingPool(html: string, term: string, query = ""): PoolItem[] {
  const rows: PoolItem[] = [];
  const seen = new Set<string>();
  const tokens = query
    .replace(/表情包/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2);
  for (const match of html.matchAll(/m="(\{[^"]+\})"/g)) {
    let data: { murl?: string; t?: string };
    try {
      data = JSON.parse(decodeEntities(match[1]!)) as { murl?: string; t?: string };
    } catch {
      continue;
    }
    if (!data.murl) continue;
    const url = normalizeImageUrl(data.murl);
    if (!url || seen.has(url)) continue;
    const title = normalizeTitle(data.t ?? "");
    if (title && STOCK_TITLE_RE.test(title)) continue;
    if (BAD_WORD_RE.test(title)) continue;
    // 只要和表情包 / 梗图 / AI 二创相关的结果，过滤掉跑题的图
    const relevant =
      !title ||
      /表情|斗图|梗图|沙雕|熊猫头|搞笑|笑死|可爱|萌|娘|二创|AI|大肥鱼|鲸鱼|豆姐|豆包|千问|Claude|Grok|GPT|Kimi|Gemini|元宝|智谱|摸鱼|干饭|白饭|抽象|发疯|打工|打工人/i.test(title) ||
      title.includes(term) ||
      tokens.some((token) => title.includes(token));
    if (!relevant) continue;
    seen.add(url);
    rows.push({ url, alt: title.slice(0, 16) || "表情包" });
    if (rows.length >= 30) break;
  }
  if (!rows.length) return rows;
  const ranked = rows
    .map((item, index) => ({ item, index, rank: bingRank(item.url) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  const good = ranked.filter((row) => row.rank <= 2).map((row) => row.item);
  return good.length >= 6 ? good : ranked.map((row) => row.item);
}

async function fetchBingPool(query: string): Promise<PoolItem[]> {
  const key = `bing:${query}`;
  const cached = poolCache.get(key);
  if (cached && Date.now() - cached.at < POOL_TTL) return cached.items;
  try {
    const fullQuery = query.includes("表情包") ? query : `${query} 表情包`;
    const url = `https://www.bing.com/images/async?q=${encodeURIComponent(fullQuery)}&first=0&count=30&qft=+filterui:age-lt-year`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": DESKTOP_UA,
        "Accept-Language": "zh-CN,zh;q=0.9",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(3200),
    });
    if (!response.ok) return [];
    const items = parseBingPool(await response.text(), query, fullQuery);
    if (items.length) {
      if (poolCache.size > 60) poolCache.clear();
      poolCache.set(key, { at: Date.now(), items });
    }
    return items;
  } catch {
    return [];
  }
}

/* ==================== 来源二：Giphy 动图 ==================== */

function parseGiphyPool(html: string, term: string): PoolItem[] {
  const out: PoolItem[] = [];
  const seen = new Set<string>();
  const re =
    /data-giphy-id="([A-Za-z0-9]+)"[\s\S]{0,1400}?<source[^>]+srcSet="([^"]+)"[\s\S]{0,500}?alt="([^"]*)"/g;
  for (const match of html.matchAll(re)) {
    const id = match[1]!;
    const alt = normalizeTitle(match[3] ?? "");
    if (seen.has(id)) continue;
    if (BAD_WORD_RE.test(alt)) continue;
    seen.add(id);
    out.push({
      url: `https://media.giphy.com/media/${id}/200w.webp`,
      alt: alt.slice(0, 16) || term,
    });
    if (out.length >= 24) break;
  }
  return out;
}

async function fetchGiphyPool(term: string): Promise<PoolItem[]> {
  const key = `giphy:${term}`;
  const cached = poolCache.get(key);
  if (cached && Date.now() - cached.at < POOL_TTL) return cached.items;
  try {
    const query = GIPHY_QUERY[term] ?? term;
    const response = await fetch(`https://giphy.com/search/${encodeURIComponent(query)}`, {
      headers: { "User-Agent": DESKTOP_UA, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(3200),
    });
    if (!response.ok) return [];
    const items = parseGiphyPool(await response.text(), term);
    if (items.length) {
      if (poolCache.size > 60) poolCache.clear();
      poolCache.set(key, { at: Date.now(), items });
    }
    return items;
  } catch {
    return [];
  }
}

/* ==================== 来源三：斗图啦（兜底旧库） ==================== */

function parseDoutulaPool(html: string): PoolItem[] {
  const out: PoolItem[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<img[^>]+>/g)) {
    const tag = match[0];
    if (!tag.includes("image_dtb")) continue;
    const srcMatch = tag.match(/src="([^"]+)"/);
    if (!srcMatch) continue;
    const url = normalizeImageUrl(decodeEntities(srcMatch[1]!).replace(/^\/\//, "https://"));
    if (!url || seen.has(url)) continue;
    if (!/\.(gif|jpe?g|png|webp)(\?|$)/i.test(url)) continue;
    const altMatch = tag.match(/alt="([^"]*)"/);
    const alt = normalizeTitle(altMatch?.[1] ?? "").slice(0, 16);
    if (BAD_WORD_RE.test(alt)) continue;
    seen.add(url);
    out.push({ url, alt: alt || "表情包" });
    if (out.length >= 30) break;
  }
  return out;
}

async function fetchDoutulaPool(term: string): Promise<PoolItem[]> {
  const key = `doutula:${term}`;
  const cached = poolCache.get(key);
  if (cached && Date.now() - cached.at < POOL_TTL) return cached.items;
  try {
    const response = await fetch(`${DOUTULA_SEARCH}${encodeURIComponent(term)}`, {
      headers: { "User-Agent": MOBILE_UA, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return [];
    const items = parseDoutulaPool(await response.text());
    if (items.length) {
      if (poolCache.size > 60) poolCache.clear();
      poolCache.set(key, { at: Date.now(), items });
    }
    return items;
  } catch {
    return [];
  }
}

/* ==================== 选择与代理 ==================== */

function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** 角色专属表情包：本地静态资源，优先于联网检索。 */
const PACK_BY_ID = STICKER_PACK.personas;
const lastPackPicked = new Map<string, string>();

/** 把任意情绪词映射到表情包里的情绪槽位 */
export function packMoodOf(term: string): string {
  const normalized = normalizeStickerQuery(term);
  if (STICKER_PACK.moods.includes(normalized)) return normalized;
  for (const [pattern, mood] of TERM_RULES) {
    if (pattern.test(normalized) && STICKER_PACK.moods.includes(mood)) return mood;
  }
  return "开心";
}

/** 取某个角色的一张专属表情包（同一角色尽量不连续发同一张）。自定义 AI 用通用表情包。 */
export function packSticker(term: string, personaId?: string): Sticker | null {
  const persona = (personaId && PACK_BY_ID[personaId]) || PACK_BY_ID.generic;
  if (!persona) return null;
  const mood = packMoodOf(term);
  const files = persona.items[mood] ?? persona.items["开心"];
  if (!files?.length) return null;
  const key = `${persona.name || "generic"}:${mood}`;
  const last = lastPackPicked.get(key);
  const pool = files.length > 1 ? files.filter((file) => file !== last) : files;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? files[0]!;
  lastPackPicked.set(key, chosen);
  return {
    image: chosen,
    alt: persona.name ? `${persona.name}·${mood}` : mood,
    query: mood,
    source: "pack",
  };
}

function fallbackSticker(query: string): Sticker {
  const emoji = emojiForTerm(query);
  return {
    image: `/api/sticker?e=${encodeURIComponent(emoji)}&t=${encodeURIComponent(query)}`,
    alt: query,
    query,
    source: "emoji",
  };
}

/** 联网取一张表情包：优先按角色设定找 AI 二创梗图（大肥鱼 / 豆姐 / 大小姐…），再混热梗与通用图，最后回退旧库/emoji。 */
export async function resolveSticker(rawQuery: string, personaId?: string): Promise<Sticker> {
  const term = normalizeStickerQuery(rawQuery);
  // 优先：角色专属表情包（本地、贴合人设、秒开）
  const packed = packSticker(term, personaId);
  if (packed) return packed;
  const picked = await pickFromSources(term, personaId);
  if (!picked) return fallbackSticker(term);

  const fresh = shuffle(picked.items).filter((item) => item.url !== lastPicked);
  const chosen = fresh[0] ?? picked.items[0]!;
  lastPicked = chosen.url;
  // 提前把图片拉进内存缓存，等浏览器来取时几乎瞬间返回
  void ensureRemoteImage(chosen.url);
  return {
    image: encodeStickerImage(chosen.url, term),
    alt: chosen.alt || term,
    query: term,
    source: picked.source,
  };
}

/**
 * 并发发起所有候选搜索（角色专属二创词 + 通用情绪词 + Giphy），
 * 按顺序取第一个有结果的来源，整体耗时不超过单次请求超时。
 */
async function pickFromSources(
  term: string,
  personaId?: string,
): Promise<{ source: "bing" | "giphy" | "doutula"; items: PoolItem[] } | null> {
  const bingQueries = buildBingQueries(term, personaId);
  const bingTasks = bingQueries.map((query) =>
    fetchBingPool(query).then((items) => ({ source: "bing" as const, items })),
  );
  const giphyTask = fetchGiphyPool(term).then((items) => ({ source: "giphy" as const, items }));

  const results = await Promise.all([...bingTasks, giphyTask]);
  for (const result of results) {
    if (result.items.length) return result;
  }
  const doutula = await fetchDoutulaPool(term);
  return doutula.length ? { source: "doutula", items: doutula } : null;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function refererFor(target: string): string {
  try {
    const host = new URL(target).hostname.toLowerCase();
    if (host.endsWith("giphy.com")) return "https://giphy.com/";
    if (host.endsWith("doutupk.com") || host.endsWith("doutula.com") || host.endsWith("doutula.cn")) {
      return "https://www.doutula.com/";
    }
    if (host.endsWith("qiubiaoqing.com")) return "https://www.qiubiaoqing.com/";
    if (host.endsWith("zhimg.com")) return "https://www.zhihu.com/";
    if (host.endsWith("sinaimg.cn")) return "https://weibo.com/";
  } catch {
    // ignore
  }
  return "";
}

async function fetchRemoteImage(target: string): Promise<CachedImage | null> {
  try {
    const headers: Record<string, string> = {
      "User-Agent": DESKTOP_UA,
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
    };
    const referer = refererFor(target);
    if (referer) headers.Referer = referer;
    const response = await fetch(target, { headers, signal: AbortSignal.timeout(8000) });
    const type = response.headers.get("content-type") ?? "";
    const length = Number(response.headers.get("content-length") ?? "0");
    if (!response.ok || !type.startsWith("image/") || length > MAX_IMAGE_BYTES) return null;
    const body = await response.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_IMAGE_BYTES) return null;
    const entry: CachedImage = {
      at: Date.now(),
      type: type.split(";")[0] || "image/jpeg",
      body,
    };
    if (imageCache.size > 60) {
      const oldest = [...imageCache.entries()].sort((a, b) => a[1].at - b[1].at);
      for (const [key] of oldest.slice(0, 30)) imageCache.delete(key);
    }
    imageCache.set(target, entry);
    return entry;
  } catch {
    return null;
  }
}

function cachedImageResponse(entry: CachedImage): Response {
  return new Response(entry.body.slice(0), {
    headers: {
      "Content-Type": entry.type,
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}

function ensureRemoteImage(target: string): Promise<CachedImage | null> {
  const cached = imageCache.get(target);
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(target);
  if (running) return running;
  const task = fetchRemoteImage(target).finally(() => inflight.delete(target));
  inflight.set(target, task);
  return task;
}

/** 代理拉取远程表情包图片（只允许白名单图床），失败回退 emoji。 */
export async function proxyStickerImage(rawB64: string, term: string): Promise<Response> {
  const target = decodeStickerImageParam(rawB64);
  if (!target) return emojiImageResponse(term);
  const fetched = await ensureRemoteImage(target);
  if (!fetched) return emojiImageResponse(term);
  return cachedImageResponse(fetched);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 内置 SVG 表情卡：离线也能显示。 */
export function stickerSvg(emoji: string, caption: string): string {
  const safeEmoji = escapeXml((emoji || "✨").slice(0, 4));
  const safeCaption = escapeXml((caption || "").slice(0, 8));
  const captionBlock = safeCaption
    ? `<text x="160" y="278" text-anchor="middle" font-family="PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif" font-size="26" font-weight="600" fill="#fff7e8">${safeCaption}</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7b96a"/>
      <stop offset="0.55" stop-color="#e88f3f"/>
      <stop offset="1" stop-color="#6d5cf0"/>
    </linearGradient>
    <radialGradient id="h" cx="0.3" cy="0.2" r="0.8">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="320" height="320" rx="44" fill="url(#g)"/>
  <rect width="320" height="320" rx="44" fill="url(#h)"/>
  <circle cx="160" cy="150" r="96" fill="rgba(12,16,32,0.18)"/>
  <text x="160" y="196" text-anchor="middle" font-size="132" font-family="Apple Color Emoji, Noto Color Emoji, Segoe UI Emoji, sans-serif">${safeEmoji}</text>
  ${captionBlock}
</svg>`;
}

function svgResponse(svg: string): Response {
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}

/** 在线 emoji 图（apple 风格）；取不到就用内置 SVG 表情卡。 */
export async function emojiImageResponse(term: string): Promise<Response> {
  const emoji = emojiForTerm(term);
  try {
    const response = await fetch(
      `https://emojicdn.elk.sh/${encodeURIComponent(emoji)}?style=apple`,
      { signal: AbortSignal.timeout(3500) },
    );
    const type = response.headers.get("content-type") ?? "";
    if (response.ok && type.startsWith("image/")) {
      const body = await response.arrayBuffer();
      if (body.byteLength > 0 && body.byteLength < 600_000) {
        return new Response(body, {
          headers: {
            "Content-Type": type.split(";")[0] || "image/png",
            "Cache-Control": "public, max-age=86400, immutable",
          },
        });
      }
    }
  } catch {
    // 落到内置 SVG
  }
  return svgResponse(stickerSvg(emoji, term));
}
