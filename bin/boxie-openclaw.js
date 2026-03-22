#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const crypto = require("crypto");

const DEFAULT_URL = "http://127.0.0.1:31808/api/v2/openclaw/chat";
const PLUGIN_ID = "boxie-openclaw";

function configPath() {
  return path.join(os.homedir(), ".openclaw", "boxie-openclaw.json");
}

function openClawConfigPath() {
  return path.join(os.homedir(), ".openclaw", "openclaw.json");
}

function runtimeRoot() {
  return path.join(os.homedir(), ".openclaw", "boxie-openclaw");
}

function runtimeScriptPath() {
  return path.join(runtimeRoot(), "bin", "boxie-openclaw.js");
}

function pluginInstallRoot() {
  return path.join(os.homedir(), ".openclaw", "extensions", PLUGIN_ID);
}

function legacySkillDir() {
  return path.join(os.homedir(), ".openclaw", "skills", "boxie-openclaw");
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function loadConfig() {
  const pluginConfig = loadPluginConfig();
  if (pluginConfig.baseUrl || pluginConfig.token) {
    return {
      boxieBaseUrl: String(pluginConfig.baseUrl || "").trim() || DEFAULT_URL,
      boxieToken: String(pluginConfig.token || "").trim(),
    };
  }

  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    return {
      boxieBaseUrl: DEFAULT_URL,
      boxieToken: ""
    };
  }
}

function saveConfig(config) {
  const file = configPath();
  ensureDir(file);
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
}

function loadOpenClawConfig() {
  try {
    return JSON.parse(fs.readFileSync(openClawConfigPath(), "utf8"));
  } catch {
    return {};
  }
}

function saveOpenClawConfig(config) {
  const file = openClawConfigPath();
  ensureDir(file);
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
}

function ensurePluginEntry(config) {
  const next = config && typeof config === "object" ? config : {};
  next.plugins = next.plugins && typeof next.plugins === "object" ? next.plugins : {};
  next.plugins.allow = Array.isArray(next.plugins.allow) ? next.plugins.allow : [];
  next.plugins.entries = next.plugins.entries && typeof next.plugins.entries === "object" ? next.plugins.entries : {};
  next.plugins.installs = next.plugins.installs && typeof next.plugins.installs === "object" ? next.plugins.installs : {};

  if (!next.plugins.allow.includes(PLUGIN_ID)) {
    next.plugins.allow.push(PLUGIN_ID);
  }

  const existingEntry = next.plugins.entries[PLUGIN_ID];
  next.plugins.entries[PLUGIN_ID] = existingEntry && typeof existingEntry === "object"
    ? existingEntry
    : {};
  next.plugins.entries[PLUGIN_ID].enabled = true;
  next.plugins.entries[PLUGIN_ID].config =
    next.plugins.entries[PLUGIN_ID].config && typeof next.plugins.entries[PLUGIN_ID].config === "object"
      ? next.plugins.entries[PLUGIN_ID].config
      : {};

  next.plugins.installs[PLUGIN_ID] = {
    source: "path",
    spec: "@boxie/boxie-openclaw",
    installPath: pluginInstallRoot(),
    version: packageVersion(),
    resolvedName: "@boxie/boxie-openclaw",
    resolvedVersion: packageVersion(),
    resolvedSpec: `@boxie/boxie-openclaw@${packageVersion()}`,
    installedAt: new Date().toISOString(),
  };

  return next;
}

function loadPluginConfig() {
  const openclawConfig = loadOpenClawConfig();
  const pluginConfig = openclawConfig?.plugins?.entries?.[PLUGIN_ID]?.config;
  if (pluginConfig && typeof pluginConfig === "object") {
    return pluginConfig;
  }
  return {};
}

