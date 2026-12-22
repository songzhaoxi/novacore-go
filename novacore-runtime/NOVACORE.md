<!-- SPDX-FileCopyrightText: 2026 NovaCore contributors -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# NovaCore Runtime 星核版

基于开源项目 [hedanbaomi/mobile-agent-runtime](https://github.com/hedanbaomi/mobile-agent-runtime)
v1.6.0 的 AGPL-3.0-only 克隆换品牌版本。保留原版权与许可证，本版源码同 AGPL-3.0-only 公开。
原版保留不动，本版独立包名 `com.songfuyin.novacoreruntime`，可与原版共存，创始人确认后才切换。

## 星核版新增（真实实现）

- 附件四选一：聊天点「＋」直接选相机拍照 / 图片（系统相册）/ 视频（系统相册，抽 4 张关键帧发送）/
  文件（文本/代码读入输入框），不再一层层进文件夹找视频。
- 五渠道预置：星核总管 chief-free、Muse muse-free、星核 novacore-free、Hermes 爱马仕 hermes-free、
  OpenClaw 小龙虾 openclaw-free，首次启动自动建好服务商+智能体（输入包含图片+可调用工具、联网搜索开、
  工具/Root 确认不跳过）。诚实边界：这是星核免费后端角色通道，Muse 本体不在 APK 里。
- 星核终端：真实运行本地 Shell 命令看输出，危险命令运行前确认；JavaScript 脚本隔离引擎真运行；
  GitHub 仓库真读取（owner/repo）；终端历史单条删除+一键清空。Python 脚本走「技能」页隔离 CPython。
- 星核浏览器：应用内真实 WebView 浏览器（打开网页、搜索、点链接、下载到系统下载目录），
  历史单条删除+一键清空；云截图通道（thum.io）看远程页面截图。
- 星核工具箱：全球零密钥工具 38 项，逐项实测 HTTP 200 真实返回后才列入，点「运行」真调用看结果。
- 历史记录：长按会话「删除这条历史」单条永久删除；抽屉「清空全部历史」一键清空（均带确认/运行中保护）。
- 高级前端：深海军蓝+金色光环+青色星核原创主题与图标。
- 自动更新：应用内更新源已切换到本仓库 GitHub Releases，每小时自动检查，校验哈希与签名后安装；
  固定签名，覆盖升级不卸载。技能/工具随版本更新。

## 上游已有能力（保留）

技能包 SKILL.md 导入/安装/启用/绑定智能体（许可证审阅）、隔离 CPython 3.14 Python 脚本、
远程 HTTP MCP 工具、知识库（文档导入+向量/全文检索带出处）、世界书/角色卡、工作区文件读写与代码补丁、
联网搜索与网页抓取、请求检查器、无障碍/Shizuku/ADB/Root（默认关，手动启用）。

## 诚实待接入

- 云电脑/云桌面：零密钥真实免费路线未测通（Piston 已 401、Wandbox 500），不绑卡不付费，标待接入；
  本地终端+隔离 Python+应用内浏览器先行。
- 云浏览器远程会话：截图通道已通（thum.io 实测 200）；网页转文本/代理抓取本轮被限流
  （Jina Reader 429、AllOrigins 522、mShots 429），标部分/待接入，不假装接通。
- 云端文生视频、AI 换脸、声音克隆、实时数字人：待接入（免费 GPU 需创始人本人登录/实名一步）。

## 构建

GitHub Actions `novacore-build` 云构建 release APK（arm64-v8a），固定签名证书 SHA-256：
`76:7B:8A:90:E0:44:0A:CA:A2:47:31:EC:6E:E2:E6:D7:AB:3E:2C:A0:C0:D3:F0:B1:33:31:A0:37:E0:03:59:F3`，
构建时用 apksigner 验证成品签名指纹一致才发布。


v1.6.3: attachment icon grid, real advanced toolbox, compact browser, inspector hidden, terminal frontend/crawler/code-analysis.
