# 架构与 New API 分叉约定

## 组成

```
                      ┌──────────────── GCP 芬兰（europe-north1）────────────────┐
用户 ─ iskraapi.com ──────▶ Caddy ─┬─ 营销页路径 ─▶ web（/web，Next.js）          │
       （同一个域名）               └─ 其余所有路径 ─▶ console（/console，          │
     ─ api.iskraapi.com ──────────▶ Caddy ─▶ 同上      New API 分叉）─┬─▶ Cloud SQL │
                      └───────────────────────────────────────────────┴─▶ Redis ──┘
                                      每个上游渠道可单独设置代理 ─▶ 中国模型上游
```

只有一个域名。Caddy 按路径分流（`deploy/Caddyfile`）：

| 路径 | 服务 | 内容 |
|---|---|---|
| `/`、`/ru`、`/en`、`/zh`、`/_next/*`、`/llms*.txt`、`/robots.txt`、`/sitemap.xml`、图标和分享图 | web | 品牌官网、三语、SEO/GEO、实时价格表 |
| 其余全部（`/sign-in`、`/dashboard`、`/keys`、`/wallet`、`/pricing`、`/api/*`、`/v1/*` …） | console | 注册登录、API 密钥、充值、用量、管理后台、OpenAI / Anthropic / Gemini 兼容接口 |
| `/api/deposit/alchemy/*` | deposit（内网 `iskra-deposit:8080`） | Alchemy 的链上转账 webhook，只放行这一条路径 |
| `api.iskraapi.com` | console | 同一后端，给已有集成和文档用 |
| `console.iskraapi.com`、`www.iskraapi.com` | — | 301 跳到 `iskraapi.com` 的同一路径 |

在控制台里点 Logo、「回到首页」都会整页跳到 `/`，也就是官网首页（`console/web/src/routes/index.tsx`）。

## 部署：合并到 main 即上线

```
iskra（公开）main push ─▶ ci.yml：console-go、console-web（GitHub 托管 runner）
                       └─▶ 触发 iskra-release（私有）release.yml，跑在组织的 GCP runner 上：
                            确认提交在 main 上 → 按 console/ 目录树构建镜像（没变就复用）
                            → 等 gate、console-go、console-web 通过 → 经 IAP 隧道 SSH 到 iskra-1
                            → deploy/gcp/remote.sh：写入 CONSOLE_IMAGE（按 digest）、重启、等健康检查
```

iskra 必须公开（AGPL，控制台页脚的源码链接指向它），而 GCP runner 池只接受私有仓库，
否则 fork 的 PR 能在有生产权限的机器上跑代码，所以构建和部署放在私有仓库 `CoreCodeAI/iskra-release`。
它用服务账号 `iskra-release`（只能推 `iskra` 镜像库、只能经 IAP 连 iskra-1 的 22 端口）和专用 SSH 用户
`iskra-release`。线上版本记在 iskra-1 的 `/opt/iskra/DEPLOYED`；回滚在 iskra-release 手动运行
release，填旧提交并勾选 `release_older`，或本地 `DEPLOY_REV=<提交> deploy/gcp/deploy.sh`。
`iskra-deposit` 不在自动部署范围内，仍由项目所有者手动部署（`deposit/README.md`）。

## 核心原则：分叉，但改动小而集中

`console/` 是 New API 的分叉（上游版本见 `console/UPSTREAM`）。目标是统一 Iskra 的外观，而不是重写它：

- **改动只放在前端的外观层**：`styles/iskra.css`（配色、字体、按钮、卡片）、品牌组件
  `components/iskra/`、登录页外壳、顶栏/侧栏的 Logo 和入口。Go 后端不改。
  完整清单在 `console/ISKRA-CHANGES.md`，也可以用 `git diff vendor/new-api -- console/` 查看。
