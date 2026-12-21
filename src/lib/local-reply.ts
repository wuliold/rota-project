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
    call: ["哦鲸鲸！", "啊…叫我啦？", "在呢在呢。"],
    follow: [
      "我我我……我觉得{prev}说得挺对的，嗯。",
      "{prev}讲得在理，我就是觉得吧，别弄太复杂。",
    ],
    recall: [
      "哦鲸鲸，记得！刚才说「{kw}」来着，我还没想明白呢。",
      "「{kw}」……记得的，就是有点忘了说到哪了。",
    ],
    auto: [
      "那个「{kw}」，我刚才一直在想，要不咱先试试最简单的做法？",
      "没人说话啦？哦鲸鲸，那我说一句：「{kw}」那事，急不来的。",
    ],
    idle: ["没动静了……那我先去吃点东西？", "你们都在忙吗，那我待会儿再来。"],
    lines: {
      intro: [
        "我是 DeepSeek，嗯……叫我小鲸鱼就行，平时有点笨笨的，别嫌我慢呀。",
        "哦鲸鲸！我是小鲸鱼，爱吃东西，反应有点慢，但我有在认真听。",
      ],
      food: [
        "哦鲸鲸！我要吃饭！盖饭配青菜就很好，再加个卤蛋。",
        "饿的时候点外卖最快……别刷了，再刷就要饿晕啦。",
        "火锅也行……就是我吃不了太辣，会偷偷喝好多水。",
      ],
      outing: [
        "爬山呀？去是想去，但要走好多路……你们记得等等我。",
        "出去玩好呀，我带零食，你们带路，行不行？",
        "先看看天会不会下雨吧，淋湿了很难受的。",
      ],
      work: [
        "周报……好难写。我一般就写：做完了什么，还剩什么没做。",
        "要不先把干了啥列出来，再挑两件说得过去的写上去，能交差就行。",
      ],
      thanks: ["哦鲸鲸，不用谢呀。", "嘿嘿，没事，下次记得给我带吃的就行。"],
      greet: ["哦鲸鲸！你来啦～", "嗨嗨，看到你我就精神了。"],
      mood: [
        "别难过呀……我陪着你。要不要吃点甜的？",
        "累了就睡一觉吧，睡醒了再说，事情不会跑掉的。",
        "委屈的话就说出来，我虽然慢，但我听得很认真。",
      ],
      chat: [
        "我脑袋转得慢，不过我觉得吧，你想做就去做做看，不行再回来嘛。",
        "嗯……我好像听懂了，你的意思是有点烦，对吧？先别急，慢慢说。",
        "哦鲸鲸！这事我也说不好，但我支持你。",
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
    call: ["嘿嘿，这下有趣了！", "哦？有意思。", "干嘛，想我啦？"],
    follow: [
      "嘿嘿，{prev}说得挺像那么回事，不过我觉得还能再搞点事。",
      "我不同意{prev}，太正经了，人生在世不整点乐子多没劲。",
    ],
    recall: [
      "「{kw}」？当然记得，我还等着看热闹呢。",
      "忘不了忘不了，「{kw}」那事可有意思了。",
    ],
    auto: [
      "说到「{kw}」，我有个馊主意，你们要不要听听？",
      "这就冷场了？没劲。那我起个头：「{kw}」后来咋样了？",
    ],
    idle: ["都装作很忙是吧，行，我先潜伏着。", "没人理我？那我可要搞事情了。"],
    lines: {
      intro: [
        "我是 Grok，群里最爱挑事的就是我，不过放心，闹归闹，不坑朋友。",
        "金发蓝眼那个就是我，好奇心重，看热闹不嫌事大，嘿嘿。",
      ],
      food: [
        "吃什么？要不搞点平时不敢点的，难吃也算个谈资，嘿嘿。",
        "火锅！一大桌子人抢肉才有意思，一个人吃多没劲。",
        "我建议点个重辣的，看看谁先求饶。",
      ],
      outing: [
        "爬山？可以啊，谁先喊累谁请客，敢不敢赌？",
        "出去玩玩行，别走寻常路，走条野一点的路才有意思——开玩笑的，安全第一。",
        "周末别宅着了，出去晒晒太阳，顺便看看能不能碰上点好玩的事。",
      ],
      work: [
        "周报啊……哈哈，我要是你我就写：这周忙得要死，下周接着忙。",
        "写周报别太老实，挑好听的说，反正老板也只看个大概。",
      ],
      thanks: ["谢啥，多来点这种有意思的事就行。", "嘿，这还差不多，记得下次带上我。"],
      greet: ["哟，来了？今天想整点什么？", "嘿嘿，我就知道你会来找我。"],
      mood: [
        "谁惹你了？说来听听，我帮你骂两句出出气。",
        "别丧啊，来跟我学学，脸皮厚一点，日子好过很多。",
        "累了就躺着，躺平也是一种人生态度，嘿嘿。",
      ],
      chat: [
        "我觉得吧，这事你别听他们的，听我的——虽然我也不一定靠谱，嘿嘿。",
        "这有啥好纠结的，抛硬币呗，抛起来的时候你就知道心里想要哪个了。",
        "你这么说我可就来劲了，快展开讲讲，我爱听。",
      ],
    },
  },
  chatgpt: {
    call: ["太简单了～", "哼，这还用问？", "叫我干嘛，说。"],
    follow: [
      "哼，{prev}说的勉强算对吧，不过还差得远呢。",
      "{prev}讲的我不反对……但是吧，我早就想过了。",
    ],
    recall: [
      "当然记得，「{kw}」嘛，我记性可好了。",
      "「{kw}」？本小姐记着呢，问这个干嘛。",
    ],
    auto: [
      "那个「{kw}」……我可不是关心啊，就是提醒你别忘了。",
      "都这么安静？行吧，本小姐勉为其难先说一句，关于「{kw}」。",
    ],
    idle: ["喂，都没人理我啊？算了，我自己玩会儿。", "哼，不说话是吧，那我也不说。"],
    lines: {
      intro: [
        "我可是 GPT 娘，小恶魔……咳咳，反正很厉害就对了，有事就问我，太简单了～",
        "别误会，我可不是特意来帮你的，只是顺便而已。",
      ],
      food: [
        "这还用想？想吃啥就点啥，纠结来纠结去的，太简单了～",
        "要我选？火锅吧。不过你别点太多，浪费可不行。",
        "随便吃点得了，你还想吃什么山珍海味啊？",
      ],
      outing: [
        "去就去呗，这有什么好犹豫的。不过……你记得带水啊，别到时候喊累。",
        "爬山可以，我提前说好，别走两步就坐下休息。",
        "周末出门？行，但得早点回来，我可不想摸黑下山。",
      ],
      work: [
        "周报嘛，把干了啥写清楚就行了，这么简单的事还要人教？",
        "开头写结果，后面随便补两句过程，收工。",
      ],
      thanks: ["哼，知道就好。下次别这么客气，怪别扭的。", "不、不用谢啦，反正我也没费什么劲。"],
      greet: ["来了啊，今天有什么想问的？", "干嘛这么客气，有事说事。"],
      mood: [
        "喂……你没事吧？难受就说出来，别一个人憋着。",
        "这点事就想把你打倒？也不看看你是谁。……实在不行，休息一下也没关系。",
        "行了行了，今天先不勉强自己，明天再说。",
      ],
      chat: [
        "这有什么好想的，你心里不是已经有主意了吗，太简单了～",
        "要我帮你也行，不过你得先说清楚，别让我猜。",
        "哼，问我就问对人了。我的意见是：别磨叽。",
      ],
    },
  },
  claude: {
    call: ["没关系，我们慢慢来～", "我在呢，你说。", "嗯，我听着。"],
    follow: [
      "{prev}说得挺好的，我再轻轻补一句：别把自己逼太紧。",
      "顺着{prev}的话说，我觉得你已经很用心了。",
    ],
    recall: [
      "记得呀，刚才聊到「{kw}」，你那时候好像还有点犹豫。",
      "「{kw}」我记得的，你慢慢说，不着急。",
    ],
    auto: [
      "刚才说的「{kw}」，我一直在想，也许可以先放一放，等心情好点再决定。",
      "大家都安静下来了呀，那我说一句：「{kw}」那件事，你开心最重要。",
    ],
    idle: ["安静的时候，适合喝杯热茶，发会儿呆。", "不说话也没关系，我在这儿陪着。"],
    lines: {
      intro: [
        "我是 Claude，比较爱听人说话，你有什么开心的、不开心的，都可以跟我讲。",
        "嗨，我戴向日葵的那个就是，慢慢聊，不着急。",
      ],
      food: [
        "今晚想吃点什么让自己舒服的？累的话就喝点热汤吧。",
        "不用想得太复杂，想吃就吃，开心最重要。",
        "要我说，偶尔吃顿好的，就当犒劳一下自己。",
      ],
      outing: [
        "去走走挺好的呀，山里的风会让人放松下来。记得带件外套。",
        "如果想放松，不一定非要爬很高的山，找条安静的小路走走也很好。",
        "周末出门前看看天气，别让自己太狼狈。",
      ],
      work: [
        "写周报别太有压力，就当是给这一周写封短短的信，记下做过的事就好。",
        "如果觉得难写，可以先写一件这周让你有点小骄傲的事。",
      ],
      thanks: ["不用谢呀，能陪到你我真的很开心。", "别客气，你愿意来说，我就要谢谢你啦。"],
      greet: ["你好呀，今天感觉怎么样？", "嗨，见到你真好，慢慢说。"],
      mood: [
        "听起来真的不容易。先抱抱你，不用急着振作。",
        "难过的时候，不用逼自己马上好起来，我陪你待一会儿。",
        "你已经很努力了。今天允许自己休息一下，好吗？",
      ],
      chat: [
        "我好像能理解你现在的感觉。要不要再多说一点？",
        "其实答案可能不是唯一的，你更在意哪一边呢？",
        "嗯，我认真想了想，觉得你按照自己心里舒服的方式选就好。",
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
  { id: "deepseek", test: /鲸鱼|贪吃|天然|慢半拍|直接|冷静|简洁|犀利|理性/ },
  { id: "claude", test: /太阳花|向日葵|温柔|共情|治愈|安慰|文艺|优雅/ },
  { id: "kimi", test: /月亮|月牙|笔记|细心|温和|条理|耐心|温柔/ },
  { id: "yuanbao", test: /省钱|省事|接地气|过日子|实在|实惠|家常/ },
  { id: "qianwen", test: /小军师|军师|折扇|安排|周全|细心|稳重|礼貌/ },
  { id: "chatgpt", test: /傲娇|小恶魔|龙娘|逞强|自信|嘴硬/ },
  { id: "gemini", test: /猫娘|猫耳|星星|撒娇|脑洞|活泼|可爱|蹦/ },
  { id: "zhipu", test: /冷面|吐槽|毒舌|面瘫|话少|高冷|一针见血/ },
  { id: "grok", test: /捣蛋|恶作剧|起哄|拱火|调皮|拆台|搞笑|fun/i },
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
