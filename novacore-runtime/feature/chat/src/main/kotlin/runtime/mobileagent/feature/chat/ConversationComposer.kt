// SPDX-FileCopyrightText: 2026 mobileAgentRuntime contributors
// SPDX-License-Identifier: AGPL-3.0-only

package runtime.mobileagent.feature.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.*
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

@Composable
internal fun chatKeyboardVisible(): Boolean {
    val density = LocalDensity.current
    val keyboard = WindowInsets.ime
    return remember(density, keyboard) { derivedStateOf { keyboard.getBottom(density) > 0 } }.value
}

/** A phone in landscape can have less than three touch targets left above the keyboard. */
@Composable
fun shortKeyboardViewport(): Boolean {
    val height = LocalConfiguration.current.screenHeightDp
    val density = LocalDensity.current
    val keyboard = WindowInsets.ime
    return remember(height, density, keyboard) {
        derivedStateOf {
            val inset = keyboard.getBottom(density)
            inset > 0 && height - inset / density.density < 192
        }
    }.value
}

/** The draft is observed here only. IME composition and cursor state stay local to the selected chat. */
@Composable
internal fun Composer(state: ChatUiState, actions: ChatActions, input: () -> String) {
    BoxWithConstraints(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
        ComposerContents(state, actions, input, availableHeight = maxHeight)
    }
}

