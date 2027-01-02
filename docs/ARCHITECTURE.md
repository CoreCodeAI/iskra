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
| `/`、`/ru`、`/en`、`/zh`、`/_next/*`、`/llms*.txt`、`/robots.txt`、`/sitemap.xml`、图标和分享图 | web | 品牌官网、三语、SEO/GEO（菜单栏读控制台的 `HeaderNavModules`） |
| `/pricing` | web，web 不可用时 console | 控制台的价格页，HTML 里已写好价格（见「价格页」） |
| 其余全部（`/sign-in`、`/dashboard`、`/keys`、`/wallet`、`/api/*`、`/v1/*` …） | console | 注册登录、API 密钥、充值、用量、管理后台、OpenAI / Anthropic / Gemini 兼容接口 |
| `/api/deposit/alchemy/*` | deposit（内网 `iskra-deposit:8080`） | Alchemy 的链上转账 webhook，只放行这一条路径 |
| `api.iskraapi.com` | console | 同一后端，给已有集成和文档用 |
| `console.iskraapi.com`、`www.iskraapi.com` | — | 301 跳到 `iskraapi.com` 的同一路径 |

控制台的页面和没人用的路径返回的是同一个 JavaScript 空壳，状态都是 200。Caddy 给它们加 `X-Robots-Tag: noindex`，
不让搜索引擎收录。`api.iskraapi.com` 整个域名都不收录。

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
发布完成后，`remote.sh` 运行 `scripts/indexnow.py`，把标题、描述或正文有变化的页面报给 Yandex；上次报过的内容
记在 iskra-1 的 `/var/lib/iskra/indexnow.json`，报送失败不影响发布。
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
| `GET /api/status` 的 `HeaderNavModules`、`docs_link` | 生成官网顶部菜单栏（`web/src/lib/nav.ts`） |
| `GET /api/pricing`、`GET /api/status` 的 `price` | `/docs/deepseek-api` 里的 DeepSeek 卢布价（`web/src/lib/newapi.ts`） |
| `GET /pricing` 的页面外壳、`GET /api/pricing`、`GET /api/status` 的 `price` | 把价格写进 `/pricing` 的 HTML（`web/src/app/pricing/route.ts`） |
| `/sign-up` `/sign-in` `/dashboard` `/keys` `/wallet` `/pricing` | 官网按钮和菜单跳转 |
| `/v1/chat/completions` `/v1/messages` `/v1/video/generations` | 官网代码示例 |

**菜单栏只有一份定义**，在 New API 里。官网读 `HeaderNavModules`，按 New API 自己的顺序
（home、console、pricing、rankings、docs、about）生成同样的菜单，所以在控制台里开关一个模块，
两边一起变，官网也不可能给出控制台已经关掉的页面。只有文字是官网自己的（`i18n/messages/common.ts`
的 `nav`），因为两边的翻译文件各自维护。读不到或没配 `NEWAPI_INTERNAL_URL` 时退回
Pricing、Docs、Console 三项，控制台挂掉不会让官网没有导航。菜单每 10 分钟后台刷新一次；
构建时 New API 不可达也不影响构建。

**价格只有一个来源**，就是控制台的 `/api/pricing`；官网上所有价格入口都指向 `/pricing`（见下）。
官网自己在两处显示价格：`/pricing` 的 HTML 和只有俄语版的 `/docs/deepseek-api`，都按 `/api/pricing` 算出，
每 5 分钟重读，不手写。构建时读的是公网上的控制台，读不到时 `/docs/deepseek-api` 只给出 `/pricing` 的链接。
官网讲付款方式的文字写在 `web/src/content/payment.ts`。

## 访问统计

GA4 账号 AlphaFox 下的媒体资源 Iskra（571101007），数据流 `iskraapi.com`，衡量 ID `G-PKMBB9L5Q6`，
时区莫斯科、货币卢布、事件数据保留 14 个月。ID 只写在 `deploy/compose.yaml` 的 `x-ga-measurement-id` 一处：

- 官网在构建时把它作为 `NEXT_PUBLIC_GA_ID` 编进页面（`web/src/components/GoogleAnalytics.tsx`），
  没有这个值的构建（本地、预览）不加载 gtag。
- 控制台由 New API 启动时按 `GOOGLE_ANALYTICS_ID` 把 gtag 注入 `index.html`。

改 ID 要重新发布，官网重新构建、控制台重启后生效。重置密码链接和 OAuth 回调把凭据放在查询参数里，
GA 按整页 URL 上报，所以数据流的「隐去数据」开着邮箱和 `token`、`code`、`state`、`email`、`flow_token`
五个参数，由浏览器里的标签在发出前替换。不要关掉它；控制台新增带凭据的查询参数时，把参数名加进这个列表。

创作台 `canvas.iskraapi.com` 用同一媒体资源下单独的数据流，衡量 ID `G-MVFWMMSENK`，由 `corecode-canvas` 的 CI 编进
镜像，这里只固定镜像版本。它只上报页面路径和 `utm_*`，不带提示词和密钥。这个数据流的增强型衡量和标签里的自动采集都关着，
不要打开，否则 Google 会自己上报带提示词的完整地址。

## 价格页

`/pricing` 是从 `corecode-app` 整体搬过来的价格表（两边都是 New API rc.52），布局与它一致：
官方价和分组价并排，并标出折扣。风格沿用 Iskra 的主题变量，和控制台其余页面一致。

- 货币在 `console/web/src/features/pricing/lib/price-currency.ts`：**卢布**（客户实际支付的货币，
  任何语言下都是默认）和**美元**（按参考汇率折算，用来对照厂商的美元标价）。
  CoreCode 那边的人民币/港币换成了这两种。
