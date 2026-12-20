import 'package:dsh_app/star_tools/creation_studio.dart';
import 'package:dsh_app/star_tools/star_tools.dart';
import 'package:dsh_app/star_tools/video_studio.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('mermaid flowchart from steps and arrows', () {
    final out = mermaidFlowchart('开始\n处理\n开始->完成: 成功');
    expect(out, startsWith('flowchart TD'));
    expect(out, contains('|成功|'));
  });

  test('sequential plan with branch and question', () {
    final out = sequentialPlan('查问题\n?确认吗\n>备用\n执行');
    expect(out, contains('1. 查问题'));
    expect(out, contains('待确认：确认吗'));
    expect(out, contains('共 2 步'));
  });

  test('html to clean text keeps title and source', () {
    final out = htmlToCleanText(
      '<html><head><title>标题</title><style>x{}</style></head><body><script>bad()</script><p>正文&amp;内容</p></body></html>',
      sourceUrl: 'https://example.com',
    );
    expect(out, contains('# 标题'));
    expect(out, contains('正文&内容'));
    expect(out, isNot(contains('bad()')));
    expect(out, contains('来源：https://example.com'));
  });

  test('csv and json list to markdown table', () {
    expect(toMarkdown('名称,数量\n苹果,3'), contains('| 苹果 | 3 |'));
    expect(toMarkdown('[{"a":1,"b":2}]'), contains('| a | b |'));
  });

  test('plan/act marks danger', () {
    expect(planActChecklist('备份\n删除旧文件'), contains('危险动作'));
  });

  test('repo map groups by directory', () {
    final out = repoMap('app/lib/main.dart\nREADME.md');
    expect(out, contains('app/lib/'));
    expect(out, contains('2 个文件'));
  });

  test('software studio full pack', () {
    final out = softwareStudio('星核记账\n语音记账');
    expect(out, contains('软件制作一条龙全套包'));
    expect(out, contains('语音记账'));
    expect(out, contains('一键执行提示词'));
  });

  test('game studio full pack', () {
    final out = gameStudio('星辉大陆\n开放世界探索');
    expect(out, contains('游戏制作一条龙全套包'));
    expect(out, contains('开放世界探索'));
    expect(out, contains('智能 NPC'));
  });

  test('video studio pack with real srt timeline', () {
    final out = videoStudio('星核之光\n清晨的城市苏醒\n主角：新的一天开始了');
    expect(out, contains('AI 视频 一条龙全套制作包'));
    expect(out, contains('竖屏 9:16'));
    expect(out, contains('00:00:00,000 -->'));
    expect(out, contains('[主角] 新的一天开始了'));
  });

  test('short drama and movie studio packs', () {
    expect(shortDramaStudio('逆袭人生\n主角：三十年河东'), contains('集尾悬念'));
    final m = movieStudio('光辉大陆\n序幕：晨光草原');
    expect(m, contains('横屏 16:9'));
    expect(m, contains('三幕式'));
  });
}