@Composable
private fun ComposerContents(
    state: ChatUiState,
    actions: ChatActions,
    input: () -> String,
    availableHeight: Dp,
) {
    val text = input()
    var field by remember(state.selectedSessionId, state.selectedAgentId) {
        mutableStateOf(TextFieldValue(text, TextRange(text.length)))
    }
    val value = if (field.text == text) field else TextFieldValue(text, TextRange(text.length))
    SideEffect { if (field.text != text) field = value }
    val colors = MaterialTheme.colorScheme
    val short = availableHeight < 192.dp
    val hasImages = state.pendingImages.isNotEmpty()
    // Limit the visible height instead of maxLines. A one-line editor consumes hardware Enter.
    // Keep full lines visible and leave space to read the previous turn on a short display.
    val line = MaterialTheme.typography.bodyLarge.lineHeight
    val lineHeight = with(LocalDensity.current) { if (line.isSp) line.toDp() else 24.dp }
    val textArea = (availableHeight - if (hasImages) 72.dp else 0.dp) * 0.45f - 24.dp
    val visibleLines = if (short) 1 else (textArea / lineHeight).toInt().coerceIn(1, 5)
    val textHeight = lineHeight * visibleLines + 24.dp
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val editable = state.pendingTool == null && !state.selectedSessionArchived && !state.loading
    val ready = editable && !state.streaming && (text.isNotBlank() || state.pendingImages.isNotEmpty())
    val label = stringResource(R.string.chat_message)
    fun submit() {
        if (!ready) return
        focusManager.clearFocus(force = true)
        keyboard?.hide()
        actions.onSend()
    }
    Column(
        Modifier.fillMaxWidth().padding(top = if (short) 0.dp else 6.dp, bottom = if (short) 4.dp else 10.dp),
    ) {
        if (hasImages && !short) {
            PendingImageStrip(state.pendingImages, editable && !state.streaming, actions.onRemovePendingImage)
        }
        val shape = RoundedCornerShape(26.dp)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            if (hasImages && short) {
                Box(Modifier.width(72.dp).padding(end = 8.dp)) {
                    PendingImageStrip(state.pendingImages, editable && !state.streaming, actions.onRemovePendingImage, inline = true)
                    if (state.pendingImages.size > 1) {
                        val count = state.pendingImages.size
                        val label = stringResource(R.string.chat_pending_count, count)
                        Surface(modifier = Modifier.align(Alignment.BottomStart), shape = CircleShape,
                            color = colors.inverseSurface, contentColor = colors.inverseOnSurface) {
                            Text(count.toString(), style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    .semantics { contentDescription = label }.testTag("conversation.composer.pendingCount"))
                        }
                    }
                }
            }
            Row(
                Modifier.weight(1f).background(colors.surfaceVariant, shape)
                    .border(1.dp, colors.onSurface.copy(alpha = 0.06f), shape)
                    .padding(start = 18.dp, end = 2.dp, top = 2.dp, bottom = 2.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                BasicTextField(
                    value = value,
                    onValueChange = {
                        field = it
                        if (it.text != text) actions.onInput(it.text)
                    },
                    enabled = editable,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
                    cursorBrush = SolidColor(colors.primary),
                    maxLines = 5,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp, max = textHeight.coerceAtLeast(48.dp))
                        .onPreviewKeyEvent { event ->
                            if (event.key == Key.Enter && event.isCtrlPressed && ready && value.composition == null) {
                                if (event.type == KeyEventType.KeyDown && event.nativeKeyEvent.repeatCount == 0) submit()
                                true
                            } else false
                        }
                        .semantics { contentDescription = label }
                        .testTag("conversation.composer.input"),
                    decorationBox = { inner ->
                        Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.CenterStart) {
                            if (text.isEmpty()) Text(stringResource(R.string.chat_message_hint),
                                color = colors.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            inner()
                        }
                    },
                )
                var attachSheet by remember { mutableStateOf(false) }
                if (actions.onPickImages != null || actions.onPickCamera != null ||
                    actions.onPickVideos != null || actions.onPickFiles != null) {
                    IconButton(
                        onClick = { attachSheet = true },
                        enabled = editable && !state.streaming,
                        modifier = Modifier.size(48.dp).testTag("conversation.composer.attachImage"),
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = stringResource(R.string.chat_add_images))
                    }
                }
                if (attachSheet) {
                    val chinese = state.language.startsWith("zh")
                    // Muse-style attachment sheet: bottom rounded panel, icon grid.
                    androidx.compose.ui.window.Dialog(
                        onDismissRequest = { attachSheet = false },
                        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
                    ) {
                        Box(Modifier.fillMaxSize().clickable { attachSheet = false }, contentAlignment = Alignment.BottomCenter) {
                            Surface(
                                modifier = Modifier.fillMaxWidth().clickable(enabled = false) {},
                                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
                                color = Color(0xFF0B1D33),
                                contentColor = Color.White,
                                shadowElevation = 12.dp,
                            ) {
                                Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp)) {
                                    Box(Modifier.align(Alignment.CenterHorizontally).width(44.dp).height(5.dp)
                                        .background(Color(0xFFD4AF37), RoundedCornerShape(3.dp)))
                                    Spacer(Modifier.height(16.dp))
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                                        actions.onPickCamera?.let { pick ->
                                            AttachGridItem(0, if (chinese) "相机" else "Camera", true) { attachSheet = false; pick() }
                                        }
                                        actions.onPickImages?.let { pick ->
                                            AttachGridItem(1, if (chinese) "图片" else "Photos",
                                                state.pendingImages.size < CHAT_MAX_PENDING_IMAGES) { attachSheet = false; pick() }
                                        }
                                        actions.onPickVideos?.let { pick ->
                                            AttachGridItem(2, if (chinese) "视频" else "Video", true) { attachSheet = false; pick() }
                                        }
                                        actions.onPickFiles?.let { pick ->
                                            AttachGridItem(3, if (chinese) "文件" else "Files", true) { attachSheet = false; pick() }
                                        }
                                    }
                                    Spacer(Modifier.height(10.dp))
                                    Text(
                                        if (chinese) "图片和视频从相册直接选，文件读入文本/代码" else "Photos and videos open the gallery; files read text/code",
                                        color = Color(0xFF9FB6CC), style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.align(Alignment.CenterHorizontally),
                                    )
                                    Spacer(Modifier.height(18.dp))
                                }
                            }
                        }
                    }
                }
                val stopping = state.streaming
                val aqua = colors.background == Color(0xFFF2F9FD)
                val ink = if (aqua) Color(0xFF003B52) else colors.surface
                val fill = when {
                    !ready && !stopping -> colors.onSurface.copy(alpha = 0.22f)
                    aqua -> Color(0xFF66CCFF)
                    else -> colors.onSurface
                }
                val stopLabel = stringResource(R.string.chat_stop)
                IconButton(
                    onClick = {
                        if (stopping) {
                            focusManager.clearFocus(force = true)
                            keyboard?.hide()
                            actions.onCancel()
                        } else submit()
                    },
                    enabled = stopping || ready,
                    modifier = Modifier.size(48.dp)
                        .testTag(if (stopping) "conversation.composer.cancel" else "conversation.composer.send"),
                ) {
                    Box(Modifier.size(36.dp).background(fill, CircleShape), contentAlignment = Alignment.Center) {
                        if (stopping) {
                            Box(Modifier.size(14.dp).background(ink, RoundedCornerShape(3.dp))
                                .semantics { contentDescription = stopLabel })
                        } else Icon(painterResource(R.drawable.chat_arrow_up),
                            contentDescription = stringResource(R.string.chat_send), tint = ink)
                    }
                }
            }
        }
    }
}

