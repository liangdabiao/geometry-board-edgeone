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

# 数据库操作
makers db create geometry-board --database-region ap-guangzhou
makers db bind geometry-board --alias PG --project-id <id>
makers db sql <database-id> -f database/schema.sql
```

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
修改 EdgeOne 环境变量 `DEEPSEEK_MODEL`(官方 API 固定用 `deepseek-flash`,它与网关 `@makers/deepseek-v4-flash` 是同一模型;**不要用 `deepseek-chat`**——那是关闭推理的旧别名)或 `MAKERS_MODELS_KEY`(切 EdgeOne Makers 网关,50 万 token/月免费)。

---

## 致谢

- 画板集成方案参考:[Geogebra-WebChat](https://github.com/liangdabiao/Geogebra-WebChat)
- GeoGebra:[geogebra.org](https://www.geogebra.org/)
- AI 推理:[DeepSeek](https://platform.deepseek.com/) / [EdgeOne Makers 内置网关](https://cloud.tencent.com/document/product/1552/127427)
- 部署:[腾讯云 EdgeOne Pages](https://pages.edgeone.ai)

## License

MIT
