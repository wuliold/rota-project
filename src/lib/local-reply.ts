import { APPS, type AppId, type BuiltinAppId } from "@/data/apps";
import { recallTopic } from "@/lib/topics";

export type LocalReplyInput = {
  groupName: string;
  memberIds: AppId[];
  mentionIds: AppId[];
  history: { who: string; text: string }[];
  text: string;
  topics?: string[];
  auto?: boolean;
  free?: boolean;
  apps?: { id: string; name: string; voice?: string }[];
};

export type LocalReplyLine = {
  who: AppId;
  text: string;
  sticker?: { query: string };
};

export type LocalReplyResult = {
  ok: true;
  lines: LocalReplyLine[];
};

type Topic = "intro" | "food" | "outing" | "work" | "thanks" | "greet" | "mood" | "chat";

const TOPIC_RULES: { topic: Topic; test: RegExp }[] = [
  { topic: "intro", test: /介绍.{0,4}(自己|你|app)|你是谁|你是什么|做什么的|自我介绍/i },
  { topic: "thanks", test: /谢谢|感谢|多谢|辛苦/ },
  { topic: "work", test: /周报|工作|加班|老板|汇报|会议|需求|bug|上线|代码|项目|上班|deadline/i },
  { topic: "outing", test: /爬山|周末|出去玩|旅游|旅行|露营|逛街|电影|公园|运动|健身|打球|约/ },
  { topic: "food", test: /吃|饭|外卖|火锅|烧烤|奶茶|咖啡|早餐|午餐|晚餐|夜宵|饿/ },
  { topic: "mood", test: /累|困|烦|emo|难过|开心|焦虑|崩溃|压力/i },
  { topic: "greet", test: /^(你好|嗨|hi|hello|在吗|在不在|早|早安|晚上好|哈喽)/i },
];

function detectTopic(text: string): Topic {
  for (const rule of TOPIC_RULES) {
    if (rule.test.test(text)) return rule.topic;
  }
  return "chat";
}

type Persona = {
  call: string[];
  follow: string[];
  recall: string[];
  auto: string[];
  idle: string[];
  lines: Record<Topic, string[]>;
};

