/**
 * 本地「思考」层：没接大模型时，也先把用户这句话读懂——在问什么、在意什么、情绪如何，
 * 再给出有内容的回应（观点 / 理由 / 追问），而不是把用户原话套进模板复述一遍。
 * 纯函数、零依赖，方便单测。
 */

export type QuestionKind =
  | "why"
  | "how"
  | "what"
  | "should"
  | "compare"
  | "opinion"
  | "emotion"
  | "statement"
  | "greet"
  | "followup";

export type Analysis = {
  kind: QuestionKind;
  /** 从原话里抽出的核心话题词，如「拖延」「周报」 */
  subject: string;
  /** 用于复述/回指的短词（≤10 字） */
  echo: string;
  negative: boolean;
  question: boolean;
};

const GREET_RE = /^(你好|嗨|hi|hello|在吗|在不在|早|早安|晚上好|哈喽|喂)[呀啊!！?？。~～\s]*$/i;
const FOLLOWUP_RE =
  /^(然后呢|后来呢|为什么|为啥|真的吗|真的假的|继续|接着说|那呢|所以呢|嗯+|哦+|好吧|是吗|怎么说|还有呢|接着|展开讲讲|细说)[呀啊!！?？。…\s]*$/;
const WHY_RE = /为什么|为啥|怎么会|怎么总|凭什么|什么原因|啥原因|原因是什么|为啥总/;
const HOW_RE = /怎么办|咋办|怎么(做|办|弄|搞|解决|开始|坚持|才能|样|写|说|选|吃|准备|处理|应对|安排|拒绝|回|聊|哄|学|练|改|存|省|提高|保持)|如何|怎样|咋样|有什么办法|什么办法|办法/;
const WHAT_RE = /是什么|什么是|啥是|什么意思|是啥/;
const SHOULD_RE = /该不该|要不要|应不应该|能不能|可不可以|值不值|选哪|哪个好|该选|是不是该|会不会更好/;
const COMPARE_RE = /还是|对比|区别|哪个更|哪个好|相比/;
const OPINION_RE = /你觉得|你认为|你怎么看|你怎么想|说说|聊聊|你怎么觉得|你觉着/;
const NEG_RE = /累|困|烦|emo|难过|焦虑|崩溃|压力|想哭|好丧|撑不住|没意思|孤独|难受|委屈|失眠|心烦/i;

const STRIP_LIST: RegExp[] = [
  /^(请问|那个|那啥|所以|然后|话说|诶|哎|唉|喂|对了|还有|就是|其实)\s*/,
  /^(我们|我|你们|你|大家)(觉得|认为|怎么看|怎么想|说说|聊聊|知道)?\s*/,
  /(你觉得|你认为|你怎么看|你怎么想|你说说|说说看|你说|请问)/g,
  /(为什么|为啥|怎么会|怎么总是|怎么总|怎么办|怎么才能|才能|怎么样|怎么|如何|怎样|咋样|咋办|咋|是什么|什么是|啥是|什么意思|是不是|该不该|要不要|应不应该|能不能|可不可以|值不值|到底|究竟|总是会|总是|老是会|老是|一直)/g,
  /(吗|呢|啊|呀|吧|嘛|哦|嗯|哈|的|了)(?=\s|$)/g,
];

const FILLER_RE = /^(最近|现在|今天|昨天|时候|事情|东西|问题|这|那|啥|一个|一点|一下|感觉|觉得|好像|真的|比较|有点)$/;
const PRONOUN_RE = /^(我|你|他|她|它|我们|你们|他们|大家|自己)/;

/** 从一句话里抽出核心话题词；抽不出来时回退到 fallback 或原话前几个字 */
export function extractSubject(text: string, fallback = ""): string {
  let s = text.trim().replace(/[？?！!。，,、…~～\s]+/g, " ").trim();
  for (const pattern of STRIP_LIST) s = s.replace(pattern, " ");
  const tokens = s
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((token) => token.length >= 2 && !FILLER_RE.test(token));
  if (tokens.length) {
    // 去掉「我最近」「你」这类主语，剩下的才是话题
    const body = tokens
      .map((token) => token.replace(PRONOUN_RE, "").replace(/^(最近|现在|今天|昨天|这几天|有点|好|很|太|真的)+/, ""))
      .filter(Boolean);
    const chosen = body.length ? body[body.length - 1]! : tokens[tokens.length - 1]!;
    const clipped = chosen.slice(0, 10);
    if (clipped.length >= 1) return clipped;
  }
  if (fallback) return fallback.slice(0, 10);
  const plain = text.replace(/[？?！!。，,、…~～\s]+/g, "").trim();
  return plain.slice(0, 8) || "这事";
}

