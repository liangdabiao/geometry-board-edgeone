# 📐 Geometry Board — AI 几何画板(EdgeOne Makers 原生版)

**_说人话,画数学:用自然语言让 AI 在 GeoGebra 画板上作图,同步讲解推导过程。_**

这是一个部署在**腾讯云 EdgeOne Makers** 上的全栈 AI SaaS 应用:Vite + React 19 SPA + EdgeOne 云函数 + 内置 PostgreSQL。用户注册/登录后,输入自然语言数学题,AI 自动翻译成 GeoGebra 命令在画板上作图,并用 KaTeX 渲染推导过程。

> 与 Cloudflare 版(`geogebra.348349.xyz`)共享前端组件设计,但**技术栈完全独立**:
> 本项目不依赖 Cloudflare 任何产品(D1/Workers/NextAuth/OpenNext 均未使用)。
> 数据库、账号、积分、作品与 CF 版**完全隔离**。

---

## 目录

- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [功能特性](#功能特性)
- [快速开始](#快速开始)
- [数据库](#数据库)
- [环境变量](#环境变量)
- [登录与注册](#登录与注册)
- [API 一览](#api-一览)
- [部署上线](#部署上线)
- [免费额度](#免费额度)
- [目录结构](#目录结构)
- [常见问题](#常见问题)

---

## 技术栈

| 层次 | 技术 | 说明 |
|---|---|---|
| 前端 | **Vite + React 19 + TypeScript** | SPA,无 SSR(工具类产品不需要) |
| 样式 | **TailwindCSS 3 + shadcn 设计令牌** | 明暗双主题,防闪烁切换 |
| 数学渲染 | **KaTeX + marked** | AI 输出的公式与 Markdown |
| 画板 | **GeoGebra 5.0 web3d**(本地内嵌 50MB) | 不依赖 CDN,离线可用 |
| AI 推理 | **DeepSeek API**(`deepseek-flash`,带视觉) | 或 EdgeOne Makers 内置网关(免费 token) |
| 后端 | **EdgeOne Cloud Functions**(`cloud-functions/api/*` 文件路由) | 无独立服务器,边缘运行 |
| 数据库 | **EdgeOne Makers PostgreSQL**(内置,`@edgeone/makers-pg` SDK) | Serverless SQLite→PG,免费 100MB 起 |
| 邮件 | **Resend**(HTTP API) | 注册验证码 / 密码重置 |
| 人机验证 | **Cloudflare Turnstile** | 拦截注册/登录刷子(配置后自动启用) |
| 部署 | **EdgeOne Makers CLI**(`edgeone makers deploy`) | 一键构建 + 部署 |

---

## 系统架构

```
┌─ EdgeOne Pages 静态托管(Vite SPA dist/)────────────────┐
│  ├─ / 落地页(营销)                                   │
│  ├─ /draw 画板工作台                                  │
│  │    ├─ GeoGebra 5.0 web3d 内嵌(public/geogebra)   │
│  │    ├─ AI 工具循环(浏览器内,ai SDK)             │
│  │    └─ 图片读题 / 导出全家桶 / 单条删除           │
│  ├─ /drawings 作品库 / /settings 设置               │
│  └─ /admin 管理后台(白名单)                       │
└────────────────┬────────────────────────────────────┘
                 │ fetch(同源,HttpOnly Cookie 自动携带)
┌────────────────▼────────────────────────────────────┐
│ cloud-functions/api/*(EdgeOne Cloud Functions)      │
│ ├─ auth/register    注册(Turnstile+验证码+PBKDF2) │
│ ├─ auth/login       登录(校验→ JWT Cookie)        │
│ ├─ auth/verify-register  验证码校验+发奖励         │
│ ├─ auth/oauth/*     Google/GitHub 授权码流程       │
│ ├─ auth/reset-*     忘记密码                        │
│ ├─ auth/profile     修改昵称/头像                   │
│ ├─ auth/password    修改密码                        │
│ ├─ drawings         作品 CRUD(makers-pg)          │
│ ├─ points           余额/流水                       │
│ ├─ admin            统计/规则/调整(白名单)       │
│ └─ llm-proxy        AI 网关代理(扣 10 积分→转发)  │
│     Key: DEEPSEEK_API_KEY 或 MAKERS_MODELS_KEY     │
└────────────────┬────────────────────────────────────┘
                 │ @edgeone/makers-pg(secret key)
┌────────────────▼────────────────────────────────────┐
│ EdgeOne Makers PostgreSQL(内置,独立)              │
│ ├─ users(email/name/password_hash/email_verified) │
│ ├─ oauth_accounts(provider 绑定)                  │
│ ├─ verification_codes(验证码哈希)                │
│ ├─ drawings(.ggb base64 + 缩略图)                │
│ ├─ points_ledger(不可变流水)+ points_config      │
│ └─ RPC: grant_once / spend_points / user_balance │
└─────────────────────────────────────────────────────┘
```

**身份认证**:自研轻量 auth——注册时 PBKDF2 哈希密码,登录成功签发 HS256 JWT 写入 HttpOnly Cookie,前端 fetch 同源自动携带。OAuth 走标准授权码流程。

**AI 工具循环**:浏览器内运行(ai SDK),模型产出 `executeGeoGebraCommands` 工具调用 → 画板执行 → 结果(XML+失败列表)回灌 → 模型继续,最多 6 轮自纠错。LLM 请求经 `/api/llm-proxy` 函数转发(Key 服务端注入,SSE 流式透传)。

---

## 功能特性

**登录与账户**
- ✅ 三种登录:Google OAuth / GitHub OAuth / 邮箱密码(免费注册)
- ✅ 注册邮箱验证码(Resend 发送,15 分钟有效,60 秒防重发)
- ✅ 忘记密码(邮箱验证码重置)
- ✅ Cloudflare Turnstile 人机验证(可选,配置后自动启用)
- ✅ 个人设置页:改昵称、头像 URL、修改密码
- ✅ JWT HttpOnly Cookie 会话(7 天)

**AI 画板**
- ✅ 流式聊天(GLM/DeepSeek 等多模型可切换)
- ✅ 对话历史持久化在 Durable Object SQLite
- ✅ 三类工具:服务端自动执行 / 客户端执行 / 人工审批
- ✅ 每用户独立 Agent 实例,隔离数据
- ✅ 作品库:自动保存 + 手动保存 + 单条删除 + 重命名
- ✅ 导出:.ggb / TikZ(完整+精简)/ SVG / PNG

**运营**
- ✅ 积分系统:注册送 100、每日登录送 10、每次 AI 作图扣 10
- ✅ 管理后台:注册数/今日作图/活跃用户 + 用户列表 + 积分规则调整
- ✅ 落地页:渐变 Hero、实时注册统计、功能卡片

---

## 快速开始

### 前置条件

- Node.js ≥ 20
- [Bun](https://bun.sh)(或 npm/pnpm)
- 腾讯云账号,开通 EdgeOne Makers
- EdgeOne CLI 已安装并登录:`npm i -g edgeone && edgeone login`
- Resend API Key([resend.com/api-keys](https://resend.com/api-keys),免费 3000 封/月)
- DeepSeek API Key([platform.deepseek.com](https://platform.deepseek.com))

### 1. 安装依赖

```bash
cd geometry-board-edgeone
npm install          # 或 bun install
```

### 2. 配置本地环境变量

```bash
# .env.local(本地开发用,Vite 自动读取)
JWT_SECRET=<openssl rand -base64 32>
ADMIN_EMAILS=<你的邮箱>
DRAW_COST=10
MAIL_PROVIDER=resend
MAIL_FROM=onboarding@resend.dev
MAIL_RESEND_API_KEY=<你的 Resend Key>
AUTH_GOOGLE_ID=<Google OAuth Client ID>
AUTH_GOOGLE_SECRET=<Google OAuth Client Secret>
DEEPSEEK_API_KEY=<DeepSeek API Key>
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-flash
TURNSTILE_SITE_KEY=            # 可选,留空禁用
TURNSTILE_SECRET=              # 可选,留空禁用
```

同时创建 `.dev.vars`(EdgeOne 云函数本地开发读取):

```ini
JWT_SECRET=<同上>
ADMIN_EMAILS=<同上>
MAIL_PROVIDER=resend
MAIL_FROM=onboarding@resend.dev
MAIL_RESEND_API_KEY=<同上>
AUTH_GOOGLE_ID=<同上>
AUTH_GOOGLE_SECRET=<同上>
DEEPSEEK_API_KEY=<同上>
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-flash
DRAW_COST=10
TURNSTILE_SITE_KEY=            # 可选
TURNSTILE_SECRET=              # 可选
```

### 3. 初始化 EdgeOne 项目 + 数据库

```bash
# 初始化(生成 cloud-functions 示例)
edgeone makers init

# 关联到 EdgeOne 项目(需要已在控制台创建项目)
makers link

# 创建 PostgreSQL 数据库并绑定到项目
makers db create geometry-board --database-region ap-guangzhou
makers db bind geometry-board --alias PG

# 应用全部建表 SQL
makers db sql <database-id> -f database/schema.sql
```

### 4. 启动本地开发

```bash
npm run dev    # 或 makers dev,打开 http://localhost:8088
```

### 5. 部署上线

```bash
edgeone makers deploy -n <你的项目名>
```

---

## 环境变量一览

| 变量 | 用途 | 必需 | 类型 |
|---|---|---|---|
| `JWT_SECRET` | JWT 签名密钥(`openssl rand -base64 32`) | ✅ | secret |
| `ADMIN_EMAILS` | 管理员邮箱(逗号分隔) | ✅ | var |
| `DRAW_COST` | 每次 AI 作图消耗积分 | ✅ | var |
| `PLATFORM` | 设为 `edgeone`(跳过 CF 代理初始化) | ✅(部署) | var |
| `MAIL_PROVIDER` | 邮件服务:`resend` / `smtp` | ✅ | var |
| `MAIL_FROM` | 发件地址 | ✅ | var |
| `MAIL_RESEND_API_KEY` | Resend API Key | ✅ | secret |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth | ✅ | secret |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | GitHub OAuth | ❌ 可选 | secret |
| `DEEPSEEK_API_KEY` | DeepSeek API Key | ✅ | secret |
| `DEEPSEEK_BASE_URL` | DeepSeek API 地址 | ✅ | var |
| `DEEPSEEK_MODEL` | 模型名(如 `deepseek-flash`) | ✅ | var |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET` | Turnstile 人机验证 | ❌ 可选 | secret |

---

## 登录与注册

| 方式 | 前置配置 | 说明 |
|---|---|---|
| Google OAuth | Google Console 配置回调 | 授权后自动创建账户 |
| GitHub OAuth | GitHub Developer Settings 配置回调 | 同上 |
| 邮箱+密码 | 无(仅需 Resend Key 发验证码) | 注册 → 邮箱验证码 → 自动登录 |

**回调地址**(在你的 OAuth 控制台配置):
```
https://<你的域名>/api/auth/oauth/google    # Google 回调
https://<你的域名>/api/auth/oauth/github    # GitHub 回调
```

**邮箱注册流程**:填写昵称/邮箱/密码 → 系统发 6 位验证码(Resend)→ 输入验证码 → 标记 `email_verified` + 自动登录 + 送注册积分。未验证的账号登录时会被拦截提示。

**密码安全**:PBKDF2-SHA256 加盐哈希(Web Crypto,100,000 迭代),数据库只存哈希。

---

## 数据库

PostgreSQL 表结构(在 `database/schema.sql`,幂等可重复执行):

| 表 | 用途 |
|---|---|
| `users` | 用户(id/email/name/password_hash/email_verified) |
| `oauth_accounts` | OAuth 提供商绑定(provider+provider_account_id→user_id) |
| `verification_codes` | 邮箱验证码(哈希存储,一次性,15 分钟过期) |
| `drawings` | 画板作品(.ggb base64 + 缩略图 + 标题) |
| `points_ledger` | 积分流水(不可变,余额 = SUM) |
| `points_config` | 积分规则(注册奖励/每日登录奖励数值) |

**RPC 函数**(SQL 层实现,保证原子性):
- `grant_once(user, reason, amount, desc)` — 幂等发放(唯一索引去重)
- `spend_points(user, amount, desc)` — 原子扣减(余额不足返回 spent=false)
- `user_balance(user)` — 余额查询
- `admin_stats(day)` / `draw_stats(day)` / `public_user_count()` — 统计

---

## API 一览

| 路径 | 方法 | 认证 | 说明 |
|---|---|---|---|
| `/api/auth/register` | POST | ❌ | 注册第一步(建号+发验证码) |
| `/api/auth/verify-register` | POST | ❌ | 注册第二步(验证码+JWT Cookie+奖励) |
| `/api/auth/login` | POST | ❌ | 邮箱密码登录 |
| `/api/auth/logout` | POST | ✅ | 退出(清除 Cookie) |
| `/api/auth/me` | GET | ✅ | 当前用户信息+积分余额 |
| `/api/auth/resend` | POST | ❌ | 重发验证码(60s 防重发) |
| `/api/auth/reset-request` | POST | ❌ | 忘记密码:发重置验证码 |
| `/api/auth/reset-confirm` | POST | ❌ | 验证码+新密码→重置 |
| `/api/auth/profile` | POST | ✅ | 更新昵称/头像 |
| `/api/auth/password` | POST | ✅ | 修改密码 |
| `/api/auth/oauth/{provider}` | GET | ❌ | OAuth 授权跳转/回调 |
| `/api/drawings` | GET/POST | ✅ | 作品列表/创建更新 |
| `/api/drawings?id=` | GET/PATCH/DELETE | ✅ | 单幅作品 |
| `/api/points` | GET | ✅ | 余额+个人流水 |
| `/api/llm-proxy` | POST | ✅ | AI 网关代理(扣积分+SSE) |
| `/api/public-stats` | GET | ❌ | 落地页统计 |
| `/api/config` | GET | ❌ | 前端配置(验证码开关等) |
| `/api/admin?action=` | GET/POST | ✅ admin | 统计/用户/流水/规则/调整 |

---

## 部署上线

```bash
# 部署 SPA + 云函数
edgeone makers deploy -n <你的项目名>

# 设置生产环境变量
edgeone makers env set JWT_SECRET "<值>" -e production
edgeone makers env set ADMIN_EMAILS "<邮箱>" -e production
edgeone makers env set DRAW_COST "10" -e production
edgeone makers env set PLATFORM "edgeone" -e production
edgeone makers env set MAIL_PROVIDER "resend" -e production
edgeone makers env set MAIL_FROM "no-reply@<域名>" -e production
edgeone makers env set MAIL_RESEND_API_KEY "<key>" -e production
edgeone makers env set DEEPSEEK_API_KEY "<key>" -e production
edgeone makers env set DEEPSEEK_BASE_URL "https://api.deepseek.com/v1" -e production
edgeone makers env set DEEPSEEK_MODEL "deepseek-flash" -e production

# 创建数据库 + 绑定 + 建表
makers db create <库名> --database-region ap-guangzhou
makers db bind <库名> --alias PG
makers db sql <database-id> -f database/schema.sql
```

---

## 免费额度

| 资源 | EdgeOne Makers 免费额度 | 说明 |
|---|---|---|
| 云函数调用 | 100 万次/月 | 每次页面加载 + API 调用都计一次 |
| 内置模型 | 50 万 token/月 | `@makers/deepseek-v4-flash`,按账号共享 |
| PostgreSQL | 100MB 起 | 按套餐升级 |
| Agents/Sandbox | 10 万 GB-s/月 | 高级场景使用 |
| 静态托管 | 含 CDN | 50MB GeoGebra 资源 + SPA |
| DeepSeek API | 按 token 计费 | 约 ¥1/百万 token,极低 |
| Resend | 3000 封/月 | 验证码 + 重置邮件 |

---

## 常见问题

**Q:`数据库未绑定:请先创建 Makers PostgreSQL 并绑定到项目`?**
需要通过 `makers db create` 创建数据库、`makers db bind` 绑定到项目。绑定后重新部署才会注入 `PG_URL / PG_SECRET_KEY` 环境变量。

**Q:部署后访问 500?**
检查 EdgeOne 控制台 → 函数日志。常见原因:环境变量缺失(尤其是 `JWT_SECRET`、`PG_URL`)或数据库表未创建(需执行 `database/schema.sql`)。

**Q:Google/GitHub 登录失败?**
检查 OAuth 控制台的回调地址是否包含当前部署域名(如 `https://xxx.edgeone.app/api/auth/oauth/google`)。

**Q:邮箱验证码收不到?**
检查 `MAIL_RESEND_API_KEY` 是否配置;Resend 免费档只能发到已验证域名,未验证域名时只能发给 Resend 账户注册邮箱。

---

## 目录结构

```
├── index.html                     # SPA 入口
├── edgeone.json                   # EdgeOne 构建配置
├── package.json                   # 依赖与脚本
├── vite.config.ts                 # Vite 配置(@/ 别名 → src/)
├── tailwind.config.cjs            # Tailwind 配置(darkMode: class)
├── postcss.config.cjs             # PostCSS
├── tsconfig.json                  # TypeScript(含 cloud-functions)
├── database/
│   └── schema.sql                 # PostgreSQL 全量建表(幂等)
├── public/
│   └── geogebra/                  # GeoGebra 5.0 web3d 内嵌(50MB)
├── cloud-functions/
│   └── api/
│       ├── _shared/               # 共享工具
│       │   ├── http.ts            #   JSON 响应/Cookie 解析
│       │   ├── jwt.ts             #   HS256 签发/校验
│       │   ├── password.ts        #   PBKDF2 哈希
│       │   ├── pg.ts              #   PG 客户端
│       │   ├── mail.ts            #   Resend 发件
│       │   ├── turnstile.ts       #   Turnstile 校验
│       │   ├── verification.ts    #   验证码发送/校验
│       │   └── points.ts          #   积分服务(发放/扣减/余额/规则)
│       ├── auth/                  # 认证函数
│       │   ├── register.ts        #   注册(发验证码)
│       │   ├── verify-register.ts #   验证码校验+登录+奖励
│       │   ├── login.ts           #   密码登录+每日奖励
│       │   ├── logout.ts          #   退出
│       │   ├── me.ts              #   会话信息+余额
│       │   ├── resend.ts          #   重发验证码
│       │   ├── reset-request.ts   #   忘记密码:发码
│       │   ├── reset-confirm.ts   #   验证码+新密码
│       │   ├── profile.ts         #   更新昵称/头像
│       │   ├── password.ts        #   修改密码
│       │   └── oauth.ts           #   OAuth 授权码流程
│       ├── drawings.ts            #   作品 CRUD
│       ├── points.ts              #   余额+流水
│       ├── llm-proxy.ts           #   AI 代理(扣积分+Key 注入+SSE)
│       ├── admin.ts               #   管理后台数据
│       ├── public-stats.ts        #   公开统计
│       └── config.ts              #   前端配置
├── src/
│   ├── main.tsx                   #   SPA 入口
│   ├── App.tsx                    #   Hash 路由
│   ├── auth.tsx                   #   认证上下文
│   ├── styles.css                 #   全局样式(KaTeX+Tailwind)
│   ├── ai-client.ts               #   AI 工具循环(浏览器内)
│   ├── geogebra.ts                #   GeoGebra 画板控制器
│   ├── lib/
│   │   ├── normalize.ts           #   中文命令→英文规范化
│   │   ├── ggb.ts                 #   .ggb 文件解析
│   │   ├── export.ts              #   导出下载
│   │   ├── image.ts               #   图片压缩
│   │   ├── tikz.ts                #   TikZ 生成(三档降级)
│   │   ├── providers.ts           #   模型服务商预置
│   │   ├── cn.ts                  #   class 合并
│   │   └── theme.tsx              #   明暗主题
│   ├── components/
│   │   ├── site-header.tsx        #   导航栏
│   │   ├── login-card.tsx         #   登录/注册卡片
│   │   ├── turnstile.tsx          #   Turnstile 组件
│   │   └── ui/button.tsx          #   按钮组件
│   └── pages/
│       ├── Landing.tsx            #   落地页
│       ├── Draw.tsx               #   画板页(登录门禁)
│       ├── DrawWorkspace.tsx      #   画板工作台
│       ├── Drawings.tsx           #   作品库
│       ├── Settings.tsx           #   个人设置
│       ├── Admin.tsx              #   管理后台
│       └── ForgotPassword.tsx     #   忘记密码
├── wrangler.jsonc                 # (CF 版遗留,本项目不使用)
└── SOP-从SaaS模板孵化新项目.md    # 从模板孵化新项目的 SOP
```

---

## 常见问题

**Q:为什么不用 Next.js?**
EdgeOne Makers 的原生优势在于静态 SPA + 云函数(无 SSR 需求的工具类产品最优解)。SPA + 函数架构被参考项目在线上验证过,且国内 CDN 加速效果最佳。

**Q:数据库为什么不用 Cloudflare D1?**
D1 是 Cloudflare 专属,EdgeOne 上无法使用。本项目使用 EdgeOne 内置 PostgreSQL(通过 `@edgeone/makers-pg` SDK),零外部注册、零额外费用。

**Q:构建时报 OOM / workerd 崩溃?**
设置 `NODE_OPTIONS="--max-old-space-size=2048"`。如果仍有问题,确认没有其他 `next dev` 或 `vite` 进程在同时运行。

**Q:部署后 API 全部 500?**
最常见原因:PostgreSQL 未绑定到项目(检查 `makers db bindings`)或表未创建(执行 `database/schema.sql`)。

**Q:如何切模型?**
修改 EdgeOne 环境变量 `DEEPSEEK_MODEL`(官方 API 固定用 `deepseek-flash`,它与网关 `@makers/deepseek-v4-flash` 是同一模型;**不要用 `deepseek-chat`**——那是关闭推理的旧别名)或 `MAKERS_MODELS_KEY`(切 EdgeOne Makers 网关,50 万 token/月免费)。

---

## 致谢

- 画板集成方案参考:[Geogebra-WebChat](https://github.com/liangdabiao/Geogebra-WebChat)
- GeoGebra:[geogebra.org](https://www.geogebra.org/)
- AI 推理:[DeepSeek](https://platform.deepseek.com/) / [EdgeOne Makers 内置网关](https://cloud.tencent.com/document/product/1552/127427)
- 部署:[腾讯云 EdgeOne Pages](https://pages.edgeone.ai)

## License

MIT
