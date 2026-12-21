/**
 * 识图：看懂图片里大概是什么，再配一句群友口吻的评论 + 一个表情包情绪词。
 * 有视觉模型 Key 时走真识别；没有时用图片主色调做本地兜底，保证功能一直可用。
 */

export type VisionResult = {
  /** 一句话描述这张图 */
  caption: string;
  /** 群友看图后的随口评论 */
  comment: string;
  /** 表情包情绪词（喂给 resolveSticker） */
  mood: string;
  /** 匹配到的表情包地址（可为空，前端再按需取） */
  sticker?: string;
  /** 是否用了真视觉模型 */
  vision: boolean;
};

export type VisionInput = {
  /** data URL（image/jpeg） */
  image: string;
  /** 用户附带的文字（可选） */
  text?: string;
  /** 图片平均色 [r,g,b]，用于无 Key 兜底 */
  avg?: [number, number, number];
  /** 哪个群友在看图（用于评论口吻） */
  who?: string;
};

function clean(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/** 由平均色推断情绪与画面（本地兜底，不联网） */
function localVision(input: VisionInput): VisionResult {
  const [r = 200, g = 200, b = 200] = input.avg ?? [200, 200, 200];
  const bright = (r + g + b) / 3;
  const warm = r - b;
  let mood = "开心";
  let caption = "一张图";
  let comment = "这图有点东西";

  if (bright < 70) {
    mood = "无语";
    caption = "一张黑乎乎的图";
    comment = "这啥，半夜拍的？";
  } else if (warm > 45 && r > 170) {
    mood = "开心";
    caption = "一张暖色调的图";
    comment = "看着就心情好";
  } else if (b - r > 40 && b > 150) {
    mood = "吃瓜";
    caption = "一张偏蓝的图";
    comment = "有点意思，继续说";
  } else if (g > r && g > b) {
    mood = "加油";
    caption = "一张绿意盎然的图";
    comment = "挺养眼的嘛";
  } else if (bright > 220) {
    mood = "开心";
    caption = "一张亮堂堂的图";
    comment = "亮瞎了，哈哈";
  }

  const text = clean(input.text ?? "", 40);
  if (text) comment = `${comment}，${text.length > 18 ? "懂了懂了" : text}`;

  return { caption, comment, mood, vision: false };
}

type VisionChoice = { message?: { content?: unknown } };

function contentToString(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (part && typeof part === "object" && "text" in part) return String((part as { text: unknown }).text);
      return "";
    })
    .join("");
}

async function modelVision(apiKey: string, input: VisionInput): Promise<VisionResult | null> {
  const system = [
    "你在微信式的小群里帮大家看一张图。用大白话、短句、口语化，像朋友随手评论，不要客服腔和 AI 腔。",
    "只输出 JSON：{\"caption\":\"一句话说清图里是什么\",\"comment\":\"群友看图后的随口评论，20字内\",\"mood\":\"表情包情绪词\"}。",
    "mood 只能从这些里选一个：干饭、开心、无语、吃瓜、抱抱、加油、晚安、谢谢、你好、生气、难过、震惊、赞。",
    "不要 markdown，不要多余文字。",
  ].join("\n");
  const userParts: Record<string, unknown>[] = [
    { type: "text", text: `${input.text ? `配文：${clean(input.text, 40)}\n` : ""}看看这张图，按格式输出 JSON。` },
    { type: "image_url", image_url: { url: input.image } },
  ];
  const payload = {
    model: "grok-4.5",
    temperature: 0.7,
    max_tokens: 220,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: userParts },
    ],
  };
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { choices?: VisionChoice[] };
  const raw = contentToString(body.choices?.[0]?.message?.content);
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const caption = clean(String(parsed.caption ?? ""), 60);
  const comment = clean(String(parsed.comment ?? ""), 60);
  const moodRaw = clean(String(parsed.mood ?? ""), 8);
  const moods = ["干饭", "开心", "无语", "吃瓜", "抱抱", "加油", "晚安", "谢谢", "你好", "生气", "难过", "震惊", "赞"];
  const mood = moods.includes(moodRaw) ? moodRaw : "开心";
  if (!caption && !comment) return null;
  return {
    caption: caption || "一张图",
    comment: comment || "这图有点东西",
    mood,
    vision: true,
  };
}

export async function recognizeImage(input: VisionInput, apiKey: string): Promise<VisionResult> {
  if (input.image && /^data:image\//.test(input.image) && input.image.length < 4_000_000 && apiKey) {
    try {
      const result = await modelVision(apiKey, input);
      if (result) return result;
    } catch {
      // 视觉模型失败就退回本地兜底
    }
  }
  return localVision(input);
}
