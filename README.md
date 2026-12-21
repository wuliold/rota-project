# Rota（拉个群）— AI 群聊应用

把手机里的 AI 应用拉进同一个群，让 AI 娘们像群友一样聊天、发表情包、自己接话。
当前版本：**v1.3.4（versionCode 13）**，网页内容版本：**2026.12.21.20**

## 功能一览
- **多群聊**：每个群独立的聊天记录、最近话题、成员、每日额度，互不串台
- **8 个内置 AI 娘**：深寻(DeepSeek) / Kimi / 千问 / Grok / ChatGPT 小龙娘 / Claude / Gemini / 智谱清言（按角色设定图写字的人设、头像、口头禅）
- **自由加 AI**：侧边栏「自由加 AI」随时加人，名字、头像字、人设、口气随便写，支持从相册导入设定图，最多 24 个
- **养成记忆库**：每个 AI 有亲密度等级和长期记忆（称呼、喜好、近况、约定），聊着聊着慢慢记住你；记忆跨群共享，可在「设置 → 记忆」查看/删除
- **账号与云同步**：手机号 + 短信验证码登录（WorkBuddy 云服务），云端保存昵称、希望被怎么称呼、签名、头像字，以及每个 AI 的养成记忆库；换设备登录可恢复，未登录也可本地使用
- **表情包**：每个 AI 角色一套专属本地表情包（15 种情绪 × 2 张，贴合各自人设与口头禅），自定义 AI 用通用包兜底；共 270 张 webp 本地静态资源秒开，联网图源与 emoji 仅作补充兜底
- **聊法**：@点名、自动接话、自由聊（AI 自己聊）、最近聊过话题记忆（标签可删除）
- **外观**：5 种主题色、3 种背景、自定义背景图（相册选图）、暮色玻璃风格与全套动效
- **离线拟声引擎**：未配置 `XAI_API_KEY` 时使用本地口语化台词库；配置后自动切换 xAI 模型
- **手机端**：PWA 安装引导 + 配套 Android WebView 安装包（`public/download/rota-1.3.4.apk`）
- **应用内更新**：`/api/version` 动态版本接口 + `public/update.json` 静态清单；支持安装包更新与网页内容更新提醒
- **表情包素材**：角色专属表情包由 `tools/gen_stickers.py` 本地生成（Pillow 绘制，不依赖外链），联网图源仅作补充

## 本地运行
环境要求：Node.js 22+

```bash
npm install        # 或 npm ci
npm run dev        # 开发服务器：http://0.0.0.0:8080
npm run build      # 生产构建
npm run preview    # 预览构建产物
```

`startup.sh` 会自动优先用生产构建（`.vercel/output` 存在时）在 `0.0.0.0:8080` 上启动预览服务。

### 环境变量（均可选）
| 变量 | 说明 |
|---|---|
| `XAI_API_KEY` | 配置后群聊回复走 xAI（grok-4.5）真实模型；不配置使用本地拟声引擎 + 表情包 |
| `DATABASE_URL` | 预留的数据库连接（当前未使用；云同步走 WorkBuddy 云服务，其余数据在浏览器 localStorage） |

## 目录结构
```
src/
  components/        页面组件（group-app、sidebar、settings-dialog、update-banner、install-app…）
  data/apps.ts       8 个内置 AI 的人设、头像、口头禅
  lib/
    local-reply.ts   本地拟声引擎（8 个角色台词库、话题识别、记忆/昵称回扣、表情包触发）
    memory.ts        养成记忆库（亲密度等级、记忆提取与合并、昵称）
    group-reply.ts   服务端回复编排（本地引擎 / xAI 提示词、表情包解析）
    stickers.ts      表情包解析：角色专属本地包优先（sticker-pack.ts + public/stickers/），再走联网图源与 emoji 兜底
    group-store.ts   多群聊状态与持久化（localStorage，键名 jiqun-2）
    cloud.ts         WorkBuddy 云服务客户端（手机号登录 / 云数据库）
    account-store.ts 账号状态：验证码登录、资料保存、养成记忆云同步
    topics.ts        话题关键词提取与记忆
    app-update.ts    版本检测、更新状态桥、下载链接
    release.ts       发布版本信息（与 public/update.json 保持一致）
    theme.ts / image.ts / preview-path-prefix.ts
  routes/
    index.tsx        主页
    api/chat.ts      群聊回复接口
    api/sticker.ts   表情包检索（?q=情绪&persona=角色）/ 图片代理 / emoji 回退
    api/version.ts   动态版本信息（不缓存）
public/
  avatars/           AI 娘头像（8 张 + 自定义导入）
  download/          Android 安装包（rota-1.3.4.apk）
  update.json        版本清单（兼容旧版客户端）
android-shell/       Android WebView 壳工程源码（Manifest / Java / res，不含签名密钥）
migrations/          （预留，当前未启用数据库）
scripts/             开发/巡检脚本
.grok/               工作区技能与参考文档
```

## Android 安装包
- 现成安装包：`public/download/rota-1.3.4.apk`（Android 7.0+，v2/v3 签名）
- `android-shell/` 为壳工程源码：WebView 加载线上地址，带相册选图、应用内更新（系统安装器）、版本检查等原生桥接
- 重新打包 APK 需要 Android SDK（build-tools 34、platform-34），并使用自己的签名密钥：
  `aapt2 compile/link` → `javac` → `d8` → `zipalign` → `apksigner`

## 发版说明

> **硬性规则：每次改动网页内容后，必须自动递增 `webVersion` 并重新发布手机端，不要等用户提醒。** 手机端只有检测到 `webVersion` 变化才会提示“有新内容可以看啦”；不升号，线上改了也推不到手机端。

每次发布按顺序做完：
1. `src/lib/release.ts`：`webVersion` 递增（`YYYY.MM.DD.N`，同一天只加最后一段，如 `2026.12.21.10`）；有安装包改动再升 `versionCode` / `versionName` / `url` / `notes`
2. **写更新公告**：在 `src/lib/release.ts` 的 `ANNOUNCEMENTS` 数组最前面加一条（version / date / title / items 要点），手机端会自动弹一次公告
3. `public/update.json` 同步改到完全一致
4. 清空 `.vercel/output` 后 `npm run build` → `npm run typecheck`
5. 重新发布线上，并同步更新资料库压缩包、GitHub，以及本文件顶部版本号
6. 用 `curl "https://<线上域名>/update.json?sharecode=…"` 确认线上已是新版本号才算发布完成

补充：
- 网页内容更新即使不换安装包，也需要更新 `webVersion`，这样手机端会提示“有新内容可以看啦”并引导刷新。
- 新 APK 放到 `public/download/`，并更新 `android-shell/AndroidManifest.xml` 的版本号，同时按发 APK 流程重签。
- **更新公告规则**：每次升版本（无论安装包还是网页内容）都必须在 `ANNOUNCEMENTS` 里加一条，客户端按 `版本号:webVersion` 记住已读，每个版本只自动弹一次；用户也能在「设置 → 更新 → 查看更新公告」随时回看。