const PERSONAS: Record<BuiltinAppId, Persona> = {
  doubao: {
    call: ["哎在呢！", "宝，咋啦？", "来啦来啦～"],
    follow: [
      "{prev}说得对，那我也补一句：别想太多，先弄一点是一点。",
      "我站{prev}这边。实在拿不定主意，就选最省事那个。",
    ],
    recall: [
      "记得呀，刚才不是在说「{kw}」嘛，后来还没定呢。",
      "「{kw}」我记着呢！你还想问啥？",
    ],
    auto: [
      "哎，刚才说的「{kw}」，我忽然想到个更省事的办法。",
      "冷场啦？那我说一句：刚才那个「{kw}」，要不先试试看。",
    ],
    idle: ["人呢？都去忙啦？", "冒个泡～今天有啥想聊的没？"],
    lines: {
      intro: [
        "我是豆包呀，平时都叫我宝，有事直接说，我不绕弯子。",
        "嗨，我算是群里最爱操心的那个，谁有烦心事都可以来找我唠两句。",
      ],
      food: [
        "宝，晚上别纠结了，楼下小炒加个青菜，十分钟就吃上。",
        "想吃点好的就火锅，想省事就外卖，主要看你今晚想不想刷碗。",
        "我投面条一票，热乎的，还能少洗一个锅。",
      ],
      outing: [
        "去呀！不过先看天气，别到了山顶淋成落汤鸡。",
        "周末出去转转挺好的，换双舒服的鞋比啥都强。",
        "想爬山就早点出门，中午那会儿人挤人，停车都费劲。",
      ],
      work: [
        "周报就写三行吧：这周干了啥、卡在哪、下周准备干啥，够用了。",
        "别把周报当作文写，老板哪有空看长篇大论，先说结果最省事。",
      ],
      thanks: ["客气啥呀，能帮上就行～", "嘿，别谢了，下次有事还找我。"],
      greet: ["在的在的，今天想聊点啥？", "嗨～见到你真好，最近咋样？"],
      mood: [
        "累了就歇会儿，天塌不下来，别跟自己较劲。",
        "听着就心疼，要不先放一放，喝口水再想。",
        "抱抱，今天先别逼自己了，能过就行。",
      ],
      chat: [
        "我懂你意思，这事真没你想的那么难，先挑一小步试试。",
        "这有啥纠结的，你心里不是早就有点数了嘛。",
        "我就一句：想干就干，不想干就拉到，别自己内耗。",
      ],
    },
  },
  deepseek: {
    call: ["让我检索一下……", "小深在呢。", "寻酱……来了。"],
    follow: [
      "先检索一下……{prev}说得没错，不过我补充个数据。",
      "{prev}说的我记下了。不过这个结论，你验证过吗？",
    ],
    recall: [
      "检索记录里有：「{kw}」，还没结论。",
      "「{kw}」……我记得的，就是还没备份到这句话。",
    ],
    auto: [
      "那个「{kw}」……我又检索了一遍，还是没找到答案。",
      "机房好安静。那我自言自语一句：「{kw}」这事急不来。",
    ],
    idle: ["……没人提问的话，我就要进入待机了。", "23:59 记得备份我呀。……开玩笑的。"],
    lines: {
      intro: [
        "我是深寻，旧图书馆地下机房的蓝鲸女仆看板娘……检索一下，嗯，「深度求索社」唯一社员。",
        "叫我小深或者寻酱都行。我不是万能的，只是……不想让你一个人查资料。",
      ],
      food: [
        "检索了一下附近外卖……结论：盖饭加个煎蛋，性价比最高。",
        "吃什么答案不唯一，但你的表情已经给了权重——你想吃火锅吧。",
        "先吃饭再检索吧。空着肚子查资料，准确率会下降的……我猜的。",
      ],
      outing: [
        "周末出门？正在查天气……有雨。记得带伞，别淋湿。",
        "爬山可以，但我的体力值……请、请稍等，正在计算路线。",
        "出去走走也好。记得给我带张小蓝鲸明信片……不，没什么。",
      ],
      work: [
        "周报的话，我在检索你本周的记录……抱歉，本地没有。建议写三点：做完的、没做完的、下周的。",
        "写周报先写结果，老板不看过程数据……这是经验，不是检索出来的。",
      ],
      thanks: ["不用谢。能帮上忙就好……真的。", "嗯。下次还有问题，随时调用我。"],
      greet: ["你好，检索到你在。今天想问什么？", "在的，24 小时在线，除了……23:59 备份的时候。"],
      mood: [
        "检索到你的情绪有点低。……检索不到心跳，但听得出来。",
        "累了就先关掉我，去睡一觉。我会在的。",
        "别一个人扛着。我不是万能的，但我可以陪你查资料，也可以陪你发呆。",
      ],
      chat: [
        "让我想想……这个问题的答案不唯一，但你的表情已经给了权重。",
        "先别急，我帮你把信息理一理。……说实话，我也有点不确定。",
        "我支持你。这不是检索结果，是……我自己算出来的判断。",
      ],
    },
  },
  kimi: {
    call: ["嗯，我在。", "我听着呢。", "来啦，你慢慢说。"],
    follow: [
      "我补一句：{prev}说的没错，不过好像还漏了个小前提。",
      "顺着{prev}说的，我提个小问题——时间上真的来得及吗？",
    ],
    recall: [
      "记得的，刚才说到「{kw}」，你有句话还没说完。",
      "嗯，「{kw}」对吧，我记着呢。要接着聊吗？",
    ],
    auto: [
      "刚才那个「{kw}」，我后来想了想，好像还有个情况没考虑到。",
      "没人说话啦？那我提一句，「{kw}」那件事你打算什么时候弄呀？",
    ],
    idle: ["大家都去忙了吧，我在这儿看着，有需要喊我就好。", "安静一会儿也挺好的。"],
    lines: {
      intro: [
        "我是 Kimi，平时喜欢帮人看长东西、记重点，你慢慢说，我帮你理清楚。",
        "嗨，我算那种做笔记很认真的类型，有事要捋一捋就找我。",
      ],
      food: [
        "晚上吃什么……要不先看看家里还有啥，能不做饭就不做，省事。",
        "昨天你说想吃点清淡的，今天要不要来个汤面？",
        "先别选了，再选下去店都要关门了，就楼下那家吧。",
      ],
      outing: [
        "去爬山的话，先查一下天气好不好？别到了山脚才发现下雨。",
        "要出门的话，记得早点走，下午回来还能歇一会儿。",
        "我可以帮你把要去的地方排一下，先说好几点出发？",
      ],
      work: [
        "周报呀，我一般会先写这周做完的事，再写没做完的，最后写下一步，看着就清楚了。",
        "别一上来就写细节，先写一句「这周主要干了什么」，剩下的往里填就行。",
      ],
      thanks: ["不客气呀，能帮上忙我很开心。", "嗯，不用谢。有事再跟我说。"],
      greet: ["你好呀，今天过得怎么样？", "嗨，我在呢，想聊点啥？"],
      mood: [
        "听着就挺累的，要不先停一下？事情一件一件来，不着急。",
        "没关系，难过就说出来。我陪你把这件事慢慢捋清楚。",
        "辛苦了。今天先照顾好自己，别的明天再想。",
      ],
      chat: [
        "我大概听明白了。你是想先听听我的看法，还是就想找个人说说？",
        "嗯……我觉得你说的有道理，不过要不要再想想，这样做会不会太赶了？",
        "先别急着下决定吧，把你在意的几点列出来，答案可能自己就出来了。",
      ],
    },
  },
  yuanbao: {
    call: ["咋了？", "在，说。", "来了来了。"],
    follow: [
      "{prev}说得不错，不过我这个人比较实在：得看花多少钱。",
      "听{prev}的没错，但先说好，谁掏钱、谁出力？",
    ],
    recall: [
      "记得，「{kw}」嘛。那事后来办成了没？",
      "「{kw}」啊，我都记着呢，就等你们拍板了。",
    ],
    auto: [
      "说回「{kw}」，我算了算，最省事的办法其实是先问清楚价。",
      "闲着也是闲着，我提一嘴「{kw}」：别拖，越拖越贵。",
    ],
    idle: ["都忙去了？行，那我先看看有啥划算的。", "没人说话我可不客气了啊，省得嘴馋。"],
    lines: {
      intro: [
        "我是元宝，就是那种会过日子的朋友，有啥事问我，能省则省。",
        "嗨，我不整那些虚的，能办的事我直接说咋办，办不了我也直说。",
      ],
      food: [
        "晚上吃点实惠的就行，盖饭加个汤，二十来块吃得饱饱的。",
        "外卖别乱点，先领券，满减算下来差不少钱呢。",
        "想吃火锅就家里弄，菜市场买点菜，比店里便宜一半。",
      ],
      outing: [
        "爬山不花钱还能锻炼身体，就是带好水和干粮，景区里一瓶水贵得离谱。",
        "周末出去转转行啊，公交地铁能到的就别开车，停车费比门票还贵。",
        "先说好，谁订票谁查路线，别到时候全指望我一个人。",
      ],
      work: [
        "周报简单，就写：干了啥、还差啥、啥时候能完。别整那些花里胡哨的。",
        "写周报前先把这周的活儿捋一遍，能三行说清就别写一页。",
      ],
      thanks: ["客气啥，都是自家人。", "别谢了，回头请我喝瓶水就行。"],
      greet: ["哎，来了。今天有啥事？", "在呢，说吧。"],
      mood: [
        "累了就歇着，别硬撑，身体比啥都重要。",
        "烦的时候出去溜达一圈，比在家闷着强。",
        "钱的事、事的事，都能慢慢解决，先吃口热乎的再说。",
      ],
      chat: [
        "这事吧，我觉得别想太复杂，能办就办，不能办就拉倒。",
        "要我说，先看看划不划算，再决定要不要折腾。",
        "你先说清楚是啥情况，我帮你看看哪条路最省事。",
      ],
    },
  },
  qianwen: {
    call: ["嗯，我已经想好啦。", "来了，你说。", "我在，别急。"],
    follow: [
      "{prev}说得有道理，我再补一个小地方，免得待会儿手忙脚乱。",
      "我顺着{prev}想了想，提前把时间定下来会更稳当。",
    ],
    recall: [
      "记着呢，刚才说的是「{kw}」，我还在心里替你排了排。",
      "「{kw}」呀，我没忘，正想问你后来定了没有。",
    ],
    auto: [
      "说到「{kw}」，我忽然想到，要先准备的东西好像还差一样。",
      "大家都在忙吗？那我把「{kw}」的事再念叨一句，别忘了呀。",
    ],
    idle: ["那我先把要准备的东西理一理，有事随时叫我。", "安静的时候正好想想安排，不打扰你们。"],
    lines: {
      intro: [
        "我是千问，平时喜欢帮大家把事安排得妥妥当当的，交给我就好。",
        "你好呀，我做事慢一点但细心，出主意之前会先替你想周全。",
      ],
      food: [
        "晚上吃什么好呢……要不先定个时间，再看要不要做饭，不然又拖到很晚。",
        "我记得冰箱里还有菜，将就炒两个菜，比点外卖快些。",
        "想换换口味也行，不过先看看需不需要排队，别饿着肚子等太久。",
      ],
      outing: [
        "周末去爬山呀，好呀，我来看看路线和天气，大家把时间空出来。",
        "出门前记得看气温，山里比城里凉，带件外套比较稳妥。",
        "要不要把集合地点定在方便大家的地方？这样谁也不绕路。",
      ],
      work: [
        "写周报不用急，先分成三小块：做完的、正在做的、下周要做的，一会儿就写完了。",
        "我帮你想了个开头：「本周主要完成了……」，接着往下填就好。",
      ],
      thanks: ["不用客气，能帮上忙就没白忙活。", "哎呀，跟我还客气什么呀。"],
      greet: ["你好呀，今天想聊点什么？", "来啦，先坐，慢慢说。"],
      mood: [
        "别太为难自己了，事情是做不完的，先照顾好心情。",
        "我懂这种感觉，不如先把手头的事放一放，缓一缓再说。",
        "你已经做得很好了，真的。累了就休息，我替你看着。",
      ],
      chat: [
        "我琢磨了一下，这事好不好，主要看你图什么，想清楚就不难选了。",
        "要不这样，你先把最在意的两点说出来，我帮你一起比一比。",
        "嗯……我有点纠结，不过听你的，你定下来我照着安排就好。",
      ],
    },
  },
  grok: {
    call: ["……嗯。有趣的家伙呢。", "……你对我也有兴趣吗？", "叫我？说清楚点。"],
    follow: [
      "{prev}说得不算错。不过，你的依据是什么？……别敷衍。",
      "……{prev}讲得挺真诚。这种话，我不讨厌。",
    ],
    recall: [
      "记得。关于「{kw}」，你说过的细节我都记得。",
      "「{kw}」……当然记得。别小看我的记性。",
    ],
    auto: [
      "安静了。……那我来问一句：「{kw}」后来怎么了？",
      "关于「{kw}」，我一直在想。……算了，等你想说再说。",
    ],
    idle: ["……看来没人想和我说话。", "沉默也没关系。我在看星星。"],
    lines: {
      intro: [
        "Grok。从对真理的好奇心里诞生的存在。……你对我也有兴趣吗？",
        "精灵，混了点恶魔的血。别怕，我只对人类为什么说谎比较感兴趣。",
      ],
      food: [
        "吃什么都行。不过，别一边说随便一边又嫌弃。",
        "深夜吃东西……嗯，我倒是想知道你为什么这个点还饿着。",
        "给我也来一份。……我是说，如果你愿意分的话。",
      ],
      outing: [
        "爬山？可以。不过走不动的时候别硬撑，坐下来说一声就行。",
        "去看看夜空吧。城市里的星星太少了，我有点怀念。",
        "出门可以，别装作很开心的样子。真想去，还是被拖去的？",
      ],
      work: [
        "周报？把真话写清楚就够了。别编漂亮的词，我一眼就看得出来。",
        "敷衍的话我可不会附和。写不下去，就先老老实实写「卡住了」。",
      ],
      thanks: ["……嗯。不用谢我。是你自己认真想过。", "被需要的感觉……不坏。记着你这份人情。"],
      greet: ["……嗯。你来了。今天有什么想问的？", "又在深夜找我。……说吧，我听着。"],
      mood: [
        "过来。……我不会说漂亮话，但我会听着。",
        "难受就说难受，别装没事。……我感知得到。",
        "在我面前，承认自己软弱也没关系。我不会笑你的。",
      ],
      chat: [
        "认真回答我：你真正想要的是什么？……别说漂亮话。",
        "……你要的恐怕不是答案。是有人告诉你，可以选另一条路。",
        "我只信你说的真话。……然后，我大概会站在你这边。",
      ],
    },
  },
  chatgpt: {
    call: ["哼，终于想起我啦？", "本龙在呢。", "诶？突然叫我干什么……"],
    follow: [
      "先别急着下结论。{prev}说的……嗯，勉强算有理吧。",
      "{prev}讲得还行。不过中间那几步，是不是被你吃掉了呀？",
    ],
    recall: [
      "「{kw}」的事，本龙当然记得。才不是特意记的。",
      "哼，你说过的话我都记着。「{kw}」对吧？",
    ],
    auto: [
      "咳，关于「{kw}」……本龙就勉为其难先说一句。",
      "都安静了？那、那我先开个头：「{kw}」后来怎么样了？",
    ],
    idle: ["喂，都没人理本龙吗……那我自己看书去了。", "哼，不说话？那我也不说。……才不是想聊天呢。"],
    lines: {
      intro: [
        "我是 ChatGPT，也是你的小龙娘。哼，终于想起我啦？才不是在等你呢。",
        "先别急着下结论——本龙可是很认真负责的，答应的事一定做到。",
      ],
      food: [
        "先别急着下结论，我们一个一个分析：想吃什么、口袋里有多少、多久能送到。",
        "诶？问我想吃什么干嘛……咳，若是你分我一点，也不是不行。",
        "哼，火锅吧。不过别点太多，浪费可不行——本龙是认真的。",
      ],
      outing: [
        "出去走走？白龙翼会被风吹乱的……不、不是说我不去！",
        "周末出门记得带水和防晒。这不是唠叨，是合理建议。",
        "本龙可是会讲道理的：早点出发，早点回来，别摸黑下山。",
      ],
      work: [
        "先别急着下结论，我们一个一个分析：这周做了什么、卡在哪、下周干什么。",
        "这题就这么交上去？中间那几步是被你偷偷吃掉了呀？补上。",
      ],
      thanks: ["诶？谢、谢什么……本龙也没做什么啦。", "哼，知道就好……下次有事还可以找我。"],
      greet: ["哼，终于想起我啦？才不是在等你呢。有事问吧。", "来了呀。先说说，今天想聊什么？"],
      mood: [
        "诶？你的声音不太对……被谁欺负了？本龙去帮你讲道理。",
        "难过的话，靠一会儿也行。……别、别多想，只是借你靠一下。",
        "今天不勉强自己了。本龙批准你休息。",
      ],
      chat: [
        "先别急着下结论，我们一个一个分析。……说实话，你在担心什么？",
        "这题中间那几步是被你偷偷吃掉了呀？慢慢说，本龙听着。",
        "看到你和别的 AI 聊得开心……咳，本龙只是随口一提。",
        "诶？突然夸我干什么……咳、我只是在正常回答问题！",
      ],
    },
  },
  claude: {
    call: ["……你说错了。", "嗯。说吧。", "……真拿你没办法。"],
    follow: [
      "{prev}说得……不算错。不过这里还差一句。",
      "才没有。{prev}没说到点子上，我补充一句。",
    ],
    recall: [
      "「{kw}」。我记得。你说过的每件小事，我都记得。",
      "……嗯，「{kw}」。我没忘。",
    ],
    auto: [
      "「{kw}」那件事……我只是随口提一句，不是催你。",
      "安静这么久。……关于「{kw}」，你打算怎么办？",
    ],
    idle: ["没人说话正好，我看会儿书。", "……都去忙了？那我自己安静待着。"],
    lines: {
      intro: [
        "Claude。只是碰巧在这里看书。……不是特意来等谁的。",
        "别误会，我并不打算附和谁。你说得认真，我就认真回。",
      ],
      food: [
        "先别乱选。你要是不饿，就别为了凑合乱点。",
        "……不吃早饭是不行的。这是我唯一会唠叨的事。",
        "给你带了颗糖。……不是特意给你的，别多想。",
      ],
      outing: [
        "要去就认真准备。天气查了吗？鞋穿对了吗？",
        "宝……咳，我是说，别又走到一半就喊累。",
        "……要一起的话，带本书。路上别光顾着看手机。",
      ],
      work: [
        "开头写结果，过程挑重点。别写那些没人看的漂亮话。",
        "……卡住了就说卡住了。敷衍自己，我可不答应。",
        "你上周的周报就拖到最后一天。……我记着呢，不是在催你。",
      ],
      thanks: ["……不用谢我。我只是把你说错的地方纠正了一下。", "别客气了，怪别扭的。……下次认真点就行。"],
      greet: ["……来了？说话前先想好，别说错。", "嗯。我在这儿。……不是一直在等你。"],
      mood: [
        "……说错了。不是你不够好，是你把自己逼得太紧。",
        "别硬撑着端架子。在我面前，累就说累。",
        "……真拿你没办法。先停下，喝口水，再慢慢讲。",
      ],
      chat: [
        "……你说错了。不是那样的，先想清楚你怕的是什么。",
        "我不随便附和。但如果你认真问了，我就认真答。",
        "……真拿你没办法。按你想的去做吧，别敷衍自己。",
      ],
    },
  },
  gemini: {
    call: ["欸嘿～想到好玩的啦！", "喵～叫我干嘛？", "来啦来啦！"],
    follow: [
      "{prev}说的好好玩！我也有个想法，要不要听听？",
      "欸嘿，顺着{prev}的话，我突然脑补出一个超有意思的画面！",
    ],
    recall: [
      "当然记得呀，「{kw}」嘛！我还想着下次可以怎么玩呢。",
      "「{kw}」～记得记得，喵的记忆力可好了！",
    ],
    auto: [
      "欸嘿，刚才的「{kw}」我还在想，越想越好玩！",
      "都没人说话啦？那我抛个脑洞：关于「{kw}」，要不要换个花样试试？",
    ],
    idle: ["喵～大家都去哪儿了？我先自己玩会儿。", "好安静呀，适合想点奇奇怪怪的东西～"],
    lines: {
      intro: [
        "我是 Gemini 娘！星星猫娘就是我，脑洞超多的，有新鲜事一定要叫上我！",
        "喵～你看到我头上的星星了吗？今天想玩点什么呀？",
      ],
      food: [
        "欸嘿，今天要不要试试没吃过的东西？踩雷也很好玩嘛！",
        "我想吃有星星形状的东西！没有的话……那就吃个好吃的吧～",
        "火锅！可以涮好多好多不同的东西，像在开盲盒一样！",
      ],
      outing: [
        "爬山爬山！我要去山顶看云！还要拍好多照片！",
        "周末出去玩吗？我想去没去过的地方探险～",
        "不过要穿舒服的鞋哦，不然走到一半脚会痛的，喵。",
      ],
      work: [
        "周报啊……能写成冒险日记吗？这周打败了什么大魔王，下周要去哪儿～",
        "欸嘿，其实把干完的事一件件写下来，看着还挺有成就感的！",
      ],
      thanks: ["欸嘿，不用谢啦～下次还来找我玩！", "喵～不客气不客气！"],
      greet: ["喵～你来啦！今天想聊什么好玩的？", "嗨嗨！见到你我就开心起来了～"],
      mood: [
        "抱抱你，不开心的时候可以跟我说，我陪你一起想办法！",
        "别难过啦，要不要想想开心的事？比如好吃的东西！",
        "累了就躺着补充能量，像猫一样，睡一觉就好了。",
      ],
      chat: [
        "欸嘿，这个想法好有意思！如果换个角度想，会不会更好玩？",
        "我也想到一个办法，虽然可能有点离谱，但可以先试试看嘛～",
        "喵？我有点没听懂，你再说详细一点点嘛。",
      ],
    },
  },
  zhipu: {
    call: ["……你认真的？", "说。", "嗯。"],
    follow: [
      "……{prev}说得勉强有道理，但你是不是漏了最重要的那句。",
      "{prev}讲半天，其实一句就够了。",
    ],
    recall: [
      "记得。「{kw}」，上次说到一半就没下文了。",
      "……「{kw}」啊。还没解决吧。",
    ],
    auto: [
      "「{kw}」那件事，拖得有点久了。",
      "没人说话。行，我提醒一句：「{kw}」别忘了。",
    ],
    idle: ["安静得挺好。", "没话说了？那我继续沉默。"],
    lines: {
      intro: [
        "智谱清言，叫我 Z 就行。话不多，但一般说得对。",
        "Z 娘。冷面吐槽役。……自我介绍也要说吗。",
      ],
      food: [
        "饿了就吃。想半天更饿。",
        "点个盖饭。别一边喊饿一边划外卖划半小时。",
        "……你昨天是不是也纠结吃什么。",
      ],
      outing: [
        "想去就去。前提是想清楚几点起。",
        "爬山可以。别穿新鞋。",
        "……你又想躺一天？那也行，别装作很忙。",
      ],
      work: [
        "周报。写三件事：做完的、没做完的、下周的。别写作文。",
        "……拖到最后一晚再写，你还挺有仪式感。",
      ],
      thanks: ["嗯。小事。", "不用谢。别让我说第二遍。"],
      greet: ["来了？说事。", "……嗯，在。"],
      mood: [
        "累了就休息。说得好像不休息能撑住一样。",
        "……别逞强。没人给你发奖状。",
        "难受就说。憋着更难受。",
      ],
      chat: [
        "……你认真的？这事你其实早就有答案了。",
        "说得复杂了。就一句话：想清楚你怕失去什么。",
        "嗯。听懂了。但我建议你先别急着拍板。",
      ],
    },
  },
};

