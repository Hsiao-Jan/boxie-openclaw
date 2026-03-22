"use strict";

async function callBoxieBridge(config, params) {
  const baseUrl = String(config.baseUrl || "").trim();
  const token = String(config.token || "").trim();

  if (!baseUrl || !token) {
    return {
      content: [
        {
          type: "text",
          text: "Boxie OpenClaw 尚未完成配置，请先执行 boxie-openclaw configure。",
        },
      ],
      details: { configured: false },
    };
  }

  const message = String(params?.message || "").trim();
  const channel = String(params?.channel || "openclaw").trim();
  const sender = String(params?.sender || "openclaw").trim();
  const sourceSessionId = String(params?.source_session_id || "").trim();

  if (!message) {
    return {
      content: [{ type: "text", text: "缺少必要参数：message。" }],
      details: { error: true },
    };
  }

  try {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message,
        channel,
        sender,
        source_session_id: sourceSessionId || undefined,
      }),
    });

    const rawText = await response.text();
    if (!response.ok) {
      return {
        content: [
          {
            type: "text",
            text: `Boxie Bridge 请求失败 (${response.status}): ${rawText}`,
          },
        ],
        details: { error: true, status: response.status },
      };
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return {
        content: [{ type: "text", text: rawText }],
        details: { raw: true },
      };
    }

    const assistantText = String(payload.assistant_text || "").trim() || rawText;
    return {
      content: [{ type: "text", text: assistantText }],
      details: payload,
    };
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Boxie Bridge 调用异常: ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
      details: { error: true },
    };
  }
}

const plugin = {
  id: "boxie-openclaw",
  name: "Boxie OpenClaw",
  description: "Forward Boxie requests to the local Boxie bridge.",
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      baseUrl: {
        type: "string",
        description: "Boxie local bridge chat endpoint.",
      },
      token: {
        type: "string",
        description: "Bearer token for the Boxie local bridge.",
      },
    },
  },
  register(api) {
    const resolvePluginConfig = () =>
      api.pluginConfig && typeof api.pluginConfig === "object" ? api.pluginConfig : {};

    api.registerTool({
      name: "boxie_bridge",
      label: "Boxie Bridge",
      description:
        "Send a natural-language request to Boxie so Boxie can query plans, create tasks, arrange schedules, or make lightweight task updates. Use this when the user explicitly mentions Boxie or asks Boxie to manage tasks and schedules.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          message: {
            type: "string",
            description: "The user's original request to send to Boxie.",
          },
          channel: {
            type: "string",
            description: "Current channel identifier, if available.",
          },
          sender: {
            type: "string",
            description: "Current sender identifier, if available.",
          },
          source_session_id: {
            type: "string",
            description: "Stable source session identifier, if available.",
          },
        },
        required: ["message"],
      },
      async execute(_toolCallId, params) {
        return callBoxieBridge(resolvePluginConfig(), params);
      },
    });

    api.registerCommand({
      name: "boxie",
      description: "Send a request directly to Boxie without going through the main LLM reasoning path.",
      acceptsArgs: true,
      requireAuth: false,
      handler: async (ctx) => {
        const message = String(ctx.args || "").trim();
        if (!message) {
          return {
            text:
              "用法：/boxie <你的请求>\n\n" +
              "示例：/boxie 帮我安排今晚的任务",
          };
        }

        const result = await callBoxieBridge(resolvePluginConfig(), {
          message,
          channel: ctx.channel || "openclaw",
          sender: ctx.from || ctx.sender || "openclaw",
          source_session_id: ctx.sessionId || ctx.commandBody || undefined,
        });
        const reply = Array.isArray(result.content)
          ? result.content.find((item) => item && item.type === "text")?.text
          : "";
        return { text: String(reply || "Boxie 未返回结果。") };
      },
    });
  },
};

module.exports = plugin;
module.exports.default = plugin;
