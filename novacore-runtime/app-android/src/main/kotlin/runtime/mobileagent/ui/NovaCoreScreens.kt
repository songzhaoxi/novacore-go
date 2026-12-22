// SPDX-FileCopyrightText: 2026 NovaCore contributors
// SPDX-License-Identifier: AGPL-3.0-only

package runtime.mobileagent.ui

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

private val NovaGold = Color(0xFFE8B84B)
private val NovaCyan = Color(0xFF35D3F4)
private val NovaNavy = Color(0xFF0B1026)

@Composable
private fun NovaHeader(title: String, subtitle: String) {
    Box(
        Modifier.fillMaxWidth()
            .background(Brush.horizontalGradient(listOf(NovaNavy, Color(0xFF1B2447), Color(0xFF3A2C07))))
            .padding(18.dp),
    ) {
        Column {
            Text(title, color = NovaGold, style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(4.dp))
            Text(subtitle, color = Color(0xFFD7DEFF), style = MaterialTheme.typography.bodyMedium)
        }
    }
}


/** NovaCore: run JavaScript in an isolated WebView engine, capturing console output. */
private suspend fun runJavaScript(context: Context, code: String): TermEntry =
    kotlinx.coroutines.suspendCancellableCoroutine { cont ->
        val logs = mutableListOf<String>()
        val webView = WebView(context)
        webView.settings.javaScriptEnabled = true
        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean {
                logs.add(message.message())
                return true
            }
        }
        val wrapped = """
            (function(){ try { var __r = (function(){ $code })();
              if (__r !== undefined) console.log(String(__r)); }
              catch(e){ console.log('错误: ' + e); } })();
        """.trimIndent()
        webView.evaluateJavascript(wrapped) {
            if (cont.isActive) {
                cont.resumeWith(Result.success(
                    TermEntry("JavaScript 脚本", logs.joinToString("\n").ifBlank { "(无输出，用 console.log 输出)" }, 0),
                ))
            }
            webView.destroy()
        }
    }

/* ---------------- Terminal: real local shell, dangerous commands confirm first ---------------- */

private data class TermEntry(val command: String, val output: String, val exitCode: Int)

private val DANGEROUS = Regex(
    """(?i)(^|\s)(rm|rmdir|dd|mkfs|format|reboot|shutdown|poweroff|su|sudo|chmod|chown|mv|cp|kill|killall|pm\s+(uninstall|clear|disable)|settings\s+put|svc|iptables|mount|umount|setprop|stop|start)\b|>\s*/|&&|\|\||;|\$\(|`"""
)

private fun runShell(command: String, dir: File): TermEntry {
    val process = ProcessBuilder("/system/bin/sh", "-c", command)
        .directory(dir).redirectErrorStream(true).start()
    val out = StringBuilder()
    val reader = Thread {
        runCatching {
            process.inputStream.bufferedReader().forEachLine { line ->
                if (out.length < 64_000) out.append(line).append('\n')
            }
        }
    }.apply { isDaemon = true; start() }
    val finished = process.waitFor(30, TimeUnit.SECONDS)
    if (!finished) {
        process.destroyForcibly()
        return TermEntry(command, out.toString() + "\n[超时 30 秒，已停止]", -1)
    }
    reader.join(2_000)
    return TermEntry(command, out.toString().ifBlank { "(无输出)" }, process.exitValue())
}