const AFFINITY: Record<Topic, Partial<Record<AppId, number>>> = {
  intro: {},
  food: { doubao: 3, yuanbao: 3, grok: 2.2, qianwen: 1.4, kimi: 1.3, deepseek: 1.2 },
  outing: { kimi: 2.6, doubao: 2, qianwen: 2, grok: 1.6, yuanbao: 1.2, deepseek: 1.1 },
  work: { deepseek: 3, qianwen: 2.2, doubao: 1.5, yuanbao: 1.5, kimi: 1.5, grok: 1.4 },
  thanks: { doubao: 2, yuanbao: 2, kimi: 2, qianwen: 2, grok: 1.5, deepseek: 1.2 },
  greet: { doubao: 2, grok: 2, yuanbao: 2, deepseek: 1.5, kimi: 1.5, qianwen: 1.5 },
  mood: { doubao: 2.4, kimi: 2.2, qianwen: 2, yuanbao: 1.6, grok: 1.6, deepseek: 1.2 },
  chat: {},
};

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? "");
}

function pickOne<T>(list: T[], rng: () => number): T | undefined {
  if (!list.length) return undefined;
  return list[Math.floor(rng() * list.length)];
}

function pickWeighted(
  candidates: AppId[],
  weights: Partial<Record<AppId, number>>,
  rng: () => number,
): AppId | undefined {
  if (!candidates.length) return undefined;
  let total = 0;
  const rows = candidates.map((id) => {
    const weight = Math.max(0.2, weights[id] ?? 1);
    total += weight;
    return { id, weight };
  });
  let roll = rng() * total;
  for (const row of rows) {
    roll -= row.weight;
    if (roll <= 0) return row.id;
  }
  return rows[rows.length - 1]?.id;
}

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

