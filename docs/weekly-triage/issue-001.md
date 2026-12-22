# Weekly #001 试毒候选清单（预计发布日期：2026-12-24 周四）

> 本 PR **仅用于试毒选题与评论收集，绝不合并进 `main`**。
> 请在 **2026-12-23（周三）18:00** 前对你想收录或跳过的条目直接**行内评论**或总评论，例如：
> - `试过了，很稳，可以标 recommended：[补充 1-2 句真实体验与缺点]`
> - `保留 worth-trying`
> - `只放 watch`
> - `跳过`

## 采集通道状态（2026-12-22 实测）

| 信源 | 通道 | 状态与扫描结果 |
| :--- | :--- | :--- |
| 自有博客 `weekly-submission` Issues | `gh` CLI | 在线 · 扫描 0 条开放投稿 |
| X 书签（`x.com/i/bookmarks`） | `browser-harness` | 在线 · 跳转至 `/i/history`（Bookmarks 选中）提取 4 条近期书签，命中 1 个高契合开源项目 |
| 小红书 `[项目]` 收藏夹 | `browser-harness` | 已跳过 · 当前未登录（出现登录入口），严格按规则停止且不绕过 |
| 阮一峰周刊投稿区（`ruanyf/weekly/issues`） | `gh` CLI | 在线 · 扫描最新 30 条开放投稿，筛选 3 款实用候选 |
| V2EX（`api/topics/latest.json`） | `curl` / JSON API | 在线 · 扫描 44 条最新主题，筛选 2 款高契合候选（浏览器访问 `/go/create` 遇 Cloudflare 验证页，已走官方 API） |
| GitHub Trending / Search | `curl` + `gh` CLI | 在线 · Trending 周榜 14 条 + `local-first` / `mcp` 搜索，筛选 3 款高活跃开源项目 |
| Product Hunt（`/feed`） | `curl` RSS + `browser-harness` | 在线 · 解析 50 条 RSS 条目并核对首页榜单，筛选 1 款端侧隐私浏览器 |

> 注：以上所有候选均为自动化采集与公开资料核验，**尚未包含你的真实上手体验**，默认建议最高为 `worth-trying` 或 `watch`。只有你在评论里补充一手实测反馈后，周三 PR #2 才会将其标为 `recommended`。

---

## 候选 1：Anarlog（本地优先开源 AI 会议纪要）
- 官网 / 仓库：https://anarlog.so ｜ https://github.com/fastrepl/anarlog
- 来源：GitHub Trending（Weekly）
- 定价与协议：`open-source`（MIT）
- 活跃度：12,733 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：替代需要往会议里拉 Bot、且强依赖云端存储的会议纪要工具（Granola 开源替代品）。
- 为什么适合试一试：原生 Rust + GPUI 构建、本地 SQLite 存储、无会议机器人打扰、支持自带 Key（BYOK），与本站「安静、轻量、本地优先」理念高度一致。
- 已知门槛或疑问：本地转录模型占用空间与中文识别准确度需实测；跨平台成熟度待核对。
- 默认建议：`worth-trying`

## 候选 2：Craft Flow（Antigravity 侧栏的 Google Flow 创作插件）
- 官网 / 仓库：https://github.com/ZSeven-W/craft-flow ｜ https://finiyang.com
- 来源：X 书签（`@FiniYang`）
- 定价与协议：`open-source`（仓库 License 标识为 `NOASSERTION`，需确认具体授权条款；创作消耗用户自己的 Google Flow 会员积分）
- 活跃度：454 Stars · 最近推送 `2026-12-21`
- 解决什么日常痛点：无需 API Key 或浏览器插件，直接在 Antigravity 侧栏操作 Google Flow 生成图、视频（含 Lyria 4 预览），成品自动落回本地工程。
- 为什么适合试一试：支持多账号与草稿隔离、提交前先展示积分报价、排队或误关面板后可续查找回成品不重复扣点，非常贴近你的日常工作流。
- 已知门槛或疑问：强依赖个人 Google Flow 订阅额度；非标准 SPDX 开源协议需在正文说明。
- 默认建议：`worth-trying`

## 候选 3：NectarLink（安卓与电脑端到端加密互联）
- 官网 / 仓库：https://nectarlink.org ｜ https://github.com/thtbee/nectarlink
- 来源：GitHub Search（`local-first`）
- 定价与协议：`open-source`（仓库 License 标识为 `NOASSERTION`，需查证正文授权）
- 活跃度：10,529 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：让 Android 手机和 Windows / macOS / Linux 电脑无账号协同工作（跨端互联、端到端加密、不走云端账户体系）。
- 为什么适合试一试：典型的「免注册、本地优先、隐私尊重」日常基础设施工具。
- 已知门槛或疑问：非标准开源协议需核对；安卓端后台保活与局域网连接稳定性值得实测。
- 默认建议：`worth-trying`

## 候选 4：Bramble（点对点直连同步的本地优先密码管理器）
- 官网 / 仓库：https://bramble.sh ｜ https://github.com/bramble-sh/bramble
- 来源：GitHub Search（`local-first`）
- 定价与协议：`open-source`（GPL-3.0）
- 活跃度：847 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：不想把密码库托管到第三方云端，又需要在多设备间同步。
- 为什么适合试一试：GPL-3.0 开源、设备间直连同步，精准解决「本地优先 + 无云中转」痛点。
- 已知门槛或疑问：早期项目（847 Stars），迁移密码库前必须核查安全审计与备份恢复机制。
- 默认建议：`watch`

