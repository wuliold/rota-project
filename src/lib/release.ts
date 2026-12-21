/**
 * 发布信息：网页端代码、/api/version 接口、public/update.json、APK 版本号需要保持一致。
 * 每次发新版（无论是安装包还是网页内容更新）都改这里和 public/update.json。
 */
export const RELEASE = {
  versionCode: 13,
  versionName: "1.3.4",
  /** 网页内容版本：哪怕安装包没变，只要网页更新了就换这个值，客户端能提醒刷新 */
  webVersion: "2026.12.21.18",
  url: "/download/rota-1.3.4.apk",
  notes: "重编安装包修复打不开（dex字符串表乱序）· 启动异常直接显示原因",
} as const;

export type ReleaseInfo = typeof RELEASE;

/** 更新公告：每次发版在这里加一条，前端会据此弹出公告卡片（每个版本只弹一次）。 */
export type Announcement = {
  version: string;
  date: string;
  title: string;
  items: string[];
};

export const ANNOUNCEMENTS: Announcement[] = [
  {
    version: "1.3.4",
    date: "2026-12-21",
    title: "安装包打不开的真正修复",
    items: [
      "彻底重编安卓壳：之前只改旧包里的字符串，把 dex 字符串表顺序弄乱了，系统启动校验直接拒绝（所以装得上但点开闪退）",
      "现在用安卓官方工具链从源码重新编译，字符串表顺序、校验和、签名全部正确",
      "启动过程加了保护：万一出错会直接把错误显示在屏幕上，不再无声闪退",
      "版本号 1.3.4（versionCode 13），请先卸载旧版再装",
    ],
  },
  {
    version: "1.3.3",
    date: "2026-12-21",
    title: "外接接口 + 更新公告",
    items: [
      "新增「外接接口」：设置 → 接口里添加任意 HTTP 接口，群里发「/接口名 参数」就能调用，结果发回群里",
      "支持 GET/POST 等请求方式、自定义请求头与请求体，地址/参数用 {input} 占位符自动替换",
      "请求由服务端转发，绕开浏览器跨域限制；可停用/删除接口",
      "新增更新公告：每次升级会弹出本次更新要点，不用再猜改了什么",
      "重出安装包：修复之前安装包装上后闪退的问题（请卸载旧版再装）",
    ],
  },
  {
    version: "1.3.2",
    date: "2026-12-21",
    title: "群资料 + 识图表情包",
    items: [
      "自定义群资料：群头像、公告、群号、我的群昵称、置顶、免打扰",
      "识图功能：发图片自动看懂内容，配一张合适的表情包，群友据此接话",
      "头像支持自定义上传",
      "修复安装包 dex 校验导致的安装失败",
    ],
  },
];

/** 最新一条公告 */
export const LATEST_ANNOUNCEMENT = ANNOUNCEMENTS[0]!;
