# Weekly #002 试毒候选清单（元旦假期提前发文 · 预计 2026-12-30 周三晚 或 2026-12-31 周四白天发布）

> 本 PR **仅用于试毒选题与评论收集，绝不合并进 `main`**（已挂载 `weekly-triage` 与 `do-not-merge` 标签）。
> 请在定稿前直接**行内评论**或总评论，例如：
> - `试过了，很稳，可以标 recommended：[补充 1-2 句真实体验与缺点]`
> - `保留 worth-trying` / `只放 watch` / `跳过`

## 元旦假期提前发文排期建议

本周五 **`2027-01-01`** 为中国元旦节法定假期，常规节奏（周四 20:00 博客自动合并 + 周五 08:00 公众号定时推送）正好撞上放假。建议在本 PR 评论里顺手拍板以下方案之一：

- **方案 A（推荐 · 节前一日提前上线）**：`12/29`（周二）晚 ~ `12/30`（周三）中午前完成试毒定稿 → `12/30` 下午提 PR #2 双语定稿 → **`2026-12-30` 周三晚发布博客**，公众号「Json开发日志」同步前移至 **`2026-12-31` 周四 08:00** 定时推送。
- **方案 B（周四白天上线）**：`12/30` 晚前定稿 → **`2026-12-31` 周四白天发布博客**，公众号视假期安排定在 `12/31` 晚或 `2027-01-01` 08:00。

> **流程提示**：博客仓 `.github/workflows/weekly-scheduled-merge.yml` 默认仅在每周四 20:00（`Asia/Shanghai`）自动触发；若提前发布，定稿审阅完成后需手动触发该 Workflow（`workflow_dispatch`）或在 GitHub 页面直接合并 PR #2。

## 本期编辑视角（Dan Shipper 审视口径）

当 AI 把「套壳做个工具、生成漂亮落地页」的成本压到接近零时，瓶颈已经从供给数量变成了**人的判断力、真实体感检验（vibe check）和不粉饰短板的筛选品味**。

本轮选品守住三条边界：
1. **先讲代价，再谈惊喜**：每款候选都把「公开资料/源码已核验的事实」和「仍需你亲手试过才知道的真实手感」拆开写——未经实测绝不标 `recommended`，也不虚构第一人称使用体验。
2. **区分「功能面向普通人」与「初次配置有摩擦」**：`Open Notebook`、`Horizon`、`PDFMathTranslate` 这类开源本地工具，前 15 分钟确实比云端大厂软件更折腾；我们不假装它们开箱即完美，而是把门槛摊在台面上，当成后续补图文指引与轻工具支持的切口。
3. **拒绝自嗨与概念泡沫（Anti-Cargo-Cult）**：哪怕理念再动人，只要普通人用不起或日常用不上，就直接踢出本轮主池——具体剔除理由见文末备查表。

## 候选总览（点击直达）

