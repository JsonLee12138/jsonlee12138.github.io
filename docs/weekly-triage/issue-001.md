# Weekly #001 试毒候选清单（预计发布日期：2026-12-24 周四）

> **修订说明（2026-12-23 · 校准「AI 给普通人的便利性」人设）**：
> - **清理软件仅保留首位主推 [Ruum](https://ruum.jsonlee12138.com/)**：已彻底移除其余磁盘清理软件（`DaisyDisk`、`WizTree`、`CleanMyMac`、`Mole`、`MangoDisk`、`Pearcleaner`、`Krokiet`），不再把整期堆成清理软件合集。
> - **回归核心人设「AI 给普通人的便利性」**：保留主人指定的 [RemoveAICleaner](https://www.removeaicleaner.com/)，其余候选全部换成**普通人直接就能感受到便利**的跨场景日常 AI 工具，覆盖 **10 个互不重复的生活切面**：电脑整理、发图隐私、照护父母、说话打字、老照片修复、外语阅读、资料变播客、录音转文字、安静会议纪要、日常文档/图片处理。
>
> 本 PR **仅用于试毒选题与评论收集，绝不合并进 `main`**。
> 请在 **2026-12-23（周三）18:00** 前对你想保留或跳过的条目直接**行内评论**或总评论，例如：
> - `试过了，很稳，可以标 recommended：[补充 1-2 句真实体验与缺点]`
> - `保留 worth-trying`
> - `只放 watch`
> - `跳过`

## 候选总览（点击直达）

| # | 项目 | 生活场景 | 官网 / GitHub | 作者 | 发现来源（原帖） | 定价 / 协议 | 一句话简介 | 默认建议 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | [Ruum](https://ruum.jsonlee12138.com/) | 电脑空间整理（唯一清理工具） | [官网](https://ruum.jsonlee12138.com/) · [GitHub](https://github.com/JsonLee12138/Ruum) | [`JsonLee12138`](https://github.com/JsonLee12138) | [PR #2 主人指定首位](https://github.com/JsonLee12138/jsonlee12138.github.io/pull/2#issuecomment-7947154155) · [`ruanyf/weekly#13534`](https://github.com/ruanyf/weekly/issues/13534) | `open-source`（GPL-3.0，免费） | 跨平台硬盘空间地图与安全清理伴侣，带安静的空间快满提醒与 AI 清理建议 | **首位主推**（待补自述标 `recommended`） |
| 2 | [RemoveAICleaner](https://www.removeaicleaner.com/) | 发图隐私保护 | [官网](https://www.removeaicleaner.com/) | 投稿 [`yhdawhf`](https://github.com/yhdawhf) | [`ruanyf/weekly#15590`](https://github.com/ruanyf/weekly/issues/15590)（主人指定保留） | `free`（免安装、纯浏览器本地运行） | 发生活照或 AI 生成图前，打开网页本地一键清除定位、设备与 AI 提示词痕迹 | `worth-trying` |
| 3 | [稳压记](https://zhuatang.com/zh/wenyaji.jsp) | 家庭健康照护 | [官网](https://zhuatang.com/zh/wenyaji.jsp) · [App Store](https://apps.apple.com/cn/app/id6826959003) | [`zhsoft88`](https://www.v2ex.com/member/zhsoft88) | [`V2EX #1266826`](https://www.v2ex.com/t/1266826) | `freemium`（基础免费，可选一次性 Pro；免注册无广告） | 给爸妈做的端侧拍照识数血压记录 App：对准血压计自动记读数并导出复诊报告，数据不出手机 | `worth-trying` |
| 4 | [Handy](https://handy.computer/) | 离线语音输入 | [官网](https://handy.computer/) · [GitHub](https://github.com/cjpais/Handy) | [`cjpais`](https://github.com/cjpais) | [GitHub 高星开源](https://github.com/cjpais/Handy) | `open-source`（MIT，免费） | 43.5k Stars 完全离线免费的电脑语音转文字工具：按快捷键直接说话，声音不上传云端 | `worth-trying` |
| 5 | [Upscayl](https://upscayl.org/) | 老照片高清修复 | [官网](https://upscayl.org/) · [GitHub](https://github.com/upscayl/upscayl) | [`upscayl`](https://github.com/upscayl) | [GitHub 高星开源](https://github.com/upscayl/upscayl) | `open-source`（AGPL-3.0，免费） | 54.7k Stars 跨平台本地离线 AI 图片放大修复工具，把拍糊老照片和低清图一键变清晰 | `worth-trying` |
| 6 | [沉浸式翻译](https://immersivetranslate.com/) | 外语阅读与看视频 | [官网](https://immersivetranslate.com/) | [Immersive Translate 团队](https://immersivetranslate.com/) | 大众口碑日常 AI 标杆 | `freemium`（基础双语对照免费，进阶模型订阅） | 网页、PDF 与外语视频双语对照阅读，让普通人无痛查海外攻略、资料与看外语视频 | `worth-trying` |
| 7 | [NotebookLM](https://notebooklm.google.com/) | 资料问答与听播客 | [官网](https://notebooklm.google.com/) | Google | 大众口碑日常 AI 标杆 | `freemium`（基础免费，网页/手机可用） | 把体检单、旅游攻略、课程 PDF 丢进去，AI 只基于你的资料答疑并生成双人聊天音频随时听 | `worth-trying` |
| 8 | [Vibe](https://thewh1teagle.github.io/vibe/) | 录音视频转文字 | [官网](https://thewh1teagle.github.io/vibe/) · [GitHub](https://github.com/thewh1teagle/vibe) | [`thewh1teagle`](https://github.com/thewh1teagle) | [GitHub 高星开源](https://github.com/thewh1teagle/vibe) | `open-source`（MIT，免费） | 8.5k Stars 免费离线音视频转文字软件：家长会、网课、访谈录音拖进去直接出逐字稿与字幕 | `worth-trying` |
| 9 | [Anarlog](https://anarlog.so) | 安静会议纪要 | [官网](https://anarlog.so) · [GitHub](https://github.com/fastrepl/anarlog) | [`fastrepl`](https://github.com/fastrepl) | [GitHub Trending](https://github.com/trending?since=weekly) | `open-source`（MIT，免费） | 13.4k Stars 不往会议里塞尴尬机器人的本地 AI 会议纪要软件，数据留在自己电脑上 | `worth-trying` |
| 10 | [Fizzdoc](https://fizzdoc.com/zh/) | 文档图片音视频百宝箱 | [官网](https://fizzdoc.com/zh/) · [GitHub](https://github.com/kingrishabdugar/fizzdoc) | [`kingrishabdugar`](https://github.com/kingrishabdugar) | [`ruanyf/weekly#15688`](https://github.com/ruanyf/weekly/issues/15688) | `open-source`（Apache-2.0，免费无水印） | 100 个在浏览器本地运行的 PDF 涂黑/合并、AI 抠图、证件照与语音转文字工具，文件零上传 | `watch` |

## 生活场景分布速览（呼应「AI 给普通人的便利性」）

| 生活瞬间 | 对应工具 | AI 安静帮了什么忙 | 是否需上传云端 |
| :--- | :--- | :--- | :--- |
| 电脑硬盘又快满了 | **[Ruum](https://ruum.jsonlee12138.com/)** | 色块图找大文件 + 空间快满时给出整理建议 | 否（本地优先） |
| 发照片/AI 图前怕泄露信息 | **[RemoveAICleaner](https://www.removeaicleaner.com/)** | 识别并擦除定位、相机信息与 AI 提示词 | 否（浏览器本地） |
| 爸妈量完血压懒得手抄本子 | **[稳压记](https://zhuatang.com/zh/wenyaji.jsp)** | 摄像头认出血压计屏幕数字自动记录 | 否（手机本机） |
| 打字太累想直接说出来 | **[Handy](https://handy.computer/)** | 离线听懂口述直接打进任意输入框 | 否（电脑本机） |
| 翻出模糊的旧合照/截图 | **[Upscayl](https://upscayl.org/)** | 本地 AI 补全细节、放大变清晰 | 否（电脑本机） |
| 查外文攻略、看海外视频吃力 | **[沉浸式翻译](https://immersivetranslate.com/)** | 自动排好双语对照、顺带翻译字幕 | 视所选翻译引擎 |
| 一堆 PDF 攻略/资料看不完 | **[NotebookLM](https://notebooklm.google.com/)** | 围绕你上传的资料答疑、改成双人对话音频 | 是（需 Google 账号） |
| 家长会/网课长录音不想重听 | **[Vibe](https://thewh1teagle.github.io/vibe/)** | 拖进去自动整理成文字稿和字幕 | 否（电脑本机） |
| 开会想记重点又不想拉机器人 | **[Anarlog](https://anarlog.so)** | 安静记录并总结会议要点与待办 | 笔记本地存储（摘要可选模型） |
| 急着处理合同/证件照怕泄露 | **[Fizzdoc](https://fizzdoc.com/zh/)** | 浏览器本地完成涂黑、抠图、转格式、转文字 | 否（浏览器本地） |

## 采集与核验说明（2026-12-23 校准人设重筛）

- **结构调整**：已移除其他全部磁盘清理软件，仅保留 **[Ruum](https://ruum.jsonlee12138.com/)** 作为清理品类唯一代表；全部 10 款候选对应 10 个不同的日常生活场景，零重复、零纯终端/程序员专用工具。
- **链接核验**：以上 10 个入选官网均在 `2026-12-23` 实测返回 HTTP 200；同期扫描到的 `polycastfm.com`（[`ruanyf/weekly#15701`](https://github.com/ruanyf/weekly/issues/15701)）实测连接失败，未纳入候选清单。
- **渠道状态**：
  - `ruanyf/weekly/issues`（游标推进至 `#15703`）：命中 `Fizzdoc (#15688)`、`喔喔漫画 (#15678)` 等。
  - V2EX 最新 API（游标推进至 `#1266966`）：命中 `稳压记 (#1266826)`、`Tingo 听过 (#1266956)`。
  - 小红书 `[项目]` 收藏夹（`2026-12-22` 基线）：未登录已按规则跳过。
  - 自有博客 `weekly-submission` Issues：0 条开放投稿。

> 注：除主人自研的 **`Ruum`** 外，其余候选均为公开官网、应用商店与仓库核验，**不虚构亲测体验**，默认建议最高为 `worth-trying` / `watch`。只有你补充一手体验后，周三 PR #2 才会标为 `recommended`。

---

## 候选 1：[Ruum](https://ruum.jsonlee12138.com/)（首位主推 · 电脑空间整理，本期唯一清理工具）
- 项目名称：[Ruum](https://ruum.jsonlee12138.com/)
- 项目地址：[官网](https://ruum.jsonlee12138.com/) ｜ [GitHub](https://github.com/JsonLee12138/Ruum)
- 作者：[`JsonLee12138`](https://github.com/JsonLee12138)（博主本人自研项目，发布时将透明标注作者身份）
- 发现来源：[PR #2 主人指定首位](https://github.com/JsonLee12138/jsonlee12138.github.io/pull/2#issuecomment-7947154155) ｜ [`ruanyf/weekly#13534`](https://github.com/ruanyf/weekly/issues/13534)
- 定价与协议：`open-source`（GPL-3.0，桌面端全免费，无订阅弹窗）
- 活跃度：13 Stars · 最新稳定版 [`v0.2.10`](https://github.com/JsonLee12138/Ruum/releases/tag/v0.2.10)（`2026-12-16`），预发布 `v0.2.11-beta.1` · 最近推送 `2026-12-21`
- 解决什么日常痛点：电脑动不动提示空间不足，翻遍文件夹也不知道是谁占了几十 GB；用传统一键清理又怕误删重要照片、文档或正在做的东西。
- AI 与日常便利性：色块地图一眼看清谁占地方，先标记、算好能腾出多少空间、确认后再删；空间快满时还能安静提醒并给出 AI 整理建议，支持中文和 Windows / macOS / Linux。
- 已知门槛或局限：macOS 首次打开未签名包需要手动放行并授予磁盘访问权限；项目仍在早期（13 Stars），会坦诚和读者说明。
- 默认建议：**首位主推**（请补充 1-2 句自述/取舍，周三 PR #2 透明标注作者身份并设为 `recommended`）

## 候选 2：[RemoveAICleaner](https://www.removeaicleaner.com/)（主人指定保留 · 发图隐私保护）
- 项目名称：[RemoveAICleaner](https://www.removeaicleaner.com/)
- 项目地址：[官网](https://www.removeaicleaner.com/)（未见公开源码仓）
- 作者：投稿人 [`yhdawhf`](https://github.com/yhdawhf)
- 发现来源：[`ruanyf/weekly#15590`](https://github.com/ruanyf/weekly/issues/15590)（主人指定保留）
- 定价与协议：`free`（免登录、免安装，纯浏览器本地运行）
- 活跃度：投稿日期 `2026-12-22`（HTTP 200 可达）
- 解决什么日常痛点：平时把手机拍的照片或 AI 生成的图发到社交平台，文件里常常偷偷带着拍摄定位（GPS）、手机型号甚至生成提示词。
- AI 与日常便利性：不用装软件，打开网页拖进去就能在本地看清里面藏了什么、按需擦干净再发，省心不泄露隐私。
- 已知门槛或局限：未见公开源码仓，特别敏感的文件可自行确认浏览器是否零上传。
- 默认建议：`worth-trying`

## 候选 3：[稳压记](https://zhuatang.com/zh/wenyaji.jsp)（家庭健康照护 · 拍一下自动记血压）
- 项目名称：[稳压记](https://zhuatang.com/zh/wenyaji.jsp)
- 项目地址：[官网](https://zhuatang.com/zh/wenyaji.jsp) ｜ [App Store](https://apps.apple.com/cn/app/id6826959003)
- 作者：[`zhsoft88`](https://www.v2ex.com/member/zhsoft88)
- 发现来源：[`V2EX #1266826`](https://www.v2ex.com/t/1266826)
- 定价与协议：`freemium`（基础功能免费；可选一次性买断 Pro；免注册、无广告、无第三方统计）
- 活跃度：`v1.1.0`（V2EX 帖子发布于 `2026-12-23`，App Store 可达）
- 解决什么日常痛点：爸妈量完血压习惯抄在纸上，没几天就找不着；去医院复诊医生问近期趋势，只能凭印象说。
- AI 与日常便利性：特别贴合「AI 悄悄帮普通人省事」——拿起手机对准血压计屏幕，自动识别数字填进记录，还能按 7 天 / 30 天生成趋势并导出复诊报告，数据全部留在手机本机。
- 已知门槛或局限：目前仅支持 iOS，且主要针对常见的数码管电子血压计（反光、倾斜时可手动改）；作者明确说明它不是医疗器械，不做诊断。
- 默认建议：`worth-trying`

## 候选 4：[Handy](https://handy.computer/)（离线语音输入 · 按一下说话就能打字）
- 项目名称：[Handy](https://handy.computer/)
- 项目地址：[官网](https://handy.computer/) ｜ [GitHub](https://github.com/cjpais/Handy)
- 作者：[`cjpais`](https://github.com/cjpais)
- 发现来源：[GitHub 高星开源](https://github.com/cjpais/Handy)
- 定价与协议：`open-source`（MIT，完全免费）
- 活跃度：43,565 Stars · 最新版 [`v0.10.3`](https://github.com/cjpais/Handy/releases/tag/v0.10.3)（`2026-12-07`）· 最近推送 `2026-12-22`
- 解决什么日常痛点：回微信、写邮件、记想法时打字又慢又累，但又不想让自己的语音一直上传到云端服务器。
- AI 与日常便利性：按住快捷键开口说话，松开后文字直接出现在当前输入框里，全程在电脑本地离线完成，免费且尊重隐私。
- 已知门槛或局限：首次使用需要下载本地语音识别模型，老电脑的识别速度会受硬件性能影响。
- 默认建议：`worth-trying`

## 候选 5：[Upscayl](https://upscayl.org/)（老照片高清修复 · 模糊照片变清晰）
- 项目名称：[Upscayl](https://upscayl.org/)
- 项目地址：[官网](https://upscayl.org/) ｜ [GitHub](https://github.com/upscayl/upscayl)
- 作者：[`upscayl`](https://github.com/upscayl)
- 发现来源：[GitHub 高星开源](https://github.com/upscayl/upscayl)
- 定价与协议：`open-source`（AGPL-3.0，桌面端免费）
- 活跃度：54,754 Stars · 最新稳定版 [`v2.15.0`](https://github.com/upscayl/upscayl/releases/tag/v2.15.0) · 仓库持续活跃（最近推送 `2026-12-23`）
- 解决什么日常痛点：翻出家里的旧合照、保存过很多轮被压缩糊掉的表情包或截图，想打印或发朋友圈却模糊发虚。
- AI 与日常便利性：装上拖进图片、点一下就能用本地 AI 把低清照片放大变清晰，不收会员费，家庭照片也不用传到陌生修图网站。
- 已知门槛或局限：对显卡有一定要求，太老的电脑或核显处理大图会偏慢。
- 默认建议：`worth-trying`

## 候选 6：[沉浸式翻译](https://immersivetranslate.com/)（外语阅读与看视频 · 零门槛双语对照）
- 项目名称：[沉浸式翻译](https://immersivetranslate.com/)
- 项目地址：[官网](https://immersivetranslate.com/)
- 作者：[Immersive Translate 团队](https://immersivetranslate.com/)
- 发现来源：大众口碑日常 AI 标杆
- 定价与协议：`freemium`（基础双语网页/字幕对照免费，进阶翻译服务需订阅）
- 活跃度：官网 HTTP 200 可达，覆盖主流浏览器与手机端
- 解决什么日常痛点：出国做攻略查官网、读外语 PDF 说明或看 YouTube 科普视频时，整页机翻往往丢失原意，逐句查词又太累。
- AI 与日常便利性：在保留原文的同时优雅地把中文对照插在下方，既读得懂也能顺便对照原词，是普通人感知 AI 便利度最直接的工具之一。
- 已知门槛或局限：高级大模型翻译额度属于付费功能，免费版常用基础翻译引擎已够绝大多数日常浏览。
- 默认建议：`worth-trying`

## 候选 7：[NotebookLM](https://notebooklm.google.com/)（资料问答与听播客 · 把难啃的长资料变好懂）
- 项目名称：[NotebookLM](https://notebooklm.google.com/)
- 项目地址：[官网](https://notebooklm.google.com/)
- 作者：Google
- 发现来源：大众口碑日常 AI 标杆
- 定价与协议：`freemium`（基础免费，打开网页或手机就能用）
- 活跃度：官网 HTTP 200 可达，持续迭代中
- 解决什么日常痛点：拿到几十页的保险条款、旅游攻略、课程 PDF 或家长通知，实在没耐心从头读到尾，问通用聊天 AI 又怕它瞎编。
- AI 与日常便利性：只围绕你丢进去的资料回答问题并标出原文出处，还能一键变成像电台一样的双人对话音频，通勤路上听完就能抓重点。
- 已知门槛或局限：需要 Google 账号与网络环境，资料会上云处理（和本期其他本地离线工具相比，涉及高度敏感文件时要注意取舍）。
- 默认建议：`worth-trying`

## 候选 8：[Vibe](https://thewh1teagle.github.io/vibe/)（录音视频转文字 · 拖进去就出逐字稿）
- 项目名称：[Vibe](https://thewh1teagle.github.io/vibe/)
- 项目地址：[官网](https://thewh1teagle.github.io/vibe/) ｜ [GitHub](https://github.com/thewh1teagle/vibe)
- 作者：[`thewh1teagle`](https://github.com/thewh1teagle)
- 发现来源：[GitHub 高星开源](https://github.com/thewh1teagle/vibe)
- 定价与协议：`open-source`（MIT，完全免费）
- 活跃度：8,520 Stars · 最新版 [`v3.4.0`](https://github.com/thewh1teagle/vibe/releases/tag/v3.4.0)（`2026-12-01`）
- 解决什么日常痛点：家长会、培训课、播客或采访录了一小时，想找里面某句话或整理笔记，却不想花钱买云端转写额度。
- AI 与日常便利性：打开软件把录音或视频拖进去，离线自动生成文字稿和字幕文件，Windows / macOS / Linux 都能用，完全不用注册账号。
- 已知门槛或局限：首次使用需下载语音模型到本地；长音频转写时间取决于电脑性能。
- 默认建议：`worth-trying`

## 候选 9：[Anarlog](https://anarlog.so)（安静会议纪要 · 不塞机器人的本地记录）
- 项目名称：[Anarlog](https://anarlog.so)
- 项目地址：[官网](https://anarlog.so) ｜ [GitHub](https://github.com/fastrepl/anarlog)
- 作者：[`fastrepl`](https://github.com/fastrepl)
- 发现来源：[GitHub Trending（Weekly）](https://github.com/trending?since=weekly)
- 定价与协议：`open-source`（MIT，免费）
- 活跃度：13,431 Stars · 最新版 [`desktop_v2.0.21`](https://github.com/fastrepl/anarlog/releases/tag/desktop_v2.0.21)（`2026-12-23`）
- 解决什么日常痛点：线上开会想自动记重点，但往会议室拉一个「录制机器人」既尴尬又容易让人介意隐私。
- AI 与日常便利性：安静待在自己电脑上记笔记、整理要点和待办，不打扰其他人，数据默认留在本地。
- 已知门槛或局限：AI 摘要部分需要自己配置模型或填 Key，对完全没接触过设置的普通用户略有门槛（中文会议体验也可对比备查池的 `Tingo 听过`）。
- 默认建议：`worth-trying`

## 候选 10：[Fizzdoc](https://fizzdoc.com/zh/)（浏览器本地百宝箱 · 敏感文件零上传处理）
- 项目名称：[Fizzdoc](https://fizzdoc.com/zh/)
- 项目地址：[官网](https://fizzdoc.com/zh/) ｜ [GitHub](https://github.com/kingrishabdugar/fizzdoc)
- 作者：[`kingrishabdugar`](https://github.com/kingrishabdugar)
- 发现来源：[`ruanyf/weekly#15688`](https://github.com/ruanyf/weekly/issues/15688)
- 定价与协议：`open-source`（Apache-2.0，免费无水印，免注册）
- 活跃度：52 Stars · 最近推送 `2026-12-23`
- 解决什么日常痛点：偶尔要给合同 PDF 涂黑身份证号、压缩表格、换证件照底色、抠图或给录音转文字，上网搜免费工具总是弹窗收费、还担心敏感文件传到别人服务器。
- AI 与日常便利性：把 100 个常用文件/图片/音视频小工具（含简体中文、抠图和语音转文字）全塞进浏览器本地运行，打开就用、不限次数、文件不上传。
- 已知门槛或局限：项目还非常新（52 Stars），实际大文件处理速度和稳定性需要挑几个高频工具先试一试，因此先标 `watch`。
- 默认建议：`watch`

---

## 更多日常 AI 备查线索（可按需替换）
- **[MaxCap](https://maxcap.cc/)**（[`V2EX #1266578`](https://www.v2ex.com/t/1266578)）：Mac 本地识别截图文字，只记得几个字就能找回历史截图（`freemium`）。
- **[喔喔漫画 Wovum](https://www.superwao.cn/apps/wowomanga)**（[`ruanyf/weekly#15678`](https://github.com/ruanyf/weekly/issues/15678)）：手机/平板本地漫画阅读器，支持本机离线 AI 把黑白老漫画全彩上色。
- **[Tingo 听过](https://github.com/tancheng33/tingo)**（[`V2EX #1266956`](https://www.v2ex.com/t/1266956)）：59 Stars · `MIT` · `v0.7.0` — 中文开源 Mac/Windows 会议录音转文字与纪要工具（如果更偏好中文原生体验，可替代 `Anarlog`）。

## 本周自研动态（可选 1 条放在周刊末尾 Build Log）
由于 **[Ruum](https://github.com/JsonLee12138/Ruum)** 已放在第 1 期首位主推，末尾顺手带一句近况可二选一：
- **[Tuulik](https://github.com/JsonLee12138/Tuulik)**（`2026-12-22` 活跃更新）：一款安静、注重隐私、只在该响的时候提醒你的日常 AI 邮件客户端。
- **Blog 自身**（`2026-12-22`）：搭通了这份周刊从选题收集、审阅改稿到每周四定时发布的流程。