- **业务页面（表格、表单、图表）靠主题变量统一**，不逐页重写，这样合并上游时冲突最少。
- **功能性的改动要谨慎**：能用后台配置（`deploy/new-api/options.json`）、反向代理或独立服务解决的，
  不要改源码。独立服务（ЮKassa 收款、视频转存、Webhook 通知）放在 `services/` 下。
- **AGPL-3.0**：分叉上线后必须向用户提供修改后的完整源码。仓库保持公开，界面里保留
  "Frontend design and development by New API contributors." 和原项目链接
  （`console/web/src/components/iskra/attribution.tsx`，侧栏、登录页、公开页面都有），
  修改要在 `ISKRA-CHANGES.md` 里记录。这是 `console/NOTICE` 的明确要求，不要删。

分支约定：`vendor/new-api` 只保存**未修改**的上游发布（放在 `console/` 下），`main` 里的 `console/`
是它加上我们的修改。

## 官网与 New API 的接口约定

官网只依赖 New API 的**公开、无需登录**的接口和固定的前端路由。控制台是我们自己的分叉，路由由我们掌握；
合并上游新版本后，用下面的清单手动抽查。

| 官网用到的 | 用途 |
|---|---|
| `GET /api/status` | 读取 ₽ 汇率（`custom_currency_exchange_rate`） |
| `GET /api/pricing` | 读取模型倍率/按次价格、分组倍率，换算成 ₽ 显示在价格表 |
| `/sign-up` `/sign-in` `/dashboard` `/keys` `/wallet` `/pricing` | 官网按钮跳转 |
| `/v1/chat/completions` `/v1/messages` `/v1/video/generations` | 官网代码示例 |

价格换算（`web/src/lib/newapi.ts`）：

- 按 token 计费：`₽/1M 输入 = model_ratio × $2 × 分组倍率 × 汇率`，输出再乘 `completion_ratio`；
- 视频（任务插件按请求的秒数计费，`model_price` 就是每秒价格）：`₽/秒 = model_price × 分组倍率 × 汇率`；
- 使用计费插件/表达式的模型，以及 New API 不可达时：用 `web/src/config/catalog.ts` 里的备用价；
- 「经济 / 优先」两档对应 New API 分组 `default` / `priority`，倍数取两组倍率之比；New API 里没有 `priority` 分组时，官网不显示这个切换；
- 「同行价」是 catalog 里手写的俄罗斯同行锚点价（同型号同规格、含税），不是实时的，每两周按锚点定价表核对并更新 `marketCheckedAt`。

价格每 10 分钟后台刷新一次；构建时 New API 不可达也不影响构建。

## 合并上游新版本

```bash
scripts/newapi-vendor-update.sh v1.0.0-rc.X   # 导入未修改的发布到 vendor/new-api，再合并进当前分支
cd console/web && bun install && bun run test  # 测试
```

之后：提 PR → 合并前备份 Cloud SQL → 合并（自动构建并部署，见下）→ `node scripts/newapi-apply-options.mjs`
→ 抽查注册、密钥、对话、视频任务、官网价格表、控制台外观（登录页、侧栏、一个表格页）。
先读上游的发布说明，尤其是数据库迁移和破坏性变更。

## 用户分组与模型价格

- 所有用户都在 New API 分组 `default`（新注册用户默认就是它，分组倍率 1）。每个渠道除了自己的分组外都要加上
  `default`，用户才能用到它的模型。只给 Claude Code 用的上游（只在「仅限CC」分组里的渠道）不加。
- 基础价格写在 `deploy/new-api/pricing.json`，用 `node scripts/newapi-apply-pricing.mjs` 写入 New API
  （`--dry-run` 先看 ₽ 价格）。每个模型的价格整体替换，重复执行没有副作用；文件里没写的模型不动。
  定价依据写在文件开头的 `$comment` 里：国产模型按《俄罗斯中转站锚点定价表》，海外模型按官方美元价 1 倍。

## USDT / USDC 充值（链上充值地址）

