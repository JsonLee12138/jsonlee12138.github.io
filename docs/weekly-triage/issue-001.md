# Weekly #001 试毒候选清单（预计发布日期：2026-12-24 周四）

> 本 PR **仅用于试毒选题与评论收集，绝不合并进 `main`**。
> 请在 **2026-12-23（周三）18:00** 前对你想收录或跳过的条目直接**行内评论**或总评论，例如：
> - `试过了，很稳，可以标 recommended：[补充 1-2 句真实体验与缺点]`
> - `保留 worth-trying`
> - `只放 watch`
> - `跳过`

## 候选总览（点击直达）

| # | 项目 | 官网 / GitHub | 作者 | 发现来源（原帖） | 定价 / 协议 | 一句话简介 | 默认建议 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | [Anarlog](https://anarlog.so) | [官网](https://anarlog.so) · [GitHub](https://github.com/fastrepl/anarlog) | [`fastrepl`](https://github.com/fastrepl) | [GitHub Trending](https://github.com/trending?since=weekly) | `open-source`（MIT） | 原生 Rust + GPUI、无机器人打扰的本地优先 AI 会议纪要 | `worth-trying` |
| 2 | [Craft Flow](https://github.com/ZSeven-W/craft-flow) | [GitHub](https://github.com/ZSeven-W/craft-flow) · [主页](https://finiyang.com) | [`ZSeven-W`](https://github.com/ZSeven-W) / [`@FiniYang`](https://x.com/FiniYang) | [X 书签原帖](https://x.com/FiniYang/status/2133064339477385659) | `open-source`（`NOASSERTION`） | 在 Antigravity 侧栏直接操作 Google Flow 生图/生视频并落盘本地 | `worth-trying` |
| 3 | [NectarLink](https://nectarlink.org) | [官网](https://nectarlink.org) · [GitHub](https://github.com/thtbee/nectarlink) | [`thtbee`](https://github.com/thtbee) | [GitHub Search](https://github.com/search?q=local-first&type=repositories&s=updated&o=desc) | `open-source`（`NOASSERTION`） | 安卓手机与电脑无账号、端到端加密的本地优先协同互联 | `worth-trying` |
| 4 | [Bramble](https://bramble.sh) | [官网](https://bramble.sh) · [GitHub](https://github.com/bramble-sh/bramble) | [`bramble-sh`](https://github.com/bramble-sh) | [GitHub Search](https://github.com/search?q=local-first&type=repositories&s=updated&o=desc) | `open-source`（GPL-3.0） | 设备间点对点直连同步的本地优先密码管理器 | `watch` |
| 5 | [QuickPane](https://github.com/lso2/QuickPane) | [GitHub](https://github.com/lso2/QuickPane) | [`lso2`](https://github.com/lso2) | [`ruanyf/weekly#15595`](https://github.com/ruanyf/weekly/issues/15595) | `open-source`（GPL-3.0） | Windows 资源管理器与打开/保存弹窗分组收藏夹，不注入系统进程 | `worth-trying` |
| 6 | [Savu](https://savu.top/zh/) | [官网](https://savu.top/zh/) · [GitHub](https://github.com/savulabs/savu) | [`savulabs`](https://github.com/savulabs) / 投稿 [`theo-works666`](https://github.com/theo-works666) | [`ruanyf/weekly#15588`](https://github.com/ruanyf/weekly/issues/15588) | `open-source`（MIT） | 浏览器直连私有 NAS/网盘并支持跨网页免下载回传的插件 | `watch` |
| 7 | [RemoveAICleaner](https://www.removeaicleaner.com/) | [官网](https://www.removeaicleaner.com/) | 投稿 [`yhdawhf`](https://github.com/yhdawhf) | [`ruanyf/weekly#15590`](https://github.com/ruanyf/weekly/issues/15590) | `free`（纯前端） | 纯浏览器本地检测与清除图片 C2PA/EXIF/ComfyUI 提示词元数据 | `worth-trying` |
| 8 | [MaxCap](https://maxcap.cc/) | [官网](https://maxcap.cc/) | [`maxcap`](https://www.v2ex.com/member/maxcap) | [`V2EX #1266578`](https://www.v2ex.com/t/1266578) | `freemium` | Mac 本地 OCR 截图搜索工具，记着报错码就能找回截图 | `worth-trying` |
| 9 | [Echo](https://echo.magicv.art/) | [官网](https://echo.magicv.art/) · [GitHub](https://github.com/JOYCEQL/Echo) | [`JOYCEQL`](https://github.com/JOYCEQL) / [`haishangrain`](https://www.v2ex.com/member/haishangrain) | [`V2EX #1266613`](https://www.v2ex.com/t/1266613) | `open-source`（AGPL-3.0） | Rust + Rune 开发的开源本地 Markdown 知识管理软件 | `watch` |
| 10 | [Lake Browser](https://www.producthunt.com/products/lake-browser) | [Product Hunt](https://www.producthunt.com/products/lake-browser) | Lake Browser 团队（PH） | [Product Hunt Feed](https://www.producthunt.com/feed) | 待核实（端侧免费/内购） | 数据与 AI 留在本机的 iPhone 隐私浏览器 | `watch` |

## 采集通道状态（2026-12-22 实测）

| 信源 | 通道 | 状态与扫描结果 |
| :--- | :--- | :--- |
| 自有博客 `weekly-submission` Issues | `gh` CLI | 在线 · 扫描 0 条开放投稿 |
| X 书签（[`x.com/i/bookmarks`](https://x.com/i/bookmarks)） | `browser-harness` | 在线 · 跳转至 `/i/history`（Bookmarks 选中）提取 4 条近期书签，命中 1 款高契合开源项目 |
| 小红书 `[项目]` 收藏夹 | `browser-harness` | 已跳过 · 当前浏览器未登录（出现登录入口），严格按规则停止且不绕过 |
| 阮一峰周刊投稿区（[`ruanyf/weekly/issues`](https://github.com/ruanyf/weekly/issues)） | `gh` CLI | 在线 · 扫描最新 30 条开放投稿，筛选 3 款实用候选 |
| V2EX（`api/topics/latest.json`） | `curl` / JSON API | 在线 · 扫描 44 条最新主题，筛选 2 款高契合候选（浏览器访问 `/go/create` 遇 Cloudflare 验证页，已走官方 API） |
| GitHub Trending / Search | `curl` + `gh` CLI | 在线 · Trending 周榜 14 条 + `local-first` / `mcp` 搜索，筛选 3 款高活跃开源项目 |
| Product Hunt（[`/feed`](https://www.producthunt.com/feed)） | `curl` RSS + `browser-harness` | 在线 · 解析 50 条 RSS 条目并核对首页榜单，筛选 1 款端侧隐私浏览器 |

> 注：以上所有候选均为自动化采集与公开资料核验，**尚未包含你的真实上手体验**，默认建议最高为 `worth-trying` 或 `watch`。只有你在评论里补充一手实测反馈后，周三 PR #2 才会将其标为 `recommended`。

---

## 候选 1：[Anarlog](https://anarlog.so)（本地优先开源 AI 会议纪要）
- 项目名称：[Anarlog](https://anarlog.so)
- 项目地址：[官网](https://anarlog.so) ｜ [GitHub](https://github.com/fastrepl/anarlog)
- 作者：[`fastrepl`](https://github.com/fastrepl)
- 发现来源：[GitHub Trending（Weekly）](https://github.com/trending?since=weekly)
- 定价与协议：`open-source`（MIT）
- 活跃度：12,733 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：替代需要往会议里拉 Bot、且强依赖云端存储的会议纪要工具（Granola 开源替代品）。
- 为什么适合试一试：原生 Rust + GPUI 构建、本地 SQLite 存储、无会议机器人打扰、支持自带 Key（BYOK），与本站「安静、轻量、本地优先」理念高度一致。
- 已知门槛或疑问：本地转录模型占用空间与中文识别准确度需实测；跨平台成熟度待核对。
- 默认建议：`worth-trying`

## 候选 2：[Craft Flow](https://github.com/ZSeven-W/craft-flow)（Antigravity 侧栏的 Google Flow 创作插件）
- 项目名称：[Craft Flow](https://github.com/ZSeven-W/craft-flow)
- 项目地址：[GitHub](https://github.com/ZSeven-W/craft-flow) ｜ [作者主页](https://finiyang.com)
- 作者：[`ZSeven-W`](https://github.com/ZSeven-W) / X [`@FiniYang`](https://x.com/FiniYang)
- 发现来源：[X 书签原帖](https://x.com/FiniYang/status/2133064339477385659)
- 定价与协议：`open-source`（仓库 License 标识为 `NOASSERTION`，需确认具体授权条款；创作消耗用户自己的 Google Flow 会员积分）
- 活跃度：454 Stars · 最近推送 `2026-12-21`
- 解决什么日常痛点：无需 API Key 或浏览器插件，直接在 Antigravity 侧栏操作 Google Flow 生成图、视频（含 Lyria 4 预览），成品自动落回本地工程。
- 为什么适合试一试：支持多账号与草稿隔离、提交前先展示积分报价、排队或误关面板后可续查找回成品不重复扣点，非常贴近你的日常工作流。
- 已知门槛或疑问：强依赖个人 Google Flow 订阅额度；非标准 SPDX 开源协议需在正文说明。
- 默认建议：`worth-trying`

## 候选 3：[NectarLink](https://nectarlink.org)（安卓与电脑端到端加密互联）
- 项目名称：[NectarLink](https://nectarlink.org)
- 项目地址：[官网](https://nectarlink.org) ｜ [GitHub](https://github.com/thtbee/nectarlink)
- 作者：[`thtbee`](https://github.com/thtbee)
- 发现来源：[GitHub Search（`local-first`）](https://github.com/search?q=local-first&type=repositories&s=updated&o=desc)
- 定价与协议：`open-source`（仓库 License 标识为 `NOASSERTION`，需查证正文授权）
- 活跃度：10,529 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：让 Android 手机和 Windows / macOS / Linux 电脑无账号协同工作（跨端互联、端到端加密、不走云端账户体系）。
- 为什么适合试一试：典型的「免注册、本地优先、隐私尊重」日常基础设施工具。
- 已知门槛或疑问：非标准开源协议需核对；安卓端后台保活与局域网连接稳定性值得实测。
- 默认建议：`worth-trying`

## 候选 4：[Bramble](https://bramble.sh)（点对点直连同步的本地优先密码管理器）
- 项目名称：[Bramble](https://bramble.sh)
- 项目地址：[官网](https://bramble.sh) ｜ [GitHub](https://github.com/bramble-sh/bramble)
- 作者：[`bramble-sh`](https://github.com/bramble-sh)
- 发现来源：[GitHub Search（`local-first`）](https://github.com/search?q=local-first&type=repositories&s=updated&o=desc)
- 定价与协议：`open-source`（GPL-3.0）
- 活跃度：847 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：不想把密码库托管到第三方云端，又需要在多设备间同步。
- 为什么适合试一试：GPL-3.0 开源、设备间直连同步，精准解决「本地优先 + 无云中转」痛点。
- 已知门槛或疑问：早期项目（847 Stars），迁移密码库前必须核查安全审计与备份恢复机制。
- 默认建议：`watch`

## 候选 5：[QuickPane](https://github.com/lso2/QuickPane)（Windows 资源管理器分组收藏夹面板）
- 项目名称：[QuickPane](https://github.com/lso2/QuickPane)
- 项目地址：[GitHub](https://github.com/lso2/QuickPane)
- 作者：[`lso2`](https://github.com/lso2)
- 发现来源：[`ruanyf/weekly#15595`](https://github.com/ruanyf/weekly/issues/15595)
- 定价与协议：`open-source`（GPL-3.0）
- 活跃度：33 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：在 Windows 文件资源管理器和各软件的「打开 / 保存」对话框里提供分组、多标签的常用目录面板。
- 为什么适合试一试：不向 `explorer.exe` 注入代码、免管理员安装，且分组就是普通文件夹/快捷方式（卸载也不丢数据），极克制的工程设计。
- 已知门槛或疑问：仅支持 Windows 10/11，界面目前为英文。
- 默认建议：`worth-trying`

## 候选 6：[Savu](https://savu.top/zh/)（浏览器直连私有 NAS / 网盘与跨网页免下载回传）
- 项目名称：[Savu](https://savu.top/zh/)
- 项目地址：[官网](https://savu.top/zh/) ｜ [GitHub](https://github.com/savulabs/savu)
- 作者：[`savulabs`](https://github.com/savulabs)（投稿人：[`theo-works666`](https://github.com/theo-works666)）
- 发现来源：[`ruanyf/weekly#15588`](https://github.com/ruanyf/weekly/issues/15588)
- 定价与协议：`open-source`（MIT）
- 活跃度：3 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：收集网页素材后可直接 WebDAV 存入群晖/飞牛/绿联/Nextcloud/AList，并在 AI 对话框或编辑器里跨网页回传，省去「先下桌面再上传再删」。
- 为什么适合试一试：MIT 开源、直连私有 NAS，刚好契合你平时自建服务与 AI 创作习惯。
- 已知门槛或疑问：项目极早期，涉及网盘/WebDAV 授权建议先审查权限范围。
- 默认建议：`watch`

## 候选 7：[RemoveAICleaner](https://www.removeaicleaner.com/)（纯前端本地清除图片 AI 元数据）
- 项目名称：[RemoveAICleaner](https://www.removeaicleaner.com/)
- 项目地址：[官网](https://www.removeaicleaner.com/)（未见公开 GitHub 仓库）
- 作者：投稿人 [`yhdawhf`](https://github.com/yhdawhf)
- 发现来源：[`ruanyf/weekly#15590`](https://github.com/ruanyf/weekly/issues/15590)
- 定价与协议：`free`（免登录、纯浏览器本地运行，零上传）
- 活跃度：投稿日期 `2026-12-22`（HTTP 200 可达）
- 解决什么日常痛点：分享照片或 AI 生成图前，本地查看并按需剥离 C2PA 内容凭证、ComfyUI/SD 提示词、EXIF（GPS/设备型号）等隐藏信息。
- 为什么适合试一试：单点痛点清晰、免安装免登录、强调零上传与清理前后对比。
- 已知门槛或疑问：未见开源仓库，实际处理是否完全零网络请求需用 DevTools 核验一次。
- 默认建议：`worth-trying`

## 候选 8：[MaxCap](https://maxcap.cc/)（Mac 本地 OCR 报错码搜截图工具）
- 项目名称：[MaxCap](https://maxcap.cc/)
- 项目地址：[官网](https://maxcap.cc/)
- 作者：[`maxcap`](https://www.v2ex.com/member/maxcap)
- 发现来源：[`V2EX #1266578`](https://www.v2ex.com/t/1266578)
- 定价与协议：`freemium`（截图/标注/滚动截图/关键词搜索免费；应用条件搜索、Rewind、Bug 报告为 Pro，可试用 14 天）
- 活跃度：V2EX 帖子发布于 `2026-12-22`（HTTP 200 可达）
- 解决什么日常痛点：提 Bug 或排查问题时只记得报错码，靠本地 OCR 秒搜回历史截图并贴进工单。
- 为什么适合试一试：文字识别在 Mac 本地完成、不用注册，核心高频能力免费。
- 已知门槛或疑问：仅支持 Apple Silicon + macOS 14+；Pro 订阅价格需在官网核实。
- 默认建议：`worth-trying`

## 候选 9：[Echo](https://echo.magicv.art/)（Rust + Rune 开源本地 Markdown 知识管理）
- 项目名称：[Echo](https://echo.magicv.art/)
- 项目地址：[官网](https://echo.magicv.art/) ｜ [GitHub](https://github.com/JOYCEQL/Echo)
- 作者：[`JOYCEQL`](https://github.com/JOYCEQL)（V2EX 发帖：[`haishangrain`](https://www.v2ex.com/member/haishangrain)）
- 发现来源：[`V2EX #1266613`](https://www.v2ex.com/t/1266613)
- 定价与协议：`open-source`（AGPL-3.0）
- 活跃度：13 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：想找一个本地 Markdown 驱动、交互接近飞书文档的轻快知识管理软件。
- 为什么适合试一试：Rust + 开源本地优先路线，与本站受众兴趣重合。
- 已知门槛或疑问：项目很新（13 Stars），导入导出稳定性与生态尚在早期。
- 默认建议：`watch`

## 候选 10：[Lake Browser](https://www.producthunt.com/products/lake-browser)（数据与 AI 留在本机的 iPhone 隐私浏览器）
- 项目名称：[Lake Browser](https://www.producthunt.com/products/lake-browser)
- 项目地址：[Product Hunt 页面](https://www.producthunt.com/products/lake-browser)
- 作者：Lake Browser 团队（Product Hunt；RSS 本次重试超时，未猜测个人作者）
- 发现来源：[Product Hunt Feed](https://www.producthunt.com/feed)
- 定价与协议：待官网进一步核实（PH 简介强调 data + AI stays on device）
- 活跃度：本周 Product Hunt 新品（HTTP 200 可达）
- 解决什么日常痛点：在手机端浏览网页并使用 AI 辅助时，不希望浏览记录和对话离开本机。
- 为什么适合试一试：切中「Everyday AI + 端侧隐私」叙事，适合观察移动端本地 AI 浏览器演进。
- 已知门槛或疑问：需核实是否仅限 iOS、实际端侧模型体验及内购/付费方式。
- 默认建议：`watch`

---

## 本周自研动态（可选 1 条放在周刊末尾 Build Log）
- **[Tuulik](https://github.com/JsonLee12138/Tuulik)**（`2026-12-22` 活跃更新）：隐私优先的跨平台本地 AI 邮件客户端与 Rust 无头守护进程（风铃三级通知 + MCP）。
- **[Ruum](https://github.com/JsonLee12138/Ruum)**（`2026-12-21` 活跃更新）：Rust + GPUI 跨平台磁盘空间分析与安全清理伴侣。
- **Blog 自身**（`2026-12-22`）：搭通双 PR 周刊工作流与周四 20:00–21:00 定时合并门禁。

> 如果你希望第 1 期末尾带一句真实造物近况，请在 PR 评论告诉我选哪一个以及想提的一句话进展。
