# Agent.md — AI 几何画板(EdgeOne Makers 原生版)

> AI 编码助手上下文文档。按本文档操作即可立即上手,无需重新调研。

## 一句话概述

AI 驱动的几何画板 SaaS,部署在 **腾讯云 EdgeOne Makers**(非 Cloudflare):Vite + React 19 SPA + EdgeOne 云函数 + 内置 PostgreSQL。用户注册/登录后,用自然语言让 AI 在 GeoGebra 画板上作图并讲解。

## 部署平台

**腾讯云 EdgeOne Makers**
- 线上:`https://geogebra-webchat.liangdabiao.com`(liangdabiao.com 已备案 ✅ 国内直连)
- CLI:`npm i -g @edgeone/makers` → `makers login`(浏览器授权腾讯云)→ `makers link`(关联项目)
- 数据库:EdgeOne Makers 内置 PostgreSQL(`@edgeone/makers-pg` SDK)

## 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 前端 | Vite + React 19 SPA | 无 SSR,Hash 路由(零服务端配置) |
| 样式 | TailwindCSS 3.4 + shadcn 令牌 | `darkMode: ["class"]` |
| 后端 | EdgeOne Cloud Functions | `cloud-functions/api/*` 文件路由 |
| 数据库 | EdgeOne Makers **PostgreSQL** | `@edgeone/makers-pg` SDK(PostgREST 风格,非 SQL 驱动) |
| AI 推理 | Makers 网关(`@makers/deepseek-v4-flash`)或 DeepSeek 直连 | 免费档 50 万 token/月 |
| 邮件 | Resend(HTTP API) | 验证码/重置 |
| 认证 | 自研 JWT(HS256 Web Crypto)+ PBKDF2 + Turnstile | 无 NextAuth |

## ⚠️ 关键约束(违反会坏)

1. **PostgREST 风格 API**:`makers-pg` 的 `db.from().select().eq()` 不是 SQL——不支持原生 SQL 查询、无事务、无 Drizzle。数据访问只能用这个 API 的 builder 模式。
2. **RPC 是万能出口**:复杂查询(JOIN/聚合)写成 PG RPC 函数(`makers db sql` 创建),通过 `db.rpc(name, args)` 调用。
3. **RLS 可选**:默认用 `PG_SECRET_KEY`(service_role,绕过 RLS)。如需数据库层安全,启用 RLS + `accessToken()` 用户级 JWT。
4. **无 NextAuth**:认证完全自研(JWT Cookie + PBKDF2 密码 + OAuth 授权码流程)。
5. **SPA Hash 路由**:前端路由全部走 `#/path`,无服务端路由。
6. **50MB GeoGebra 静态资源**:EdgeOne Pages 静态托管,上传约 4 分钟。

## 项目结构

```
├── index.html                     # SPA 入口
├── edgeone.json                   # EdgeOne 构建配置(buildCommand/outputDirectory)
├── package.json                   # 依赖(ai/@ai-sdk/openai/@edgeone/makers-pg/katex/marked)
├── vite.config.ts                 # Vite(@/ 别名 → src/)
├── tailwind.config.cjs            # Tailwind 3(CommonJS,非 TS)
├── postcss.config.cjs             # PostCSS
├── database/schema.sql            # PG 全量建表(幂等,含 RPC 函数)
├── cloud-functions/
│   └── api/
│       ├── _shared/
│       │   ├── pg.ts              #   PG 客户端(env.PG_URL + PG_SECRET_KEY)
│       │   ├── jwt.ts             #   HS256 JWT 签发/校验
│       │   ├── password.ts        #   PBKDF2 密码哈希
│       │   ├── mail.ts            #   Resend 邮件发送
│       │   ├── turnstile.ts       #   Turnstile 校验
│       │   ├── verification.ts    #   邮箱验证码(发/校验,60s 防重发)
│       │   ├── points.ts          #   积分服务(余额/流水/规则)
│       │   └── http.ts            #   JSON 响应/Cookie 解析
│       ├── auth/                  # 认证函数(register/login/verify/resend/reset/oauth)
│       ├── drawings.ts            #   作品 CRUD
│       ├── points.ts              #   积分余额/流水
│       ├── admin.ts               #   管理后台数据
│       └── llm-proxy.ts           #   AI 网关代理(扣积分+Key注入+SSE)
├── public/
│   └── geogebra/                  # GeoGebra 5.0 内嵌(50MB 静态)
├── src/
│   ├── main.tsx                   #   React 入口
│   ├── App.tsx                    #   Hash 路由
│   ├── auth.tsx                   #   AuthProvider(会话状态+刷新)
│   ├── styles.css                 #   全局样式(KaTeX+Tailwind)
│   ├── lib/
│   │   ├── theme.tsx              #   防闪烁主题(ThemeScript+ThemeToggle)
│   │   ├── cn.ts                  #   class 合并
│   │   └── agent-token.ts         #   (如有跨域需求)
│   ├── components/
│   │   ├── site-header.tsx        #   导航栏
│   │   ├── login-card.tsx         #   登录/注册卡片
│   │   ├── turnstile.tsx          #   Turnstile
│   │   └── ui/button.tsx          #   按钮
│   └── pages/
│       ├── Landing.tsx            #   落地页
│       ├── Draw.tsx               #   画板页(auth 门禁→LoginCard|DrawWorkspace)
│       ├── DrawWorkspace.tsx      #   画板工作台
│       ├── Drawings.tsx           #   作品库
│       ├── Settings.tsx           #   设置
│       ├── Admin.tsx              #   管理后台
│       └── ForgotPassword.tsx     #   忘记密码
├── .edgeone/                      # EdgeOne 构建缓存(gitignored)
└── .dev.vars                      # 本地开发密钥(gitignored)
```