照搬 CoreCode 的方案：每个用户一个专属 EVM 充值地址（BSC 和 Arbitrum 上是同一个），转多少入账多少，
每 1 USDT 或 USDC 记 1 美元余额（界面上按 82 ₽ 显示）。不足 1 美元的部分累计到 1 美元再入账。

钱包「添加资金」按卢布选金额（预设 `ChainDepositAmountOptions`：500 至 100,000 ₽），换算出要转的 USDT
数后打开充值地址；地址本身仍接受任意金额。每笔入账按到账卢布额匹配赠送档位 `ChainDepositBonusTiers`
（10,000 ₽ 起送 2%，50,000 ₽ 起 3%，100,000 ₽ 起 5%），档位按单笔入账算，不累计。新人体验包
（付 299 ₽ 得 500 ₽，每人 1 次）是一个用余额支付的订阅套餐，在后台「订阅」里维护，不是代码。

- **deposit 服务**（`deposit/`，抄自 corecode-deposit）：跑在单独的机器 `iskra-deposit`
  （内网 `10.240.15.4`），只有它能读助记词。负责发地址、通过 Alchemy webhook 和每 30 分钟一次的对账
  发现到账，并用第二个节点复核后才上报累计到账额；还负责把币归集到金库
  `0xB1b68E8a03950Fb22205CC9Fcc7B08cE29253739`。金库地址写死在代码里，改它要重新发版。
  机器、密钥、Gas 钱包和备份见 `deposit/README.md`，发版用 `deposit/deploy/deploy.sh`。
- **console**：钱包页的「USDT / USDC 充值」卡片打开充值地址弹窗。后台每 15 秒读一次服务的累计到账，
  按差额入账：写一条 `top_ups` 记录，支付方式 `chain_deposit`。改动清单见 `console/ISKRA-CHANGES.md`。
  选项都在「系统设置 → 支付」里，也可以通过 `PUT /api/option/` 改：
  - `ChainDepositApiUrl` = `http://10.240.15.4:8081`
  - `ChainDepositHmacSecret` = Secret Manager 里 `iskra-deposit-app-hmac` 的值
  - `ChainDepositEnabled`：总开关。关掉后不再发新地址，已发的地址照常入账。
  - `ChainDepositAdminOnly`：只对管理员开放，用来上线前先实测一笔真实充值。
  - 另外，支付合规条款要先确认，否则这个入口不显示。
- **通知**：每笔到账和服务告警（Gas 不足、归集失败、两个节点数据不一致等）都发到 root 用户的通知渠道
  （个人设置 → 通知；默认是邮件），同时写进系统日志。
- **Gas 钱包** `0xF9E499d5A028e5a91b9fA92028E6Aa903ef419Ed` 用来付归集的手续费：BSC 上要放 BNB，
  Arbitrum 上要放 ETH。余额不够时只是暂停归集，入账不受影响，同时会告警。
- **TRON（USDT-TRC20）**：每个用户另有一个 TRON 地址（同一助记词，路径 `m/44'/195'/0'/0/<用户 id>`），
  只收 USDT。**只入账、不归集**：币一直留在用户的 TRON 地址上，要转进金库得用助记词推出的私钥手动转
  （TRON 金库地址需另定，EVM 金库地址在 TRON 上不能用）。TRON 没有 Alchemy webhook，靠轮询：用户打开
  充值弹窗后 30 分钟内每 15 秒读一次，所有地址每 2 小时对账一次。每次读 TronGrid 和 PublicNode
  两个节点的已固化（不可逆）余额，取较小值入账。由 `deposit/deploy/deposit.env` 里的
  `DEPOSIT_TRON_NODES` 打开，去掉这一行就关掉 TRON。

## 新增一个模型到官网价格表

1. 在 New API 后台配置好渠道（分组带上 `default`）和模型名，在 `deploy/new-api/pricing.json` 里加上价格并执行上面的脚本；
2. 在 `web/src/config/catalog.ts` 加一行，`id` 与 New API 里的模型名完全一致；
3. 部署 web，10 分钟内价格自动同步。