@Composable
private fun AttachGridItem(kind: Int, label: String, enabled: Boolean, onClick: () -> Unit) {
    val gold = Color(0xFFD4AF37); val cyan = Color(0xFF35D0E6)
    Column(
        Modifier.width(76.dp).clickable(enabled = enabled, onClick = onClick).padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(60.dp).background(Color(0xFF14304F), CircleShape)
                .border(1.dp, gold.copy(alpha = 0.55f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.size(30.dp)) {
                val w = size.width; val h = size.height; val st = Stroke(width = w * 0.07f)
                when (kind) {
                    0 -> { // camera
                        drawRoundRect(cyan, Offset(w*0.08f,h*0.28f), Size(w*0.84f,h*0.56f), CornerRadius(w*0.12f), style = st)
                        drawRoundRect(gold, Offset(w*0.34f,h*0.14f), Size(w*0.32f,h*0.16f), CornerRadius(w*0.05f), style = st)
                        drawCircle(gold, w*0.17f, Offset(w*0.5f,h*0.56f), style = st)
                    }
                    1 -> { // photo
                        drawRoundRect(cyan, Offset(w*0.1f,h*0.12f), Size(w*0.8f,h*0.76f), CornerRadius(w*0.1f), style = st)
                        drawCircle(gold, w*0.09f, Offset(w*0.3f,h*0.32f))
                        val path = Path().apply { moveTo(w*0.14f,h*0.82f); lineTo(w*0.42f,h*0.5f); lineTo(w*0.58f,h*0.66f); lineTo(w*0.7f,h*0.54f); lineTo(w*0.86f,h*0.82f); close() }
                        drawPath(path, cyan)
                    }
                    2 -> { // video
                        drawRoundRect(cyan, Offset(w*0.06f,h*0.2f), Size(w*0.88f,h*0.6f), CornerRadius(w*0.12f), style = st)
                        val path = Path().apply { moveTo(w*0.42f,h*0.36f); lineTo(w*0.42f,h*0.64f); lineTo(w*0.66f,h*0.5f); close() }
                        drawPath(path, gold)
                    }
                    else -> { // file
                        val path = Path().apply { moveTo(w*0.26f,h*0.08f); lineTo(w*0.58f,h*0.08f); lineTo(w*0.76f,h*0.28f); lineTo(w*0.76f,h*0.92f); lineTo(w*0.26f,h*0.92f); close() }
                        drawPath(path, cyan, style = st)
                        drawLine(gold, Offset(w*0.36f,h*0.48f), Offset(w*0.66f,h*0.48f), w*0.06f)
                        drawLine(gold, Offset(w*0.36f,h*0.64f), Offset(w*0.66f,h*0.64f), w*0.06f)
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(label, color = if (enabled) Color.White else Color(0xFF7A8CA3),
            style = MaterialTheme.typography.bodyMedium, maxLines = 1)
    }
}
