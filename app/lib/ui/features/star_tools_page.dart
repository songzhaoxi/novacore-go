// 星核工具箱：零密钥真实工具，全部本地运行（网页阅读只抓公开页面）。
// 历史记录单删/一键全删，删后不恢复。
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../../star_tools/creation_studio.dart';
import '../../star_tools/star_tools.dart';
import '../../star_tools/video_studio.dart';
import '../shell/page_frame.dart';

const _historyKey = 'star_tools_history_v1';

class _Tool {
  const _Tool(this.id, this.name, this.hint, this.sample);
  final String id;
  final String name;
  final String hint;
  final String sample;
}

const _tools = [
  _Tool('software', 'AI软件一条龙', '第一行软件名，后面每行一个功能', '星核记账\n语音记账\n月度报表\n家庭共享'),
  _Tool('game', 'AI游戏一条龙', '第一行游戏名，后面每行一个玩法', '星辉大陆\n开放世界探索\n5v5竞技\n智能NPC'),
  _Tool('video', 'AI视频一条龙', '第一行片名，后面每行一场景，可写 角色：台词', '星核之光\n清晨的城市苏醒\n主角：新的一天开始了\n星光洒满街道'),
  _Tool('drama', 'AI短剧一条龙', '第一行剧名，后面每行一场景，可写 角色：台词', '逆袭人生\n主角被当众羞辱\n主角：三十年河东\n身份揭晓全场震惊'),
  _Tool('movie', 'AI电影一条龙', '第一行片名，后面每行一场景，可写 角色：台词', '光辉大陆\n序幕：晨光草原\n骑士：出发吧\n星辉之城决战'),
  _Tool('mermaid', '图表生成', '每行一步，或 A->B: 说明', '开始\n处理\n完成'),
  _Tool('think', '推理草稿', '每行一条，?待确认，>分支', '先查问题\n?需要确认吗\n>备用方案\n执行'),
  _Tool('fetch', '网页干净阅读', '粘贴公开网页地址', 'https://example.com'),
  _Tool('markitdown', '转 Markdown', '粘贴 JSON / CSV / HTML / 文本', '名称,数量\n苹果,3\n香蕉,5'),
  _Tool('planact', '计划/执行', '每行一步，危险动作自动标记', '备份数据\n删除旧文件\n发布新版'),
  _Tool('repomap', '仓库地图', '每行一个文件路径', 'app/lib/main.dart\napp/pubspec.yaml\nREADME.md'),
];

class StarToolsPage extends StatefulWidget {
  const StarToolsPage({super.key});
  @override
  State<StarToolsPage> createState() => _StarToolsPageState();
}

class _StarToolsPageState extends State<StarToolsPage> {
  _Tool _tool = _tools.first;
  final _input = TextEditingController();
  String _output = '';
  bool _busy = false;
  List<Map<String, String>> _history = [];

  @override
  void initState() {
    super.initState();
    _loadHistory();
  }

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _loadHistory() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getStringList(_historyKey) ?? [];
    if (!mounted) return;
    setState(() => _history = [for (final e in raw) Map<String, String>.from(jsonDecode(e) as Map)]);
  }

  Future<void> _saveHistory() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_historyKey, [for (final e in _history) jsonEncode(e)]);
  }

  Future<void> _run() async {
    setState(() => _busy = true);
    try {
      final input = _input.text;
      final String result;
      switch (_tool.id) {
        case 'software':
          result = softwareStudio(input);
        case 'game':
          result = gameStudio(input);
        case 'video':
          result = videoStudio(input);
        case 'drama':
          result = shortDramaStudio(input);
        case 'movie':
          result = movieStudio(input);
        case 'mermaid':
          result = mermaidFlowchart(input);
        case 'think':
          result = sequentialPlan(input);
        case 'fetch':
          final uri = Uri.tryParse(input.trim());
          if (uri == null || !(uri.scheme == 'http' || uri.scheme == 'https')) {
            throw const FormatException('请输入 http 或 https 开头的公开网页地址');
          }
          final resp = await http.get(uri).timeout(const Duration(seconds: 20));
          if (resp.statusCode != 200) throw FormatException('网页返回 ${resp.statusCode}，读不到');
          result = htmlToCleanText(utf8.decode(resp.bodyBytes, allowMalformed: true), sourceUrl: uri.toString());
        case 'markitdown':
          result = toMarkdown(input);
        case 'planact':
          result = planActChecklist(input);
        default:
          result = repoMap(input);
      }
      _history = [
        {'tool': _tool.name, 'input': input, 'output': result},
        ..._history,
      ].take(50).toList();
      await _saveHistory();
      if (mounted) setState(() => _output = result);
    } catch (e) {
      if (mounted) setState(() => _output = '出错了：$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AppPage.list(
      title: '星核工具箱',
      subtitle: const Text('零密钥 · 本地运行 · 共 11 个真实工具'),
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final t in _tools)
                ChoiceChip(
                  label: Text(t.name),
                  selected: t.id == _tool.id,
                  onSelected: (_) => setState(() {
                    _tool = t;
                    _output = '';
                  }),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _input,
                minLines: 4,
                maxLines: 10,
                decoration: InputDecoration(hintText: _tool.hint, border: const OutlineInputBorder()),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  TextButton(
                    onPressed: () => setState(() => _input.text = _tool.sample),
                    child: const Text('填示例'),
                  ),
                  const Spacer(),
                  FilledButton(onPressed: _busy ? null : _run, child: Text(_busy ? '运行中…' : '运行')),
                ],
              ),
              if (_output.isNotEmpty) ...[
                const SizedBox(height: 12),
                SelectableText(_output),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    icon: const Icon(Icons.copy, size: 18),
                    label: const Text('复制结果'),
                    onPressed: () => Clipboard.setData(ClipboardData(text: _output)),
                  ),
                ),
              ],
              const SizedBox(height: 24),
              Row(
                children: [
                  Text('历史记录（${_history.length}）', style: Theme.of(context).textTheme.titleMedium),
                  const Spacer(),
                  if (_history.isNotEmpty)
                    TextButton(
                      onPressed: () async {
                        final ok = await showDialog<bool>(
                          context: context,
                          builder: (_) => AlertDialog(
                            title: const Text('清空全部历史？'),
                            content: const Text('清空后不能恢复。'),
                            actions: [
                              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('取消')),
                              TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('清空')),
                            ],
                          ),
                        );
                        if (ok == true) {
                          setState(() => _history = []);
                          await _saveHistory();
                        }
                      },
                      child: const Text('一键全删'),
                    ),
                ],
              ),
              for (var i = 0; i < _history.length; i++)
                ListTile(
                  dense: true,
                  title: Text(_history[i]['tool'] ?? ''),
                  subtitle: Text((_history[i]['input'] ?? '').replaceAll('\n', ' '), maxLines: 1, overflow: TextOverflow.ellipsis),
                  trailing: IconButton(
                    icon: const Icon(Icons.delete_outline),
                    tooltip: '删除这一条',
                    onPressed: () async {
                      setState(() => _history = [..._history]..removeAt(i));
                      await _saveHistory();
                    },
                  ),
                  onTap: () => setState(() {
                    _input.text = _history[i]['input'] ?? '';
                    _output = _history[i]['output'] ?? '';
                  }),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
