// [INPUT]: 无外部依赖
// [OUTPUT]: 导出文件夹图标选项 FOLDER_ICON_OPTIONS、颜色选项 FOLDER_COLOR_OPTIONS、默认图标 DEFAULT_FOLDER_ICON 与默认色板 DEFAULT_FOLDER_COLORS
// [POS]: curio/ 的文件夹外观预设数据层，供侧栏新建/编辑弹窗与 store 默认值共享。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const DEFAULT_FOLDER_ICON = "folder";

export interface FolderIconOption {
  name: string;
  label: string;
}

export const FOLDER_ICON_OPTIONS: FolderIconOption[] = [
  { name: "folder", label: "文件夹" },
  { name: "folder-open", label: "打开文件夹" },
  { name: "bookmark", label: "书签" },
  { name: "star", label: "星标" },
  { name: "image", label: "图片" },
  { name: "palette", label: "调色板" },
  { name: "code", label: "代码" },
  { name: "book", label: "书籍" },
  { name: "tag", label: "标签" },
  { name: "sparkles", label: "智能" },
  { name: "briefcase", label: "项目" },
  { name: "camera", label: "摄影" },
  { name: "music", label: "音乐" },
  { name: "heart", label: "收藏" },
  { name: "archive", label: "归档" },
  { name: "layers", label: "图层" },
  { name: "lightbulb", label: "灵感" },
  { name: "flame", label: "热门" },
  { name: "leaf", label: "自然" },
  { name: "globe", label: "网页" },
  { name: "paintbrush", label: "设计" },
  { name: "clapperboard", label: "影视" },
  { name: "rocket", label: "发布" },
  { name: "wand", label: "魔法" },
];

export interface FolderColorOption {
  hex: string;
  label: string;
}

export const FOLDER_COLOR_OPTIONS: FolderColorOption[] = [
  { hex: "#3b82f6", label: "蓝色" },
  { hex: "#06b6d4", label: "青色" },
  { hex: "#10b981", label: "绿色" },
  { hex: "#f59e0b", label: "琥珀色" },
  { hex: "#f97316", label: "橙色" },
  { hex: "#ef4444", label: "红色" },
  { hex: "#ec4899", label: "粉色" },
  { hex: "#8b5cf6", label: "紫色" },
  { hex: "#71717a", label: "灰色" },
];

export const DEFAULT_FOLDER_COLORS: string[] = FOLDER_COLOR_OPTIONS.map((c) => c.hex);