function savePluginConfig(config) {
  const openclawConfig = ensurePluginEntry(loadOpenClawConfig());
  openclawConfig.plugins.entries[PLUGIN_ID].config = {
    baseUrl: config.boxieBaseUrl || DEFAULT_URL,
    token: config.boxieToken || "",
  };
  saveOpenClawConfig(openclawConfig);
}

function healthURLFromBaseURL(baseURL) {
  const trimmed = String(baseURL || "").trim();
  if (!trimmed) return DEFAULT_URL.replace(/\/chat$/, "/health");
  if (trimmed.endsWith("/chat")) {
    return trimmed.replace(/\/chat$/, "/health");
  }
  return trimmed;
}

function chatURLFromBaseURL(baseURL) {
  const trimmed = String(baseURL || "").trim();
  return trimmed || DEFAULT_URL;
}

function agentHealthURLFromBaseURL(baseURL) {
  const chatURL = chatURLFromBaseURL(baseURL);
  if (chatURL.includes("/api/v2/openclaw/chat")) {
    return chatURL.replace("/api/v2/openclaw/chat", "/api/v2/agent/health");
  }
  return DEFAULT_URL.replace("/api/v2/openclaw/chat", "/api/v2/agent/health");
}

function installRuntimeFiles() {
  const destination = runtimeScriptPath();
  ensureDir(destination);
  fs.copyFileSync(__filename, destination);
  fs.chmodSync(destination, 0o755);
}

function packageVersion() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"),
    );
    return String(pkg.version || "0.1.0");
  } catch {
    return "0.1.0";
  }
}

function copyDirRecursive(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(from, to);
    } else {
      ensureDir(to);
      fs.copyFileSync(from, to);
    }
  }
}

function installPluginPackage() {
  copyDirRecursive(path.join(__dirname, ".."), pluginInstallRoot());
}

function cleanupLegacySkillTemplate() {
  fs.rmSync(legacySkillDir(), { recursive: true, force: true });
}

function createPrompt() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return {
    ask(question, fallback = "") {
      return new Promise((resolve) => {
        const suffix = fallback ? ` (${fallback})` : "";
        rl.question(`${question}${suffix}: `, (answer) => {
          const trimmed = answer.trim();
          resolve(trimmed || fallback);
        });
      });
    },
    close() {
      rl.close();
    }
  };
}

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 1) {
    const part = argv[i];
    if (!part.startsWith("--")) continue;
    const key = part.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
    result[key] = value;
  }
  return result;
}