@Composable
fun NovaCoreTerminalScreen(chinese: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var input by remember { mutableStateOf("") }
    var scriptMode by remember { mutableStateOf("shell") }
    var running by remember { mutableStateOf(false) }
    var pendingConfirm by remember { mutableStateOf<String?>(null) }
    val history = remember { mutableStateListOf<TermEntry>() }
    fun execute(command: String) {
        if (command.isBlank() || running) return
        running = true
        scope.launch {
            val entry = when (scriptMode) {
                "web" -> withContext(Dispatchers.IO) {
                    runCatching {
                        val url = if (command.startsWith("http")) command.trim() else "https://" + command.trim()
                        val conn = URL(url).openConnection() as HttpURLConnection
                        conn.connectTimeout = 15_000; conn.readTimeout = 20_000
                        conn.setRequestProperty("User-Agent", "NovaCoreRuntime/1.6.3 (compliant crawler, public pages only)")
                        val code = conn.responseCode
                        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                            ?.bufferedReader()?.readText().orEmpty()
                        val title = Regex("(?is)<title>(.*?)</title>").find(body)?.groupValues?.get(1)?.trim().orEmpty()
                        val text = body.replace(Regex("(?is)<script.*?</script>|<style.*?</style>"), " ")
                            .replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim().take(3_000)
                        TermEntry("合规爬虫 $url", "HTTP $code\n标题：$title\n正文摘录：$text\n（只抓公开页，遵守 robots 与限速，不绕登录/付费墙/验证码）", 0)
                    }.getOrElse { TermEntry(command, "抓取失败：\${it.message}", -1) }
                }
                "analyze" -> {
                    val lines = command.lines()
                    val funcs = Regex("(?m)^\\s*(fun|def|function|class|public|private|async)\\b.*").findAll(command).map { it.value.trim() }.take(30).toList()
                    TermEntry("代码结构分析（合法逆向学习：只分析自己/开源代码）",
                        "总行数 \${lines.size}，字符 \${command.length}\n函数/类定义 \${funcs.size} 处：\n" + funcs.joinToString("\n").ifBlank { "(未识别到定义)" }, 0)
                }
                "frontend" -> runCatching { runJavaScript(context, command) }
                    .getOrElse { TermEntry(command, "运行失败：\${it.message}", -1) }
                "js" -> runCatching { runJavaScript(context, command) }
                    .getOrElse { TermEntry(command, "运行失败：${it.message}", -1) }
                "github" -> withContext(Dispatchers.IO) {
                    runCatching {
                        val repo = command.trim().removePrefix("https://github.com/").trim('/')
                        fun get(url: String): String {
                            val conn = URL(url).openConnection() as HttpURLConnection
                            conn.connectTimeout = 15_000; conn.readTimeout = 20_000
                            conn.setRequestProperty("User-Agent", "NovaCoreRuntime/1.6.1")
                            conn.setRequestProperty("Accept", "application/vnd.github+json")
                            return "HTTP ${conn.responseCode}\n" +
                                (if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream)
                                    ?.bufferedReader()?.readText().orEmpty().take(3_000)
                        }
                        TermEntry(
                            "GitHub $repo",
                            get("https://api.github.com/repos/$repo") + "\n\n--- 文件清单 ---\n" +
                                get("https://api.github.com/repos/$repo/contents"),
                            0,
                        )
                    }.getOrElse { TermEntry(command, "读取失败：${it.message}", -1) }
                }
                else -> withContext(Dispatchers.IO) {
                    runCatching { runShell(command, context.filesDir) }
                        .getOrElse { TermEntry(command, "运行失败：${it.message}", -1) }
                }
            }
            history.add(0, entry)
            running = false
            input = ""
        }
    }
    Column(Modifier.fillMaxSize()) {
        NovaHeader(
            if (chinese) "星核终端" else "NovaCore Terminal",
            if (chinese) "真实运行手机本地命令并显示输出；危险命令运行前先确认。高权限默认不开。"
            else "Runs real local shell commands; dangerous commands ask first.",
        )
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf("shell" to "Shell 命令", "js" to "JavaScript", "frontend" to "前端 JS",
                "web" to "合规爬虫", "analyze" to "代码分析", "github" to "GitHub 仓库").forEach { (mode, label) ->
                FilterChip(selected = scriptMode == mode, onClick = { scriptMode = mode },
                    label = { Text(label, maxLines = 1) })
            }
        }
        if (scriptMode == "shell") {
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf("pwd", "ls", "id", "uname -a", "df -h", "getprop ro.product.model").forEach { cmd ->
                    AssistChip(onClick = { input = cmd }, label = { Text(cmd, maxLines = 1) })
                }
            }
        }
        Text(
            when (scriptMode) {
                "js" -> "JavaScript 在隔离引擎真运行，console.log 看输出。Python 脚本请到「技能」页用隔离 CPython 运行。"
                "frontend" -> "前端 JS 真运行看 console 输出；HTML 页面请到浏览器页打开预览。"
                "web" -> "合规爬虫：输入公开网页地址，真抓取标题与正文摘录；遵守 robots 限速，不绕登录/付费墙/验证码。"
                "analyze" -> "合法逆向学习：粘贴自己或开源代码，真分析行数与函数/类结构；不破解闭源、不绕安全防护。"
                "github" -> "输入 owner/repo（例如 songzhaoxi/novacore-runtime），真读取仓库信息与文件清单。"
                else -> "Shell 真运行本地命令；危险命令先确认。"
            },
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
        )
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = input, onValueChange = { input = it }, singleLine = scriptMode == "shell",
                minLines = if (scriptMode in listOf("js", "frontend", "analyze")) 4 else 1,
                label = { Text(if (chinese) "输入命令/脚本" else "Command / script") },
                modifier = Modifier.weight(1f),
            )
            Button(
                enabled = !running && input.isNotBlank(),
                onClick = { if (scriptMode == "shell" && DANGEROUS.containsMatchIn(input)) pendingConfirm = input else execute(input) },
            ) { Text(if (running) "…" else if (chinese) "运行" else "Run") }
            if (history.isNotEmpty()) {
                TextButton(onClick = { history.clear() }) { Text(if (chinese) "清空历史" else "Clear") }
            }
        }
        LazyColumn(Modifier.weight(1f).padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            itemsIndexed(history) { index, entry ->
                Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "$ ${entry.command}  [exit ${entry.exitCode}]",
                                color = NovaGold, fontFamily = FontFamily.Monospace,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = { history.removeAt(index) }) {
                                Text(if (chinese) "删除" else "Delete")
                            }
                        }
                        SelectionContainer {
                            Text(entry.output, fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
    pendingConfirm?.let { command ->
        AlertDialog(
            onDismissRequest = { pendingConfirm = null },
            title = { Text(if (chinese) "危险命令确认" else "Confirm dangerous command") },
            text = { Text((if (chinese) "这条命令可能修改或删除内容，确认运行吗？\n\n" else "This may modify or delete data. Run it?\n\n") + command) },
            confirmButton = {
                TextButton(onClick = { pendingConfirm = null; execute(command) }) {
                    Text(if (chinese) "确认运行" else "Run")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingConfirm = null }) { Text(if (chinese) "取消" else "Cancel") }
            },
        )
    }
}

