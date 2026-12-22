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
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(selected = scriptMode == "shell", onClick = { scriptMode = "shell" },
                label = { Text("Shell 命令") })
            FilterChip(selected = scriptMode == "js", onClick = { scriptMode = "js" },
                label = { Text("JavaScript 脚本") })
            FilterChip(selected = scriptMode == "github", onClick = { scriptMode = "github" },
                label = { Text("GitHub 仓库") })
        }
        if (scriptMode == "shell") {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf("pwd", "ls", "id", "uname -a", "df -h", "getprop ro.product.model").forEach { cmd ->
                    AssistChip(onClick = { input = cmd }, label = { Text(cmd) })
                }
            }
        }
        Text(
            when (scriptMode) {
                "js" -> "JavaScript 在隔离引擎真运行，console.log 看输出。Python 脚本请到「技能」页用隔离 CPython 运行。"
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
                minLines = if (scriptMode == "js") 4 else 1,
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
        NovaHeader(
            if (chinese) "星核浏览器" else "NovaCore Browser",
            if (chinese) "应用内真实浏览器：打开网页、搜索、点链接、下载；云截图通道可看远程页面截图。"
            else "Real in-app browser with search, links, downloads and a cloud screenshot channel.",
        )
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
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

/* ---------------- Tools: zero-key global tools, each live-tested before listing ---------------- */

private data class NovaTool(val name: String, val url: String)

private val NOVA_TOOLS = listOf(
    NovaTool("数学计算 math.js", "https://api.mathjs.org/v4/?expr=2*(7-3)"),
    NovaTool("年龄预测 Agify", "https://api.agify.io?name=michael"),
    NovaTool("性别预测 Genderize", "https://api.genderize.io?name=michael"),
    NovaTool("国籍预测 Nationalize", "https://api.nationalize.io?name=michael"),
    NovaTool("公网IP ipify", "https://api.ipify.org?format=json"),
    NovaTool("IP国家 country.is", "https://api.country.is/8.8.8.8"),
    NovaTool("邮编地理 Zippopotam", "https://api.zippopotam.us/us/90210"),
    NovaTool("英国邮编 postcodes.io", "https://api.postcodes.io/postcodes/SW1A1AA"),
    NovaTool("逆地理 BigDataCloud", "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=34.7466&longitude=113.6254&localityLanguage=zh"),
    NovaTool("海拔 Open-Elevation", "https://api.open-elevation.com/api/v1/lookup?locations=34.7466,113.6254"),
    NovaTool("海拔 OpenTopoData", "https://api.opentopodata.org/v1/srtm90m?locations=34.7466,113.6254"),
    NovaTool("海洋预报 Open-Meteo Marine", "https://marine-api.open-meteo.com/v1/marine?latitude=54.544587&longitude=10.227487&hourly=wave_height&forecast_days=1"),
    NovaTool("洪水预报 Open-Meteo Flood", "https://flood-api.open-meteo.com/v1/flood?latitude=52.52&longitude=13.41&daily=river_discharge&forecast_days=1"),
    NovaTool("历史天气 Open-Meteo Archive", "https://archive-api.open-meteo.com/v1/archive?latitude=34.7466&longitude=113.6254&start_date=2026-12-20&end_date=2026-12-20&daily=temperature_2m_max"),
    NovaTool("雷达图 RainViewer", "https://api.rainviewer.com/public/weather-maps.json"),
    NovaTool("比特币 Coinbase", "https://api.coinbase.com/v2/prices/BTC-USD/spot"),
    NovaTool("行情 Kraken", "https://api.kraken.com/0/public/Ticker?pair=XBTUSD"),
    NovaTool("HN搜索 Algolia", "https://hn.algolia.com/api/v1/search?query=kotlin&hitsPerPage=1"),
    NovaTool("npm下载量", "https://api.npmjs.org/downloads/point/last-week/react"),
    NovaTool("PyPI包信息", "https://pypi.org/pypi/requests/json"),
    NovaTool("crates.io", "https://crates.io/api/v1/crates/serde"),
    NovaTool("deps.dev", "https://api.deps.dev/v3/systems/npm/packages/react"),
    NovaTool("太空新闻", "https://api.spaceflightnewsapi.net/v4/articles/?limit=1"),
    NovaTool("ISS位置 wheretheiss", "https://api.wheretheiss.at/v1/satellites/25544"),
    NovaTool("随机用户 randomuser", "https://randomuser.me/api/"),
    NovaTool("随机狗狗 dog.ceo", "https://dog.ceo/api/breeds/image/random"),
    NovaTool("随机猫咪 thecatapi", "https://api.thecatapi.com/v1/images/search"),
    NovaTool("随机食谱 themealdb", "https://www.themealdb.com/api/json/v1/1/random.php"),
    NovaTool("随机鸡尾酒", "https://www.thecocktaildb.com/api/json/v1/1/random.php"),
    NovaTool("诗歌 PoetryDB", "https://poetrydb.org/random/1"),
    NovaTool("名言 ZenQuotes", "https://zenquotes.io/api/random"),
    NovaTool("笑话 JokeAPI", "https://v2.jokeapi.dev/joke/Any?safe-mode"),
    NovaTool("建议 AdviceSlip", "https://api.adviceslip.com/advice"),
    NovaTool("电视剧 TVmaze", "https://api.tvmaze.com/search/shows?q=girls"),
    NovaTool("古腾堡 Gutendex", "https://gutendex.com/books/?search=pride"),
    NovaTool("DataCite论文", "https://api.datacite.org/dois?query=climate&page[size]=1"),
    NovaTool("美国天气 weather.gov", "https://api.weather.gov/points/39.7456,-97.0892"),
    NovaTool("飞机 ADS-B", "https://api.adsb.lol/v2/lat/34.7466/lon/113.6254/dist/50"),
)

@Composable
fun NovaCoreToolsScreen(chinese: Boolean) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var resultTitle by remember { mutableStateOf<String?>(null) }
    var resultBody by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val shown = NOVA_TOOLS.filter { query.isBlank() || it.name.contains(query, ignoreCase = true) }
    Column(Modifier.fillMaxSize()) {
        NovaHeader(
            if (chinese) "星核工具箱" else "NovaCore Tools",
            if (chinese) "全球零密钥工具 ${NOVA_TOOLS.size} 项，逐项实测真实返回后才列入；点一项真运行看结果，免费不绑卡。"
            else "${NOVA_TOOLS.size} zero-key global tools, each live-tested; tap to run for real.",
        )
        OutlinedTextField(
            value = query, onValueChange = { query = it }, singleLine = true,
            label = { Text(if (chinese) "搜索工具" else "Search tools") },
            modifier = Modifier.fillMaxWidth().padding(12.dp),
        )
        LazyColumn(Modifier.weight(1f).padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(shown) { tool ->
                Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(tool.name, style = MaterialTheme.typography.titleSmall)
                            Text(tool.url, style = MaterialTheme.typography.bodySmall, maxLines = 1,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Button(enabled = !busy, onClick = {
                            busy = true
                            resultTitle = tool.name
                            resultBody = if (chinese) "运行中…" else "Running…"
                            scope.launch {
                                resultBody = withContext(Dispatchers.IO) {
                                    runCatching {
                                        val conn = URL(tool.url).openConnection() as HttpURLConnection
                                        conn.connectTimeout = 15_000
                                        conn.readTimeout = 20_000
                                        conn.setRequestProperty("User-Agent", "NovaCoreRuntime/1.6.1")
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
        resultTitle?.let { title ->
            Card(
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().padding(12.dp).heightIn(max = 260.dp),
            ) {
                Column(Modifier.padding(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(title, color = NovaGold, modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.titleSmall)
                        TextButton(onClick = { resultTitle = null; resultBody = "" }) {
                            Text(if (chinese) "关闭" else "Close")
                        }
                    }
                    SelectionContainer {
                        Text(
                            resultBody, fontFamily = FontFamily.Monospace,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.verticalScroll(rememberScrollState()),
                        )
                    }
                }
            }
        }
    }
}