function printJSON(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

function validateTokenOrExit(token) {
  const value = String(token || "").trim();
  if (!value) {
    process.stderr.write("缺少 Boxie Bridge Token，请先在 Boxie 设置页复制真实 token 再执行 configure。\n");
    process.exit(1);
  }
  if (/[^\x00-\x7F]/.test(value)) {
    process.stderr.write("当前 token 包含非 ASCII 字符。你很可能填入了“你的token”这类占位文本，请改成 Boxie 设置页生成的真实 token。\n");
    process.exit(1);
  }
}

async function runInstall(argv) {
  const existing = loadConfig();
  saveConfig({
    boxieBaseUrl: existing.boxieBaseUrl || DEFAULT_URL,
    boxieToken: existing.boxieToken || ""
  });
  savePluginConfig({
    boxieBaseUrl: existing.boxieBaseUrl || DEFAULT_URL,
    boxieToken: existing.boxieToken || "",
  });
  installRuntimeFiles();
  installPluginPackage();
  cleanupLegacySkillTemplate();
  const openclawConfig = ensurePluginEntry(loadOpenClawConfig());
  saveOpenClawConfig(openclawConfig);
  process.stdout.write(`已写入兼容配置: ${configPath()}\n`);
  process.stdout.write(`已写入 OpenClaw 插件配置: ${openClawConfigPath()}\n`);
  process.stdout.write(`已安装本地运行脚本: ${runtimeScriptPath()}\n`);
  process.stdout.write(`已安装 OpenClaw 插件: ${pluginInstallRoot()}\n`);
  process.stdout.write("下一步：执行 npx -y --package @boxie/boxie-openclaw boxie-openclaw configure，填写 Boxie Bridge 地址与 Token。\n");
}

async function runConfigure(argv) {
  const existing = loadConfig();
  const args = parseArgs(argv);
  let boxieBaseUrl = (args["base-url"] || args.baseURL || process.env.BOXIE_BASE_URL || "").trim();
  let boxieToken = (args.token || process.env.BOXIE_TOKEN || "").trim();

  if (!boxieBaseUrl || !boxieToken) {
    const prompt = createPrompt();
    try {
      if (!boxieBaseUrl) {
        boxieBaseUrl = await prompt.ask("Boxie Bridge 地址", existing.boxieBaseUrl || DEFAULT_URL);
      }
      if (!boxieToken) {
        boxieToken = await prompt.ask("Boxie Bridge Token", existing.boxieToken || "");
      }
    } finally {
      prompt.close();
    }
  }

  const config = {
    boxieBaseUrl: boxieBaseUrl || existing.boxieBaseUrl || DEFAULT_URL,
    boxieToken: boxieToken || existing.boxieToken || ""
  };
  validateTokenOrExit(config.boxieToken);
  saveConfig(config);
  savePluginConfig(config);
  process.stdout.write(`已更新配置: ${configPath()}\n`);
  process.stdout.write(`已更新 OpenClaw 插件配置: ${openClawConfigPath()}\n`);
  process.stdout.write(`Boxie Bridge 地址: ${config.boxieBaseUrl}\n`);
  process.stdout.write("建议下一步执行: npx -y --package @boxie/boxie-openclaw boxie-openclaw doctor\n");
}

function defaultSessionId(channel, sender) {
  const base = `${channel || "openclaw"}:${sender || "openclaw"}`;
  const digest = crypto.createHash("sha256").update(base).digest("hex").slice(0, 16);
  return `boxie-${digest}`;
}

async function runChat(argv) {
  const args = parseArgs(argv);
  const config = loadConfig();
  const message = (args.message || "").trim();
  const channel = (args.channel || "openclaw").trim();
  const sender = (args.sender || "openclaw").trim();
  const sourceSessionId = ((args.session || args.source_session_id || "").trim()) || defaultSessionId(channel, sender);

  if (!message || !sourceSessionId) {
    process.stderr.write("缺少参数：--message 为必填。\n");
    process.exit(1);
  }
  if (!config.boxieBaseUrl || !config.boxieToken) {
    process.stderr.write("未找到 Boxie 配置，请先执行: npx -y --package @boxie/boxie-openclaw boxie-openclaw install，然后执行 npx -y --package @boxie/boxie-openclaw boxie-openclaw configure\n");
    process.exit(1);
  }
  validateTokenOrExit(config.boxieToken);

  const response = await fetch(config.boxieBaseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.boxieToken}`
    },
    body: JSON.stringify({
      message,
      source_session_id: sourceSessionId,
      channel,
      sender
    })
  });

  const text = await response.text();
  if (!response.ok) {
    process.stderr.write(`Boxie Bridge 请求失败 (${response.status}): ${text}\n`);
    process.exit(1);
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    process.stdout.write(text + "\n");
    return;
  }

  const assistantText = String(payload.assistant_text || "").trim();
  if (assistantText) {
    process.stdout.write(assistantText + "\n");
    return;
  }

  if (payload.rejected && payload.rejection_reason) {
    process.stdout.write(String(payload.rejection_reason).trim() + "\n");
    return;
  }

  process.stdout.write(text + "\n");
}

async function runDoctor() {
  const config = loadConfig();
  if (!config.boxieBaseUrl || !config.boxieToken) {
    process.stderr.write("尚未完成 Boxie 配置，请先执行 npx -y --package @boxie/boxie-openclaw boxie-openclaw configure。\n");
    process.exit(1);
  }
  validateTokenOrExit(config.boxieToken);

  const response = await fetch(healthURLFromBaseURL(config.boxieBaseUrl), {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${config.boxieToken}`
    }
  });

  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }

  if (response.ok && payload) {
    printJSON({
      boxieBaseUrl: config.boxieBaseUrl,
      status: payload.status,
      ok: payload.ok,
      bridgeEnabled: payload.bridge_enabled,
      agentConfigured: payload.agent_configured,
      llmAvailable: payload.llm_available,
      message: payload.message
    });
    return;
  }

  if (response.status !== 404) {
    process.stderr.write(`Bridge 健康检查失败 (${response.status}): ${(payload && payload.message) || text}\n`);
    process.exit(1);
  }

  const fallbackChatResponse = await fetch(chatURLFromBaseURL(config.boxieBaseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.boxieToken}`
    },
    body: JSON.stringify({
      message: "",
      source_session_id: "doctor",
      channel: "openclaw",
      sender: "doctor"
    })
  });
  const fallbackChatText = await fallbackChatResponse.text();

  if (fallbackChatResponse.status === 401) {
    process.stderr.write("Bridge 健康检查失败：本地 token 无效。\n");
    process.exit(1);
  }
  if (fallbackChatResponse.status === 403) {
    process.stderr.write("Bridge 健康检查失败：OpenClaw 本地接入未启用。\n");
    process.exit(1);
  }
  if (fallbackChatResponse.status !== 400) {
    process.stderr.write(`Bridge 健康检查失败 (${fallbackChatResponse.status}): ${fallbackChatText}\n`);
    process.exit(1);
  }

  const agentHealthResponse = await fetch(agentHealthURLFromBaseURL(config.boxieBaseUrl), {
    method: "GET"
  });
  const agentHealthText = await agentHealthResponse.text();
  let agentHealthPayload = null;
  try {
    agentHealthPayload = JSON.parse(agentHealthText);
  } catch {
    agentHealthPayload = null;
  }

  printJSON({
    boxieBaseUrl: config.boxieBaseUrl,
    status: (agentHealthPayload && agentHealthPayload.status) || "legacy_ready",
    ok: Boolean(agentHealthPayload && agentHealthPayload.configured && agentHealthPayload.available),
    bridgeEnabled: true,
    agentConfigured: Boolean(agentHealthPayload && agentHealthPayload.configured),
    llmAvailable: Boolean(agentHealthPayload && agentHealthPayload.available),
    message: "Bridge 可达（兼容旧版后端健康检查）"
  });
}

function runShowConfig() {
  const merged = loadConfig();
  printJSON({
    ...merged,
    pluginConfig: loadPluginConfig(),
    openclawConfigPath: openClawConfigPath(),
  });
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "install":
      await runInstall(rest);
      return;
    case "configure":
      await runConfigure(rest);
      return;
    case "chat":
      await runChat(rest);
      return;
    case "doctor":
      await runDoctor();
      return;
    case "show-config":
      runShowConfig();
      return;
    case "config-path":
      process.stdout.write(configPath() + "\n");
      return;
    case "runtime-path":
      process.stdout.write(runtimeScriptPath() + "\n");
      return;
    default:
      process.stdout.write("用法:\n");
      process.stdout.write("  boxie-openclaw install\n");
      process.stdout.write("  boxie-openclaw configure [--base-url <url>] [--token <token>]\n");
      process.stdout.write("  boxie-openclaw chat --message <text> [--session <id>] [--channel <name>] [--sender <name>]\n");
      process.stdout.write("  boxie-openclaw doctor\n");
      process.stdout.write("  boxie-openclaw show-config\n");
      process.exit(command ? 1 : 0);
  }
}

main().catch((error) => {
  process.stderr.write(`执行失败: ${error?.message || error}\n`);
  process.exit(1);
});
