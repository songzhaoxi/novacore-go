# NovaCore Go 星核 — Fork 说明

## 来源
- 本工程由 **DSH Go 2.1.2** 源码（作者 ccch1mneyyy / DSH-TUI）复制改名而来，2026-12-19 建立。
- 原项目官网 https://go.chimneys.ai ，源码包 `dsh-go-2.1.2-source.tar.gz`。
- 创始人：Song Fuyin（宋兆西）。本产品名：**NovaCore Go 星核**。

## 许可证义务（AGPL-3.0，必须遵守）
1. 源码以 **GNU AGPL v3** 发布，许可证全文保留在根目录 `LICENSE`，不得删除。
2. 保留原作者版权声明与 `THIRD_PARTY_NOTICES.md` 第三方声明，不得删除。
3. 修改版/衍生版必须以**同一许可证 AGPL-3.0** 开源，并向用户**公开完整对应源码**（含构建脚本）。
4. 必须**标注修改**：本文件即修改记录，历次改动在此登记（见下）。
5. 通过网络提供服务时，须向远程用户提供源码获取方式（AGPL 第 13 条）。

## 品牌素材限制（不在 AGPL 授权内，见 ASSETS.md）
以下素材版权归原作者、保留所有权利，再发布前**必须换成星核自己的**，不得直接用于发布的产品：
- DSH Go 品牌标识：`app/assets/brand/`、生成的 `app/lib/ui/shell/brand_glyph.g.dart`、启动图标 `app/android/app/src/main/res/mipmap-*/` 与 `drawable/ic_launcher_*`、鸿蒙图标资源。
- 桌宠吉祥物：Deepy 小鲸鱼 `app/assets/pets/deepy-whale/`、小粉鱼 `app/assets/pets/pink-fish/`、鲸娘 `app/assets/pets/whale-girl/` 及源文件 `app/tool/pet_src/`、Star 贴纸 `app/assets/star/`。
- 鲸鱼尾巴图形 `app/assets/whale/`（含 DeepSeek 官方图标，商标归 DeepSeek）。
- 官网 `site/home/` 展示素材与 `docs/assets/` 展示图。
- 伙伴小屋 Live2D 素材不在仓库内（单独素材包、专有许可），星核版需自备或不用。

## 已做改名（2026-12-19，本地工程准备阶段）
- `app/pubspec.yaml`：description 改为 "NovaCore Go 星核 — based on DSH Go (AGPL-3.0), see NOVACORE_FORK.md"（pubspec `name: dsh_app` 未改，改名会影响全部 Dart import，需专项处理）。
- `app/android/app/build.gradle.kts`：应用显示名 appLabel 主版 "DSH Go" → "NovaCore Go 星核"，测试版 "DSH Go 测试" → "NovaCore Go 测试"（"DSH Run" 预览轨未改，待决定是否保留该轨）。

## 改名清单（未改，影响面大，需专项逐项处理并构建验证）
- 包名 `io.github.ccch1mneyyy.dsh_app`：出现在约 1007 个文件（namespace、applicationId、Kotlin 包路径、shortcuts.xml、权限/服务声明等）。改包名 = 与原版可并存安装、数据独立；不改 = 覆盖原版且签名不同会装不上。建议改，须脚本批量改 + 全量构建验证。
- 界面文案 "DSH Go"：`app/lib` 与 Android 资源约 356 个文件，含六国语言 `app/lib/l10n/app_*.arb`。须逐语言替换并注意占位符。
- 图标与品牌图形：按上节换星核原创图标（可用 `app/tool/make_brand_mark.py` 流程生成自己的）。
- 桌宠：换星核原创桌宠包（格式可用 `app/tool/make_pet_pack.py`）。
- 更新源/星标提示/论坛/官网链接：指向原作者服务器的入口（update feed、star prompt、forum）须改为星核自己的或关闭，避免冒充原版、避免把用户导向原作者渠道。
- 伙伴小屋 companion pack：发布构建默认带授权素材包（不在仓库），星核版用 `--no-companion` 或自备素材。

## 构建要点（详见 FORK_REPORT.md）
- 工具链：Temurin JDK 17、Flutter 3.47.7、Android SDK/NDK，官方脚本 `tooling/setup-toolchain.sh` 可用户级安装。
- 引擎资产：`runtime/out/` 不在源码包内，须先跑 `runtime/build-runtime.sh` 生成 rootfs（Ubuntu+Node+Harness+proot）后才能打完整 APK。
- 签名：无 `app/android/key.properties` 时 release 回退 debug 签名；正式发布须自备 keystore（密码由创始人保管，不入仓库）。
- 构建命令：`tooling/build-apk.sh`（默认 release arm64）。