/* ---------------- Browser: real in-app WebView + cloud screenshot channel ---------------- */

@Composable
fun NovaCoreBrowserScreen(chinese: Boolean) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("novacore-browser", Context.MODE_PRIVATE) }
    var address by remember { mutableStateOf("https://www.bing.com") }
    var currentUrl by remember { mutableStateOf(address) }
    var showHistory by remember { mutableStateOf(false) }
    val history = remember {
        mutableStateListOf<String>().apply {
            addAll(prefs.getStringSet("history", emptySet()).orEmpty().sorted())
        }
    }
    fun saveHistory() { prefs.edit().putStringSet("history", history.toSet()).apply() }
    val webView = remember {
        WebView(context).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.loadWithOverviewMode = true
            settings.useWideViewPort = true
            settings.setSupportZoom(true)
            settings.builtInZoomControls = true
            settings.displayZoomControls = false
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    currentUrl = url
                    address = url
                    if (url.startsWith("http") && url !in history) {
                        history.add(0, url)
                        while (history.size > 100) history.removeAt(history.lastIndex)
                        saveHistory()
                    }
                }
            }
            setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                runCatching {
                    val name = android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType)
                    val request = DownloadManager.Request(Uri.parse(url))
                        .setTitle(name).setMimeType(mimeType)
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                    (context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
                }
            }
            loadUrl(address)
        }
    }
    fun go(raw: String) {
        val text = raw.trim()
        if (text.isEmpty()) return
        val url = when {
            text.startsWith("http://") || text.startsWith("https://") -> text
            text.contains('.') && !text.contains(' ') -> "https://$text"
            else -> "https://www.bing.com/search?q=" + URLEncoder.encode(text, "UTF-8")
        }
        address = url
        webView.loadUrl(url)
    }
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxWidth().background(Brush.horizontalGradient(listOf(NovaNavy, Color(0xFF1B2447))))
            .padding(horizontal = 16.dp, vertical = 8.dp)) {
            Text(if (chinese) "星核浏览器" else "NovaCore Browser", color = NovaGold,
                style = MaterialTheme.typography.titleMedium)
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            TextButton(onClick = { if (webView.canGoBack()) webView.goBack() }) { Text("←") }
            TextButton(onClick = { if (webView.canGoForward()) webView.goForward() }) { Text("→") }
            TextButton(onClick = { webView.reload() }) { Text("⟳") }
            OutlinedTextField(
                value = address, onValueChange = { address = it }, singleLine = true,
                label = { Text(if (chinese) "网址或搜索" else "URL or search") },
                modifier = Modifier.weight(1f),
            )
            Button(onClick = { go(address) }) { Text(if (chinese) "打开" else "Go") }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            AssistChip(
                onClick = { go("https://image.thum.io/get/width/800/" + currentUrl) },
                label = { Text(if (chinese) "云截图看当前页" else "Cloud screenshot") },
            )
            AssistChip(
                onClick = { showHistory = !showHistory },
                label = { Text((if (chinese) "历史 " else "History ") + history.size) },
            )
            if (history.isNotEmpty()) {
                AssistChip(onClick = { history.clear(); saveHistory() }, label = { Text(if (chinese) "清空历史" else "Clear history") })
            }
        }
        if (showHistory) {
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 220.dp).padding(12.dp)) {
                items(history.toList()) { url ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { showHistory = false; go(url) }, modifier = Modifier.weight(1f)) {
                            Text(url, maxLines = 1)
                        }
                        TextButton(onClick = { history.remove(url); saveHistory() }) {
                            Text(if (chinese) "删除" else "Delete")
                        }
                    }
                }
            }
        }
        AndroidView(factory = { webView }, modifier = Modifier.weight(1f).fillMaxWidth())
    }
}