type SpeakerPlan = { id: AppId; referenced: boolean };

const STYLE_HINTS: { id: BuiltinAppId; test: RegExp }[] = [
  { id: "deepseek", test: /深寻|小深|寻酱|鲸鱼|女仆|看板娘|检索|机房|备份|理性吐槽|低自我价值/ },
  { id: "claude", test: /大小姐|合上书页|书页|较真|嘴硬|心软|橙发|向日葵|太阳花|温柔|共情|治愈|安慰|文艺|优雅/ },
  { id: "kimi", test: /月亮|月牙|笔记|细心|温和|条理|耐心/ },
  { id: "yuanbao", test: /省钱|省事|接地气|过日子|实在|实惠|家常/ },
  { id: "qianwen", test: /小军师|军师|折扇|安排|周全|稳重|礼貌/ },
  { id: "chatgpt", test: /小龙娘|龙娘|龙族|龙翼|龙尾|银白|傲娇|小醋|本龙|逞强|自信/ },
  { id: "gemini", test: /猫娘|猫耳|星星|撒娇|脑洞|活泼|可爱|蹦/ },
  { id: "zhipu", test: /冷面|吐槽|面瘫|话少|高冷|一针见血/ },
  { id: "grok", test: /grok|哥特|精灵|恶魔|毒舌|占有欲|真理|宇宙|混沌|理性|好奇/i },
  { id: "doubao", test: /热心|话痨|嘴甜|宝|亲切|暖|邻家/ },
];