- 三个汇率必须一致，都由 `deploy/.env` 的 `RUB_PER_USD` 写入：
  `general_setting.custom_currency_exchange_rate`（余额显示）、`Price`（充多少卢布得 $1 额度）、
  `USDExchangeRate`（参考汇率）。价格表把每个数字当作 `USD × USDExchangeRate`，把折扣当作
  `Price ÷ USDExchangeRate`，所以这三个值一旦不一致，整页价格和折扣都是错的。
- 不运行 JavaScript 也能读到价格：官网的 `web/src/app/pricing/route.ts` 取控制台的页面外壳，按
  `/api/pricing` 和 `/api/status` 算出卢布价写进去，每 5 分钟重读。控制台画好自己的表格后，这份静态内容就移除。
  登录过的浏览器和非俄语读者拿到的是控制台原来的页面。


## 合并上游新版本

```bash
scripts/newapi-vendor-update.sh v1.0.0-rc.X   # 导入未修改的发布到 vendor/new-api，再合并进当前分支
cd console/web && bun install && bun run test  # 测试
```

之后：提 PR → 合并前备份 Cloud SQL → 合并（自动构建并部署，见下）→ `node scripts/newapi-apply-options.mjs`
→ 抽查注册、密钥、对话、视频任务、`/pricing` 价格页、官网菜单栏（确认 `HeaderNavModules` 仍在 `/api/status` 里）、控制台外观（登录页、侧栏、一个表格页）。
先读上游的发布说明，尤其是数据库迁移和破坏性变更。

## 用户分组与模型价格

**分组跟 `corecode-app` 一致，定价不跟。** 两边接同样的上游，所以分组名和渠道归属以 CoreCode 为准；
卢布定价是 Iskra 自己的。

- 分组名和说明写在 `deploy/new-api/options.json` 的 `GroupRatio`、`UserUsableGroups`，
  用 `node scripts/newapi-apply-options.mjs` 写入（`--dry-run` 先看）。分组名必须和 CoreCode
  `GET /api/option/` 里存的一模一样（有的名字带全角空格和混用括号），照抄，不要手打。
- **分组倍率是 Iskra 自己定的**，写在 `deploy/new-api/options.json` 的 `GroupRatio`，和 CoreCode 一致：
  同一个模型在各分组之间的差价由它决定，别处不复制一份。
- `default` 不是可选分组，和 CoreCode 一样：没有渠道挂 `default`，所以密钥必须指定分组。
- 渠道由 `corecode-infra` 的 `scripts/sync-iskra-channels.py` 从 CoreCode 同步，不要手改；
  改了下次同步会被覆盖。它只同步渠道，不碰分组倍率和模型价格。
- **价格用卢布定，不用美元。** 决定写在 `deploy/new-api/anchor-prices.json`：每个模型一个卢布价，
  外加它是按哪个分组定的（竞品表各节标题点名的那个：Claude 可外接、GPT 普通组、GPT UltraFast、
  DeepSeek 官Key、视频组）。出处是 [`docs/pricing/2026-12-19-russian-anchors.md`](pricing/2026-12-19-russian-anchors.md)，
  每两周复核一次。
- `node scripts/anchor-prices.mjs` 按 `GroupRatio` 和汇率把卢布换算成 New API 要的美元底价，
  写进 `deploy/new-api/pricing.json`；`--check` 验两者没走偏，CI 会跑。**不要手改 `pricing.json` 里
  被锚定的那些模型**，改 `anchor-prices.json` 再重新生成。手算这步出过事：价格板曾按汇率 7.3 生成，
  而站点按 82 显示，每个价格都只有真实卢布价的九分之一。
- `node scripts/newapi-apply-pricing.mjs` 把 `pricing.json` 写入 New API（`--dry-run` 先看 ₽ 价格；`--only 模型,模型` 只写列出的模型，不动官方价对比）。
  每个模型整体替换，重复执行没有副作用；文件里没写的模型不动。
- 竞品表没覆盖的新型号，按 CoreCode 上它和同系列型号的价格比例，乘以那个型号的卢布价来定；
  用了哪个型号、什么比例，写在 `anchor-prices.json` 的说明里。
- 96 个型号里有 87 个由卢布价生成。5 个 Kling 按分辨率、声音和参考视频分档，直接写在 `pricing.json`。
  剩下 4 个有价但 Iskra 没有渠道在卖，因而没有分组可锚。
- 任务插件的型号按秒、按张或按个计费，用 `per` 加 `rub` 定价，可以按分辨率或画质分档；最后一档
  兜底，写最贵的。`综合生图` 和 `综合视频` 的出处是
  [`docs/pricing/2027-01-02-holo-media.md`](pricing/2027-01-02-holo-media.md)。
  `scripts/anchor-prices.test.mjs` 会卡住新增的未锚定型号，要么锚定、要么在例外表里写明理由。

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

## 新增一个模型

模型跟着渠道走，渠道以 CoreCode 为准，所以一般不在 Iskra 这边新增：

1. 在 `corecode-app` 那边配好渠道和模型；
2. 在 `corecode-infra` 跑 `python3 scripts/sync-iskra-channels.py`（先看计划，再 `--apply`）；
3. 给新模型定价：有竞品锚点就写进 `deploy/new-api/anchor-prices.json` 再跑
   `node scripts/anchor-prices.mjs`，没有就直接写 `deploy/new-api/pricing.json`；
   然后跑 `node scripts/newapi-apply-pricing.mjs`。
   **不要漏这步**：没写价格的模型按 New API 的默认倍率 37.5 计费。

价格页自己会列出来，不需要改官网。