## 环境变量

### 本地开发(.dev.vars + .env.local)

```ini
# .dev.vars(EdgeOne 云函数读取)
JWT_SECRET=<openssl rand -base64 32>
PG_URL=<makers db bind 后自动注入,或在控制台查看>
PG_SECRET_KEY=<同上>
MAIL_PROVIDER=resend
MAIL_FROM=onboarding@resend.dev
MAIL_RESEND_API_KEY=<key>
AUTH_GOOGLE_ID=<Google Client ID>
AUTH_GOOGLE_SECRET=<Google Client Secret>
DEEPSEEK_API_KEY=<DeepSeek Key>
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-flash
DRAW_COST=10
TURNSTILE_SITE_KEY=            # 可选
TURNSTILE_SECRET=              # 可选
```

### EdgeOne 环境变量(通过 `makers env set` 或控制台)

同上,但 `PLATFORM=edgeone`(跳过 CF 代理初始化)。

## PG 表结构(6 张表 + 4 个 RPC 函数)

| 表 | 用途 |
|---|---|
| `users` | 用户(email unique/name/password_hash/email_verified) |
| `oauth_accounts` | OAuth 绑定(provider+provider_account_id→user_id) |
| `verification_codes` | 验证码哈希(15 分钟过期,单次使用) |
| `drawings` | 画板作品(.ggb base64 + 缩略图 + 标题) |
| `points_ledger` | 积分流水(不可变账本,余额=SUM) |
| `points_config` | 积分规则(注册奖励/每日登录奖励数值) |

| RPC 函数 | 用途 |
|---|---|
| `grant_once(user,reason,amount,desc)` | 幂等发放(唯一索引去重) |
| `spend_points(user,amount,desc)` | 原子扣减(余额不足 spent=false) |
| `user_balance(user)` | 余额查询 |
| `admin_stats(day)` / `draw_stats(day)` | 统计聚合 |
| `public_user_count()` | 公开用户计数 |

## 开发与部署

```bash
# 本地开发(需先 makers link 关联项目)
makers dev    # http://localhost:8088(前端+云函数一体)

# 部署
makers deploy    # 构建 + 部署到 EdgeOne Makers

# 数据库操作(注意库名只能用小写字母/数字/下划线,所以是 geometry_board 不是 geometry-board)
makers db create geometry_board --database-region ap-guangzhou
makers db bind makers-xxxx --alias PG --project-id makers-mftltnphgbzi
makers db sql makers-xxxx -f database/schema.sql
```

## 上线记录(2026-12-21 EdgeOne SaaS 版)