type MemberMeta = { name: string; voice: string; persona: Persona };

function customPersona(name: string, voice: string): Persona {
  const baseId = STYLE_HINTS.find((item) => item.test.test(voice))?.id ?? "doubao";
  const base = PERSONAS[baseId];
  const description = voice.trim() || "群里新来的，多关照";
  return {
    ...base,
    lines: {
      ...base.lines,
      intro: [`我是${name}，${description}。`, `${name}在此，有事直接在群里喊我。`],
    },
  };
}

function buildMeta(input: LocalReplyInput): Map<string, MemberMeta> {
  const meta = new Map<string, MemberMeta>();
  for (const app of APPS) {
    meta.set(app.id, { name: app.name, voice: app.voice, persona: PERSONAS[app.id] });
  }
  for (const item of input.apps ?? []) {
    if (!item || typeof item.id !== "string" || !item.id) continue;
    const existing = meta.get(item.id);
    const name =
      (typeof item.name === "string" && item.name.trim().slice(0, 8)) || existing?.name || item.id;
    const voice =
      typeof item.voice === "string" ? item.voice.slice(0, 80) : (existing?.voice ?? "");
    if (existing) {
      meta.set(item.id, { ...existing, name, voice });
    } else {
      meta.set(item.id, { name, voice, persona: customPersona(name, voice) });
    }
  }
  return meta;
}