| # | 项目 | 生活场景 | 官网 / GitHub | 作者 | 发现来源（原帖） | 定价 / 协议 | 一句话简介 | 默认建议 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | [一言输入法](https://ime.nibbly.cn/) | 离线中文打字 / 翻译 | [官网](https://ime.nibbly.cn/) | [`@ivone-liu`](https://github.com/ivone-liu) | [`ruanyf/weekly#16386`](https://github.com/ruanyf/weekly/issues/16386) | `free`（闭源免费尝鲜） | 自训练 4.6 MiB 本地小模型的全拼输入法，断网也能按前文纠偏同音词并支持中译英 | `worth-trying`（★优先试） |
| 2 | [PDFMathTranslate](https://pdf2zh.com/) | PDF 保留排版翻译 | [官网](https://pdf2zh.com/) · [GitHub](https://github.com/PDFMathTranslate/PDFMathTranslate) | [`PDFMathTranslate`](https://github.com/PDFMathTranslate) | [GitHub 高星开源](https://github.com/PDFMathTranslate/PDFMathTranslate) | `open-source`（AGPL-3.0） | 39.3k Stars，完整保留表格、公式与双栏排版的 PDF 中英对照翻译工具 | `worth-trying`（★优先试） |
| 3 | [Open Notebook](https://www.open-notebook.ai/) | 私密知识库与播客 | [官网](https://www.open-notebook.ai/) · [GitHub](https://github.com/lfnovo/open-notebook) | [`lfnovo`](https://github.com/lfnovo) | [GitHub 高星开源](https://github.com/lfnovo/open-notebook) | `open-source`（MIT） | 43.4k Stars，可本地托管的开源版 NotebookLM，把资料变成问答库与多角色播客 | `worth-trying` |
| 4 | [Horizon](https://thysrael.github.io/Horizon/) | 个人新闻降噪日报 | [文档与演示](https://thysrael.github.io/Horizon/) · [GitHub](https://github.com/Thysrael/Horizon) | [`Thysrael`](https://github.com/Thysrael) | [GitHub Trending Weekly #1](https://github.com/trending?since=weekly) | `open-source`（MIT） | 22.8k Stars，按自定义口径把分散信息源去重压成一份日报，支持邮件/微信/飞书推送 | `worth-trying` |
| 5 | [VideoCaptioner](https://www.videocaptioner.cn/) | 视频智能双语字幕 | [官网](https://www.videocaptioner.cn/) · [GitHub](https://github.com/WEIFENG2333/VideoCaptioner) | [`WEIFENG2333`](https://github.com/WEIFENG2333) | [GitHub 高星开源](https://github.com/WEIFENG2333/VideoCaptioner) | `open-source`（GPL-3.0） | 16.9k Stars，带图形界面的视频字幕工具：语音识别、断句、语义纠错与双语翻译一站完成 | `worth-trying` |
| 6 | [Remove Background Music From Video](https://removemusic.org/) | 视频去背景音乐 | [官网](https://removemusic.org/) | [`@suyaoyong`](https://github.com/suyaoyong) | [`ruanyf/weekly#16388`](https://github.com/ruanyf/weekly/issues/16388) | `freemium`（免费档可用） | 浏览器本机分离视频背景音乐并保留人声，不上传服务器、无需登录、无水印 | `worth-trying` |
| 7 | [Article](https://article.hmyy.org/) | 海外长文双语阅读 | [官网](https://article.hmyy.org/) | [`@JasonHMY`](https://github.com/JasonHMY) | [`ruanyf/weekly#16378`](https://github.com/ruanyf/weekly/issues/16378) | `free`（AI 深度解释需自带 Key） | 一句原文配一句中文读海外长文，随手点词查义并可导出 Anki 复习 | `watch` |
| 8 | [稳压记](https://zhuatang.com/zh/wenyaji.jsp) | 家人健康照护 | [官网](https://zhuatang.com/zh/wenyaji.jsp) | 抓糖网（[`V2EX #1266826`](https://www.v2ex.com/t/1266826)） | [`V2EX #1266826`](https://www.v2ex.com/t/1266826)（#001 顺延） | `freemium`（买断制，无订阅） | 拍照读血压计数字、区分晨晚趋势并导出一页 A4 PDF 给复诊医生看 | `worth-trying`（★优先试） |
| 9 | [Vibe](https://thewh1teagle.github.io/vibe/) | 长音视频离线转写 | [官网](https://thewh1teagle.github.io/vibe/) · [GitHub](https://github.com/thewh1teagle/vibe) | [`thewh1teagle`](https://github.com/thewh1teagle) | [GitHub 高星开源](https://github.com/thewh1teagle/vibe)（#001 顺延） | `open-source`（MIT） | 8.6k Stars，全本地离线把长录音、播客和网课视频批量转成文字稿或字幕 | `worth-trying` |
| 10 | [喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga) | 离线漫画与上色 | [官网](https://www.superwao.cn/apps/wowomanga) | SUPERWAO | [`ruanyf/weekly#15678`](https://github.com/ruanyf/weekly/issues/15678)（#001 顺延） | `freemium`（基础免费含广告，PRO 买断/订阅） | 全格式本地与 NAS 漫画阅读器，提供端侧离线 AI 黑白上色与 2 倍超清 | `watch` |

## 真实门槛 × 证据边界 × 后期支持切口

| 项目 | 服务什么日常瞬间 | 已核验事实 vs 待实测手感 | 当前最真实的上手摩擦 / 局限 | 后期可补的配套支持 |
| :--- | :--- | :--- | :--- | :--- |
| **[一言输入法](https://ime.nibbly.cn/)** | 每天打字不想被云端输入法搜集隐私 | **已核验**：官网可达、`v1.11.32`、模型 4.6 MiB、macOS 已签名；**待实测**：长句联想准确率、跨应用兼容与标点习惯 | 仅支持全拼且在尝鲜阶段；**闭源**软件（与开源工具存在信任差异）；Windows 版尚未签名 | 若入选，补 macOS / Windows 隐私与词库实测对照 |
| **[PDFMathTranslate](https://pdf2zh.com/)** | 读英文说明书、财报、论文不想打乱排版 | **已核验**：39.3k Stars、AGPL-3.0、`v1.9.11`、当日有推送；**待实测**：复杂表格与中文术语翻译质量 | 免费公共接口易限流或生硬，想用顺手常需自配 API Key 或 Ollama；扫描件依赖 OCR | 「普通人 5 分钟接翻译服务」图文指引 |
| **[Open Notebook](https://www.open-notebook.ai/)** | 敏感合同/笔记想用上类似 NotebookLM 的问答与播客 | **已核验**：43.4k Stars、MIT、`v1.16.0`、官网完整；**待实测**：中文问答准确度与播客自然度 | 以 Docker 自托管为主，需同时选配对话与语音模型，新手前 15 分钟门槛明显高于云端版 | 零绕弯本地部署与模型选配图文卡 |
| **[Horizon](https://thysrael.github.io/Horizon/)** | 不想被 RSS/论坛/热搜里的重复搬运淹没 | **已核验**：22.8k Stars、MIT、`v2.1.0`、GitHub Pages 演示正常；**待实测**：中文信息源去重质量与每日 token 开销 | 独立域名 `horizon1123.top` 核验返回 HTTP 500；需写配置文件 + API Key，规则写细易膨胀烧费 | 一份克制版「个人新闻源过滤规则」起步模板 |
| **[VideoCaptioner](https://www.videocaptioner.cn/)** | 看无字幕外语课或给自拍 Vlog 配字幕 | **已核验**：16.9k Stars、GPL-3.0、官网完整；**待实测**：离线断句手感与最新系统兼容性 | 近期提交节奏放缓（最近推送 `2026-09-12`）；离线模型需下载，高质量校对翻译需自配 Key | 常见字幕导出格式与免费本地档位说明 |
| **[Remove Background Music From Video](https://removemusic.org/)** | 家庭录像/采访里背景音乐盖住人声 | **已核验**：官网与定价页可达，免登录浏览器本机处理；**待实测**：强混响和多人声分离干净度 | 仅支持 H.264 + AAC 的 MP4；免费档每浏览器每月 5 分钟、单次最长 60 秒（付费档暂未开放） | 适合提醒读者「应急短视频友好，长采访不够用」 |
| **[Article](https://article.hmyy.org/)** | 刷到英文好文想保留原文语感慢慢读 | **已核验**：站内可达，支持逐句双语、点词与 Anki 导出；**待实测**：AI 翻译自然度与长文阅读体验 | 目前限站内收录文章（不能粘贴任意外链即读）；深度 AI 解释需自备 Claude Key；个人站持续性待观察 | —（先留 `watch` 观察） |
| **[稳压记](https://zhuatang.com/zh/wenyaji.jsp)** | 元旦回家帮爸妈把量血压、复诊记录理顺 | **已核验**：官网可达、无账号、免费下载 + 买断 Pro；**待实测**：反光/斜拍/老液晶屏识别率 | 仅支持 iOS（家里长辈若用安卓手机暂时用不上） | 写清光线与拍摄角度小贴士 |
| **[Vibe](https://thewh1teagle.github.io/vibe/)** | 存了一堆长录音/课程回放想离线转文字 | **已核验**：8.6k Stars、MIT、`v3.4.0`（`2026-12-01`）；**待实测**：中文专有名词与老电脑耗时 | 首次需下载本地 Whisper 模型；无独显电脑处理长音频耗时较长 | 与第 1 期 `Handy`（实时输入）划清分工对照表 |
| **[喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga)** | 平板看本地老漫画顺便尝试离线 AI 上色 | **已核验**：`v2.0.5`，持续维护近 4 年，支持三端；**待实测**：网点漫画上色效果与广告干扰程度 | 免费基础版含广告，AI 上色为 PRO 权益（免费仅激励广告 4 小时体验） | —（先留 `watch` 核查克制程度） |

## 采集通道状态

- `browser-harness`：**在线**（`BH_OWNER=weekly-ops`，Chrome 默认 daemon 健康）
- X 书签（`https://x.com/i/bookmarks`）：扫描近 7 天新增 6 条（`12/24`–`12/27`，均为开发/特效/营销类动态），命中 0 条日常好物（注：直接跳转 `/i/bookmarks` 时重定向至 `/i/history`，侧边栏无书签直链，已按实际可见页面读取并如实记录）
- Product Hunt（`https://www.producthunt.com/feed` + `browser-harness` 核验官网定价）：扫描 50 条，深查 2 条（`NotClass` 因 `$150/月` 过高剔除；`Learning Loop Lab` 因偏编程开发剔除），命中 0 条入选
- GitHub Trending（Weekly）& `gh` 核验：扫描 Weekly 榜 17 个仓库 + 补充核验开源日常 AI 桌面/Web 项目，命中 5 条（`Horizon`、`Open Notebook`、`PDFMathTranslate`、`VideoCaptioner`、`Vibe`）
- `ruanyf/weekly/issues`：扫描新增 40 条（`#16349`–`#16389`），命中 3 条新线索（`一言输入法`、`Remove Background Music From Video`、`Article`）
- 小红书 `[项目]` 收藏夹：**已跳过（未登录 / 遇到登录按钮，按红线不绕过登录）**
- 自有博客 `weekly-submission` Issues & `inbox/`：扫描 0 条开放投稿 / 0 条人工笔记
- V2EX（`latest` + `/go/create` + `/go/share`）：扫描新增 60+ 条主题（最新至 `#1268394`），本轮新帖多为小游戏/开发工具；顺延保留上期高契合线索 `稳压记`（`#1266826`）与 `喔喔漫画 Wovum`（`ruanyf/weekly#15678`）

---

## 候选 1：[一言输入法](https://ime.nibbly.cn/)（离线中文打字 + 本地翻译 / OCR）
- 项目名称：[一言输入法](https://ime.nibbly.cn/)（Nibbly IME）
- 项目地址：[官网](https://ime.nibbly.cn/)（无公开源码仓）
- 作者：[`@ivone-liu`](https://github.com/ivone-liu)
- 发现来源：[`ruanyf/weekly#16386`](https://github.com/ruanyf/weekly/issues/16386)（`2026-12-29`）
- 定价与协议：`free`（闭源免费尝鲜版；标准版含全拼输入法与中译英，完整版 175.7 MB 另含离线截图 OCR、截图翻译与剪贴板历史）
- 活跃度：`v1.11.32`（`2026-12-28` 更新），macOS 13+（Apple Silicon / Intel，已签名公证）与 Windows（当前未签名）
- 解决什么日常痛点：很多人讨厌国产输入法联网上传输入词汇、弹广告或塞满占屏皮肤；写英文邮件时还要反复切去翻译工具。
- 为什么适合试一试：作者自训练了约 122 万参数 / 4.6 MiB 的本地候选排序小模型，断网也能结合前文语境纠偏同音词（例如 `shi jian` 区分「时间/事件」），还顺手把本地中译英与截图 OCR 收在一起，驻留内存约 200 MB。
- 已知门槛或疑问：目前仅支持全拼且仍在尝鲜阶段，日常打字最讲究手感（长句联想、标点习惯、跨软件兼容性），必须亲自试两天才能定论；另外它是**闭源**软件，即使声明零联网，信任门槛仍高于完全开源项目；Windows 版尚未签名，安装时会触发系统安全提醒。
- 默认建议：`worth-trying`（★ 强烈建议优先试毒）

## 候选 2：[PDFMathTranslate](https://pdf2zh.com/)（完整保留排版的 PDF 双语对照翻译）
- 项目名称：[PDFMathTranslate](https://pdf2zh.com/)（PDF2ZH）
- 项目地址：[官网演示](https://pdf2zh.com/) ｜ [GitHub](https://github.com/PDFMathTranslate/PDFMathTranslate)
- 作者：[`PDFMathTranslate`](https://github.com/PDFMathTranslate)
- 发现来源：[GitHub 高星开源](https://github.com/PDFMathTranslate/PDFMathTranslate)
- 定价与协议：`open-source`（AGPL-3.0，免费开源）
- 活跃度：39,317 Stars · 最新稳定版 [`v1.9.11`](https://github.com/PDFMathTranslate/PDFMathTranslate/releases/tag/v1.9.11) · 最近推送 `2026-12-29`
- 解决什么日常痛点：普通人读英文说明书、产品手册、财报或论文时，整段复制进普通翻译软件会把双栏、表格、公式和插图彻底打散。
- 为什么适合试一试：直接输出一份保留原排版的中英双语对照 PDF，提供网页 UI、Windows 打包版与在线试用入口，也支持接 Ollama 本地模型或自备翻译接口。
- 已知门槛或疑问：免费公共翻译通道容易限流或翻译生硬，想达到顺滑可读的水准通常得配自己的 API Key 或本机跑 Ollama；遇到纯扫描图片型 PDF 仍受限于 OCR 识别质量。
- 默认建议：`worth-trying`（★ 强烈建议优先试毒）

## 候选 3：[Open Notebook](https://www.open-notebook.ai/)（私密知识库与多角色播客 · 开源版 NotebookLM）
- 项目名称：[Open Notebook](https://www.open-notebook.ai/)
- 项目地址：[官网](https://www.open-notebook.ai/) ｜ [GitHub](https://github.com/lfnovo/open-notebook)
- 作者：[`lfnovo`](https://github.com/lfnovo)
- 发现来源：[GitHub 高星开源](https://github.com/lfnovo/open-notebook)
- 定价与协议：`open-source`（MIT，完全免费开源）
- 活跃度：43,381 Stars · 最新版 [`v1.16.0`](https://github.com/lfnovo/open-notebook/releases/tag/v1.16.0) · 最近推送 `2026-12-27`
- 解决什么日常痛点：Google NotebookLM 把长资料变问答库和双人播客很好用，但不少家庭账单、工作合同、私人学习笔记并不放心传到大厂云端。
- 为什么适合试一试：把 PDF、网页、音频和笔记收进自己掌控的笔记本里，基于原文问答并支持生成多角色播客音频，可接 Ollama 本地模型或 16+ 模型服务商。
- 已知门槛或疑问：典型的 Dan Shipper 权衡案例——功能高度面向普通学习者，但当前以 Docker 自托管部署为主，第一次安装并分别挑好对话模型和语音模型，对普通用户的摩擦明显高于云端 NotebookLM。若入选，很适合预告一份零绕弯图文部署指引。
- 默认建议：`worth-trying`

## 候选 4：[Horizon](https://thysrael.github.io/Horizon/)（用 AI 把分散信息源压成降噪日报）
- 项目名称：[Horizon](https://thysrael.github.io/Horizon/)
- 项目地址：[文档与每日演示](https://thysrael.github.io/Horizon/) ｜ [GitHub](https://github.com/Thysrael/Horizon)
- 作者：[`Thysrael`](https://github.com/Thysrael)
- 发现来源：[GitHub Trending（Weekly #1，+6,163 Stars/wk）](https://github.com/trending?since=weekly)
- 定价与协议：`open-source`（MIT，完全免费开源）
- 活跃度：22,757 Stars · 最新版 [`v2.1.0`](https://github.com/Thysrael/Horizon/releases/tag/v2.1.0)（`2026-12-28`）· 最近推送 `2026-12-29`
- 解决什么日常痛点：每天在 RSS、论坛、社群和新闻软件之间来回切换，大半时间都在看重复搬运和标题党，真正关心的动态反而沉底。
- 为什么适合试一试：把你的信息源按自定义评分口径自动过滤、去重并生成简报，推送到网页、邮件、微信或飞书——本质上就是把个人的筛选品味沉淀成可复用的日报流程。
- 已知门槛或疑问：实测其独立域名 `horizon1123.top` 返回 HTTP 500，目前应以 GitHub Pages 文档和演示页为准；首次需写配置文件并填大模型 API Key（或靠 GitHub Actions 定时运行）；同时要注意规则膨胀与每日 token 成本悄悄上涨的风险。
- 默认建议：`worth-trying`

## 候选 5：[VideoCaptioner](https://www.videocaptioner.cn/)（卡卡字幕助手 · 本地智能双语字幕）
- 项目名称：[VideoCaptioner](https://www.videocaptioner.cn/)（卡卡字幕助手）
- 项目地址：[官网](https://www.videocaptioner.cn/) ｜ [GitHub](https://github.com/WEIFENG2333/VideoCaptioner)
- 作者：[`WEIFENG2333`](https://github.com/WEIFENG2333)
- 发现来源：[GitHub 高星开源](https://github.com/WEIFENG2333/VideoCaptioner)
- 定价与协议：`open-source`（GPL-3.0，免费开源）
- 活跃度：16,901 Stars · 最新版 [`v1.4.2`](https://github.com/WEIFENG2333/VideoCaptioner/releases/tag/v1.4.2) · 最近推送 `2026-09-12`
- 解决什么日常痛点：看无字幕的外语课程、访谈，或给自己拍的日常视频配双语字幕时，手动打轴改错别字太折磨，而在线字幕站大多按分钟计费且要上传大视频文件。
- 为什么适合试一试：提供直观的桌面图形界面，把语音识别、智能断句、语义错别字校正与双语翻译串成一条完整流程，不用切好几个工具来回倒文件。
- 已知门槛或疑问：最近三个多月仓库提交节奏放缓（最近推送 `2026-09-12`）；离线语音识别模型需首次下载，想让断句校正和双语翻译更自然，仍需配置 API Key 或本地模型。
- 默认建议：`worth-trying`

## 候选 6：[Remove Background Music From Video](https://removemusic.org/)（浏览器本机去除视频背景音乐）
- 项目名称：[Remove Background Music From Video](https://removemusic.org/)
- 项目地址：[官网](https://removemusic.org/)（无公开源码仓）
- 作者：[`@suyaoyong`](https://github.com/suyaoyong)
- 发现来源：[`ruanyf/weekly#16388`](https://github.com/ruanyf/weekly/issues/16388)（`2026-12-29`）
- 定价与协议：`freemium`（目前付费档暂未开放；免费档免登录、无水印，每浏览器每月 5 分钟、单次最长导出 60 秒；页面规划后续含 `$2.90` 一次性 20 分钟包与月付订阅）
- 活跃度：`2026-12-29` 新上线，官网与定价页核验可达
- 解决什么日常痛点：拍了家庭聚会、探店或线下采访短视频，现场商场/餐厅背景音乐把人声盖住了，普通剪辑软件很难干净分离。
- 为什么适合试一试：打开网页拖入视频即可在本机浏览器里剥离背景音乐、保留人声，文件不上传服务器、不用注册登录，也无水印，处理小片段非常轻巧。
- 已知门槛或疑问：格式仅限 H.264 + AAC 的 MP4；免费档单次 60 秒、每月 5 分钟上限偏紧，只适合应急短视频；在强混响或多人交叠场景里的分离干净度待实测。
- 默认建议：`worth-trying`

## 候选 7：[Article](https://article.hmyy.org/)（逐句中英对照读海外长文）
- 项目名称：[Article](https://article.hmyy.org/)
- 项目地址：[官网](https://article.hmyy.org/)（无公开源码仓）
- 作者：[`@JasonHMY`](https://github.com/JasonHMY)
- 发现来源：[`ruanyf/weekly#16378`](https://github.com/ruanyf/weekly/issues/16378)（`2026-12-29`）
- 定价与协议：`free`（免费阅读 2,400+ 篇精选双语文章与点词查义；若使用 AI 深度句子解释，需在浏览器填入个人 Claude API Key，服务器不保存 Key）
- 活跃度：`2026-12-29` 提交，站内日更收录（含约 1,900+ 篇英/日/俄海外长文）
- 解决什么日常痛点：刷到海外长文时，硬啃原文切出去查词会打断思路，整页机翻又丢掉了原作者的语气和表达方式。
- 为什么适合试一试：一句原文下面配一句中文，先自己读，卡壳再扫一眼译文；点词查义并能连同原句存入生词本导出到 Anki，界面克制干净。
- 已知门槛或疑问：目前只能读站内已收录文章，不支持随时贴入任意网页链接；深度 AI 解释需自备 Claude API Key；个人站长期更新与稳定性需时间观察。
- 默认建议：`watch`

## 候选 8：[稳压记](https://zhuatang.com/zh/wenyaji.jsp)（给爸妈用的端侧拍照识数血压记录）
- 项目名称：[稳压记](https://zhuatang.com/zh/wenyaji.jsp)
- 项目地址：[官网](https://zhuatang.com/zh/wenyaji.jsp)（无公开源码仓）
- 作者：抓糖网（[`V2EX #1266826`](https://www.v2ex.com/t/1266826)）
- 发现来源：第 1 期顺延高契合候选 · [`V2EX #1266826`](https://www.v2ex.com/t/1266826)
- 定价与协议：`freemium`（免费下载；Pro 可先免费试用 7 天，之后一次性买断、不自动续费、无账号）
- 活跃度：官网核验可达，已上架 App Store
- 解决什么日常痛点：元旦假期回家陪爸妈，常会碰到长辈量血压靠纸条记、数字容易记错抄漏，复诊时医生想看近一个月晨晚趋势拿不出来。
- 为什么适合试一试：把 AI 安静地藏在最接地气的照护场景里——拍照读血压计屏幕数字、开口说一句记录或手动输入，自动区分晨间/晚间生成 7 天与 30 天趋势，复诊前一键导出 A4 PDF 给医生看；不强制建账号、无自动续费。
- 已知门槛或疑问：目前仅支持 iOS（没有 Android 版）；血压计屏幕反光、斜拍或老式液晶屏的真实识别准确率需要实机测试。
- 默认建议：`worth-trying`（★ 非常契合元旦回家陪家人场景）

## 候选 9：[Vibe](https://thewh1teagle.github.io/vibe/)（长录音 / 播客 / 网课离线转文字）
- 项目名称：[Vibe](https://thewh1teagle.github.io/vibe/)
- 项目地址：[官网](https://thewh1teagle.github.io/vibe/) ｜ [GitHub](https://github.com/thewh1teagle/vibe)
- 作者：[`thewh1teagle`](https://github.com/thewh1teagle)
- 发现来源：第 1 期顺延候选 · [GitHub 高星开源](https://github.com/thewh1teagle/vibe)
- 定价与协议：`open-source`（MIT，完全免费开源）
- 活跃度：8,562 Stars · 最新版 [`v3.4.0`](https://github.com/thewh1teagle/vibe/releases/tag/v3.4.0)（`2026-12-01`）
- 解决什么日常痛点：手机和电脑里攒了一小时的采访录音、课程回放或讲座视频，想整理成可搜索的文字稿，却不想上传到按小时收费的云端转写平台。
- 为什么适合试一试：与第 1 期主打实时快捷键打字的 `Handy` 形成清晰分工——`Vibe` 专攻「已有长音视频文件」的批量离线转写，覆盖 macOS / Windows / Linux 图形界面，支持导出纯文本或字幕。
- 已知门槛或疑问：首次运行需下载本地 Whisper 模型；无独显的老电脑转写长音频会偏慢；中文专有名词与多人交叠对话的准确度需实测。
- 默认建议：`worth-trying`

## 候选 10：[喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga)（本地 / NAS 漫画阅读器 + 离线 AI 黑白上色）
- 项目名称：[喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga)
- 项目地址：[官网](https://www.superwao.cn/apps/wowomanga)（无公开源码仓）
- 作者：SUPERWAO
- 发现来源：第 1 期顺延候选 · [`ruanyf/weekly#15678`](https://github.com/ruanyf/weekly/issues/15678)
- 定价与协议：`freemium`（全格式本地阅读永久免费含广告；离线 AI 漫画上色与 2 倍超清需看激励视频体验 4 小时或开通 PRO 订阅/买断）
- 活跃度：`v2.0.5`，自 2023 年 3 月持续运营近 4 年，支持 iOS / iPadOS / Android
- 解决什么日常痛点：用平板看收藏在本地或 NAS 里的黑白老漫画，不想上传云盘，又偶尔想体验彩漫或高清去网纹。
- 为什么适合试一试：支持 CBZ/CBR/7Z/PDF 全格式与本地/网盘直连，并把 AI 黑白上色与 2 倍超清放进端侧离线执行，假期休闲阅读场景鲜明。
- 已知门槛或疑问：核心 AI 上色属于 PRO 权益（免费档需看激励视频短时体验），且免费基础版含广告，需要实测确认是否影响「安静不打扰」的体验；复杂网点画风的上色连贯性待验。
- 默认建议：`watch`

---

## 本轮筛选与主动剔除记录（Anti-Cargo-Cult 备查）

- **[NotClass](https://notclass.com/)**（Product Hunt）：理念极佳（「不替你思考的 AI 白板老师」），但核验官网定价高达 `$150/月`（6 个月付 `$100/月`），超出普通日常工具承受区间，剔除。
- **[Learning Loop Lab](https://lllab.space/)**（Product Hunt）：动态图解很漂亮，但课程全部面向前后端、数据库与算法等程序员内容，不符合大众日常受众红线，剔除。
- **[Argus](https://argustask.com/)**（[`Ray-lea/Argus`](https://github.com/Ray-lea/Argus)，42k Stars，GitHub Trending Weekly +10.9k/wk）：Rust + GPUI 打造的现代 Windows 任务管理器，与自研 `Ruum` 同属轻量工艺路线，体验很克制，但属于纯非 AI 系统工具，留作备查（若希望第 2 期收 1 款非 AI 工艺好物可随时提拔）。
- **[Sayink](https://github.com/afish004/Sayink)**（[`ruanyf/weekly#16354`](https://github.com/ruanyf/weekly/issues/16354)）：Rust 离线语音输入工具，但与第 1 期主选 `Handy` 品类高度重叠，避免连续两期推同类。
- **[BG Noise Remover](https://bgnoiseremover.com/)**（[`ruanyf/weekly#16353`](https://github.com/ruanyf/weekly/issues/16353)）：音轨需上传服务端且下载完整成品收费；同场景优先保留纯浏览器本地、免登录的 `Remove Background Music From Video`。
- **[cn-einvoice-kit](https://github.com/LR-Shur/cn-einvoice-kit)**（[`ruanyf/weekly#16373`](https://github.com/ruanyf/weekly/issues/16373)）：年底报销解析数电票防重复很实用，但主体为 Python CLI 工具（仅附轻量 XML 检查单页）且刚发布 0 Stars，暂放观察。

## 本周自研动态（可选 1 条放在周刊末尾 Build Log）

- **[Ruum](https://github.com/JsonLee12138/Ruum)**：`2026-12-28` 发布 `v0.2.11`，补齐三端清空废纸篓入口、清理完成后自动返回重扫与多处稳定性修复。
- **[Tuulik](https://github.com/JsonLee12138/Tuulik)**：`2026-12-25` 推进至 `v1.4.1-beta.4`，新增日韩界面与邮件审批预览细节打磨。
