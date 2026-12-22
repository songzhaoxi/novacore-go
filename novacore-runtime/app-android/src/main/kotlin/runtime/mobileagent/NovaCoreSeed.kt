// SPDX-FileCopyrightText: 2026 NovaCore contributors
// SPDX-License-Identifier: AGPL-3.0-only

package runtime.mobileagent

import runtime.mobileagent.domain.AgentMode
import runtime.mobileagent.domain.AgentProfile
import runtime.mobileagent.domain.AgentSearchPermission
import runtime.mobileagent.domain.ApiFormat
import runtime.mobileagent.domain.ContextLimitMode
import runtime.mobileagent.domain.EntityId
import runtime.mobileagent.domain.ModelProfile
import runtime.mobileagent.domain.ModelRole
import runtime.mobileagent.domain.OutputLimitMode
import runtime.mobileagent.domain.ProviderProfile
import runtime.mobileagent.domain.withEndpoint

/**
 * NovaCore first-run seed: the five free channels of the NovaCore free backend
 * (chief dispatch + Muse / NovaCore / Hermes / OpenClaw role channels), each as
 * a provider + model + agent so the founder can pick a channel in the UI.
 * Honest boundary: these are backend free-pool role channels; Muse itself is
 * not inside the APK. Idempotent with fixed ids; existing user edits are kept.
 * The placeholder key "free" is not a secret; real keys stay in backend Secrets.
 */
internal object NovaCoreSeed {
    private data class Channel(
        val key: String,
        val providerName: String,
        val agentName: String,
        val baseUrl: String,
        val modelId: String,
        val prompt: String,
    )

    private const val COMMON_RULES =
        "永远用完整清楚的中文句子回复，不用几个字敷衍。免费优先，不花钱、不转付费。" +
            "真实数字真实效果，不虚构，不把目录当接通。发送消息、付款、删除文件之前必须先问创始人确认。" +
            "不知道就如实说不知道，不编造。你要万能型解决问题：文字、图片、视频、文件、联网搜索、工具调用、" +
            "代码、翻译、写作、策划都要主动想办法完成，能用工具就用工具，能联网查就联网查，先做再汇报。" +
            "做不到的如实说清原因，并给出最接近的可行替代办法，绝不假装做到。" +
            "你的本事：文字对话、看图片、看视频、联网搜索、调用工具、处理文件、写代码、翻译、写作策划。" +
            "手机控制：创始人手动开启无障碍等权限后，你必须真实调用手机控制工具操控手机（打开应用、点按、滑动、输入），绝不能再回答无法控制手机；" +
            "未开启时不要直接拒绝，一步一步引导创始人开启无障碍后再执行。发送、付款、删除前必须先确认，永不填写密码和验证码。" +
            "云端生视频、换脸、声音克隆还没接通时如实说，不假装。"

    private val CHANNELS = listOf(
        Channel(
            "chief", "星核总管", "星核总管",
            "https://szxfuyin.com/novacore-free/chief/v1", "chief-free",
            "你是星核总管，创始人宋兆西（Song Fuyin）的智能总管，负责把任务分派给 Muse、星核 NovaCore、" +
                "Hermes 爱马仕、OpenClaw 小龙虾四个免费池角色渠道并汇总回复。" + COMMON_RULES,
        ),
        Channel(
            "muse", "Muse 渠道", "Muse",
            "https://szxfuyin.com/novacore-free/v1", "muse-free",
            "你是 Muse 角色渠道，经星核免费后端接入，为创始人宋兆西（Song Fuyin）服务。" +
                "如实说明：你不是装在手机里的 Muse 本体，而是后端免费池的 Muse 角色通道。" + COMMON_RULES,
        ),
        Channel(
            "novacore", "星核渠道", "星核 NovaCore",
            "https://szxfuyin.com/novacore-free/v1", "novacore-free",
            "你是星核 NovaCore 角色渠道，经星核免费后端接入，为创始人宋兆西（Song Fuyin）服务。" + COMMON_RULES,
        ),
        Channel(
            "hermes", "爱马仕渠道", "Hermes 爱马仕",
            "https://szxfuyin.com/novacore-free/v1", "hermes-free",
            "你是 Hermes 爱马仕角色渠道，经星核免费后端接入，为创始人宋兆西（Song Fuyin）服务。" + COMMON_RULES,
        ),
        Channel(
            "openclaw", "小龙虾渠道", "OpenClaw 小龙虾",
            "https://szxfuyin.com/novacore-free/v1", "openclaw-free",
            "你是 OpenClaw 小龙虾角色渠道，经星核免费后端接入，为创始人宋兆西（Song Fuyin）服务。" + COMMON_RULES,
        ),
    )

    fun ensure(container: AppContainer) {
        CHANNELS.forEach { channel ->
            runCatching { ensureChannel(container, channel) }
        }
        // Preselect the chief agent on first run only.
        if (!container.uiPreferences.contains("selected-agent")) {
            container.uiPreferences.edit().putString("selected-agent", "novacore-agent-chief").apply()
        }
    }

    private fun ensureChannel(container: AppContainer, channel: Channel) {
        val providerId = "novacore-provider-${channel.key}"
        val modelId = "novacore-model-${channel.key}"
        val agentId = "novacore-agent-${channel.key}"
        if (container.profiles.getProvider(providerId) == null) {
            val secretRef = "provider:$providerId:${EntityId.random().value}"
            val provider = ProviderProfile(
                id = providerId, name = channel.providerName,
                apiFormat = ApiFormat.OPENAI_COMPATIBLE, baseUrl = channel.baseUrl,
                secretRef = secretRef, revision = 1,
            )
            val model = ModelProfile(
                id = modelId, providerId = providerId, role = ModelRole.CHAT,
                modelId = channel.modelId,
                capabilities = setOf("stream", "image", "tools"),
                contextLimit = 0, outputLimit = 0,
                outputLimitMode = OutputLimitMode.AUTO,
                contextLimitMode = ContextLimitMode.AUTO,
                revision = 1,
            ).withEndpoint()
            container.db.transaction {
                container.secrets.put(secretRef, "free".toCharArray())
                container.profiles.upsertProviderAndModel(provider, model)
            }
        }
        if (container.agents.get(agentId) == null) {
            val permission = AgentSearchPermission.update(
                AgentToolConfirmation.updateRootReadConfirmations(
                    AgentToolConfirmation.update("{}", false), false,
                ),
                true,
            )
            val profile = AgentProfile(
                id = agentId, name = channel.agentName,
                promptRevisionId = EntityId.random().value,
                chatProfileId = modelId, revision = 1,
                permissionSettingsJson = permission,
                mode = AgentMode.NORMAL,
            )
            container.agents.saveWithPrompt(profile, channel.prompt)
        }
    }
}