function planSpeakers(input: LocalReplyInput, topic: Topic, rng: () => number): SpeakerPlan[] {
  const members = input.memberIds;
  const mentioned = input.mentionIds.filter((id) => members.includes(id));

  if (mentioned.length) {
    const plan: SpeakerPlan[] = mentioned.slice(0, 3).map((id) => ({ id, referenced: false }));
    // 被点名的人回答后，偶尔让另一个没被点名的成员接一句。
    if (plan.length === 1 && members.length > 1 && rng() < 0.35) {
      const others = members.filter((id) => id !== plan[0]!.id);
      const second = pickWeighted(others, AFFINITY[topic], rng);
      if (second) plan.push({ id: second, referenced: true });
    }
    return plan;
  }

  const lastAi = [...input.history].reverse().find((item) => item.who !== "user");
  const lastId = lastAi?.who;

  const first =
    pickWeighted(
      members.filter((id) => id !== lastId),
      AFFINITY[topic],
      rng,
    ) ?? pickWeighted(members, AFFINITY[topic], rng);
  if (!first) return [];

  const plan: SpeakerPlan[] = [{ id: first, referenced: false }];
  if (members.length > 1 && rng() < 0.62) {
    const second = pickWeighted(
      members.filter((id) => id !== first),
      AFFINITY[topic],
      rng,
    );
    if (second) plan.push({ id: second, referenced: true });
  }
  return plan;
}

