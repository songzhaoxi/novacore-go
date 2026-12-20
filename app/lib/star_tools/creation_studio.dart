// 万能 AI 全套制作一条龙：软件 / 游戏制作包生成，纯 Dart 原创实现，本地运行。
// 输入一句话想法，输出可直接复制给星核总管执行的全套制作包：
// 需求、功能、架构、目录、数据、接口、界面/关卡、素材提示词、测试、发布。
// 只生成制作包与提示词，不冒充已生成成品软件/游戏。

class _Brief {
  _Brief(this.title, this.idea, this.features);
  final String title;
  final String idea;
  final List<String> features;
}

_Brief _parse(String input, String fallback) {
  final lines = input.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  if (lines.isEmpty) throw const FormatException('请先输入想法，第一行写名称，后面每行一个功能');
  return _Brief(lines.first, lines.first, lines.length > 1 ? lines.sublist(1) : [fallback]);
}

String _features(List<String> f) => f.map((e) => '- $e').join('\n');

/// 软件一条龙：想法 → 全套软件制作包。
String softwareStudio(String input) {
  final b = _parse(input, '核心功能（请补充）');
  return '''
# ${b.title} · 软件制作一条龙全套包

## 1. 需求
- 产品：${b.title}
- 一句话：${b.idea}
- 用户：普通手机用户，适配三星 Galaxy S10 5G / Android 12，流畅优先
- 原则：真实功能、真实数字、免费优先、历史记录单删/一键全删、自动更新

## 2. 功能清单
${_features(b.features)}
- 账号登录（密码/短信/Google/GitHub，身份不串号）
- 历史记录：单条删除、一键全删、删后刷新不恢复
- 设置、帮助、意见反馈、版本检查自动更新

## 3. 技术方案
- 前端：Flutter（安卓优先），后端：Supabase + Cloudflare Worker
- AI：星核免费后端 https://szxfuyin.com/novacore-free/v1，免费模型最新优先自动切换
- 构建：GitHub Actions 免费云打包，固定签名覆盖安装

## 4. 目录结构
```
app/lib/main.dart
app/lib/ui/        页面
app/lib/state/     状态
app/lib/data/      数据与接口
app/test/          测试
```

## 5. 数据与接口
- 表：users / items / history（id, user_id, title, body, created_at）
- 接口：GET /items、POST /items、DELETE /items/:id、DELETE /history

## 6. 界面清单
- 首页、功能页、详情页、历史页、我的、设置（底部导航不遮挡）

## 7. 素材提示词（复制给 AI 生成）
- 图标：原创扁平图标，${b.title} 主题，金色星核风，无文字无水印
- 启动图：动态星空轨道环，中心标志呼吸光晕

## 8. 一键执行提示词（复制给星核总管）
请按上面全套包制作「${b.title}」：真实功能逐个运行验证，历史单删/一键全删，免费模型接入，云打包 APK，真机验收后才算完成，不虚构数量。

## 9. 测试清单
- [ ] 冷启动、登录、核心功能、断网提示、历史单删/全删、覆盖更新保留数据

## 10. 发布清单
- [ ] 固定签名打包、版本号递增、下载直链、真机验收记录
'''.trimRight();
}

/// 游戏一条龙：想法 → 全套游戏制作包（原创，不抄任何现有游戏素材角色）。
String gameStudio(String input) {
  final b = _parse(input, '核心玩法（请补充）');
  return '''
# ${b.title} · 游戏制作一条龙全套包

## 1. 游戏定位
- 名称：${b.title}（原创品牌、原创角色地图，不抄王者/原神等任何素材）
- 一句话：${b.idea}
- 平台：手机大型游戏，适配三星 Galaxy S10 5G 流畅运行，分档画质

## 2. 玩法与功能
${_features(b.features)}
- 核心循环：进入 → 战斗/探索 → 奖励成长 → 新关卡
- 智能 NPC（标注 AI）、AI 生成地图剧情须审核入版
- 账号与信仰/福音互通但数据隔离，历史单删/一键全删

## 3. 关卡设计（首版 6 关）
1. 晨光草原（教学） 2. 活水河谷 3. 橄榄山地
4. 旷野驿道 5. 雾潮边境 6. 星辉之城（首领关）

## 4. 数值框架
- 生命/攻击/防御/速度四维，等级成长曲线，掉落概率表，首领阶段技能

## 5. 技术方案
- 引擎：Godot（MIT 开源）优先，星核原创代码
- AI：星核免费后端驱动 NPC 对话与剧情，离线兜底台词
- 构建：GitHub Actions 免费云打包 APK，固定签名

## 6. 素材提示词（复制给 AI 生成，全部原创）
- 主角：原创少年骑士，金白铠甲，星核徽记，无任何现有游戏元素
- 场景：光辉大陆草原河谷，电影级光影，手机游戏概念图
- 音乐：史诗管弦 + 合唱，循环无缝

## 7. 一键执行提示词（复制给星核总管）
请按上面全套包制作「${b.title}」：原创代码素材，真实可玩逐关验证，智能 NPC 标注 AI，云打包 APK，真机流畅验收后才算完成。

## 8. 测试清单
- [ ] 启动、移动、战斗、技能、存档读档、帧率、发热、断网
'''.trimRight();
}
