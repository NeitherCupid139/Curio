// [INPUT]: 无外部依赖
// [OUTPUT]: 导出设置页静态常量：VLM 服务商预设、快捷键表、左侧分类、分段选项与国际化搜索索引
// [POS]: curio/ 的设置页数据层，供 components/SettingsDialog.tsx 渲染导航、预设与搜索结果。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const HTTPS = "https://";
export const HTTP = "http://";
export const CONFIG_FILE_NAME = "library.json";

export type VLMProviderGroup = "global" | "china" | "aggregator" | "local" | "custom";

export interface VLMPreset {
  id: string;
  label: string;
  group: VLMProviderGroup;
  baseUrl: string;
  model: string;
  models: string[];
  defaultProtocol: "chat_completions" | "responses";
  requiresKey: boolean;
}

export const VLM_GROUP_OPTIONS: { value: "all" | VLMProviderGroup; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "global", label: "国际" },
  { value: "china", label: "国内" },
  { value: "aggregator", label: "聚合" },
  { value: "local", label: "本地" },
  { value: "custom", label: "自定义" },
];

export const VLM_PROTOCOL_OPTIONS: { value: "chat_completions" | "responses"; label: string }[] = [
  { value: "chat_completions", label: "OpenAI 兼容" },
  { value: "responses", label: "Responses API" },
];

