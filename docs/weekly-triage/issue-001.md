# Weekly #001 试毒候选清单（2026-12-24 定稿收口 · 锁定 4 款）

> **定稿说明（2026-12-24）**：第 1 期主选已由主人 [`JsonLee12138`](https://github.com/JsonLee12138) 收口锁定为 **4 款全免费开源、全本地优先的日常 AI 工具**：**[Ruum](https://ruum.jsonlee12138.com/)**、**[Handy](https://handy.computer/)**、**[Upscayl](https://upscayl.org/)**、**[Anarlog](https://anarlog.so)**。
>
> **本期编辑视角（Dan Shipper 审视口径）**：这四款工具的功能都直指普通人的高频日常麻烦——硬盘满、打字累、照片糊、开会记重点不想拉机器人。但我们不想假装它们开箱即完美：每一款都存在真实的初次上手摩擦（macOS 未签名放行、手动下载本地模型、显卡要求、配置 API Key）。**不粉饰门槛，先把坑坦诚摊在台面上，再在后期逐步补齐图文上手指引与配套支持**——把「功能服务普通人」和「暂时有点配置麻烦」区分开，这正是这份周刊不同于流水线 AI 清单的价值。
>
> 本 PR **仅用于试毒选题与定稿确认，绝不合并进 `main`**（已挂载 `weekly-triage` 与 `do-not-merge` 标签）。

## 第 1 期锁定主选总览（点击直达）

| # | 项目 | 生活场景 | 官网 / GitHub | 作者 | 发现来源（原帖） | 定价 / 协议 | 一句话简介 | 默认建议 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | [Ruum](https://ruum.jsonlee12138.com/) | 电脑空间整理 | [官网](https://ruum.jsonlee12138.com/) · [GitHub](https://github.com/JsonLee12138/Ruum) | [`JsonLee12138`](https://github.com/JsonLee12138) | [PR #2 主人指定首位](https://github.com/JsonLee12138/jsonlee12138.github.io/pull/2#issuecomment-7947154155) · [`ruanyf/weekly#13534`](https://github.com/ruanyf/weekly/issues/13534) | `open-source`（GPL-3.0） | 跨平台硬盘空间色块地图与安全清理伴侣，带安静的空间提醒与 AI 整理建议 | **首位主推**（待补自述标 `recommended`） |
| 2 | [Handy](https://handy.computer/) | 离线语音输入 | [官网](https://handy.computer/) · [GitHub](https://github.com/cjpais/Handy) | [`cjpais`](https://github.com/cjpais) | [GitHub 高星开源](https://github.com/cjpais/Handy) | `open-source`（MIT） | 43.5k Stars 完全离线免费的电脑语音转文字工具：按快捷键开口说，声音不上传云端 | `worth-trying` |
| 3 | [Upscayl](https://upscayl.org/) | 老照片高清修复 | [官网](https://upscayl.org/) · [GitHub](https://github.com/upscayl/upscayl) | [`upscayl`](https://github.com/upscayl) | [GitHub 高星开源](https://github.com/upscayl/upscayl) | `open-source`（AGPL-3.0） | 54.7k Stars 跨平台本地离线 AI 图片放大修复工具，把模糊旧照与低清图一键变清晰 | `worth-trying` |
| 4 | [Anarlog](https://anarlog.so) | 安静会议纪要 | [官网](https://anarlog.so) · [GitHub](https://github.com/fastrepl/anarlog) | [`fastrepl`](https://github.com/fastrepl) | [GitHub Trending](https://github.com/trending?since=weekly) | `open-source`（MIT） | 13.4k Stars 不往会议室塞尴尬机器人的本地 AI 会议纪要软件，笔记默认留在本机 | `worth-trying` |

## 本期主线与「真实门槛 × 后期支持」审视

这 4 款选品有两条清晰一致的底色：**全员免费开源、全员本地优先**，并且分别切开 **4 个完全不重叠的日常瞬间**（空间 / 语音 / 照片 / 会议）。

| 项目 | 服务的普通人场景 | 当前最真实的上手摩擦 | 第 1 期正文怎么诚实写 | 后期可补的配套支持 |
| :--- | :--- | :--- | :--- | :--- |
| **[Ruum](https://ruum.jsonlee12138.com/)** | 硬盘快满又不敢乱删 | macOS 未签名包需手动放行 + 授权完全磁盘访问；社区尚在早期（13 Stars） | 透明披露博主自研身份与偏心，不避讳早期短板，重点讲清「先标记核对再删」的安全取舍 | 补图文安装放行指引，持续完善签名分发 |
| **[Handy](https://handy.computer/)** | 回消息或写长文打字太累 | 首次必须手动下载本地语音模型；中文及中英混杂断句需真实试过才知道手感 | 不吹「装完即用」，明确写清模型下载成本与老电脑性能预期 | 后期可补中文模型选型对照与一键配置图文指引 |
| **[Upscayl](https://upscayl.org/)** | 翻出模糊老照片/压糊合影想修清晰 | 对显卡有一定要求；人像放大偶发「塑料感」或五官失真 | 坦诚写清更适合风景、物件和老图放大，人像务必对照原图看是否自然 | 后期可补普通人模型档位选择对照说明 |
| **[Anarlog](https://anarlog.so)** | 开会想记重点又不想拉机器人进房 | 基础记录很顺，但开启 AI 摘要需自行配置模型或填写 API Key | 明确写清「记录免费本地，AI 摘要需配 Key」，避免新手打开卡住被劝退 | 后期可补图文 API Key / 本地模型接入指引或轻配置支持 |

> 注：除主人自研的 **`Ruum`** 外，其余 3 款目前仍基于公开官网、仓库与文档核验，**不虚构亲测体验**；若在生成双语周刊 PR 前补充 1–2 句真实上手体感，即可按诚实度规则升级为 `recommended`。

---

## 主选 1：[Ruum](https://ruum.jsonlee12138.com/)（首位主推 · 电脑空间整理）
- 项目名称：[Ruum](https://ruum.jsonlee12138.com/)
- 项目地址：[官网](https://ruum.jsonlee12138.com/) ｜ [GitHub](https://github.com/JsonLee12138/Ruum)
- 作者：[`JsonLee12138`](https://github.com/JsonLee12138)（博主本人自研项目，发布时将透明披露作者身份）
- 发现来源：[PR #2 主人指定首位](https://github.com/JsonLee12138/jsonlee12138.github.io/pull/2#issuecomment-7947154155) ｜ [`ruanyf/weekly#13534`](https://github.com/ruanyf/weekly/issues/13534)
- 定价与协议：`open-source`（GPL-3.0，桌面端全免费，无订阅弹窗）
- 活跃度：13 Stars · 最新稳定版 [`v0.2.10`](https://github.com/JsonLee12138/Ruum/releases/tag/v0.2.10)（`2026-12-16`），预发布 `v0.2.11-beta.1` · 最近推送 `2026-12-21`
- 解决什么日常痛点：电脑动不动提示空间不足，翻遍文件夹也不知道是谁悄悄占了几十 GB；用传统一键清理软件又怕误删重要照片、文档或正在做的项目。
- AI 与日常便利性：色块地图一眼看清谁占地方，采用「先标记、实时算能腾出多少空间、确认后再删」的安心流程；空间快满时可安静提醒并给出整理建议，支持中文和 Windows / macOS / Linux。
- 真实门槛与诚实边界：macOS 未签名包首次打开需要手动放行并授予完全磁盘访问权限；项目仍在早期（13 Stars），与成熟商业软件比知名度与打磨时间仍有差距，正文会直接交代。
- 后期支持方向：补齐清晰的 macOS / Windows 首次安装图文指引，后续持续推进签名分发。
- 默认建议：**首位主推**（待补 1–2 句自述/不足后，在双语 PR 中透明标注作者身份并设为 `recommended`）

## 主选 2：[Handy](https://handy.computer/)（离线语音输入）
- 项目名称：[Handy](https://handy.computer/)
- 项目地址：[官网](https://handy.computer/) ｜ [GitHub](https://github.com/cjpais/Handy)
- 作者：[`cjpais`](https://github.com/cjpais)
- 发现来源：[GitHub 高星开源](https://github.com/cjpais/Handy)
- 定价与协议：`open-source`（MIT，完全免费）
- 活跃度：43,565 Stars · 最新版 [`v0.10.3`](https://github.com/cjpais/Handy/releases/tag/v0.10.3)（`2026-12-07`）· 最近推送 `2026-12-22`
- 解决什么日常痛点：回微信、写邮件、记想法时打字又慢又累，同时不想让自己的声音和上下文持续上传到云端服务器。
- AI 与日常便利性：功能极其日常——按住快捷键开口说话，松开后文字直接落在当前输入框里，支持 Windows / macOS / Linux，全程本地离线处理、无字数付费墙。
- 真实门槛与诚实边界：首次使用必须手动下载本地语音识别模型，体积与下载速度对普通人确实算一道小门槛；老电脑识别速度受硬件影响，中文与中英混杂断句准确率仍待实测验证。
- 后期支持方向：规划补一份通俗的中文模型选型对照与首次下载/快捷键配置图文指引，帮普通人跨过第一步。
- 默认建议：`worth-trying`

## 主选 3：[Upscayl](https://upscayl.org/)（老照片高清修复）
- 项目名称：[Upscayl](https://upscayl.org/)
- 项目地址：[官网](https://upscayl.org/) ｜ [GitHub](https://github.com/upscayl/upscayl)
- 作者：[`upscayl`](https://github.com/upscayl)
- 发现来源：[GitHub 高星开源](https://github.com/upscayl/upscayl)
- 定价与协议：`open-source`（AGPL-3.0，桌面端免费）
- 活跃度：54,754 Stars · 最新稳定版 [`v2.15.0`](https://github.com/upscayl/upscayl/releases/tag/v2.15.0) · 最近推送 `2026-12-23`
- 解决什么日常痛点：翻出家里的旧合照、保存多轮被压糊的截图或表情包，想打印或发给家人却模糊发虚。
- AI 与日常便利性：拖进图片、点一下即可在本地用 AI 放大变清晰，不需要开修图会员，家庭照片也不用上传到陌生网站。
- 真实门槛与诚实边界：对显卡有一定要求（需支持 Vulkan 的显卡），轻薄本或老电脑处理大图会偏慢；AI 放大老照片人脸时偶尔出现「塑料感」或失真，建议和原图对照查看。
- 后期支持方向：后期可补一份「风景/文字/老照片分别选哪个放大档位」的普通人对照说明。
- 默认建议：`worth-trying`

## 主选 4：[Anarlog](https://anarlog.so)（安静会议纪要）
- 项目名称：[Anarlog](https://anarlog.so)
- 项目地址：[官网](https://anarlog.so) ｜ [GitHub](https://github.com/fastrepl/anarlog)
- 作者：[`fastrepl`](https://github.com/fastrepl)
- 发现来源：[GitHub Trending（Weekly）](https://github.com/trending?since=weekly)
- 定价与协议：`open-source`（MIT，完全免费）
- 活跃度：13,431 Stars · 最新版 [`desktop_v2.0.21`](https://github.com/fastrepl/anarlog/releases/tag/desktop_v2.0.21)（`2026-12-23`）
- 解决什么日常痛点：线上开会想留下要点和待办，但往会议室拉一个「录制机器人」既尴尬又容易让人介意隐私。
- AI 与日常便利性：核心功能面向所有要开会的普通人——安静待在自己电脑上记笔记、整理重点，不打扰别人，数据默认留在本机。
- 真实门槛与诚实边界：开启 AI 摘要需要自己配置模型或填写 API Key，普通用户打开软件后可能会卡在设置页；另外中文会议识别与总结质感仍待实测。
- 后期支持方向：规划补一份图文 API Key / 本地模型接入指引，或提供更省心的轻配置支持，让想试的普通人不用自己到处查文档。
- 默认建议：`worth-trying`

---

## 顺延至后续期号观察池（本期不纳入）
- **[RemoveAICleaner](https://www.removeaicleaner.com/)**（[`ruanyf/weekly#15590`](https://github.com/ruanyf/weekly/issues/15590)）：发图前纯浏览器本地清除定位与 AI 提示词痕迹（未见公开源码仓）。
- **[稳压记](https://zhuatang.com/zh/wenyaji.jsp)**（[`V2EX #1266826`](https://www.v2ex.com/t/1266826)）：给爸妈用的端侧拍照识数血压记录 App（仅 iOS，待实测血压计反光/倾斜识别率）。
- **[NotebookLM](https://notebooklm.google.com/)**（Google）：把长 PDF 变成只基于资料答疑与双人对话音频（云端方案，适合以后单开「何时用云端」话题）。
- **[Vibe](https://thewh1teagle.github.io/vibe/)**（[GitHub](https://github.com/thewh1teagle/vibe)）：8.5k Stars 离线录音/视频转文字软件（与本期 `Handy` 语音方向相近，顺延后续期号）。
- **[沉浸式翻译](https://immersivetranslate.com/)**：大众口碑双语对照阅读扩展（后续可结合具体生活场景单聊）。
- **[Fizzdoc](https://fizzdoc.com/zh/)**（[`ruanyf/weekly#15688`](https://github.com/ruanyf/weekly/issues/15688)）：52 Stars 浏览器本地百宝箱（极新项目，待抽样实测大文件与中文排版）。
- **[MaxCap](https://maxcap.cc/)**（[`V2EX #1266578`](https://www.v2ex.com/t/1266578)）：Mac 本地识别截图文字搜历史截图。
- **[喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga)**（[`ruanyf/weekly#15678`](https://github.com/ruanyf/weekly/issues/15678)）：手机/平板本地漫画阅读器，支持本机离线 AI 黑白上色。
- **[Tingo 听过](https://github.com/tancheng33/tingo)**（[`V2EX #1266956`](https://www.v2ex.com/t/1266956)）：59 Stars 中文开源 Mac/Windows 会议录音转文字与纪要工具。

## 本周自研动态（可选 1 条放在周刊末尾 Build Log）
由于 **[Ruum](https://github.com/JsonLee12138/Ruum)** 已放在第 1 期首位主推，末尾顺手带一句近况可二选一：
- **[Tuulik](https://github.com/JsonLee12138/Tuulik)**（`2026-12-22` 活跃更新）：一款安静、注重隐私、只在该响的时候提醒你的日常 AI 邮件客户端。
- **Blog 自身**（`2026-12-22`）：搭通了这份周刊从选题收集、审阅改稿到定时发布的流程。