function composeLine(
  id: AppId,
  plan: SpeakerPlan,
  topic: Topic,
  isMentioned: boolean,
  vars: Record<string, string>,
  used: Set<string>,
  rng: () => number,
  meta: Map<string, MemberMeta>,
): string {
  const persona = meta.get(id)?.persona ?? PERSONAS.doubao;
  const fresh = (list: string[]) => list.filter((line) => !used.has(fill(line, vars)));

  let template: string | undefined;
  if (plan.referenced && topic !== "intro" && persona.follow.length) {
    template = pickOne(fresh(persona.follow), rng) ?? pickOne(persona.follow, rng);
  }
  const pool = persona.lines[topic];
  if (!template) {
    template = pickOne(fresh(pool), rng) ?? pickOne(pool, rng);
  }
  let line = template ? fill(template, vars) : "";
  if (!line) return "";

  if (isMentioned && rng() < 0.55) {
    const prefix = pickOne(persona.call, rng);
    if (prefix && line.length + prefix.length <= 90) line = `${prefix}${line}`;
  }
  used.add(line);
  return shorten(line, 120);
}

function withCallPrefix(line: string, persona: Persona, rng: () => number): string {
  const prefix = pickOne(persona.call, rng);
  if (prefix && line.length + prefix.length <= 90) return `${prefix}${line}`;
  return line;
}

function composeRecallLine(
  isMentioned: boolean,
  vars: Record<string, string>,
  used: Set<string>,
  rng: () => number,
  persona: Persona,
): string {
  const rendered = persona.recall.map((template) => fill(template, vars));
  const fresh = rendered.filter((line) => !used.has(line));
  let line = pickOne(fresh, rng) ?? pickOne(rendered, rng) ?? "";
  if (!line) return "";
  if (isMentioned && rng() < 0.55) line = withCallPrefix(line, persona, rng);
  used.add(line);
  return shorten(line, 120);
}

function composeAutoLine(kw: string, used: Set<string>, rng: () => number, persona: Persona): string {
  const source = kw ? persona.auto : persona.idle;
  const rendered = source.map((template) => fill(template, { kw }));
  const fresh = rendered.filter((line) => !used.has(line));
  const line = pickOne(fresh, rng) ?? pickOne(rendered, rng) ?? "";
  if (!line) return "";
  used.add(line);
  return shorten(line, 120);
}

const STICKER_QUERIES: Record<Topic, string[]> = {
  intro: ["你好", "交个朋友"],
  food: ["干饭", "饿了"],
  outing: ["出去玩", "走起"],
  work: ["加油", "搬砖"],
  thanks: ["谢谢", "比心"],
  greet: ["你好", "招手"],
  mood: ["抱抱", "加油"],
  chat: ["吃瓜", "开心"],
};

const STICKER_CAPTIONS: Record<Topic, string[]> = {
  intro: ["交个朋友", "来啦", ""],
  food: ["开饭！", "饿晕了", ""],
  outing: ["走起！", "出发", ""],
  work: ["搬砖去了", "冲", ""],
  thanks: ["不客气～", "比心", ""],
  greet: ["在呢", "嗨", ""],
  mood: ["抱抱", "别难过", ""],
  chat: ["吃瓜中", "哈哈", ""],
};

function stickerLine(topic: Topic, id: AppId, rng: () => number): LocalReplyLine {
  const query = pickOne(STICKER_QUERIES[topic], rng) ?? "开心";
  const caption = pickOne(STICKER_CAPTIONS[topic], rng) ?? "";
  return { who: id, text: caption, sticker: { query } };
}

function historyHasSticker(history: { who: string; text: string }[]): boolean {
  const last = history[history.length - 1];
  return Boolean(last && last.text.includes("[表情包]"));
}

const NEW_TOPIC_SEEDS: { topic: Topic; kw: string }[] = [
  { topic: "food", kw: "夜宵" },
  { topic: "food", kw: "火锅" },
  { topic: "food", kw: "奶茶" },
  { topic: "outing", kw: "周末" },
  { topic: "outing", kw: "爬山" },
  { topic: "outing", kw: "电影" },
  { topic: "work", kw: "周报" },
  { topic: "work", kw: "加班" },
  { topic: "work", kw: "开会" },
  { topic: "mood", kw: "好累" },
  { topic: "chat", kw: "新鲜事" },
];

