// 星核零密钥工具核心：纯 Dart 原创实现，功能板块学习自开源项目
// （Mermaid MIT / MCP Reference MIT / MarkItDown MIT / Cline Apache-2.0 /
// Aider Apache-2.0），不复制其代码。全部本地运行，不需要任何密钥。
import 'dart:convert';

/// 1. Mermaid 图表生成：每行「A->B: 说明」或单独步骤，生成 flowchart 代码。
String mermaidFlowchart(String input) {
  final lines = input.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  if (lines.isEmpty) throw const FormatException('请先输入步骤，每行一步');
  final ids = <String, String>{};
  String id(String name) => ids.putIfAbsent(name, () => 'n${ids.length + 1}');
  final out = StringBuffer('flowchart TD\n');
  String? prev;
  for (final line in lines) {
    final arrow = line.indexOf('->');
    if (arrow > 0) {
      final from = line.substring(0, arrow).trim();
      var rest = line.substring(arrow + 2).trim();
      var label = '';
      final colon = rest.indexOf(RegExp('[:：]'));
      if (colon > 0) {
        label = rest.substring(colon + 1).trim();
        rest = rest.substring(0, colon).trim();
      }
      out.writeln('  ${id(from)}["${_esc(from)}"] -->${label.isEmpty ? '' : '|${_esc(label)}|'} ${id(rest)}["${_esc(rest)}"]');
      prev = rest;
    } else {
      if (prev != null) out.writeln('  ${id(prev)} --> ${id(line)}["${_esc(line)}"]');
      prev = line;
    }
  }
  return out.toString().trimRight();
}

String _esc(String s) => s.replaceAll('"', "'").replaceAll('|', '/');

/// 2. Sequential Thinking 推理草稿：步骤可修订/分支，导出 Markdown 计划。
String sequentialPlan(String input) {
  final lines = input.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  if (lines.isEmpty) throw const FormatException('请先输入想法，每行一条');
  final out = StringBuffer('# 推理草稿\n');
  var step = 0;
  for (final line in lines) {
    if (line.startsWith('?') || line.startsWith('？')) {
      out.writeln('   - 待确认：${line.substring(1).trim()}');
    } else if (line.startsWith('>')) {
      out.writeln('   - 分支：${line.substring(1).trim()}');
    } else {
      step++;
      out.writeln('$step. $line');
    }
  }
  out.writeln('\n共 $step 步。');
  return out.toString().trimRight();
}

/// 3. Fetch 干净阅读：HTML 转干净文本，保留标题与来源。
String htmlToCleanText(String html, {required String sourceUrl}) {
  var s = html;
  final title = RegExp(r'<title[^>]*>(.*?)</title>', dotAll: true, caseSensitive: false).firstMatch(s)?.group(1)?.trim() ?? '';
  s = s.replaceAll(RegExp(r'<(script|style|nav|footer|header|aside)[\s\S]*?</\1>', caseSensitive: false), ' ');
  s = s.replaceAll(RegExp(r'<h([1-6])[^>]*>', caseSensitive: false), '\n\n## ');
  s = s.replaceAll(RegExp(r'</(p|div|li|tr|h[1-6])>', caseSensitive: false), '\n');
  s = s.replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n');
  s = s.replaceAll(RegExp(r'<[^>]+>'), '');
  s = _unescape(s);
  final lines = s.split('\n').map((e) => e.replaceAll(RegExp(r'\s+'), ' ').trim()).where((e) => e.isNotEmpty).toList();
  final body = lines.join('\n\n');
  return '${title.isEmpty ? '' : '# ${_unescape(title)}\n\n'}$body\n\n来源：$sourceUrl';
}

String _unescape(String s) => s
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");

/// 4. MarkItDown 式多格式转 Markdown：自动识别 JSON / CSV / HTML / 纯文本。
String toMarkdown(String input) {
  final t = input.trim();
  if (t.isEmpty) throw const FormatException('请先粘贴内容');
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      final decoded = jsonDecode(t);
      if (decoded is List && decoded.isNotEmpty && decoded.every((e) => e is Map)) {
        final cols = <String>[];
        for (final e in decoded) {
          for (final k in (e as Map).keys) {
            if (!cols.contains('$k')) cols.add('$k');
          }
        }
        final out = StringBuffer('| ${cols.join(' | ')} |\n| ${cols.map((_) => '---').join(' | ')} |\n');
        for (final e in decoded) {
          out.writeln('| ${cols.map((c) => '${(e as Map)[c] ?? ''}'.replaceAll('|', '/')).join(' | ')} |');
        }
        return out.toString().trimRight();
      }
      return '```json\n${const JsonEncoder.withIndent('  ').convert(decoded)}\n```';
    } on FormatException {
      // 不是合法 JSON，按纯文本处理。
    }
  }
  if (t.contains('<') && t.contains('>')) return htmlToCleanText(t, sourceUrl: '粘贴内容');
  final rows = t.split('\n').where((e) => e.trim().isNotEmpty).toList();
  if (rows.length > 1 && rows.every((r) => r.contains(','))) {
    final cells = rows.map((r) => r.split(',').map((c) => c.trim().replaceAll('|', '/')).toList()).toList();
    final width = cells.map((c) => c.length).reduce((a, b) => a > b ? a : b);
    final out = StringBuffer();
    for (var i = 0; i < cells.length; i++) {
      final row = [...cells[i], ...List.filled(width - cells[i].length, '')];
      out.writeln('| ${row.join(' | ')} |');
      if (i == 0) out.writeln('| ${List.filled(width, '---').join(' | ')} |');
    }
    return out.toString().trimRight();
  }
  return rows.map((r) => r.trim()).join('\n\n');
}

/// 5. Plan/Act 双模式：先出计划清单，危险动作标红待确认。
String planActChecklist(String input) {
  final lines = input.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  if (lines.isEmpty) throw const FormatException('请先输入任务，每行一步');
  const danger = ['删除', '付款', '支付', '发送', '发布', '卸载', '格式化', '转账'];
  final out = StringBuffer('# 计划（批准后再执行）\n');
  for (var i = 0; i < lines.length; i++) {
    final risky = danger.any(lines[i].contains);
    out.writeln('- [ ] ${i + 1}. ${lines[i]}${risky ? '  ⚠️ 危险动作，执行前必须确认' : ''}');
  }
  return out.toString().trimRight();
}

/// 6. 仓库地图：文件路径列表生成目录树 Markdown。
String repoMap(String input) {
  final paths = input.split('\n').map((e) => e.trim().replaceAll('\\', '/')).where((e) => e.isNotEmpty).toList()..sort();
  if (paths.isEmpty) throw const FormatException('请先粘贴文件路径，每行一个');
  final out = StringBuffer('# 仓库地图（${paths.length} 个文件）\n```\n');
  String? lastDir;
  for (final p in paths) {
    final slash = p.lastIndexOf('/');
    final dir = slash < 0 ? '.' : p.substring(0, slash);
    if (dir != lastDir) {
      out.writeln('$dir/');
      lastDir = dir;
    }
    out.writeln('  ${slash < 0 ? p : p.substring(slash + 1)}');
  }
  out.write('```');
  return out.toString();
}
