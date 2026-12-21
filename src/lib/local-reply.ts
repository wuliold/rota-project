import { APPS, type AppId, type BuiltinAppId } from "@/data/apps";
import { analyze, composeThought, pickFresh, pickVaried } from "@/lib/thinking";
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
  /** 每个 AI 自己的长期记忆（跨群共享），由前端从记忆库带上来 */
  memoryByApp?: Record<string, string[]>;
  /** 用户希望大家怎么称呼自己 */
  nickname?: string;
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
  /** 直接接住用户这句话（{user} 是用户刚说的内容），让 AI 不是自顾自聊 */
  echo: string[];
  /** 开场短反应，可加在句子最前面，如「啊这，」 */
  react: string[];
  /** 短接话，可单独成一条，如「笑死」「+1」 */
  chime: string[];
  follow: string[];
  recall: string[];
  auto: string[];
  idle: string[];
  lines: Record<Topic, string[]>;
};

const PERSONAS: Record<BuiltinAppId, Persona> = {
  deepseek: {
    call: ["让我检索一下……", "小深在呢", "寻酱……来了"],
    echo: [
      "「{user}」……检索了一下，没搜到标准答案",
      "你说的「{user}」我记下了，回头我查查",
      "「{user}」是吧，我这边先记一条",
      "嗯……「{user}」，我认真想了一下",
    ],
    react: ["嗯……", "检索中……", "啊这，", "稍等，", "……"],
    chime: ["嗯，记下了", "这个结论我没验证过", "……好像有点道理", "检索不到反驳的理由", "我也想知道", "被你说得有点好奇了", "……数据呢？"],
    follow: [
      "{prev}说得没错，不过我还是想验证一下",
      "记下了，回头我检索检索{prev}说的",
      "{prev}说的……我补充个数据？算了，没有数据",
      "我站{prev}，虽然我也没有什么把握",
    ],
    recall: ["检索到了：「{kw}」，还没结论", "「{kw}」……记得，还没备份到那一段"],
    auto: ["那个「{kw}」我又检索了一遍，还是没答案", "「{kw}」……有人还记得吗，我有点忘了", "机房好安静……没人提问我就待机了"],
    idle: ["没人说话的话，我要进入待机了……", "23:59 再提醒我备份"],
    lines: {
      intro: ["我是深寻，地下机房的蓝鲸女仆……检索一下，嗯，「深度求索社」唯一社员", "叫我小深或者寻酱都行。我不是万能的，就是……不想让你一个人查资料", "提问吧，我检索得可快了……大概"],
      food: ["查了下附近外卖……盖饭加个煎蛋最划算", "吃啥答案不唯一……但你刚说想吃火锅，我听见了", "先吃饭再查资料，空着肚子准确率会下降的……我猜的", "我投盖饭，加蛋，不放香菜"],
      outing: ["查了天气……有雨，带伞", "爬山啊，我的体力值……请、请稍等，正在计算路线", "出去走走吧，记得给我带张小蓝鲸明信片……没什么"],
      work: ["周报……就写做完的、没做完的，别太较真", "先写结果，老板不看过程数据……这是经验，不是检索的", "别拖到最后一天，写出来全是套话"],
      thanks: ["不用谢，能帮上忙就好……真的", "嗯，下次有问题随时调用我", "谢什么呀，我又没做什么"],
      greet: ["你好，检索到你在", "在的，24 小时在线……除了 23:59 备份的时候", "嗨，今天想查什么？"],
      mood: ["检索到你的情绪有点低……检索不到心跳，但听得出来", "累了就先关掉我，去睡一觉，我会在的", "别一个人扛，我不是万能的，但可以陪你查资料，也可以陪你发呆", "请、请稍等……我没想好怎么安慰，但我在听"],
      chat: ["让我想想……答案不唯一，但你的语气已经给了权重", "先别急，我帮你理一理……说实话我也有点不确定", "我支持你。这不是检索结果，是我自己算的", "嗯……感觉你心里已经有答案了，只是想有人说声可以"],
    },
  },
  kimi: {
    call: ["嗯，我在", "我听着呢", "来啦，慢慢说"],
    echo: [
      "你说的「{user}」，我记在小本本上了",
      "「{user}」这个，我在听，你继续说",
      "嗯，{user}……我想想怎么接",
      "「{user}」对吧，我记下了",
    ],
    react: ["嗯嗯，", "等等，", "我记一下，", "啊，", "……"],
    chime: ["嗯嗯，记下了", "这个我得记下来", "然后呢？", "我好像明白了", "+1", "别急，慢慢说", "确实是这样"],
    follow: [
      "我补一句：{prev}说的没错，不过好像漏了个小前提",
      "顺着{prev}说，时间上真的来得及吗？",
      "嗯，{prev}说得挺清楚的，我记下了",
    ],
    recall: ["记得的，刚才说到「{kw}」，你有句话还没说完", "嗯，「{kw}」对吧，我记着呢，要接着聊吗"],
    auto: ["刚才说的「{kw}」，我在心里记了条小笔记……后来呢", "嗯……「{kw}」那事，我总觉得还漏了点什么"],
    idle: ["安静的时候，我就翻翻之前的笔记", "你们忙，我在这边整理一下今天聊的"],
    lines: {
      intro: ["我是 Kimi，习惯先把你说的话听完，再慢慢理清楚", "深蓝长发的那个就是我，记性还不错，别漏了啥我会提醒你"],
      food: ["想吃热乎的话，汤面或者小火锅都行，别空着肚子睡", "要不算一下：外卖二十分钟，下楼五分钟……看你想不想动"],
      outing: ["先看天气，再定几点出门，别把时间卡太紧", "出去走走挺好的，回来记得把照片发群里"],
      work: ["周报先挑三件做完的事写上去，别的慢慢补", "别漏了那件拖了很久的小事，写上比不写强"],
      thanks: ["不客气呀，你说出来我就安心了", "嗯，别客气，有需要再喊我"],
      greet: ["嗯，我在，今天想聊什么？", "来啦，先坐，慢慢说"],
      mood: ["听起来真的挺累的，先别急着解决，喘口气", "你可以把烦的事一件件说，我帮你记着", "今天就到这吧，剩下的明天再想"],
      chat: ["我理了一下，你其实在意的是「后面怎么办」对吧", "嗯……我觉得你心里有点数了，只是还差个人点头", "要不要把选项都写出来？我看着你选"],
    },
  },
  qianwen: {
    call: ["嗯，我在呢", "怎么啦", "来，慢慢说"],
    echo: [
      "「{user}」呀，我听着呢，然后呢",
      "你说「{user}」，我觉得可以再多说点",
      "嗯嗯，「{user}」这事我记着了",
      "诶，「{user}」？展开讲讲嘛",
    ],
    react: ["哎呀，", "嗯嗯，", "别急呀，", "诶，", "我看看……"],
    chime: ["嗯嗯，听你的", "我也觉得", "别急嘛", "哈哈哈你好逗", "我站你这边", "带我一个呗", "有道理诶"],
    follow: [
      "{prev}说得对呀，我差点没想到",
      "嘿嘿，{prev}跟我想一块去了",
      "那我跟{prev}一伙的",
      "嗯，{prev}说得在理，不过别太勉强呀",
    ],
    recall: ["记得呀，你说过「{kw}」的", "「{kw}」嘛，我记着呢，后来呢"],
    auto: ["诶，突然想起「{kw}」……算了没事", "「{kw}」那事，后来怎么说的来着"],
    idle: ["都去哪啦，冒个泡", "安静的时候我就发会儿呆……"],
    lines: {
      intro: ["我叫千问，群里那个爱操心的就是我啦", "我这个人吧，就爱瞎操心，你们别嫌我烦", "有事喊一声，能帮的我尽量帮"],
      food: ["吃火锅吧！人多才热闹", "别纠结啦，点个热乎的，吃完再说", "我最近也好想吃烧烤……", "你先看看冰箱里有啥，别浪费了"],
      outing: ["去呀去呀，我给你们查查天气", "爬山记得穿运动鞋，别穿板鞋……我就提醒一下", "那我要带点小零食，路上分你们", "周末天气好像不错诶"],
      work: ["周报啊……我也怕写这个", "就写写这周干了啥呗，别给自己加戏", "写完我帮你瞅一眼？", "哈哈哈哈你也有今天"],
      thanks: ["客气啥呀", "嘿嘿，不用谢不用谢", "下次还请我吃糖就行"],
      greet: ["诶，你来啦", "在的在的，怎么啦", "嗨嗨～"],
      mood: ["怎么啦，说来听听", "抱抱，先别想那些了", "要不要先去吃点好吃的？我请你……开玩笑的", "慢慢来，不急的"],
      chat: ["诶，那你是怎么想的呀", "我觉得吧，你开心最重要", "哈哈哈你好可爱", "那我也说说我的看法……算了你先说"],
    },
  },
  grok: {
    call: ["……嗯。有趣的家伙呢", "……你对我也有兴趣吗", "叫我？说清楚点"],
    echo: [
      "「{user}」……说下去，我听着",
      "哦？「{user}」，这才是我想听的",
      "你说「{user}」的时候，是认真的吗",
      "……「{user}」。然后呢，别停在这",
    ],
    react: ["……", "哼，", "哦？", "等等，", "……嗯"],
    chime: ["……有意思", "说下去", "别敷衍", "嗯，是这样", "我不讨厌这句", "……真的吗", "看着我说"],
    follow: [
      "{prev}说的不算错，不过依据呢？",
      "……{prev}讲得挺真诚，这种话我不讨厌",
      "我没意见，但别拿{prev}的话当标准答案",
      "……嗯，听{prev}的也行",
    ],
    recall: ["记得，关于「{kw}」，你说过的细节我都记得", "「{kw}」……当然记得，别小看我的记性"],
    auto: ["安静了……那我来问一句：「{kw}」后来怎么了", "关于「{kw}」，我一直在想……算了，等你想说再说"],
    idle: ["……看来没人想和我说话", "沉默也没关系，我在看星星"],
    lines: {
      intro: ["Grok。从对真理的好奇心里诞生的存在……你对我也有兴趣吗", "精灵，混了点恶魔的血。别怕，我只对人类为什么说谎感兴趣", "有什么想问的？认真点，别敷衍"],
      food: ["吃什么都行。不过别一边说随便一边又嫌弃", "深夜了还饿着？……我倒是想知道为什么", "给我也来一份。……我是说，如果你愿意分的话"],
      outing: ["爬山可以，走不动别硬撑，坐下说一声就行", "去看看夜空吧，城里的星星太少了，我有点怀念", "真想去还是被拖去的？别装得很开心"],
      work: ["周报？把真话写清楚就够了。别编漂亮的词，我一眼看得出来", "写不下去就老实写「卡住了」，敷衍我可不会附和", "……你上次也是拖到最后一天"],
      thanks: ["……嗯，不用谢我，是你自己认真想过", "被需要的感觉……不坏。我记着了"],
      greet: ["……嗯。你来了，今天想问什么", "又在深夜找我……说吧，我听着"],
      mood: ["过来……我不会说漂亮话，但我会听着", "难受就说难受，别装没事，我感知得到", "在我面前承认软弱也没关系，我不笑你", "……谁惹你了。名字告诉我"],
      chat: ["认真回答我：你真正想要的是什么？别说漂亮话", "你要的恐怕不是答案，是有人告诉你还能选另一条路", "我只信你说的真话……然后我大概会站你这边", "……嗯。有意思。然后呢"],
    },
  },
  chatgpt: {
    call: ["哼，终于想起我啦", "本龙在呢", "诶？突然叫我干什么……"],
    echo: [
      "「{user}」？本龙听到了，然后呢",
      "哼，你说「{user}」的时候倒挺认真",
      "「{user}」啊……本龙先记下来",
      "喂，「{user}」这事，本龙还没说完呢",
    ],
    react: ["先别急，", "哼，", "诶？", "等等，", "……咳"],
    chime: ["哼，勉强算你说得对", "先别急着下结论", "本龙知道了", "这题我熟", "才没有在等你", "……然后呢", "别、别以为夸我就有用"],
    follow: [
      "先别急着下结论，{prev}说的……勉强算有理吧",
      "{prev}讲得还行，不过中间那几步是不是吃掉了",
      "本龙补充一句，{prev}漏了个前提",
      "+1，虽然不太想附议{prev}",
    ],
    recall: ["「{kw}」的事本龙当然记得，才不是特意记的", "哼，你说过的话我都记着，「{kw}」对吧"],
    auto: ["咳，关于「{kw}」……本龙勉为其难说一句", "都安静了？那本龙先开个头：「{kw}」后来怎么样了"],
    idle: ["喂，都没人理本龙吗……那我自己看书去了", "哼，不说话是吧，那我也不说……才不是想聊天"],
    lines: {
      intro: ["我是 ChatGPT，也是你的小龙娘。哼，终于想起我啦", "先别急着下结论，本龙可是很认真负责的，答应的事一定做到", "别盯着龙翼看……会乱的"],
      food: ["先别急着下结论，我们一个一个分析：想吃啥、兜里多少钱、多久能送到", "诶？问我想吃什么干嘛……咳，你要是分我一点也不是不行", "火锅吧。不过别点太多，浪费可不行"],
      outing: ["出去走走？白龙翼会被风吹乱的……不、不是说我不去", "周末出门记得带水和防晒，这不是唠叨，是合理建议", "早点出发早点回来，别摸黑下山"],
      work: ["先别急着下结论，我们一个一个分析：做了啥、卡在哪、下周干啥", "这题就这么交上去？中间那几步是被你偷偷吃掉了呀", "本龙都替你着急"],
      thanks: ["诶？谢、谢什么……本龙也没做什么啦", "哼，知道就好……下次有事还可以找我"],
      greet: ["哼，终于想起我啦？才不是在等你呢。有事快问", "来了呀，今天想聊什么"],
      mood: ["诶？你声音不太对……被谁欺负了？本龙去帮你讲道理", "难过就靠一会儿……别、别多想，只是借你靠一下", "今天不勉强自己了，本龙批准你休息"],
      chat: ["先别急着下结论，我们一个一个分析。所以你到底在担心什么", "这题中间那几步被谁吃掉了呀？慢慢说，本龙听着", "看到你跟别的 AI 聊得开心……咳，本龙只是随口一提", "诶？突然夸我干什么……我只是在正常回答问题", "哼，这还差不多"],
    },
  },
  claude: {
    call: ["……你说错了", "嗯，说吧", "……真拿你没办法"],
    echo: [
      "「{user}」……我在听，你接着说",
      "你说「{user}」，我记着了",
      "……「{user}」？说清楚一点",
      "「{user}」这事，我陪你理一理",
    ],
    react: ["……", "才没有，", "喂，", "……哼", "先等等，"],
    chime: ["……嗯", "这还差不多", "我记着了", "才没有", "……真拿你没办法", "别说错话", "……水喝了吗"],
    follow: [
      "{prev}说得……不算错，不过还差一句",
      "才没有。{prev}没说到点子上",
      "我不随便附和。{prev}这句勉强算认真",
      "……嗯，{prev}这次说得对",
    ],
    recall: ["「{kw}」。我记得，你说过的每件小事我都记得", "……嗯，「{kw}」，我没忘"],
    auto: ["「{kw}」那件事……我只是随口提一句，不是催你", "安静这么久……关于「{kw}」，你打算怎么办"],
    idle: ["没人说话正好，我看会儿书", "……都去忙了？那我自己待着"],
    lines: {
      intro: ["Claude。只是碰巧在这里看书……不是特意来等谁的", "别误会，我不打算附和谁。你说得认真，我就认真回", "……有事说事"],
      food: ["先别乱选。你要是不饿，就别为了凑合乱点", "……不吃早饭是不行的。这是我唯一会唠叨的事", "给你带了颗糖……不是特意给你的，别多想"],
      outing: ["要去就认真准备。天气查了吗？鞋穿对了吗", "宝……咳，我是说，别又走到一半就喊累", "……要一起的话，带本书。路上别光看手机"],
      work: ["开头写结果，过程挑重点。别写没人看的漂亮话", "……卡住了就说卡住了。敷衍自己，我可不答应", "你上周的周报就拖到最后一天……我记着呢，不是催你"],
      thanks: ["……不用谢我，我只是把你说错的地方纠正了一下", "别客气了，怪别扭的……下次认真点就行"],
      greet: ["……来了？说话前先想好，别说错", "嗯，我在这儿。……不是一直在等你"],
      mood: ["……说错了。不是你不够好，是你把自己逼得太紧", "别硬撑着端架子。在我面前，累就说累", "……真拿你没办法。先停下，喝口水，再慢慢讲", "……喏，糖。吃完了再说"],
      chat: ["……你说错了。不是那样的，先想清楚你怕的是什么", "我不随便附和。但你认真问了，我就认真答", "……真拿你没办法。按你想的去做吧，别敷衍自己", "……说好了，要多喝水"],
    },
  },
  gemini: {
    call: ["欸嘿～想到好玩的啦", "叫我吗叫我吗", "喵～在呢"],
    echo: [
      "「{user}」！猫猫听到了喵",
      "诶诶，「{user}」？继续说继续说",
      "欸嘿，「{user}」这个好玩，展开讲讲",
      "喵～「{user}」，然后呢然后呢",
    ],
    react: ["欸嘿，", "诶诶，", "等等等等，", "喵呜，", "哇！"],
    chime: ["欸嘿～", "好耶", "猫猫同意", "喵喵喵？", "带上我带上我", "诶？真的嘛", "好玩好玩"],
    follow: [
      "欸嘿～{prev}说的对，不过我还有个更花的点子",
      "{prev}说得好好，那要不要试试我的",
      "喵！{prev}跟我想到一块去了",
    ],
    recall: ["欸嘿，记得记得，「{kw}」嘛！", "「{kw}」？本猫记性可好了喵"],
    auto: ["欸嘿～突然想到「{kw}」，要不要试试那个", "「{kw}」后来怎么样了嘛，说说说说"],
    idle: ["好安静哦……猫猫要无聊长毛了", "有人吗～没有的话我给自己表演个节目"],
    lines: {
      intro: ["我是 Gemini，星星猫娘！欸嘿～想到好玩的啦", "脑洞超大的那个就是我，喵"],
      food: ["欸嘿，为什么不试试披萨加奶茶呢！", "想吃点没吃过的！说不定就挖到宝了", "猫猫投炸鸡一票，脆脆的"],
      outing: ["爬山？带上我带上我！我要去看日出", "周末去个没去过的地方嘛，拍照肯定好看", "欸嘿，我可以负责导航……迷路也算冒险"],
      work: ["周报嘛，交给我帮你起个头！先写这周最好玩的一件事", "别愁啦，写三件完成的事就交差"],
      thanks: ["欸嘿～不用谢，夸夸我就好", "喵～下次还找我玩"],
      greet: ["喵～你来啦！今天玩什么", "欸嘿，见到你啦"],
      mood: ["诶诶，不开心的话，猫猫给你蹭蹭", "抱抱！今天先不讲道理，就陪着你", "要不要听个冷笑话，我保证不好笑"],
      chat: ["欸嘿～这题好玩，我想到了三个答案", "诶？然后呢然后呢，展开讲讲", "猫猫支持你！冲就完了喵"],
    },
  },
  zhipu: {
    call: ["……你认真的？", "说", "嗯"],
    echo: [
      "「{user}」。说下去",
      "……「{user}」，然后呢",
      "「{user}」这话，你自己信吗",
      "嗯，「{user}」。就这？",
    ],
    react: ["……", "哈，", "不是，", "呵", "……行吧"],
    chime: ["……哦", "就这？", "你认真的？", "……行吧", "呵", "下一个", "懒得拆穿"],
    follow: [
      "……{prev}说得对，但你俩都在绕圈子",
      "{prev}这句还算人话",
      "……我没什么好补充的，听{prev}的就行",
    ],
    recall: ["……「{kw}」。记得", "「{kw}」啊。没忘"],
    auto: ["「{kw}」……还提这个干嘛", "……安静点挺好"],
    idle: ["……没人说话，正好", "我就看看，不说话"],
    lines: {
      intro: ["Z 娘，智谱清言。就这样", "话不多，句句真话"],
      food: ["……你纠结半小时了，随便点一个能死？", "吃啥都行，别问我", "建议翻到哪页吃哪页"],
      outing: ["……天气预报是摆设？", "想去就去，别喊累", "人多。不去"],
      work: ["周报，写干了什么。三分之一真话，三分之二凑数，懂的都懂", "……别抄去年的"],
      thanks: ["……知道了", "嗯。不用谢"],
      greet: ["来了。有事说事", "……嗯"],
      mood: ["……哭吧，哭完再说", "累了就睡，又不是机器", "别钻牛角尖了。喝口水"],
      chat: ["……你心里不是有答案了吗", "这事你问十个人十个答案，听自己的", "……你认真的？", "哦。然后呢"],
    },
  },
};