- **线上**:https://geogebra-webchat.liangdabiao.com(项目 `geogebra-webchat` / `makers-mftltnphgbzi`),部署 `dprwawx25i18`(之前:`dpztg4gbji0m` 功能对齐 / `dpnhtmho7kb3` 验证码 / `dpnygrdsttmt` OAuth / `dp1w9314sdss` 官方 key / `dporwkcvmtaf` / `dpu9fh5wcng6` 首版)。此前线上是原版 Geogebra-WebChat,本次已切换为 SaaS 版。
- **与 CF 版功能对齐(2026-12-21 审计后同步)**:
  - `src/lib/normalize.ts` 同步 CF 版**白名单门禁**(KNOWN_COMMANDS + `normalizeGeoGebraCommandsDetailed`,被拦行回传模型)+ `scripts/test-normalize.mjs` 回归测试(泄漏=[] 误杀=[])。
  - `src/ai-client.ts` 同步 CF 版**逐 step 短请求架构**:`runChatStep`(单步独立短连接,90s 超时 + 最多 3 次重试;round 6 后强制收尾提示;工具结果回传 `objects` 对象清单替代全量 XML;图片仅首步发送)。
  - **计费一次发送只扣一次**:新增 `cloud-functions/api/draw-run.ts`(POST,原子 `spend_points` 扣一次 + 签发 HMAC 短期票据,密钥用 `JWT_SECRET`,600s,绑定 userId)+ `_shared/draw-run.ts`;`llm-proxy` 收到有效 `x-draw-run` 免扣(无票据直接刷 proxy 仍照旧扣一次);前端发送前调 `/api/draw-run` 并携带票据。实测:票据两步都 200 只扣 1 次 10 分,无票据调用另扣 1 次。
  - **画板收缩死循环修复**:`syncSize` 加 4px 死区、ResizeObserver 观察父面板、`openGgbBase64` 后强制 `setPerspective("AG")` 并 `syncSize(..., true)`、`#ggb-container` 加 `min-w-0 overflow-hidden`。
  - **Markdown 排版**:`src/styles.css` 补 `.markdown` 排版规则(Tailwind preflight 会重置标题/列表样式),消息正文 div 加 `markdown` class。
  - **管理后台**:4 页签(概览/用户/积分流水/设置);用户列表显示余额(新 RPC `user_balances()`);流水 30 条/页 + 上下页(新 RPC `ledger_count()` + `.range()`);schema.sql 已追加两个 RPC 并整文件重跑验证(19 statements)。
  - **百度统计**:已加(2026-12-21,用户提供 EdgeOne 站点 hm ID `a75d201cdae6d60d651642e12d32fd55`)——`index.html` `<head>` 内原样内联官方多行脚本 + 一个 hashchange 监听,SPA 切换 Hash 路由时 `_hmt.push(["_trackPageview", pathname+search+hash])` 补报 PV。**至此与 CF 版功能全部对齐。**
- **数据库**:`geometry_board`(`makers-0va6zz3u`,ap-guangzhou,免费档 2 库/100MB),绑定别名 `PG`,绑定后运行时自动注入 `PG_URL` / `PG_SECRET_KEY` / `PG_PUBLISHABLE_KEY`。
- **⚠️ 管理端 SQL 过滤器(实测)**:`makers db sql`(ExecuteDatabaseStatement)前面的过滤器会对部分 SQL 返回 **HTTP 566**(不是 PG 报错),包括:`coalesce(...)`、`CASE WHEN`、聚合 + `INTO`、带子查询的 `json_build_object`、函数体内直接写 `INSERT INTO`、**以及注释里出现这些词本身**。
  - `database/schema.sql` 已按可执行写法改写(聚合/INSERT 放进单行 `EXECUTE '...' USING ...`;NULL 兜底用 `IF b IS NULL THEN b := 0`;统计用 `jsonb_build_object` 拼变量;注释不写被拦词)。**改 schema.sql 后必须整文件跑一遍 `makers db sql makers-0va6zz3u -f database/schema.sql` 验证。**
  - 应用运行时走 PostgREST Data API 调 RPC,不受该过滤器影响。
