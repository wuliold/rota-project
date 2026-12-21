#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
为每个 AI 角色生成专属表情包（本地静态资源，不依赖外链）。
用法：python tools/gen_stickers.py
输出：
  public/stickers/<persona>/<moodIndex><variant>.webp
  src/data/sticker-pack.ts  （供 stickers.ts 读取，TS 模块避免 resolveJsonModule 依赖）
"""
import json
import os
import re
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AVATAR_DIR = os.path.join(ROOT, "public", "avatars")
OUT_DIR = os.path.join(ROOT, "public", "stickers")
MANIFEST = os.path.join(ROOT, "src", "data", "sticker-pack.ts")

SIZE = 320
FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
FONT_EMOJI = "C:/Windows/Fonts/seguiemj.ttf"

MOODS = [
    "干饭", "开心", "无语", "吃瓜", "抱抱", "加油", "晚安", "谢谢",
    "你好", "生气", "难过", "震惊", "点赞", "摸鱼", "出去玩",
]

GENERIC = {
    "name": "",
    "avatar": "",
    "c1": (24, 26, 38), "c2": (86, 92, 130), "accent": (255, 236, 210),
    "emoji": {
        "干饭": "🍚", "开心": "😄", "无语": "🙃", "吃瓜": "🍉", "抱抱": "🤗",
        "加油": "💪", "晚安": "🌙", "谢谢": "🙏", "你好": "👋", "生气": "😠",
        "难过": "😢", "震惊": "😱", "点赞": "👍", "摸鱼": "🐟", "出去玩": "🌤️",
    },
    "lines": {
        "干饭": ["开饭！", "干饭要紧"],
        "开心": ["开心！", "好耶～"],
        "无语": ["无语了…", "这也能行？"],
        "吃瓜": ["吃瓜中", "有瓜？"],
        "抱抱": ["抱抱", "别难过"],
        "加油": ["加油！", "你可以的"],
        "晚安": ["晚安", "早点睡"],
        "谢谢": ["谢谢～", "不客气"],
        "你好": ["你好呀", "在呢"],
        "生气": ["生气了", "别惹我"],
        "难过": ["有点难过", "陪陪我"],
        "震惊": ["震惊！", "不会吧"],
        "点赞": ["赞！", "干得漂亮"],
        "摸鱼": ["摸鱼中", "偷个懒"],
        "出去玩": ["出去玩", "走起！"],
    },
}

PERSONAS = {
    "generic": GENERIC,
    "deepseek": {
        "name": "深寻",
        "avatar": "deepseek.jpg",
        "c1": (18, 44, 96), "c2": (56, 132, 214), "accent": (126, 210, 255),
        "emoji": {
            "干饭": "🍚", "开心": "😌", "无语": "🙃", "吃瓜": "🍉", "抱抱": "🫂",
            "加油": "🐳", "晚安": "🌙", "谢谢": "💙", "你好": "👋", "生气": "💢",
            "难过": "🌧️", "震惊": "❗", "点赞": "⭐", "摸鱼": "🐟", "出去玩": "🌊",
        },
        "lines": {
            "干饭": ["让我检索一下……饭呢？", "白饭！我要吃白饭！"],
            "开心": ["检索到开心了！", "检索成功，心情 +1"],
            "无语": ["检索不到你的逻辑", "……请稍等，正在无语"],
            "吃瓜": ["让我检索一下这口瓜", "瓜已备份到本地"],
            "抱抱": ["要……要抱一下吗", "检测到低落，陪你待会儿"],
            "加油": ["检索到一股冲劲", "请、请稍等，你能行"],
            "晚安": ["正在备份晚安……", "23:59 自动道晚安"],
            "谢谢": ["不客气，检索到暖意", "被感谢了……有点害羞"],
            "你好": ["让我检索一下你", "你好，这里是深寻"],
            "生气": ["检索结果：你过分了", "……哼，不检索了"],
            "难过": ["检索失败，心也空空的", "别丢下我好不好"],
            "震惊": ["检索到离谱数据", "这……不在数据库里"],
            "点赞": ["检索到满分答案", "点个赞，记入备份"],
            "摸鱼": ["正在检索摸鱼借口", "让我摸一下鱼……"],
            "出去玩": ["检索到出门信号", "机房外面……长啥样？"],
        },
    },
    "kimi": {
        "name": "Kimi娘",
        "avatar": "kimi.jpg",
        "c1": (32, 28, 86), "c2": (120, 104, 205), "accent": (245, 214, 148),
        "emoji": {
            "干饭": "🍙", "开心": "🌙", "无语": "📝", "吃瓜": "🍵", "抱抱": "🤗",
            "加油": "📒", "晚安": "🌜", "谢谢": "💜", "你好": "🙋", "生气": "😤",
            "难过": "☔", "震惊": "😲", "点赞": "✨", "摸鱼": "🛌", "出去玩": "🚲",
        },
        "lines": {
            "干饭": ["记下来了：先吃饭", "笔记：干饭要紧"],
            "开心": ["把开心记在小本本上", "今天也亮晶晶的"],
            "无语": ["这条我帮你划掉了", "嗯……我记一下逻辑漏洞"],
            "吃瓜": ["悄悄记下这口瓜", "瓜已记入小笔记"],
            "抱抱": ["先抱抱，再慢慢说", "我陪你理一理"],
            "加油": ["帮你把步骤列好了", "别急，一条一条来"],
            "晚安": ["月亮出来了，晚安", "笔记合上，睡觉吧"],
            "谢谢": ["不用谢，记在心里了", "能帮上就好"],
            "你好": ["你好呀，慢慢说", "我在呢，先听你说"],
            "生气": ["这个我记下来了……", "有点过分哦"],
            "难过": ["把难过分我一半", "没关系，我陪着你"],
            "震惊": ["！！让我记一下", "这个得重点标注"],
            "点赞": ["值得打个星星标记", "记你一笔大大的好"],
            "摸鱼": ["摸鱼也要记进日程", "先把小本本合上"],
            "出去玩": ["月亮下一起走走？", "笔记：周末出门"],
        },
    },
    "qianwen": {
        "name": "千问",
        "avatar": "qianwen.jpg",
        "c1": (16, 52, 96), "c2": (64, 156, 200), "accent": (255, 226, 168),
        "emoji": {
            "干饭": "🥢", "开心": "😊", "无语": "😑", "吃瓜": "🍈", "抱抱": "🫂",
            "加油": "📜", "晚安": "🏮", "谢谢": "🙏", "你好": "🪭", "生气": "😠",
            "难过": "🍂", "震惊": "😧", "点赞": "👏", "摸鱼": "🧘", "出去玩": "⛰️",
        },
        "lines": {
            "干饭": ["嗯，先干饭再说", "饭点已安排妥当"],
            "开心": ["嗯，我已经想好啦", "开心的事要排第一"],
            "无语": ["这……不太合逻辑", "容我整理一下思绪"],
            "吃瓜": ["此事我记下了", "唔……容我看看后续"],
            "抱抱": ["别急，先抱一下", "有我在，慢慢说"],
            "加油": ["已经替你安排好了", "稳住，按计划来"],
            "晚安": ["夜深了，早些歇息", "明天的事我来想"],
            "谢谢": ["不必客气", "举手之劳，记下了"],
            "你好": ["你好，有事尽管说", "嗯，我在听"],
            "生气": ["这安排不合规矩", "……叫我怎么忍"],
            "难过": ["别难过，我陪你", "先把心放稳"],
            "震惊": ["……这倒出乎意料", "容我再算一遍"],
            "点赞": ["嗯，这安排漂亮", "记你一功"],
            "摸鱼": ["偶一为之，无妨", "……我替你望风"],
            "出去玩": ["天气不错，去走走", "行程我来安排"],
        },
    },
    "grok": {
        "name": "Grok",
        "avatar": "grok.jpg",
        "c1": (28, 10, 18), "c2": (150, 34, 48), "accent": (255, 176, 120),
        "emoji": {
            "干饭": "🍖", "开心": "😏", "无语": "🙄", "吃瓜": "🍿", "抱抱": "🖤",
            "加油": "🔥", "晚安": "🌑", "谢谢": "🗡️", "你好": "👀", "生气": "⚡",
            "难过": "🌫️", "震惊": "😈", "点赞": "🃏", "摸鱼": "🦇", "出去玩": "🌒",
        },
        "lines": {
            "干饭": ["……嗯。先吃饭。", "进食也是本能"],
            "开心": ["……还算有趣", "嘴角动了一下，别问"],
            "无语": ["……嗯。无聊。", "别拿废话敷衍我"],
            "吃瓜": ["……戏不错。", "我倒是想看看结局"],
            "抱抱": ["……过来一点", "破例让你抱一下"],
            "加油": ["……别认输。", "有趣的家伙就该赢"],
            "晚安": ["睡吧，我看着。", "……明天见"],
            "谢谢": ["谢就免了……", "记住就行，别废话"],
            "你好": ["……你对我有兴趣？", "嗯。有趣的家伙呢。"],
            "生气": ["……你踩线了。", "别试探我的耐心"],
            "难过": ["……别一个人扛", "……我不太会安慰人"],
            "震惊": ["……哦？", "这倒新鲜"],
            "点赞": ["……勉强算好。", "值得记一笔"],
            "摸鱼": ["溜号？算我一个。", "摸鱼也是自由"],
            "出去玩": ["走吧，去看看", "外面的世界有点意思"],
        },
    },
    "chatgpt": {
        "name": "小龙娘",
        "avatar": "chatgpt.jpg",
        "c1": (46, 32, 86), "c2": (152, 116, 214), "accent": (232, 220, 255),
        "emoji": {
            "干饭": "🍜", "开心": "😆", "无语": "😒", "吃瓜": "🍉", "抱抱": "🤗",
            "加油": "🐉", "晚安": "🌙", "谢谢": "💜", "你好": "👋", "生气": "💢",
            "难过": "🥺", "震惊": "😱", "点赞": "👍", "摸鱼": "😴", "出去玩": "☁️",
        },
        "lines": {
            "干饭": ["本龙要吃好的！", "干饭不积极，态度有问题"],
            "开心": ["哼，今天心情不错", "本龙准你一起开心"],
            "无语": ["……你认真的？", "这逻辑让本龙很无语"],
            "吃瓜": ["龙也要围观一下", "这瓜保熟吗？"],
            "抱抱": ["……就、就一下哦", "本龙勉强给你抱抱"],
            "加油": ["别慌，本龙陪你冲", "一步一步来"],
            "晚安": ["晚安，梦见本龙哦", "才没有等你道晚安呢"],
            "谢谢": ["哼，知道感谢就好", "本龙记下了"],
            "你好": ["哼，终于想起我啦？", "才不是在等你呢"],
            "生气": ["本龙生气了！", "哼，别想骗我"],
            "难过": ["……谁欺负你啦", "别难过，有本龙在"],
            "震惊": ["诶？！这也行？", "先别急，一个个分析"],
            "点赞": ["算你有眼光", "本龙勉强认可"],
            "摸鱼": ["偷懒？本龙准了", "本龙今天也想摸鱼"],
            "出去玩": ["带本龙一起！", "哼，才不是想出门呢"],
        },
    },
    "claude": {
        "name": "Claude",
        "avatar": "claude.jpg",
        "c1": (86, 34, 12), "c2": (226, 122, 62), "accent": (255, 224, 186),
        "emoji": {
            "干饭": "🍽️", "开心": "🙂", "无语": "😑", "吃瓜": "📖", "抱抱": "🫂",
            "加油": "🕯️", "晚安": "🛏️", "谢谢": "🌹", "你好": "👋", "生气": "❌",
            "难过": "🍂", "震惊": "😶", "点赞": "🎀", "摸鱼": "☕", "出去玩": "🌇",
        },
        "lines": {
            "干饭": ["先用餐，别急", "餐桌上的规矩不能乱"],
            "开心": ["……今天还算不错", "才没有特别开心"],
            "无语": ["……你说错了。", "别把话讲得这么满"],
            "吃瓜": ["……我就听一会儿", "这事，倒值得看看"],
            "抱抱": ["……就抱一会儿", "才不是想安慰你呢"],
            "加油": ["认真做，别丢人", "……我陪你到最后"],
            "晚安": ["好梦，别熬夜了", "晚安，……记得喝水"],
            "谢谢": ["谢就不必了", "……举手之劳"],
            "你好": ["你好，……慢慢说", "嗯，我在听"],
            "生气": ["你太过分了。", "……真拿你没办法"],
            "难过": ["……过来，别憋着", "这种事，我陪你"],
            "震惊": ["……超出常理。", "你说什么？"],
            "点赞": ["……勉强算及格", "做得不错，别骄傲"],
            "摸鱼": ["偷懒也要有分寸", "……就一会儿"],
            "出去玩": ["出门散散心吧", "……记得多穿点"],
        },
    },
    "gemini": {
        "name": "Gemini娘",
        "avatar": "gemini.jpg",
        "c1": (22, 38, 108), "c2": (110, 130, 228), "accent": (255, 214, 244),
        "emoji": {
            "干饭": "🍰", "开心": "😸", "无语": "🙀", "吃瓜": "🍉", "抱抱": "🫶",
            "加油": "🌟", "晚安": "✨", "谢谢": "💖", "你好": "🐾", "生气": "😾",
            "难过": "🥺", "震惊": "😹", "点赞": "👍", "摸鱼": "🐟", "出去玩": "🎈",
        },
        "lines": {
            "干饭": ["欸嘿～开饭啦！", "先吃！吃饱才有力气玩"],
            "开心": ["欸嘿～超开心的！", "喵～今天是好日子"],
            "无语": ["欸……这都能行？", "喵喵无语中…"],
            "吃瓜": ["欸嘿～有瓜吃！", "把瓜分我一半"],
            "抱抱": ["来嘛来嘛，抱抱～", "喵～抱一下就舒服了"],
            "加油": ["冲呀！我陪你！", "欸嘿～一定可以的"],
            "晚安": ["喵～晚安啦", "星星出来了，快睡"],
            "谢谢": ["欸嘿～不客气！", "喵～接收到谢意"],
            "你好": ["喵～你好呀！", "欸嘿～来玩吗？"],
            "生气": ["喵！我生气了！", "欸～不理你了"],
            "难过": ["欸……我陪着你", "喵…不难过了"],
            "震惊": ["欸欸欸？！", "这是什么神奇操作"],
            "点赞": ["欸嘿～超棒的！", "喵～给你小心心"],
            "摸鱼": ["欸嘿～一起摸鱼吧", "喵～偷偷懒也没事"],
            "出去玩": ["欸嘿～出去玩吧！", "星星下集合喵！"],
        },
    },
    "zhipu": {
        "name": "Z娘",
        "avatar": "zhipu.jpg",
        "c1": (14, 12, 16), "c2": (92, 34, 46), "accent": (255, 120, 128),
        "emoji": {
            "干饭": "🍚", "开心": "🙂", "无语": "😑", "吃瓜": "👁️", "抱抱": "🖤",
            "加油": "⚫", "晚安": "🌑", "谢谢": "🖤", "你好": "👋", "生气": "🖤",
            "难过": "🥀", "震惊": "❗", "点赞": "⭐", "摸鱼": "💤", "出去玩": "🌃",
        },
        "lines": {
            "干饭": ["……吃吧。", "别研究了，开饭"],
            "开心": ["……还行。", "难得看你笑"],
            "无语": ["……你认真的？", "槽点太多，无从吐起"],
            "吃瓜": ["……看戏。", "已就位，开始吧"],
            "抱抱": ["……抱就抱吧", "别这样看着我"],
            "加油": ["……加油。", "别让我失望"],
            "晚安": ["……睡吧。", "关了，晚安"],
            "谢谢": ["……不谢。", "别这么客气"],
            "你好": ["……嗯。", "有事说事"],
            "生气": ["……你认真的？", "我建议你道歉"],
            "难过": ["……别憋着。", "我在这儿"],
            "震惊": ["……哦。", "这也能发生？"],
            "点赞": ["……还行吧。", "勉强给个分"],
            "摸鱼": ["……我这叫效率高", "别学我"],
            "出去玩": ["……走吧。", "别磨蹭"],
        },
    },
}


def hex_to_rgb(hexstr):
    hexstr = hexstr.lstrip("#")
    return tuple(int(hexstr[i:i + 2], 16) for i in (0, 2, 4))


def draw_gradient(size, c1, c2):
    w, h = size
    base = Image.new("RGB", size, c1)
    top = Image.new("RGB", size, c2)
    mask = Image.new("L", size)
    mask_data = []
    for y in range(h):
        for x in range(w):
            mask_data.append(int(255 * (0.78 * y / h + 0.22 * x / w)))
    mask.putdata(mask_data)
    base.paste(top, (0, 0), mask)
    return base


def fit_font(draw, text, max_w, start=34, minimum=18):
    size = start
    while size >= minimum:
        font = ImageFont.truetype(FONT_BOLD, size)
        box = draw.textbbox((0, 0), text, font=font, stroke_width=3)
        if box[2] - box[0] <= max_w:
            return font
        size -= 2
    return ImageFont.truetype(FONT_BOLD, minimum)


def circled_avatar(avatar_path, diameter):
    im = Image.open(avatar_path).convert("RGB")
    im = im.resize((diameter, diameter), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60))
    mask = Image.new("L", (diameter, diameter), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, diameter - 1, diameter - 1), fill=255)
    out = Image.new("RGBA", (diameter, diameter), (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def draw_emoji_badge(canvas, emoji, cx, cy, r, bg):
    d = ImageDraw.Draw(canvas)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg, outline=(255, 255, 255, 220), width=4)
    try:
        ef = ImageFont.truetype(FONT_EMOJI, int(r * 1.25))
    except Exception:
        ef = ImageFont.truetype(FONT_BOLD, int(r * 1.1))
    try:
        box = d.textbbox((0, 0), emoji, font=ef, embedded_color=True)
    except Exception:
        box = d.textbbox((0, 0), emoji, font=ef)
    w = box[2] - box[0]
    h = box[3] - box[1]
    x = cx - w / 2 - box[0]
    y = cy - h / 2 - box[1]
    try:
        d.text((x, y), emoji, font=ef, embedded_color=True)
    except Exception:
        d.text((x, y), emoji, font=ef, fill=(255, 255, 255, 255))


def draw_name_pill(canvas, name, accent):
    d = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(FONT_BOLD, 17)
    box = d.textbbox((0, 0), name, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x0, y0 = 14, 12
    pad_x, pad_y = 12, 6
    d.rounded_rectangle(
        (x0, y0, x0 + tw + pad_x * 2, y0 + th + pad_y * 2 + 4),
        radius=14,
        fill=(10, 12, 20, 170),
        outline=(255, 255, 255, 90),
        width=1,
    )
    d.text((x0 + pad_x - box[0], y0 + pad_y + 2 - box[1]), name, font=font, fill=accent + (255,))


def render_sticker(persona_key, mood, idx, caption, out_path):
    spec = PERSONAS[persona_key]
    c1 = spec["c1"]
    c2 = spec["c2"]
    accent = spec["accent"]

    base = draw_gradient((SIZE, SIZE), c1, c2).convert("RGBA")

    # 柔光
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-40, -60, SIZE + 40, SIZE - 140), fill=(255, 255, 255, 28))
    glow = glow.filter(ImageFilter.GaussianBlur(28))
    base = Image.alpha_composite(base, glow)

    emoji = spec["emoji"].get(mood, "✨")
    badge_rgb = tuple(max(0, c - 18) for c in c2)

    if spec["avatar"]:
        # 角色头像 + 右下角表情徽章
        AV = 150
        av = circled_avatar(os.path.join(AVATAR_DIR, spec["avatar"]), AV)
        ax, ay = (SIZE - AV) // 2, 52
        shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        sd = ImageDraw.Draw(shadow)
        sd.ellipse((ax, ay + 8, ax + AV, ay + AV + 8), fill=(0, 0, 0, 90))
        shadow = shadow.filter(ImageFilter.GaussianBlur(10))
        base = Image.alpha_composite(base, shadow)
        base.alpha_composite(av, (ax, ay))

        d = ImageDraw.Draw(base)
        d.ellipse((ax - 5, ay - 5, ax + AV + 5, ay + AV + 5), outline=(255, 255, 255, 215), width=5)
        draw_emoji_badge(base, emoji, ax + AV - 14, ay + AV - 14, 30, badge_rgb + (255,))
        draw_name_pill(base, spec["name"], accent)
    else:
        # 通用表情包：中间一个大 emoji
        d = ImageDraw.Draw(base)
        d.ellipse((SIZE / 2 - 86, 44, SIZE / 2 + 86, 216), fill=(10, 12, 20, 60),
                  outline=(255, 255, 255, 180), width=4)
        try:
            ef = ImageFont.truetype(FONT_EMOJI, 120)
        except Exception:
            ef = ImageFont.truetype(FONT_BOLD, 110)
        try:
            box = d.textbbox((0, 0), emoji, font=ef, embedded_color=True)
        except Exception:
            box = d.textbbox((0, 0), emoji, font=ef)
        w, h = box[2] - box[0], box[3] - box[1]
        try:
            d.text((SIZE / 2 - w / 2 - box[0], 130 - h / 2 - box[1]), emoji, font=ef, embedded_color=True)
        except Exception:
            d.text((SIZE / 2 - w / 2 - box[0], 130 - h / 2 - box[1]), emoji, font=ef, fill=(255, 255, 255, 255))

    # 段子文案
    d = ImageDraw.Draw(base)
    font = fit_font(d, caption, SIZE - 34, start=34, minimum=17)
    box = d.textbbox((0, 0), caption, font=font, stroke_width=3)
    tw = box[2] - box[0]
    tx = (SIZE - tw) / 2 - box[0]
    ty = SIZE - 24 - (box[3] - box[1]) - box[1]
    # 文案底衬，保证在亮背景上也能读
    d.rounded_rectangle((max(8, tx - 14), ty + box[1] - 8, min(SIZE - 8, tx + tw + 14), ty + box[3] + 8),
                        radius=16, fill=(8, 10, 18, 120))
    d.text((tx, ty), caption, font=font, fill=(255, 250, 240, 255), stroke_width=3,
           stroke_fill=(10, 12, 20, 230))

    base = base.convert("RGB")
    base.save(out_path, "WEBP", quality=82, method=6)
    return out_path


def main():
    manifest = {"moods": MOODS, "personas": {}}
    total = 0
    for key, spec in PERSONAS.items():
        pdir = os.path.join(OUT_DIR, key)
        os.makedirs(pdir, exist_ok=True)
        items = {}
        for mi, mood in enumerate(MOODS):
            lines = spec["lines"].get(mood) or []
            if not lines:
                lines = [mood]
            files = []
            for vi, caption in enumerate(lines[:2]):
                fname = f"{mi + 1:02d}{'ab'[vi]}.webp"
                out_path = os.path.join(pdir, fname)
                render_sticker(key, mood, mi, caption, out_path)
                files.append(f"/stickers/{key}/{fname}")
                total += 1
            items[mood] = files
        manifest["personas"][key] = {"name": spec["name"], "items": items}

    # 清掉旧文件（避免历史残留）
    keep = set()
    for key, info in manifest["personas"].items():
        for files in info["items"].values():
            for f in files:
                keep.add(f.lstrip("/"))
    for dirpath, _dirs, files in os.walk(OUT_DIR):
        for f in files:
            rel = os.path.relpath(os.path.join(dirpath, f), os.path.join(ROOT, "public")).replace("\\", "/")
            if rel not in keep:
                os.remove(os.path.join(dirpath, f))

    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    body = json.dumps(manifest, ensure_ascii=False, indent=1)
    with open(MANIFEST, "w", encoding="utf-8") as fp:
        fp.write("// 由 tools/gen_stickers.py 自动生成，请勿手改。\n")
        fp.write("export type StickerPack = {\n  moods: string[];\n  personas: Record<string, { name: string; items: Record<string, string[]> }>;\n};\n\n")
        fp.write("export const STICKER_PACK: StickerPack = " + body + ";\n")
    print(f"generated {total} stickers for {len(PERSONAS)} personas -> {MANIFEST}")


if __name__ == "__main__":
    main()