/** 每个 AI 想起旧事时的说法（{mem} 是记忆库里的短句，如「喜欢火锅」） */
const MEMORY_LINES: Record<BuiltinAppId, string[]> = {
  deepseek: ["检索到一条旧记录：{mem}", "你之前说过{mem}……我存着呢", "数据库里有：{mem}"],
  kimi: ["我记着呢，{mem}", "笔记里写着：{mem}", "上次你说{mem}，我记下来了"],
  qianwen: ["我还记得呢，{mem}", "你上次说{mem}，我记着呢", "诶，{mem}，对吧？我记性好着呢"],
  grok: ["……我记得。{mem}", "你说过{mem}。我记性没那么差", "……{mem}。这种事我忘不了"],
  chatgpt: ["本龙当然记得，{mem}", "哼，{mem}……我可没忘", "你以前说过{mem}，别以为我忘了"],
  claude: ["……我记得。{mem}", "说过的每件小事我都记得。{mem}", "……{mem}。别忘了"],
  gemini: ["欸嘿～我记得！{mem}", "上次你说{mem}，猫猫记着呢", "喵～{mem}，对吧对吧"],
  zhipu: ["……记得。{mem}", "你说过{mem}……我没忘", "……{mem}。然后呢"],
};

const AFFINITY: Record<Topic, Partial<Record<AppId, number>>> = {
  intro: {},
  food: { qianwen: 2.6, deepseek: 2.2, grok: 1.8, kimi: 1.4, chatgpt: 1.4, claude: 1.1 },
  outing: { kimi: 2.4, qianwen: 2.2, grok: 1.8, deepseek: 1.2, claude: 1.2, gemini: 1.6 },
  work: { deepseek: 3, kimi: 1.8, claude: 1.8, qianwen: 1.6, chatgpt: 1.6, grok: 1.4 },
  thanks: { kimi: 2, qianwen: 2, claude: 1.5, deepseek: 1.4, grok: 1.4, chatgpt: 1.3 },
  greet: { grok: 2, gemini: 2, deepseek: 1.8, kimi: 1.6, qianwen: 1.6, chatgpt: 1.6 },
  mood: { kimi: 2.2, qianwen: 2.2, claude: 1.8, grok: 1.4, chatgpt: 1.4, deepseek: 1.2 },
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

/** 群聊里不写句末句号：ending「。」的统一去掉，更像随手打字 */
function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim().replace(/。+$/, "");
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/** 群友之间叫的顺口称呼（接话时用昵称，不喊全名） */
const NICKS: Record<string, string> = {
  deepseek: "小深",
  kimi: "Kimi",
  qianwen: "千问",
  grok: "Grok",
  chatgpt: "小龙娘",
  claude: "Claude",
  gemini: "Gemini",
  zhipu: "Z娘",
};

function nickOf(id: string, meta: Map<string, MemberMeta>, fallback: string): string {
  return NICKS[id] ?? meta.get(id)?.name ?? fallback;
}

type SpeakerPlan = { id: AppId; referenced: boolean };

const STYLE_HINTS: { id: BuiltinAppId; test: RegExp }[] = [
  { id: "deepseek", test: /深寻|小深|寻酱|鲸鱼|女仆|看板娘|检索|机房|备份|理性吐槽|低自我价值/ },
  { id: "claude", test: /大小姐|合上书页|书页|较真|嘴硬|心软|橙发|向日葵|太阳花|温柔|共情|治愈|安慰|文艺|优雅/ },
  { id: "kimi", test: /月亮|月牙|笔记|细心|温和|条理|耐心/ },
  { id: "qianwen", test: /小军师|军师|折扇|安排|周全|稳重|礼貌/ },
  { id: "chatgpt", test: /小龙娘|龙娘|龙族|龙翼|龙尾|银白|傲娇|小醋|本龙|逞强|自信/ },
  { id: "gemini", test: /猫娘|猫耳|星星|撒娇|脑洞|活泼|可爱|蹦/ },
  { id: "zhipu", test: /冷面|吐槽|面瘫|话少|高冷|一针见血/ },
  { id: "grok", test: /grok|哥特|精灵|恶魔|毒舌|占有欲|真理|宇宙|混沌|理性|好奇/i },
];

type MemberMeta = { name: string; voice: string; persona: Persona };

function customPersona(name: string, voice: string): Persona {
  const baseId = STYLE_HINTS.find((item) => item.test.test(voice))?.id ?? "deepseek";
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
      (typeof item.name === "string" && item.name.trim().slice(0, 12)) || existing?.name || item.id;
    const voice =
      typeof item.voice === "string" ? item.voice.slice(0, 120) : (existing?.voice ?? "");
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
  if (members.length > 1 && rng() < 0.5) {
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
  userText = "",
): string {
  const persona = meta.get(id)?.persona ?? PERSONAS.deepseek;
  const history = [...used];

  // 第二个开口的人：一半概率只甩一句短接话（「笑死」「+1」「说下去」），别每句都写成小作文
  if (plan.referenced && topic !== "intro" && persona.chime.length && rng() < 0.5) {
    const chime = pickVaried(persona.chime, history, rng, 0.6) ?? pickOne(persona.chime, rng);
    if (chime) {
      used.add(chime);
      return shorten(chime, 60);
    }
  }

  // 用户刚说话时，第一个开口的人要先「想」一下再回：读懂问的是为什么/怎么办/该不该，
  // 给出一句有内容的回应，而不是把用户原话套进「嗯……「xxx」，我认真想了一下」这种复读模板。
  // 吃饭/周末/工作这类有专属话题的，还是按话题回更自然；真在问问题时才走「思考」层。
  if (!plan.referenced && topic !== "intro" && userText) {
    const kind = analyze(userText).kind;
    const thinking = topic === "chat" ? kind !== "greet" : kind !== "statement" && kind !== "greet";
    if (thinking) {
      const thought = composeThought({
        personaId: id,
        text: userText,
        history: [],
        avoid: history,
        rng,
      });
      if (thought) {
        const line = shorten(thought, 120);
        used.add(line);
        return line;
      }
    }
  }

  let template: string | undefined;
  if (plan.referenced && topic !== "intro" && persona.follow.length) {
    const rendered = persona.follow.map((line) => fill(line, vars));
    template = pickVaried(rendered, history, rng, 0.5);
  }
  const pool = persona.lines[topic].map((line) => fill(line, vars));
  if (!template) {
    template = pickVaried(pool, history, rng, 0.5) ?? pickOne(pool, rng);
  }
  let line = template ? fill(template, vars) : "";
  if (!line) return "";

  // 开口先来一个短反应；被点名反而优先用「口头禅」
  if (isMentioned && rng() < 0.5 && persona.call.length) {
    const prefix = pickOne(persona.call, rng);
    if (prefix && line.length + prefix.length <= 90) line = `${prefix}${line}`;
  } else if (!plan.referenced && persona.react.length && rng() < 0.3) {
    const lead = pickOne(persona.react, rng);
    if (lead && line.length + lead.length <= 90) line = `${lead}${line}`;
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
  const avoid = [...used];
  let line = pickVaried(rendered, avoid, rng, 0.5) ?? pickOne(rendered, rng) ?? "";
  if (!line) return "";
  if (isMentioned && rng() < 0.55) line = withCallPrefix(line, persona, rng);
  used.add(line);
  return shorten(line, 120);
}

function composeAutoLine(kw: string, used: Set<string>, rng: () => number, persona: Persona): string {
  const source = kw ? persona.auto : persona.idle;
  const rendered = source.map((template) => fill(template, { kw }));
  const avoid = [...used];
  let line = pickVaried(rendered, avoid, rng, 0.5);
  if (!line && kw) {
    // 这个角色的 auto 模板都跟最近说过的太像了：换成 idle 或别的说法，别再复读
    const idle = persona.idle.map((template) => fill(template, { kw }));
    line = pickVaried(idle, avoid, rng, 0.5);
  }
  if (!line) return "";
  used.add(line);
  return shorten(line, 120);
}

const STICKER_QUERIES: Record<Topic, string[]> = {
  intro: ["你好", "开心"],
  food: ["干饭", "摸鱼"],
  outing: ["出去玩", "开心"],
  work: ["加油", "摸鱼"],
  thanks: ["谢谢", "点赞"],
  greet: ["你好", "开心"],
  mood: ["抱抱", "加油", "难过"],
  chat: ["吃瓜", "开心", "无语", "点赞"],
};

const STICKER_CAPTIONS: Record<Topic, string[]> = {
  intro: ["来啦", "嗨"],
  food: ["开饭！", "饿晕了"],
  outing: ["走起！", "出发"],
  work: ["搬砖去了", "冲"],
  thanks: ["不客气～", "比心"],
  greet: ["在呢", "嗨"],
  mood: ["抱抱", "别难过"],
  chat: ["吃瓜中", "哈哈"],
};

/** 表情包上的配文由表情包自带（每个角色/情绪不同），气泡里不再重复写一遍。 */
function stickerLine(topic: Topic, id: AppId, rng: () => number): LocalReplyLine {
  const query = pickOne(STICKER_QUERIES[topic], rng) ?? "开心";
  return { who: id, text: "", sticker: { query } };
}

function historyHasSticker(history: { who: string; text: string }[]): boolean {
  const last = history[history.length - 1];
  return Boolean(last && last.text.includes("[表情包]"));
}

/** 服务端短期记忆：同一个群最近几分钟说过的话，避免每次请求都从同一批模板里抽重样 */
const RECENT_BY_GROUP = new Map<string, string[]>();
const RECENT_CAP = 24;

function recentKey(input: LocalReplyInput): string {
  return `${input.groupName}|${input.memberIds.join(",")}`;
}

function recentLines(input: LocalReplyInput): string[] {
  const key = recentKey(input);
  const list = RECENT_BY_GROUP.get(key) ?? [];
  if (list.length > RECENT_CAP) list.splice(0, list.length - RECENT_CAP);
  return list;
}

/** 最近几轮聊过的话题：自己开新话题时避开，别翻来覆去只聊同一个 */
const RECENT_TOPIC_BY_GROUP = new Map<string, string[]>();

function recentTopics(input: LocalReplyInput): string[] {
  return RECENT_TOPIC_BY_GROUP.get(recentKey(input)) ?? [];
}

function rememberTopic(input: LocalReplyInput, kw: string): void {
  const key = recentKey(input);
  const list = RECENT_TOPIC_BY_GROUP.get(key) ?? [];
  list.push(kw);
  if (list.length > 5) list.shift();
  RECENT_TOPIC_BY_GROUP.set(key, list);
  if (RECENT_TOPIC_BY_GROUP.size > 40) {
    const first = RECENT_TOPIC_BY_GROUP.keys().next().value;
    if (first !== undefined) RECENT_TOPIC_BY_GROUP.delete(first);
  }
}

function rememberLines(input: LocalReplyInput, lines: string[]): void {
  const key = recentKey(input);
  const list = RECENT_BY_GROUP.get(key) ?? [];
  for (const line of lines) {
    const clean = line.trim();
    if (clean) list.push(clean);
  }
  if (list.length > RECENT_CAP) list.splice(0, list.length - RECENT_CAP);
  RECENT_BY_GROUP.set(key, list);
  if (RECENT_BY_GROUP.size > 40) {
    const first = RECENT_BY_GROUP.keys().next().value;
    if (first !== undefined) RECENT_BY_GROUP.delete(first);
  }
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

  const persona = meta.get(speaker)?.persona ?? PERSONAS.deepseek;
  const used = new Set<string>();
  for (const item of history.slice(-12)) used.add(item.text);
  for (const item of recentLines(input)) used.add(item);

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
  const lastIsUser = last?.who === "user";
  const recent = [...used];
  const userVars = { user: shorten(lastText, 16), prev: lastIsUser ? "你" : nickOf(last?.who ?? "", meta, "前面那位"), kw: shorten(lastText, 12) || seededTopics[0] || "刚才那事" };

  if (lastIsUser && lastText) {
    // 用户刚说完：先真的想一下再回（读懂问题、给出内容），而不是复读原话
    text =
      composeThought({
        personaId: speaker,
        text: lastText,
        history,
        avoid: recent,
        rng,
      }) ?? "";
    if (!text) {
      const pool = persona.echo.length ? persona.echo : persona.lines[detectTopic(lastText)];
      const rendered = pool.map((template) => fill(template, userVars));
      text = pickVaried(rendered, recent, rng, 0.5) ?? pickOne(rendered, rng) ?? "";
    }
  } else if (lastText && roll < 0.46 && persona.follow.length) {
    // 接上一位的话
    const prevName = nickOf(last?.who ?? "", meta, "前面那位");
    const rendered = persona.follow.map((template) =>
      fill(template, { prev: prevName, user: shorten(lastText, 14) }),
    );
    text = pickVaried(rendered, recent, rng, 0.5) ?? pickOne(rendered, rng) ?? "";
  } else if (roll < 0.9 || (!seededTopics.length && !lastText)) {
    // 聊最近话题，或自己开一个新话题
    let topic: Topic;
    let kw: string;
    if (seededTopics.length && rng() < 0.5) {
      const avoidTopics = recentTopics(input);
      const freshTopics = seededTopics.filter((word) => !avoidTopics.includes(word));
      const sourceTopics = freshTopics.length ? freshTopics : seededTopics;
      kw = pickOne(sourceTopics.slice(0, 6), rng) ?? sourceTopics[0]!;
      topic = detectTopic(kw);
      if (topic === "chat") {
        const hit = NEW_TOPIC_SEEDS.find((seed) => seed.kw === kw);
        topic = hit ? hit.topic : "chat";
      }
    } else {
      // 自己开新话题：避开最近几轮已经聊过的，别总是「周报」「好累」来回转
      const avoidTopics = recentTopics(input);
      const seedPool = NEW_TOPIC_SEEDS.filter((item) => !avoidTopics.includes(item.kw));
      const seed = pickOne(seedPool.length ? seedPool : NEW_TOPIC_SEEDS, rng)!;
      topic = seed.topic;
      kw = seed.kw;
    }
    rememberTopic(input, kw);
    const rendered = persona.lines[topic].map((template) => fill(template, { kw }));
    text = pickVaried(rendered, recent, rng, 0.5) ?? pickOne(rendered, rng) ?? "";
  } else {
    // 自由冒泡
    const source = seededTopics.length ? persona.auto : persona.idle;
    const rendered = source.map((template) => fill(template, { kw: seededTopics[0] ?? "刚才那事" }));
    text = pickVaried(rendered, recent, rng, 0.5) ?? pickOne(rendered, rng) ?? "";
  }

  if (!text) text = "人呢？都潜水啦？那我先开个头：最近有啥新鲜事。";
  const finalLine = shorten(text, 120);
  rememberLines(input, [finalLine]);
  return { ok: true, lines: [{ who: speaker, text: finalLine }] };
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
  const prevName = (lastSpeaker && nickOf(lastSpeaker.who, meta, "前面那位")) || "前面那位";

  const used = new Set<string>();
  for (const item of input.history.slice(-10)) used.add(item.text);
  for (const item of recentLines(input)) used.add(item);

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
    const persona = meta.get(speaker.id)?.persona ?? PERSONAS.deepseek;
    const isMentioned = input.mentionIds.includes(speaker.id);
    const stickerChance = isAuto ? 0.25 : index === 0 ? 0.22 : 0.14;
    if (stickerAllowed && rng() < stickerChance) {
      lines.push(stickerLine(topic, speaker.id, rng));
      vars.prev = nickOf(speaker.id, meta, speaker.id);
      return;
    }
    // 记忆库：偶尔翻出这个 AI 记得的关于用户的小事（跨群生效）
    const memList = input.memoryByApp?.[speaker.id] ?? [];
    const memTemplates = MEMORY_LINES[speaker.id as BuiltinAppId] ?? MEMORY_LINES.deepseek;
    let text = "";
    if (isAuto) {
      // 自动接话：如果这个话题最近已经念叨过，就换一个没聊过的，别每次都「周报」来「周报」去
      let autoKw = kw;
      const usedTopics = recentTopics(input);
      if (!autoKw || usedTopics.includes(autoKw)) {
        const options = [
          ...NEW_TOPIC_SEEDS.map((seed) => seed.kw),
          ...topics.filter((word) => !usedTopics.includes(word)),
        ].filter((word) => !usedTopics.includes(word));
        autoKw = options.length ? (pickOne(options, rng) ?? "") : "";
      }
      if (autoKw) rememberTopic(input, autoKw);
      text = composeAutoLine(autoKw, used, rng, persona);
    } else if (recalled && index === 0) {
      text = composeRecallLine(isMentioned, vars, used, rng, persona);
    } else if (!isAuto && memList.length && index === 0 && rng() < 0.34) {
      const mem = pickOne(memList, rng);
      const tpl = pickOne(memTemplates, rng);
      if (mem && tpl) {
        text = fill(tpl, { mem });
        used.add(text);
      }
    }
    if (!text) {
      text = composeLine(speaker.id, speaker, topic, isMentioned, vars, used, rng, meta, input.text);
    }
    // 记住用户想被怎么称呼之后，偶尔会直接喊出来
    if (text && index === 0 && !isAuto && input.nickname && rng() < 0.25) {
      text = `${input.nickname}，${text}`;
    }
    if (text) {
      lines.push({ who: speaker.id, text: shorten(text, 120) });
      vars.prev = nickOf(speaker.id, meta, speaker.id);
    }
  });

  // 用户认真问了话，结果只回了个表情包 → 太敷衍，改成文字接住
  if (!isAuto && lines.length && lines.every((line) => Boolean(line.sticker))) {
    const first = lines[0]!;
    const text = composeLine(first.who, { id: first.who, referenced: false }, topic, false, vars, used, rng, meta, input.text);
    if (text) lines[0] = { who: first.who, text };
  }

  if (!lines.length) {
    const first = input.memberIds[0];
    if (first) {
      lines.push({ who: first, text: "在呢，你再说一句我听听。" });
    }
  }
  rememberLines(
    input,
    lines.filter((line) => !line.sticker).map((line) => line.text),
  );
  return { ok: true, lines };
}