export function analyze(text: string, fallbackSubject = ""): Analysis {
  const raw = String(text ?? "").trim();
  const negative = NEG_RE.test(raw);
  const question = /[?？]|吗|呢|怎么|为什么|为啥|是不是|要不要|该不该|能不能|如何|什么/.test(raw);
  const subject = extractSubject(raw, fallbackSubject);

  let kind: QuestionKind = "statement";
  if (GREET_RE.test(raw)) kind = "greet";
  else if (FOLLOWUP_RE.test(raw)) kind = "followup";
  else if (WHY_RE.test(raw)) kind = "why";
  else if (HOW_RE.test(raw)) kind = "how";
  else if (WHAT_RE.test(raw)) kind = "what";
  else if (SHOULD_RE.test(raw)) kind = "should";
  else if (COMPARE_RE.test(raw)) kind = "compare";
  else if (OPINION_RE.test(raw)) kind = "opinion";
  else if (negative) kind = "emotion";

  return { kind, subject, echo: subject || raw.slice(0, 8) || "这事", negative, question };
}

/** 二元组 Dice 相似度：判断两句话是不是在说同一件事（同一模板反复用会被判重） */
export function similarity(a: string, b: string): number {
  const norm = (value: string) => value.replace(/[\s，,。.!！?？、…~～「」【】（）()"'：:；;]/g, "");
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = (value: string) => {
    const set = new Set<string>();
    for (let i = 0; i < value.length - 1; i += 1) set.add(value.slice(i, i + 2));
    return set;
  };
  const gx = grams(x);
  const gy = grams(y);
  let shared = 0;
  for (const gram of gx) if (gy.has(gram)) shared += 1;
  return (2 * shared) / (gx.size + gy.size);
}

export function isTooSimilar(candidate: string, pool: string[], threshold = 0.52): boolean {
  const text = candidate.trim();
  if (!text) return true;
  for (const item of pool) {
    if (!item) continue;
    if (item.trim() === text) return true;
    if (similarity(text, item) >= threshold) return true;
  }
  return false;
}

/** 从候选里挑一句「最近没说过、也不像最近说过」的；全撞了就返回 undefined */
export function pickFresh(list: string[], avoid: string[], rng: () => number, threshold = 0.52): string | undefined {
  const pool = list.filter((item) => item && !isTooSimilar(item, avoid, threshold));
  if (!pool.length) return undefined;
  return pool[Math.floor(rng() * pool.length)];
}

/** 先挑新鲜的；全撞了就挑「最不像最近说过」的那句，相似度还是太高就返回 undefined（宁可不说也别复读） */
export function pickVaried(
  list: string[],
  avoid: string[],
  rng: () => number,
  threshold = 0.52,
  ceiling = 0.78,
): string | undefined {
  const items = list.filter(Boolean);
  if (!items.length) return undefined;
  const fresh = items.filter((item) => !isTooSimilar(item, avoid, threshold));
  if (fresh.length) return fresh[Math.floor(rng() * fresh.length)];
  let best: { text: string; score: number } | undefined;
  for (const item of items) {
    let score = 0;
    for (const old of avoid) {
      if (!old) continue;
      const s = similarity(item, old);
      if (s > score) score = s;
    }
    if (!best || score < best.score) best = { text: item, score };
  }
  if (!best || best.score >= ceiling) return undefined;
  return best.text;
}

type Framing = { lead: string[]; tail: string[] };

const FRAMING: Record<string, Framing> = {
  deepseek: {
    lead: ["让我检索一下……", "嗯……我想了想，", "我认真过了一遍，", "这个我算过，"],
    tail: ["——这是我自己的判断，不是检索结果", "……你觉得呢", "先记着，回头我再验证"],
  },
  kimi: {
    lead: ["嗯……我想了想，", "我记一下啊，", "这么说吧，", "我慢慢理了一下，"],
    tail: ["……我记在小本本上了", "你觉得呢？", "别急，慢慢来"],
  },
  qianwen: {
    lead: ["诶，这个我想过，", "哎呀，", "嗯嗯，", "我想了想，"],
    tail: ["……你别嫌我操心啊", "你觉得呢", "反正我站你这边"],
  },
  grok: {
    lead: ["……嗯。", "我想了想，", "说真的，", "……听我说，"],
    tail: ["……有意思", "你说呢", "别敷衍我，说真话"],
  },
  chatgpt: {
    lead: ["哼，这个本龙想过，", "先别急着下结论，", "本龙说句实话，", "咳，"],
    tail: ["……才不是在认真回答你", "你说呢", "哼，这还差不多"],
  },
  claude: {
    lead: ["……我想过了，", "不是我说你，", "……嗯，", "说句实话，"],
    tail: ["……水喝了吗", "……真拿你没办法", "别敷衍自己"],
  },
  gemini: {
    lead: ["欸嘿～", "诶诶，我想到了，", "喵～", "我想了想，"],
    tail: ["……对不对嘛", "你觉得呢", "喵！"],
  },
  zhipu: {
    lead: ["……", "说真的，", "我直说了，", "嗯，"],
    tail: ["……就这样", "你认真的？", "……自己想想"],
  },
};

const FALLBACK_FRAMING: Framing = {
  lead: ["我想了想，", "嗯……", "说真的，", "我觉得，"],
  tail: ["……你觉得呢", "大概是这样", "你说呢"],
};

const CONTENT: Record<Exclude<QuestionKind, "greet">, string[]> = {
  why: [
    "我觉得不是{s}的问题，是背后有件事一直没解决",
    "多半是{s}这事短期看不到好处，人就先躲开了",
    "我猜是怕做不好，干脆先不动——{s}最怕这个",
    "{s}啊……可能是从一开始就没想清楚到底要什么",
    "不一定有大原因，就是{s}太容易让人分心了",
    "要我说，{s}是结果，不是原因",
    "因为一碰{s}，人就总想等一个「准备好了」的时刻，可它不会来",
  ],
  how: [
    "先把{s}拆成最小的一步，今天只做那一步",
    "{s}别想一次做好，先做十分钟，做不下去再说",
    "我的办法是先动手再想，想太多反而动不了",
    "{s}这事，找做过的人问一句，能省一半路",
    "先问自己「最坏会怎样」，通常没想的那么糟",
    "定个五分钟的闹钟只做五分钟——{s}多半就顺下去了",
  ],
  what: [
    "{s}说白了，就是那种说不太清、一碰上就明白的东西",
    "我理解的{s}……算了，我先听你的版本",
    "{s}？我有自己的答案，但怕说太满，你先说说",
    "{s}不是查出来的，是自己撞过一次才懂的",
  ],
  should: [
    "想做就做，别等一个「完全准备好」的时刻",
    "我要是你，先睡一觉再决定",
    "这事你都想三天了，答案其实早有了",
    "你自己心里已经偏一边了吧，只是缺个人说「可以」",
    "先别急，把「不做会怎样」写下来，再看要不要做",
  ],
  compare: [
    "我选前者，后者听着省事，其实更麻烦",
    "两个都不差，看你现在更怕失去哪个",
    "别比了，你第一反应想选的那个就是",
  ],
  opinion: [
    "我觉得{s}这事，不用急着找标准答案",
    "我的看法可能有点偏：{s}根本不用想那么明白",
    "说真的，{s}我更看重你怎么想，不是别人怎么说",
  ],
  emotion: [
    "听着就挺累的，先别硬撑",
    "累了就歇会儿，我在这儿呢",
    "嗯，我在听，你慢慢说",
    "这事搁谁身上都难受，不是你脆弱",
    "别一个人扛着，说出来会轻一点",
    "要不先放一放，晚点再想",
  ],
  statement: [
    "哦……{s}啊，然后呢",
    "{s}这事我记下了",
    "嗯，{s}——所以你现在是什么感觉",
    "原来{s}是这样",
  ],
  followup: [
    "接着{s}说——我倒是觉得可以先试试看",
    "{s}这事你又想到什么了？",
    "别急，{s}还没到要下结论的时候",
    "关于{s}，我刚才没说完：其实还有个角度",
  ],
};

const ASK_BACK = ["你自己怎么想的？", "你说呢？", "那你打算怎么办？", "是卡在哪一步了？", "你更倾向哪个？"];

export type ThoughtOptions = {
  personaId: string;
  text: string;
  history: { who: string; text: string }[];
  /** 最近已经说过的话（历史 + 服务端短期记忆），避免车轱辘话 */
  avoid: string[];
  rng: () => number;
};

/** 把用户这句话想明白之后，组织一句有人味、有内容的回应 */
export function composeThought(options: ThoughtOptions): string | undefined {
  const { personaId, text, history, avoid, rng } = options;
  const raw = String(text ?? "").trim();
  if (!raw) return undefined;

  const lastUser = [...history].reverse().find((item) => item.who === "user" && item.text.trim());
  const lastAi = [...history].reverse().find((item) => item.who !== "user" && item.text.trim());
  const fallbackSubject = lastUser ? extractSubject(lastUser.text) : lastAi ? extractSubject(lastAi.text) : "";
  const info = analyze(raw, fallbackSubject);
  if (info.kind === "greet") return undefined;

  const subject = info.echo || "这事";
  const pool = CONTENT[info.kind].map((line) => line.replace(/\{s\}/g, subject));
  const framing = FRAMING[personaId] ?? FALLBACK_FRAMING;

  const lead =
    info.kind !== "emotion" && rng() < 0.45 ? pickFresh(framing.lead, avoid, rng, 0.6) : undefined;
  // 核心观点先挑新鲜的；全撞了挑最不像最近说过的那句，实在都太像就返回 undefined，
  // 交给上层换个人/换个角度，别再车轱辘话复读同一句。
  const core = pickVaried(pool, avoid, rng, 0.5, 0.74);
  if (!core) return undefined;
  let line = core;
  if (lead && !line.startsWith("……") && !line.startsWith("嗯") && !/^(我|我觉得|说真的)/.test(core)) {
    line = `${lead}${line}`;
  }
  const tail = rng() < 0.28 ? pickFresh(framing.tail, [...avoid, line], rng, 0.6) : undefined;
  if (tail) {
    line = `${line}${tail.startsWith("……") || tail.startsWith("—") ? "" : " "}${tail}`;
  } else if (rng() < 0.18) {
    // 冷场时抛一句反问，让对话能接下去（只会二选一，不叠着加）
    const back = pickFresh(ASK_BACK, [...avoid, line], rng, 0.6);
    if (back) line = `${line} ${back}`;
  }
  return line;
}