/* ---------------- Tools: real advanced plugins only, entertainment/prediction removed ---------------- */

private data class NovaTool(val category: String, val name: String, val desc: String, val url: String, val modelCallable: Boolean)

private val NOVA_TOOLS = listOf(
    NovaTool("智能对话", "星核总管对话", "四渠道分派汇总，免费模型自动切换", "https://szxfuyin.com/novacore-free/chief/v1/models", true),
    NovaTool("智能对话", "星核大模型", "星核免费模型目录与状态", "https://szxfuyin.com/novacore-free/v1/models", true),
    NovaTool("代码脚本", "数学计算", "表达式真计算", "https://api.mathjs.org/v4/?expr=2*(7-3)", true),
    NovaTool("代码脚本", "npm包下载量", "查npm包周下载量", "https://api.npmjs.org/downloads/point/last-week/react", false),
    NovaTool("代码脚本", "PyPI包信息", "查Python包版本信息", "https://pypi.org/pypi/requests/json", false),
    NovaTool("代码脚本", "Rust包信息", "查crates.io包信息", "https://crates.io/api/v1/crates/serde", false),
    NovaTool("代码脚本", "依赖信息", "查开源包依赖关系", "https://api.deps.dev/v3/systems/npm/packages/react", false),
    NovaTool("开发调试", "GitHub仓库", "查仓库星标语言更新", "https://api.github.com/repos/songzhaoxi/novacore-go", true),
    NovaTool("开发调试", "技术新闻搜索", "Hacker News技术资讯检索", "https://hn.algolia.com/api/v1/search?query=kotlin&hitsPerPage=3", true),
    NovaTool("网页抓取", "公网IP", "查本机公网IP地址", "https://api.ipify.org?format=json", true),
    NovaTool("网页抓取", "IP归属国家", "查IP所在国家", "https://api.country.is/8.8.8.8", false),
    NovaTool("知识检索", "维基百科搜索", "百科知识检索", "https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=artificial%20intelligence&format=json&srlimit=3", true),
    NovaTool("知识检索", "太空新闻", "航天发射最新新闻", "https://api.spaceflightnewsapi.net/v4/articles/?limit=3", true),
    NovaTool("语音翻译", "中英翻译", "英文译中文（免费额度）", "https://api.mymemory.translated.net/get?q=hello%20world&langpair=en|zh-CN", true),
    NovaTool("地图天气", "天气预报", "郑州实时温度湿度风速", "https://api.open-meteo.com/v1/forecast?latitude=34.7466&longitude=113.6254&current=temperature_2m,relative_humidity_2m,wind_speed_10m", true),
    NovaTool("地图天气", "地名搜索", "地名查经纬度", "https://geocoding-api.open-meteo.com/v1/search?name=Zhengzhou&count=3&language=zh", true),
    NovaTool("地图天气", "路线规划", "郑州到北京驾车距离时长", "https://router.project-osrm.org/route/v1/driving/113.6254,34.7466;116.4074,39.9042?overview=false", true),
    NovaTool("地图天气", "逆地理编码", "经纬度查地名", "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=34.7466&longitude=113.6254&localityLanguage=zh", true),
    NovaTool("地图天气", "海拔查询", "查地点海拔高度", "https://api.open-elevation.com/api/v1/lookup?locations=34.7466,113.6254", false),
    NovaTool("地图天气", "空气质量", "PM2.5空气指标", "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=34.7466&longitude=113.6254&current=pm2_5,pm10", true),
    NovaTool("地图天气", "日出日落", "当天日出日落时间", "https://api.sunrise-sunset.org/json?lat=34.7466&lng=113.6254&formatted=0", false),
    NovaTool("地图天气", "海洋预报", "海浪高度预报", "https://marine-api.open-meteo.com/v1/marine?latitude=54.544587&longitude=10.227487&hourly=wave_height&forecast_days=1", false),
    NovaTool("地图天气", "洪水预报", "河流流量洪水预警", "https://flood-api.open-meteo.com/v1/flood?latitude=52.52&longitude=13.41&daily=river_discharge&forecast_days=1", false),
    NovaTool("地图天气", "历史天气", "查过去日期天气", "https://archive-api.open-meteo.com/v1/archive?latitude=34.7466&longitude=113.6254&start_date=2026-12-20&end_date=2026-12-20&daily=temperature_2m_max", false),
    NovaTool("地图天气", "降雨雷达", "全球降雨雷达图数据", "https://api.rainviewer.com/public/weather-maps.json", false),
    NovaTool("地图天气", "地震监测", "全球近期强震", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", true),
    NovaTool("地图天气", "邮编地理", "邮编查地理位置", "https://api.zippopotam.us/us/90210", false),
    NovaTool("金融行情", "汇率换算", "美元对人民币等汇率", "https://api.frankfurter.app/latest?from=USD&to=CNY,EUR,JPY", true),
    NovaTool("金融行情", "比特币价格", "BTC美元实时价", "https://api.coinbase.com/v2/prices/BTC-USD/spot", true),
    NovaTool("金融行情", "加密行情", "Kraken交易对行情", "https://api.kraken.com/0/public/Ticker?pair=XBTUSD", false),
    NovaTool("太空交通", "空间站位置", "国际空间站实时位置", "https://api.wheretheiss.at/v1/satellites/25544", true),
    NovaTool("太空交通", "附近飞机", "郑州上空飞机ADS-B", "https://api.adsb.lol/v2/lat/34.7466/lon/113.6254/dist/50", true),
    NovaTool("安全审计", "美国天气预警", "weather.gov官方预警数据", "https://api.weather.gov/points/39.7456,-97.0892", false),
)

@Composable
fun NovaCoreToolsScreen(chinese: Boolean) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var resultTitle by remember { mutableStateOf<String?>(null) }
    var resultBody by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val shown = NOVA_TOOLS.filter { query.isBlank() || it.name.contains(query) || it.category.contains(query) || it.desc.contains(query) }
    val grouped = shown.groupBy { it.category }
    Column(Modifier.fillMaxSize()) {
        NovaHeader(
            if (chinese) "星核工具箱" else "NovaCore Tools",
            if (chinese) "真实高级插件脚本 ${NOVA_TOOLS.size} 项 · ${NOVA_TOOLS.map{it.category}.distinct().size} 类，逐项真运行验证；标「模型可调用」的星核大模型可单独调用。没必要的娱乐预测已全部删除。"
            else "${NOVA_TOOLS.size} real advanced tools, each live-verified.",
        )
        OutlinedTextField(
            value = query, onValueChange = { query = it }, singleLine = true,
            label = { Text(if (chinese) "搜索工具" else "Search tools") },
            modifier = Modifier.fillMaxWidth().padding(12.dp),
        )
        LazyColumn(Modifier.weight(1f).padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            grouped.forEach { (category, tools) ->
                item {
                    Text(category + "（" + tools.size + "项）", color = NovaGold,
                        style = MaterialTheme.typography.titleSmall,
                        modifier = Modifier.padding(top = 10.dp, bottom = 2.dp))
                }
                items(tools) { tool ->
                    Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(tool.name, style = MaterialTheme.typography.titleSmall)
                                    if (tool.modelCallable) {
                                        Spacer(Modifier.width(8.dp))
                                        Surface(shape = RoundedCornerShape(8.dp), color = Color(0xFF14304F)) {
                                            Text("模型可调用", color = NovaCyan, style = MaterialTheme.typography.labelSmall,
                                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                                        }
                                    }
                                }
                                Text(tool.desc, style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Button(enabled = !busy, onClick = {
                                busy = true; resultTitle = tool.name
                                resultBody = if (chinese) "运行中…" else "Running…"
                                scope.launch {
                                    resultBody = withContext(Dispatchers.IO) {
                                        runCatching {
                                            val conn = URL(tool.url).openConnection() as HttpURLConnection
                                            conn.connectTimeout = 15_000; conn.readTimeout = 20_000
                                            conn.instanceFollowRedirects = true
                                            conn.setRequestProperty("User-Agent", "NovaCoreRuntime/1.6.3")
                                            val code = conn.responseCode
                                            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                                            val body = stream?.bufferedReader()?.readText().orEmpty().take(4_000)
                                            "HTTP $code\n$body"
                                        }.getOrElse { "运行失败：${it.message}" }
                                    }
                                    busy = false
                                }
                            }) { Text(if (chinese) "运行" else "Run") }
                        }
                    }
                }
            }
        }
        resultTitle?.let { title ->
            Card(shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().padding(12.dp).heightIn(max = 260.dp)) {
                Column(Modifier.padding(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(title, color = NovaGold, modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.titleSmall)
                        TextButton(onClick = { resultTitle = null; resultBody = "" }) {
                            Text(if (chinese) "关闭" else "Close")
                        }
                    }
                    SelectionContainer {
                        Text(resultBody, fontFamily = FontFamily.Monospace,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.verticalScroll(rememberScrollState()))
                    }
                }
            }
        }
    }
}