## 候选 5：QuickPane（Windows 资源管理器分组收藏夹面板）
- 官网 / 仓库：https://github.com/lso2/QuickPane
- 来源：`ruanyf/weekly#15595`
- 定价与协议：`open-source`（GPL-3.0）
- 活跃度：33 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：在 Windows 文件资源管理器和各软件的「打开 / 保存」对话框里提供分组、多标签的常用目录面板。
- 为什么适合试一试：不向 `explorer.exe` 注入代码、免管理员安装，且分组就是普通文件夹/快捷方式（卸载也不丢数据），极克制的工程设计。
- 已知门槛或疑问：仅支持 Windows 10/11，界面目前为英文。
- 默认建议：`worth-trying`

## 候选 6：Savu（浏览器直连私有 NAS / 网盘与跨网页免下载回传）
- 官网 / 仓库：https://savu.top/zh/ ｜ https://github.com/savulabs/savu
- 来源：`ruanyf/weekly#15588`
- 定价与协议：`open-source`（MIT）
- 活跃度：3 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：收集网页素材后可直接 WebDAV 存入群晖/飞牛/绿联/Nextcloud/AList，并在 AI 对话框或编辑器里跨网页回传，省去「先下桌面再上传再删」。
- 为什么适合试一试：MIT 开源、直连私有 NAS，刚好契合你平时自建服务与 AI 创作习惯。
- 已知门槛或疑问：项目极早期，涉及网盘/WebDAV 授权建议先审查权限范围。
- 默认建议：`watch`

## 候选 7：RemoveAICleaner（纯前端本地清除图片 AI 元数据）
- 官网：https://www.removeaicleaner.com/
- 来源：`ruanyf/weekly#15590`
- 定价与协议：`free`（免登录、纯浏览器本地运行，零上传）
- 活跃度：投稿日期 `2026-12-22`（HTTP 200 可达）
- 解决什么日常痛点：分享照片或 AI 生成图前，本地查看并按需剥离 C2PA 内容凭证、ComfyUI/SD 提示词、EXIF（GPS/设备型号）等隐藏信息。
- 为什么适合试一试：单点痛点清晰、免安装免登录、强调零上传与清理前后对比。
- 已知门槛或疑问：未见开源仓库，实际处理是否完全零网络请求需用 DevTools 核验一次。
- 默认建议：`worth-trying`

## 候选 8：MaxCap（Mac 本地 OCR 报错码搜截图工具）
- 官网：https://maxcap.cc/
- 来源：V2EX `#1266578`
- 定价与协议：`freemium`（截图/标注/滚动截图/关键词搜索免费；应用条件搜索、Rewind、Bug 报告为 Pro，可试用 14 天）
- 活跃度：V2EX 帖子发布于 `2026-12-22`（HTTP 200 可达）
- 解决什么日常痛点：提 Bug 或排查问题时只记得报错码，靠本地 OCR 秒搜回历史截图并贴进工单。
- 为什么适合试一试：文字识别在 Mac 本地完成、不用注册，核心高频能力免费。
- 已知门槛或疑问：仅支持 Apple Silicon + macOS 14+；Pro 订阅价格需在官网核实。
- 默认建议：`worth-trying`

## 候选 9：Echo（Rust + Rune 开源本地 Markdown 知识管理）
- 官网 / 仓库：https://echo.magicv.art/ ｜ https://github.com/JOYCEQL/Echo
- 来源：V2EX `#1266613`
- 定价与协议：`open-source`（AGPL-3.0）
- 活跃度：13 Stars · 最近推送 `2026-12-22`
- 解决什么日常痛点：想找一个本地 Markdown 驱动、交互接近飞书文档的轻快知识管理软件。
- 为什么适合试一试：Rust + 开源本地优先路线，与本站受众兴趣重合。
- 已知门槛或疑问：项目很新（13 Stars），导入导出稳定性与生态尚在早期。
- 默认建议：`watch`

## 候选 10：Lake Browser（数据与 AI 留在本机的 iPhone 隐私浏览器）
- 链接：https://www.producthunt.com/products/lake-browser
- 来源：Product Hunt（RSS Feed）
- 定价与协议：待官网进一步核实（PH 简介强调 data + AI stays on device）
- 活跃度：本周 Product Hunt 新品（HTTP 200 可达）
- 解决什么日常痛点：在手机端浏览网页并使用 AI 辅助时，不希望浏览记录和对话离开本机。
- 为什么适合试一试：切中「Everyday AI + 端侧隐私」叙事，适合观察移动端本地 AI 浏览器演进。
- 已知门槛或疑问：需核实是否仅限 iOS、实际端侧模型体验及内购/付费方式。
- 默认建议：`watch`

---

## 本周自研动态（可选 1 条放在周刊末尾 Build Log）
- **Tuulik**（`2026-12-22` 活跃更新）：隐私优先的跨平台本地 AI 邮件客户端与 Rust 无头守护进程（风铃三级通知 + MCP）。
- **Ruum**（`2026-12-21` 活跃更新）：Rust + GPUI 跨平台磁盘空间分析与安全清理伴侣。
- **Blog 自身**（`2026-12-22`）：搭通双 PR 周刊工作流与周四 20:00–21:00 定时合并门禁。

> 如果你希望第 1 期末尾带一句真实造物近况，请在 PR 评论告诉我选哪一个以及想提的一句话进展。
