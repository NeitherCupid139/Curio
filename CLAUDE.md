project: Curio - NSH TSX 应用（跨平台原生视觉参考素材库，复刻 Refto 核心体验，优先使用 NSH 内置能力，二进制媒体/Kubai 图标/独立 MCP·CLI 由精简 Rust nshm 模块承载）
stack: NSH 0.11.0 + TSX + Tailwind 类 + Rust (curio-native nshm + curio-cli)

directory:
  curio/: 视觉参考素材库主工作台（CurioApp、store、types、i18n、themes/theme、native/ 纯 NSH 服务层与 components/ 21 个界面组件）
  curio/native/: 优先纯 NSH/TS 实现的平台服务层（desktop-shell.tsx 菜单栏 Tray 与全局拖拽自动浮现的屏幕顶部拖拽胶囊 Window、fetch VLM 客户端、ETag GitHub 更新器、五语词典与服务商图标资源、fs/promises 与 FileDialog/revealPath/openUrl、ThemeScope 包装与 curio-native 调用门面）
  ext/curio-native/: 精简 Rust nshm 模块（db.rs 基于 bundled SQLite WAL + FTS5 trigram 索引库引擎与 library.json 无损自动迁移、kubai.rs/kubai_data.rs 98 枚分层着色矢量图标组件 KubaiIcon 及静息缓存、model_viewer.rs 基于 nsh-gpu/wgpu 的 4× MSAA PBR/白模/线框 3D 渲染器与 GLB/glTF/OBJ/STL 解析、SHA-256 哈希、主色提取、双档 240px/480px 缩略图与磁盘 LRU/孤儿 GC、图片处理工具、大文件原子写与目录拷贝、macOS 区域截图、全局拖拽板感知、主动内存回收 trimMemory、Dock 显隐切换与孤儿宿主空窗清理、剪贴板图片导出、.fig/视频缩略图提取、kqueue 外部变更监听与 src/bin/curio-cli.rs 独立 MCP/CLI）
  components/ui/: 组件库源码（66 个 tsx 组件 + 5 个支撑 ts 文件，图标经 KubaiIcon 原生渲染，ToastProvider 为纯 NSH TSX 实现）
  assets/: 应用图标、DMG 背景与 assets/locales/（五语 JSON 词典与 AI 服务商图标）
  scripts/: 静态检查、内存/CPU 回归门禁（perf-gate.mjs）与发布脚本

config:
  nsh.json: 应用元数据（Curio / dev.curio.app / 0.3.0）、entry App.tsx、主题 cssVars 与 ext/curio-native 本地依赖
  tsconfig.json: 继承 .nsh/tsconfig.json，覆盖 App.tsx、curio/ 与 components/ui/
  App.tsx: 默认入口，经 nsh mount() 同时挂载 CurioApp 与 DesktopShell
