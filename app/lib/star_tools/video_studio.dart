// AI 视频 / AI 短剧 / AI 电影一条龙：纯 Dart 原创实现，本地运行，零密钥。
// 输入第一行片名、后面每行一场景（可写「角色：台词」），输出真实制作包：
// 剧本分场、分镜表（时长按台词字数估算）、逐镜画面/视频提示词、配音稿、
// 可直接使用的 SRT 字幕（真实时间轴）、封面提示词、剪辑与发布清单。
// 只生成制作包与字幕，不冒充已生成成片；画面生成走免费后端/云端模型，
// 形象声音只用自有或已授权素材并标注 AI，不冒充真人、不去水印。

class _Scene {
  _Scene(this.text, this.speaker, this.line);
  final String text;
  final String speaker;
  final String line;
  // 中文朗读约每秒 4 字，最短 3 秒一镜。
  int get seconds {
    final n = line.replaceAll(RegExp(r'\s'), '').length;
    final s = (n / 4).ceil();
    return s < 3 ? 3 : s;
  }
}

class _Brief {
  _Brief(this.title, this.scenes);
  final String title;
  final List<_Scene> scenes;
}

_Brief _parse(String input, String fallback) {
  final lines = input.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  if (lines.isEmpty) throw const FormatException('请先输入片名，第一行写片名，后面每行一场景');
  final raw = lines.length > 1 ? lines.sublist(1) : [fallback];
  final scenes = raw.map((e) {
    final m = RegExp(r'^([^：:]{1,12})[：:](.+)$').firstMatch(e);
    if (m != null) return _Scene(e, m.group(1)!.trim(), m.group(2)!.trim());
    return _Scene(e, '旁白', e);
  }).toList();
  return _Brief(lines.first, scenes);
}

String _ts(int sec) {
  final h = (sec ~/ 3600).toString().padLeft(2, '0');
  final m = ((sec % 3600) ~/ 60).toString().padLeft(2, '0');
  final s = (sec % 60).toString().padLeft(2, '0');
  return '$h:$m:$s,000';
}

const _shots = ['全景推近', '中景跟拍', '特写', '过肩镜头', '低角度仰拍', '航拍拉远'];

String _pack(_Brief b, {required String kind, required String format, required String structure}) {
  final total = b.scenes.fold(0, (a, e) => a + e.seconds);
  final shots = StringBuffer();
  final srt = StringBuffer();
  final voice = StringBuffer();
  var t = 0;
  for (var i = 0; i < b.scenes.length; i++) {
    final sc = b.scenes[i];
    final cam = _shots[i % _shots.length];
    shots.writeln(
        '| ${i + 1} | ${sc.seconds}s | $cam | ${sc.text} | 原创画面提示词：${sc.text}，电影级光影，$format 构图，无文字无水印 | ${sc.speaker}：${sc.line} |');
    srt.writeln('${i + 1}\n${_ts(t)} --> ${_ts(t + sc.seconds)}\n${sc.line}\n');
    voice.writeln('${i + 1}. [${sc.speaker}] ${sc.line}');
    t += sc.seconds;
  }
  return '''
# ${b.title} · $kind 一条龙全套制作包

## 1. 定位
- 片名：${b.title}（原创剧情、原创形象，不抄任何现有影视素材，不冒充真人）
- 规格：$format，预计总时长约 $total 秒（${b.scenes.length} 镜，台词字数估算）
- 结构：$structure
- 标注：AI 生成内容须按平台规则标注；声音形象只用自有或已授权素材

## 2. 剧本分场
${b.scenes.asMap().entries.map((e) => '第 ${e.key + 1} 场：${e.value.text}').join('\n')}

## 3. 分镜表（逐镜提示词复制给 AI 视频模型生成）
| 镜号 | 时长 | 运镜 | 画面 | 画面/视频提示词 | 台词 |
| --- | --- | --- | --- | --- | --- |
$shots
## 4. 配音稿（复制给 AI 配音，逐句生成）
$voice
## 5. 字幕 SRT（真实时间轴，保存为 subtitle.srt 直接用）
```srt
${srt.toString().trimRight()}
```

## 6. 封面/海报提示词
- 原创海报：${b.title} 主题主视觉，电影级光影，$format 构图，大标题留白，无水印无真人脸

## 7. 剪辑清单
- [ ] 逐镜生成画面，检查人物一致性与手指/文字错误，坏镜重生成
- [ ] 配音逐句对齐字幕时间轴，背景音乐用授权/免费曲库并标注来源
- [ ] 导入 subtitle.srt，检查断句与错别字
- [ ] 导出 $format 成片，手机真机播放检查画面声音同步

## 8. 一键执行提示词（复制给星核总管）
请按上面制作包制作「${b.title}」$kind：逐镜用免费 AI 视频模型生成原创画面，配音字幕按时间轴合成，标注 AI 生成，真机播放验收后才算完成，不冒充成片已生成。

## 9. 发布清单
- [ ] 标题、简介、封面、AI 生成标注、版权来源说明齐全再发布
'''.trimRight();
}

/// AI 视频一条龙：竖屏短视频制作包。
String videoStudio(String input) => _pack(
      _parse(input, '开场钩子：三秒抓住观众'),
      kind: 'AI 视频',
      format: '竖屏 9:16',
      structure: '钩子开场 → 内容展开 → 结尾引导关注',
    );

/// AI 短剧一条龙：竖屏连续短剧单集制作包。
String shortDramaStudio(String input) => _pack(
      _parse(input, '主角登场：冲突一触即发'),
      kind: 'AI 短剧',
      format: '竖屏 9:16',
      structure: '冲突开场 → 反转 → 集尾悬念钩子（下集预告一句）',
    );

/// AI 电影一条龙：横屏电影短片制作包。
String movieStudio(String input) => _pack(
      _parse(input, '序幕：世界观建立'),
      kind: 'AI 电影',
      format: '横屏 16:9',
      structure: '三幕式：建置 → 对抗 → 结局，逐幕分场拍摄',
    );