export const VLM_PRESETS: VLMPreset[] = [
  // 国际主流
  {
    id: "openai",
    label: "OpenAI",
    group: "global",
    baseUrl: `${HTTPS}api.openai.com/v1`,
    model: "gpt-4.1-mini",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "gpt-4o"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    group: "global",
    baseUrl: `${HTTPS}api.anthropic.com/v1`,
    model: "claude-sonnet-4-5",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-5"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "gemini",
    label: "谷歌",
    group: "global",
    baseUrl: `${HTTPS}generativelanguage.googleapis.com/v1beta/openai`,
    model: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "xai",
    label: "xAI",
    group: "global",
    baseUrl: `${HTTPS}api.x.ai/v1`,
    model: "grok-4",
    models: ["grok-4", "grok-2-vision-1212"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "mistral",
    label: "Mistral",
    group: "global",
    baseUrl: `${HTTPS}api.mistral.ai/v1`,
    model: "pixtral-large-latest",
    models: ["pixtral-large-latest", "pixtral-12b-2409"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  // 国内主流
  {
    id: "dashscope",
    label: "阿里云百炼",
    group: "china",
    baseUrl: `${HTTPS}dashscope.aliyuncs.com/compatible-mode/v1`,
    model: "qwen-vl-plus",
    models: ["qwen-vl-plus", "qwen-vl-max", "qwen2.5-vl-72b-instruct"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "zhipu",
    label: "智谱",
    group: "china",
    baseUrl: `${HTTPS}open.bigmodel.cn/api/paas/v4`,
    model: "glm-4.5v",
    models: ["glm-4.5v", "glm-4v-flash", "glm-4v-plus"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "ark",
    label: "火山引擎",
    group: "china",
    baseUrl: `${HTTPS}ark.cn-beijing.volces.com/api/v3`,
    model: "doubao-1-5-vision-pro-32k-250115",
    models: ["doubao-1-5-vision-pro-32k-250115", "doubao-1-5-vision-lite-250315"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "moonshot",
    label: "Kimi",
    group: "china",
    baseUrl: `${HTTPS}api.moonshot.cn/v1`,
    model: "kimi-latest",
    models: ["kimi-latest", "moonshot-v1-8k-vision-preview", "moonshot-v1-32k-vision-preview"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "stepfun",
    label: "阶跃星辰",
    group: "china",
    baseUrl: `${HTTPS}api.stepfun.com/v1`,
    model: "step-1v-8k",
    models: ["step-1v-8k", "step-1o-vision-32k"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  // 聚合与高速推理
  {
    id: "openrouter",
    label: "OpenRouter",
    group: "aggregator",
    baseUrl: `${HTTPS}openrouter.ai/api/v1`,
    model: "google/gemini-2.5-flash",
    models: ["google/gemini-2.5-flash", "openai/gpt-4.1-mini", "anthropic/claude-sonnet-4.5"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    group: "aggregator",
    baseUrl: `${HTTPS}api.siliconflow.cn/v1`,
    model: "Qwen/Qwen2.5-VL-72B-Instruct",
    models: ["Qwen/Qwen2.5-VL-72B-Instruct", "Pro/Qwen/Qwen2.5-VL-7B-Instruct"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  {
    id: "groq",
    label: "Groq",
    group: "aggregator",
    baseUrl: `${HTTPS}api.groq.com/openai/v1`,
    model: "meta-llama/llama-4-scout-17b-16e-instruct",
    models: ["meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
  // 本地服务
  {
    id: "ollama",
    label: "Ollama",
    group: "local",
    baseUrl: `${HTTP}localhost:11434/v1`,
    model: "qwen2.5vl:7b",
    models: ["qwen2.5vl:7b", "llama3.2-vision:11b", "gemma3:12b"],
    defaultProtocol: "chat_completions",
    requiresKey: false,
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    group: "local",
    baseUrl: `${HTTP}localhost:1234/v1`,
    model: "qwen2.5-vl-7b-instruct",
    models: ["qwen2.5-vl-7b-instruct"],
    defaultProtocol: "chat_completions",
    requiresKey: false,
  },
  // 自定义兼容 / Responses
  {
    id: "custom",
    label: "自定义",
    group: "custom",
    baseUrl: "",
    model: "",
    models: [],
    defaultProtocol: "chat_completions",
    requiresKey: true,
  },
];

export function findVLMPresetById(id?: string): VLMPreset | undefined {
  if (!id) return undefined;
  return VLM_PRESETS.find((p) => p.id === id);
}

export function findVLMPresetByBaseUrl(baseUrl?: string): VLMPreset | undefined {
  const clean = (baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!clean) return undefined;
  return VLM_PRESETS.find((p) => p.baseUrl && p.baseUrl.replace(/\/+$/, "") === clean);
}

export function isLocalBaseUrl(baseUrl?: string): boolean {
  const u = (baseUrl ?? "").trim().toLowerCase();
  return (
    u.startsWith("http://localhost") ||
    u.startsWith("http://127.0.0.1") ||
    u.startsWith("http://[::1]") ||
    u.startsWith("http://0.0.0.0")
  );
}

export const SHORTCUTS: { keys: string; desc: string; descKey?: string }[] = [
  { keys: "⌘V", desc: "粘贴剪贴板图片、视频或 Figma 链接自动入库", descKey: "shortcut.paste" },
  { keys: "⌘O", desc: "打开素材导入弹窗", descKey: "shortcut.import" },
  { keys: "⌘,", desc: "打开设置", descKey: "shortcut.settings" },
  { keys: "Space", desc: "原地放大预览选中素材 / 返回画廊", descKey: "shortcut.space" },
  { keys: "← / →", desc: "切换上一张 / 下一张素材", descKey: "shortcut.arrows" },
  { keys: "⌘+ / ⌘- / ⌘0", desc: "放大、缩小或重置适配视图", descKey: "shortcut.zoom" },
  { keys: "I", desc: "打开或收起右侧详情参数栏", descKey: "shortcut.inspector" },
  { keys: "⌘K", desc: "打开内置图片工具（压缩/转格式/尺寸/裁剪/去 EXIF）", descKey: "shortcut.tools" },
  { keys: "⌘J", desc: "快速跳转任意视图、文件夹、标签或素材", descKey: "shortcut.jump" },
  { keys: "⇧⌘S", desc: "展开或收起多维筛选条", descKey: "shortcut.filter" },
  { keys: "Esc", desc: "从放大画布返回画廊", descKey: "shortcut.esc" },
];

export type SectionKey = "general" | "appearance" | "library" | "backup" | "ai" | "shortcuts";

export const SETTINGS_SECTIONS: { key: SectionKey; label: string; icon: string }[] = [
  { key: "general", label: "通用", icon: "settings" },
  { key: "appearance", label: "外观", icon: "palette" },
  { key: "library", label: "素材库", icon: "hard-drive" },
  { key: "backup", label: "云盘备份", icon: "cloud-upload" },
  { key: "ai", label: "AI 分类", icon: "sparkles" },
  { key: "shortcuts", label: "快捷键", icon: "keyboard" },
];

export const BACKUP_INTERVAL_OPTIONS: { value: string; label: string }[] = [
  { value: "6", label: "每 6 小时" },
  { value: "24", label: "每天" },
  { value: "72", label: "每 3 天" },
  { value: "168", label: "每周" },
];

export const BACKUP_KEEP_OPTIONS: { value: string; label: string }[] = [
  { value: "5", label: "5 份" },
  { value: "10", label: "10 份" },
  { value: "20", label: "20 份" },
];

export const THUMB_CACHE_MB_OPTIONS: { value: string; label: string }[] = [
  { value: "128", label: "128 MB" },
  { value: "256", label: "256 MB" },
  { value: "512", label: "512 MB" },
  { value: "1024", label: "1 GB" },
];

export const THEME_OPTIONS: { value: string; label: string }[] = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

export const LAYOUT_OPTIONS: { value: string; label: string }[] = [
  { value: "masonry", label: "瀑布流" },
  { value: "grid", label: "网格" },
  { value: "list", label: "列表" },
];

export const PRESET_OPTIONS: { value: string; label: string }[] = VLM_PRESETS.map((p) => ({
  value: p.id,
  label: p.label,
}));

export interface SearchEntry {
  section: SectionKey;
  sectionLabel: string;
  title: string;
  desc: string;
  titleKey?: string;
  descKey?: string;
  keywords: string;
}

export const SEARCH_INDEX: SearchEntry[] = [
  { section: "general", sectionLabel: "通用", title: "界面语言", desc: "切换简体中文、繁體中文、English、日本語或 한국어", titleKey: "settings.general.languageTitle", descKey: "settings.general.languageDesc", keywords: "语言 界面语言 中文 英文 日语 韩语 language locale i18n english japanese korean" },
  { section: "general", sectionLabel: "通用", title: "纯图浏览模式", desc: "隐藏卡片底部文字区，仅保留参考图本体", titleKey: "settings.general.cardMinimalTitle", descKey: "settings.general.cardMinimalDesc", keywords: "纯图 浏览 卡片 极简 minimal" },
  { section: "general", sectionLabel: "通用", title: "导入时复制文件进素材库", desc: "拷贝图片至 Curio/media 独立托管", titleKey: "settings.general.importCopyTitle", descKey: "settings.general.importCopyDesc", keywords: "导入 复制 文件 素材库 copy" },
  { section: "general", sectionLabel: "通用", title: "首次使用引导", desc: "重新查看 Curio 欢迎页、快捷采集与外观主题向导", titleKey: "settings.general.onboardingTitle", descKey: "settings.general.onboardingDesc", keywords: "引导 欢迎 灵动岛 刘海 onboarding island" },
  { section: "general", sectionLabel: "通用", title: "版本与更新", desc: "通过 GitHub Releases 检查并下载安装 Curio 新版本", titleKey: "settings.general.updatesGroup", descKey: "settings.general.updatesDefaultDesc", keywords: "更新 版本 升级 检查更新 github release update version" },
  { section: "appearance", sectionLabel: "外观", title: "外观模式", desc: "跟随系统、浅色或深色界面模式", titleKey: "settings.appearance.modeTitle", descKey: "settings.appearance.modeDesc", keywords: "外观 主题 浅色 深色 暗黑 跟随系统 theme dark light system" },
  { section: "appearance", sectionLabel: "外观", title: "配色主题", desc: "切换默认、花瓣、薄雾、草地、黄昏、潮汐、杏子、极光、沙丘或云岚配色", titleKey: "settings.appearance.theme", descKey: "settings.appearance.themeDesc", keywords: "配色 主题 颜色 花瓣 薄雾 草地 黄昏 潮汐 杏子 极光 沙丘 云岚 color palette" },
  { section: "appearance", sectionLabel: "外观", title: "默认画廊排布", desc: "瀑布流、网格或列表排列素材", titleKey: "settings.appearance.layoutTitle", descKey: "settings.appearance.layoutDesc", keywords: "排布 布局 瀑布流 网格 列表 layout masonry grid list" },
  { section: "library", sectionLabel: "素材库", title: "本地素材库目录", desc: "素材文件、缩略图与配置文件的存储路径", titleKey: "settings.library.dirTitle", descKey: "settings.library.dirDesc", keywords: "目录 路径 素材库 存储 访达 finder" },
  { section: "library", sectionLabel: "素材库", title: "缩略图磁盘缓存", desc: "查看双档缩略图占用、调节 LRU 上限并清理或重建缓存", titleKey: "settings.library.cacheGroup", descKey: "settings.library.cacheUsageDesc", keywords: "缩略图 缓存 磁盘 LRU 清理 重建 压缩 内存 cache thumbnail" },
  { section: "backup", sectionLabel: "云盘备份", title: "连接云盘", desc: "连接 iCloud 云盘、谷歌云盘或 OneDrive 同步目录进行增量备份", titleKey: "backup.selectCloud", descKey: "backup.selectCloudDesc", keywords: "备份 云盘 同步 iCloud 谷歌云盘 Google Drive OneDrive backup cloud sync" },
  { section: "backup", sectionLabel: "云盘备份", title: "自动定时备份", desc: "按设定周期自动将素材库增量备份至已连接云盘", titleKey: "backup.autoTitle", descKey: "backup.autoDesc", keywords: "自动备份 定时 周期 策略 auto backup" },
  { section: "backup", sectionLabel: "云盘备份", title: "历史快照与恢复", desc: "查看云盘历史备份版本并一键恢复素材库", titleKey: "backup.snapshotsGroup", descKey: "backup.snapshotsDesc", keywords: "历史 快照 恢复 还原 snapshot restore" },
  { section: "ai", sectionLabel: "AI 分类", title: "接口服务商", desc: "支持主流视觉模型服务商、本地服务与自定义端点，密钥按服务商独立保存", titleKey: "ai.provider", descKey: "ai.providerDesc", keywords: "服务商 预设 OpenAI Claude Gemini Grok Mistral 通义千问 智谱 GLM 豆包 方舟 Kimi 阶跃 OpenRouter 硅基流动 Groq Ollama LM Studio 自定义" },
  { section: "ai", sectionLabel: "AI 分类", title: "接口协议", desc: "切换 OpenAI 兼容（/chat/completions）或 Responses API（/responses）模式", titleKey: "ai.protocol", descKey: "ai.protocolDesc", keywords: "协议 protocol OpenAI 兼容 Responses API chat completions" },
  { section: "ai", sectionLabel: "AI 分类", title: "Base URL", desc: "OpenAI 兼容接口根地址", titleKey: "ai.baseUrl", descKey: "ai.baseUrlDesc", keywords: "base url 接口 地址 端点 endpoint" },
  { section: "ai", sectionLabel: "AI 分类", title: "API Key", desc: "保存在本机的接口密钥", titleKey: "ai.apiKey", descKey: "ai.apiKeyDesc", keywords: "api key 密钥 令牌 token" },
  { section: "ai", sectionLabel: "AI 分类", title: "模型名称", desc: "用于自动打标与分类的视觉模型", titleKey: "ai.model", descKey: "ai.modelDesc", keywords: "模型 model 名称 获取 视觉" },
  { section: "ai", sectionLabel: "AI 分类", title: "打标风格偏好", desc: "约束视觉模型输出标签的提示词", titleKey: "ai.customPrompt", descKey: "ai.customPromptDesc", keywords: "打标 风格 提示词 prompt 偏好" },
  { section: "ai", sectionLabel: "AI 分类", title: "导入时自动智能分类", desc: "新素材入库后自动打标并进入待审核", titleKey: "ai.autoClassify", descKey: "ai.autoClassifyDesc", keywords: "自动 智能 分类 AI 打标" },
  { section: "ai", sectionLabel: "AI 分类", title: "AI 自动重命名托管文件", desc: "AI 改标题时同步重命名 Curio/media 内的文件", titleKey: "ai.autoRename", descKey: "ai.autoRenameDesc", keywords: "重命名 文件名 自动 AI 托管 rename" },
  { section: "ai", sectionLabel: "AI 分类", title: "接口连接测试", desc: "校验接口地址、密钥与模型连通性", titleKey: "ai.testCurrent", descKey: "ai.testDesc", keywords: "连接 测试 连通 校验 test" },
  { section: "ai", sectionLabel: "AI 分类", title: "外部 Agent（MCP / CLI）", desc: "查看并复制 MCP Server 与 CLI 配置", titleKey: "ai.agent.group", descKey: "ai.agentDesc", keywords: "mcp cli agent 外部 claude cursor gemini codex stdio 命令行" },
  { section: "shortcuts", sectionLabel: "快捷键", title: "全局快捷键", desc: "查看素材浏览、导入、设置与灵动岛快捷操作", keywords: "快捷键 键盘 按键 shortcut 导入 设置" },
];
