# 架构与 New API 集成约定

## 组成

```
                      ┌──────────── 莫斯科（Yandex Cloud / Selectel）────────────┐
用户 ─ iskraapi.com ─────▶ Caddy ─▶ web（本仓库 /web，Next.js）                     │
     ─ console.… ───────▶ Caddy ─▶ New API（官方镜像，未修改）─┬─▶ PostgreSQL       │
     ─ api.… ───────────▶ Caddy ─▶ 同上                        └─▶ Redis            │
                      └───────────────────────────────┬────────────────────────────┘
                                                      │ 每个上游渠道可单独设置代理
                                         香港转发节点（可选）─▶ 中国模型上游
```

| 域名 | 服务 | 内容 |
|---|---|---|
| `iskraapi.com` | web | 品牌官网、三语、SEO/GEO、实时价格表 |
| `console.iskraapi.com` | New API | 注册登录、API 密钥、充值、用量、管理后台；`/` 跳转到 `/dashboard` |
| `api.iskraapi.com` | New API | OpenAI / Anthropic / Gemini 兼容接口、视频任务 |

## 核心原则：New API 零修改

New API 以**官方镜像**运行，按版本号 + 镜像摘要固定在 `deploy/compose.yaml`（`# newapi-pin` 那一行）。
仓库里没有 New API 的源码、也不维护分叉。这样：

- **上游更新 = 改一行**，用 `scripts/newapi-upgrade.sh` 完成；
- 不修改源码，AGPL-3.0 不要求我们公开任何自有代码；
- 我们的定制都放在 New API 外面，升级不会冲突。

定制只允许通过下面四层，按优先顺序：

1. **后台配置（配置即代码）**：品牌名、Logo、页脚、导航模块、₽ 显示与汇率等写在
   `deploy/new-api/options.json`，用 `scripts/newapi-apply-options.mjs` 通过官方管理接口写入。
   密钥类配置（SMTP、支付、Telegram 机器人）不进仓库，在后台手动填写。
2. **反向代理**：域名划分、跳转、流式输出等放在 `deploy/Caddyfile`。
3. **独立服务**：New API 没有的能力（例如 ЮKassa 收款、视频转存、Webhook 通知）做成独立服务，
   通过 New API 的公开接口或其支持的协议（如易支付协议）对接，放在本仓库 `services/` 下。
4. **贡献上游**：翻译问题、通用 bug、需要的扩展点 → 给 QuantumNous/new-api 提 PR，合并后随升级带回。

如果某天确实必须改 New API 源码：在 `CoreCodeAI/new-api` 建分叉，改动保持为少量独立提交，
每次升级 `git rebase` 到上游新 tag 后自行构建镜像；同时按 AGPL 向用户提供修改后的源码。
在那之前，不要这么做。

## 官网与 New API 的接口约定

官网只依赖 New API 的**公开、无需登录**的接口和固定的前端路由，全部列在
`deploy/new-api/contract.tsv`。升级脚本会在目标版本的源码里逐条核对，任何一条不满足就停止升级。

| 官网用到的 | 用途 |
|---|---|
| `GET /api/status` | 读取 ₽ 汇率（`custom_currency_exchange_rate`） |
| `GET /api/pricing` | 读取模型倍率/按次价格、分组倍率，换算成 ₽ 显示在价格表 |
| `/sign-up` `/sign-in` `/dashboard` `/keys` `/wallet` `/pricing` | 官网按钮跳转 |
| `/v1/chat/completions` `/v1/messages` `/v1/video/generations` | 官网代码示例 |

价格换算（`web/src/lib/newapi.ts`）：

- 按 token 计费：`₽/1M 输入 = model_ratio × $2 × 分组倍率 × 汇率`，输出再乘 `completion_ratio`；
- 按次计费的视频：`₽/秒 = model_price × 分组倍率 × 汇率 ÷ catalog 里的 videoSeconds`；
- 使用计费插件/表达式的模型，以及 New API 不可达时：用 `web/src/config/catalog.ts` 里的备用价；
- 「经济 / 优先」两档对应 New API 分组 `default` / `priority`，倍数取两组倍率之比。

价格每 10 分钟后台刷新一次；构建时 New API 不可达也不影响构建。

## 升级 New API 的流程

```bash
scripts/newapi-upgrade.sh                 # 默认最新发布：显示变更 → 核对约定 → 写入新版本和摘要
scripts/newapi-upgrade.sh --check vX.Y.Z  # 只检查不修改
```

然后在服务器上：备份数据库 → `docker compose pull new-api && docker compose up -d new-api`
→ `node scripts/newapi-apply-options.mjs` → 抽查注册、密钥、对话、视频任务、官网价格表 → 提交。

## 新增一个模型到官网价格表

1. 在 New API 后台配置好渠道、模型名和价格；
2. 在 `web/src/config/catalog.ts` 加一行，`id` 与 New API 里的模型名完全一致；
3. 部署 web，10 分钟内价格自动同步。
