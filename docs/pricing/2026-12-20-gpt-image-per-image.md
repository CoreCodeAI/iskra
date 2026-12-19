> gpt-image 五个型号从按 token 改成按张计费，形状和 corecode 一致。
> 定价出处在这里，决策写在 `deploy/new-api/anchor-prices.json` 的 `perImage`，
> 改价先改那个文件，再跑 `node scripts/anchor-prices.mjs`。
> 背景见 [2026-12-19 补充表第五节](2026-12-19-russian-anchors-part-2.md)。

# Iskra API · gpt-image 改为按张计费

核对日期：2026-12-20　|　汇率：1 USD = 82 ₽　·　1 CNY = 12.3702 ₽
涉及型号：`gpt-image-2`、`gpt-image-2.5-flare`、`gpt-image-2.5-sunburst`、
`gpt-image-2.6-flare`、`gpt-image-2.6-sunburst`，都在 `GPT生图1-4K` 组（倍率 1）。

**结论**：按张 **12.6 ₽**（2K），1K 档 **6.3 ₽**，4K 档 **18.9 ₽**。

## 一、改了什么

12-19 补充表第五节留了一个没决定的事：价格已经锚好，但计费形状还和 corecode 不一样。
现在统一了。

| | 改之前 | 改之后（= corecode） |
|---|---|---|
| 计费单位 | token | 张（`billing_unit = request`） |
| 表达式 | `p*5 + cr*1.25 + img*8 + img_cr*2 + c*30` | `tier("image", fixed(B)) * image_count * 尺寸系数` |
| 尺寸 | 不区分 | 1K ×0.5、2K ×1、4K ×1.5 |
| 批量出图 | 按 token 自然累加 | `image_count` 逐张计费 |
| B | — | 0.15365854 额度单位 = 12.6 ₽ |

两边的尺寸名单和系数逐字相同，只有 B 不同（corecode 0.32，我们 0.15365854）。
`scripts/anchor-prices.test.mjs` 把 corecode 线上那条表达式写死成对照，
除 `fixed()` 里的数以外有任何一处不一样就红。

名单之外的尺寸（包括绝大多数请求实际发的 `auto`）按 1 倍，也就是 2K 价。

## 二、12.6 ₽ 怎么来的

沿用第一版的口径：**锚点 ×0.5**，锚点取三家知名站里最贵的一家。
gpt-image 只有 ProxyAPI 挂牌，按 token 标价 1,520 / 9,100 ₽ 每百万（2026-12-20 拉取）。

按 token 的挂牌价换算成按张，要知道一张图实际用多少 token。这个数是从 corecode 线上
30 天的 `logs` 里读的（2,924 条，`billing_unit = request`，按 `image_count` 摊到单张）：

| 尺寸档 | 请求数 | 输入 token/张 | 输出 token/张 | ProxyAPI 等价单张 | 其一半 |
|---|---:|---:|---:|---:|---:|
| 1K（×0.5） | 880 | 2,028 | 1,049 | 12.63 ₽ | 6.31 ₽ |
| 2K（×1） | 1,952 | 1,875 | 2,566 | 26.20 ₽ | 13.10 ₽ |
| 4K（×1.5） | 92 | 4,278 | 26,104 | 244.05 ₽ | 122.02 ₽ |

三档各自算出一个 B 上限（半价 ÷ 系数）：1K 给 12.63，2K 给 13.10，4K 给 81.35。
取最紧的那个——**1K 档**——并向下取整到 **12.6**。于是每一档都在自己那一半之下：
1K 100%、2K 96%、4K 15%。

4K 的上限松得离谱，是因为 ProxyAPI 按 token 收而 4K 图的 token 数是 2K 的十倍，
corecode 的系数只有 1.5 倍。这个差异是 corecode 那套形状自带的，不是我们这次引入的。

## 三、这会让各档价格怎么变

按 corecode 那 30 天的尺寸分布估：

| 尺寸档 | 现价（按 token 实际收到的均值） | 新价 | 变化 |
|---|---:|---:|---:|
| 1K | 3.41 ₽ | 6.30 ₽ | +85% |
| 2K | 7.08 ₽ | 12.60 ₽ | +78% |
| 4K | 65.97 ₽ | 18.90 ₽ | **−71%** |

同样的请求量，30 天收入从约 23,100 ₽ 变成约 32,200 ₽（+39%）。

**4K 这一档要单独看**：它现在贵，是因为按 token 收而 4K 图平均要 26,104 个输出 token；
换成按张以后它只付 1.5 倍基价。这是采用 corecode 形状的直接后果，不是定价失误——
corecode 自己也这么收，而且 4K 只占 3% 的请求。真要分开定价，办法是给 4K 一个更大的
系数，但那样两边形状就又不一致了。

## 四、和 corecode 比

折成人民币：我们一张 2K 图 1.02 元，corecode 0.32 元，即 **318%**。
和其它型号（GPT / Gemini / Grok 663%、Claude 428–598%）比仍然偏低，原因是我们受
「锚点一半」这条规则压着，而 corecode 不受。改形状没有改变这个相对位置：改之前是 259%。

## 五、数据来源

- 竞品价：`api.proxyapi.ru/proxyapi/prices`，2026-12-20 拉取。同一天复核过
  `claude-opus-5-5` 840 / 4,200 ₽，与第一版附录一致。
- 单张 token 数和尺寸分布：corecode 生产库 `logs` 表近 30 天，只读查询
  （`scripts/relay-sql.sh newapi --csv`，事务级 `BEGIN READ ONLY`）。
- corecode 的表达式：生产 `options` 表 `billing_setting.billing_expr`，五个型号逐字相同。

## 六、未决项

- Iskra 自己还没有 gpt-image 的真实请求，上面的尺寸分布借的是 corecode 的。
  跑够一个月以后要用自己的分布复核一次 B。
- ProxyAPI 只有 `gpt-image-2`、`-2.5-*`、`-2.6-*` 的挂牌价，没有区分尺寸。
  如果哪天它改成按张挂牌，这里的换算就可以省掉。