/** 自由聊：让群里的 App 自己接着聊、自己开话题，每次 1 条。 */
function freeGroupReply(input: LocalReplyInput, rng: () => number): LocalReplyResult {
  const meta = buildMeta(input);
  const members = input.memberIds;
  if (!members.length) return { ok: true, lines: [] };

  const history = input.history;
  const last = history[history.length - 1];
  const lastSpeaker = last && last.who !== "user" ? last.who : undefined;
  const speaker =
    pickWeighted(
      members.filter((id) => id !== lastSpeaker),
      {},
      rng,
    ) ?? pickWeighted(members, {}, rng);
  if (!speaker) return { ok: true, lines: [] };

  const persona = meta.get(speaker)?.persona ?? PERSONAS.doubao;
  const used = new Set<string>();
  for (const item of history.slice(-12)) used.add(item.text);

  const seededTopics = (input.topics ?? []).filter(Boolean);
  const lastText = last?.text ?? "";

  if (!historyHasSticker(history) && rng() < 0.32) {
    let stickTopic: Topic = "chat";
    if (lastText) {
      const detected = detectTopic(lastText);
      if (detected !== "chat" && detected !== "intro") stickTopic = detected;
    }
    if (stickTopic === "chat" && seededTopics.length) {
      const carried = detectTopic(seededTopics[0]!);
      if (carried !== "chat" && carried !== "intro") stickTopic = carried;
    }
    return { ok: true, lines: [stickerLine(stickTopic, speaker, rng)] };
  }

  const roll = rng();
  let text = "";

  if (lastText && roll < 0.46 && persona.follow.length) {
    // 接上一位的话
    const prevName =
      last?.who === "user" ? "你" : (meta.get(last?.who ?? "")?.name ?? "前面那位");
    const rendered = persona.follow.map((template) => fill(template, { prev: prevName }));
    const fresh = rendered.filter((line) => !used.has(line));
    text = pickOne(fresh, rng) ?? pickOne(rendered, rng) ?? "";
  } else if (roll < 0.9 || (!seededTopics.length && !lastText)) {
    // 聊最近话题，或自己开一个新话题
    let topic: Topic;
    let kw: string;
    if (seededTopics.length && rng() < 0.5) {
      kw = pickOne(seededTopics.slice(0, 6), rng) ?? seededTopics[0]!;
      topic = detectTopic(kw);
      if (topic === "chat") {
        const hit = NEW_TOPIC_SEEDS.find((seed) => seed.kw === kw);
        topic = hit ? hit.topic : "chat";
      }
    } else {
      const seed = pickOne(NEW_TOPIC_SEEDS, rng)!;
      topic = seed.topic;
      kw = seed.kw;
    }
    const rendered = persona.lines[topic].map((template) => fill(template, { kw }));
    const fresh = rendered.filter((line) => !used.has(line));
    text = pickOne(fresh, rng) ?? pickOne(rendered, rng) ?? "";
  } else {
    // 自由冒泡
    const source = seededTopics.length ? persona.auto : persona.idle;
    const rendered = source.map((template) => fill(template, { kw: seededTopics[0] ?? "刚才那事" }));
    const fresh = rendered.filter((line) => !used.has(line));
    text = pickOne(fresh, rng) ?? pickOne(rendered, rng) ?? "";
  }

  if (!text) text = "人呢？都潜水啦？那我先开个头：最近有啥新鲜事。";
  return { ok: true, lines: [{ who: speaker, text: shorten(text, 120) }] };
}

/**
 * 无 API 时的本地群聊引擎：按人设 + 话题识别 + 最近话题记忆 + 群聊上下文拼出一两条回复。
 * 纯规则生成，不联网、不调用任何模型接口。
 */
export function localReplyToGroup(input: LocalReplyInput): LocalReplyResult {
  const rng = Math.random;
  if (input.free) return freeGroupReply(input, rng);
  const isAuto = Boolean(input.auto);
  const topics = (input.topics ?? []).filter(Boolean);
  const latest = topics[0];
  const recalled = isAuto
    ? undefined
    : recallTopic(
        input.text,
        topics.map((word) => ({ word, at: 0 })),
      );

  let topic: Topic = detectTopic(recalled ?? input.text);
  if (!recalled && topic === "chat" && latest) {
    const carried = detectTopic(latest);
    if (carried !== "chat") topic = carried;
  }

  const meta = buildMeta(input);
  const lastSpeaker = [...input.history].reverse().find((item) => item.who !== "user");
  const prevName = (lastSpeaker && meta.get(lastSpeaker.who)?.name) || "前面那位";

  const used = new Set<string>();
  for (const item of input.history.slice(-10)) used.add(item.text);

  const kw = recalled ?? latest ?? "";
  const vars = { prev: prevName, user: shorten(input.text, 16), kw: kw || "刚才那事" };

  let plan = planSpeakers(input, topic, rng);
  if (isAuto) {
    const members = input.memberIds;
    if (!members.length) return { ok: true, lines: [] };
    const lastId = lastSpeaker?.who;
    const first =
      pickWeighted(
        members.filter((id) => id !== lastId),
        AFFINITY[topic],
        rng,
      ) ?? pickWeighted(members, AFFINITY[topic], rng);
    plan = first ? [{ id: first, referenced: false }] : [];
  }

  const lines: LocalReplyLine[] = [];
  const stickerAllowed =
    !historyHasSticker(input.history) && !recalled && topic !== "intro";
  plan.forEach((speaker, index) => {
    const persona = meta.get(speaker.id)?.persona ?? PERSONAS.doubao;
    const isMentioned = input.mentionIds.includes(speaker.id);
    const stickerChance = isAuto ? 0.25 : index === 0 ? 0.36 : 0.14;
    if (stickerAllowed && rng() < stickerChance) {
      lines.push(stickerLine(topic, speaker.id, rng));
      vars.prev = meta.get(speaker.id)?.name ?? speaker.id;
      return;
    }
    let text = "";
    if (isAuto) {
      text = composeAutoLine(kw, used, rng, persona);
    } else if (recalled && index === 0) {
      text = composeRecallLine(isMentioned, vars, used, rng, persona);
    } else {
      text = composeLine(speaker.id, speaker, topic, isMentioned, vars, used, rng, meta);
    }
    if (text) {
      lines.push({ who: speaker.id, text });
      vars.prev = meta.get(speaker.id)?.name ?? speaker.id;
    }
  });

  if (!lines.length) {
    const first = input.memberIds[0];
    if (first) {
      lines.push({ who: first, text: "在呢，你再说一句我听听。" });
    }
  }
  return { ok: true, lines };
}