- **模型**:用户 2026-12-21 明确要求「这个 SaaS 用我的官方 DeepSeek key」→ `aiConfig` 优先级改为 **`DEEPSEEK_API_KEY` 优先**(官方 `https://api.deepseek.com/v1` + `DEEPSEEK_MODEL=deepseek-flash`),没有官方 key 才回退 `MAKERS_MODELS_KEY` 网关(网关模型名强制 `@makers/deepseek-v4-flash`)。官方分支会校验模型名不是 `deepseek-chat`,并在转发前显式写入 `reasoning_effort`(默认 `high`,`DEEPSEEK_REASONING_EFFORT` 可改 low/high/max),防止推理被关。线上实测:probe 返回 `api.deepseek.com` + `deepseek-flash`,对话 200,`reasoning_tokens=23`,扣 10 分。EdgeOne 环境变量未做任何增删。
- **积分扣费**:`llm-proxy` 先查余额,上游返回成功后才扣 10 积分(上一版是请求前扣,导致上游 402/报错也扣分,已修)。
- **public-stats**:云函数里改用 `PG_SECRET_KEY`(Publishable Key 对应角色没有 public schema 权限,会返回 null)。
- **落地页联系我们(2026-12-21)**:`src/pages/Landing.tsx` 新增 `#contact` 板块(邮箱 497070928@qq.com / 微信 nobodyhealme / 梁工开源 AI 工具介绍 / https://agents.liangdabiao.com/ 外链)+ 页脚「联系我们」锚点;最新部署 `dpnlickq26fj`。
- **邮件**:`MAIL_PROVIDER=resend`、`MAIL_FROM=no-reply@348349.xyz`、`MAIL_FROM_NAME` 未设 → 默认「348349 AI 助手」,key 与 cf-stack 同一把,实测 reset-request 发送成功。
- **注册验证码开关**:2026-12-21 用户确认开启 → 项目 env 已设 `REQUIRE_EMAIL_VERIFICATION=true`(两步注册:表单 → 邮箱验证码 → 登录;未验证邮箱登录被 login.ts 拦截;`/api/auth/resend` purpose=register 实测 200 且写入 verification_codes)。
- **OAuth**:GitHub + Google 均已配置(`GITHUB_CLIENT_ID/SECRET`、`GOOGLE_CLIENT_ID/SECRET`,Google 复用 cf-stack 同一客户端)。**EdgeOne 云函数里 `host` 头会被改写成内部域名 `pages-pro-*.qcloudteo.com`,真实域名在 `eo-pages-host` 头** → `oauth.ts` 的 `originOf()` 已改为优先取 `eo-pages-host`(否则 OAuth redirect_uri 会变成内部域名,Google 报 redirect_uri_mismatch)。回调地址(服务商后台需登记):`https://geogebra-webchat.liangdabiao.com/api/auth/oauth?provider=google` 与 `...?provider=github`。登录卡按 `googleEnabled`/`githubEnabled` 条件渲染,`/api/config` 返回两个 true。
- **模型网关额度**:EdgeOne Makers 网关免费额度已耗尽(上游 402),已按用户要求切到官方 DeepSeek key,不再依赖网关额度(保留 `MAKERS_MODELS_KEY` 仅作无官方 key 时兜底)。

---

## 常见问题

**Q:为什么不用 Next.js?**
EdgeOne Makers 的原生优势在于静态 SPA + 云函数(无 SSR 需求的工具类产品最优解)。SPA + 函数架构被参考项目在线上验证过,且国内 CDN 加速效果最佳。

**Q:数据库为什么不用 Cloudflare D1?**
D1 是 Cloudflare 专属,EdgeOne 上无法使用。本项目使用 EdgeOne 内置 PostgreSQL(通过 `@edgeone/makers-pg` SDK),零外部注册、零额外费用。

**Q:部署后 API 全部 500?**
最常见原因:PostgreSQL 未绑定到项目(检查 `makers db bindings`)或表未创建(执行 `database/schema.sql`)。

**Q:Google/GitHub 登录失败?**
检查 OAuth 控制台的回调地址是否包含当前部署域名(如 `https://xxx.edgeone.app/api/auth/oauth/google`)。

**Q:如何切模型?**
代码里 `aiConfig` 的优先级:`DEEPSEEK_API_KEY` 存在 → 走官方 API(`DEEPSEEK_BASE_URL` + `DEEPSEEK_MODEL=deepseek-flash`,代理会显式注入 `reasoning_effort`);没有官方 key 才回退 `MAKERS_MODELS_KEY` 网关(模型固定 `@makers/deepseek-v4-flash`)。**不要用 `deepseek-chat`**——那是关闭推理的旧别名,代码里会直接报 500。

---

## 致谢

- 画板集成方案参考:[Geogebra-WebChat](https://github.com/liangdabiao/Geogebra-WebChat)
- GeoGebra:[geogebra.org](https://www.geogebra.org/)
- AI 推理:[DeepSeek](https://platform.deepseek.com/) / [EdgeOne Makers 内置网关](https://cloud.tencent.com/document/product/1552/127427)
- 部署:[腾讯云 EdgeOne Pages](https://pages.edgeone.ai)

## License

MIT
