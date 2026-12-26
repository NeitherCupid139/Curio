module: curio/
level: L2
parent: CLAUDE.md
members:
  CurioApp.tsx: Curio 参考素材库主工作台入口，外包 ThemeScope 动态主题作用域，沿用三栏岛屿壳层，挂载全局 ItemActionDialogs，集成全窗口拖放直存、快捷键（⌘V/⌘O/⌘,/Space/⌘J/⌘K/⇧⌘S/I/←/→/Esc）与快速跳转
  store.ts: 响应式素材库状态机，封装 SQLite WAL + FTS5 增量持久化与大库分页窗口（>5,000 项自动切换 O(可视窗口) 分页，<=5,000 项内存反应式 + 增量 SQLite 写与 FTS5 检索）、双档缩略图补齐与磁盘 LRU/孤儿回收、waitLibraryVersion 跨进程同步、O(1) ID 索引与相似结果记忆化、四层剪贴板/拖放直存、AI 分类与内置图片工具
  i18n.ts: 五语国际化引擎（zh-CN / zh-TW / en / ja / ko，经 curio/native 按当前语言单份按需加载词典，避免五语全量常驻 JS 堆），导出 locale/applyLocale/t/themeDisplayName/providerPresetLabel
  types.ts: 前端领域模型与视图筛选类型契约，与 internal/curiocore/models.go 严格对齐
  seedData.ts: 空库初始状态与 OpenAI 兼容 VLM 默认配置
  folderPresets.ts: 文件夹外观预设，含可选图标列表、颜色色板与默认图标/色板
  settingsData.ts: 设置页静态常量，含 16 个主流 VLM 服务商分组预设（国际/国内/聚合/本地/自定义）、协议模式选项、快捷键表、左侧分类导航、分段选项与设置搜索索引
  themes.ts: 多主题色板真相源，定义 10 套双模式（浅/深）语义色板与设置页渐变预览元数据，导出 themeToJSON 供 ThemeScope 解析
  theme.ts: 响应式多主题语义令牌代理层 C 与运行时状态（colorSchemeMode/themeId），默认 neutral 映射 theme.yaml，其余主题实时返回双模式色板
  components/Sidebar.tsx: 左侧导航栏装配层，复用 UiSidebar 骨架，含素材库系统视图、用户/AI 文件夹（AI 创建项带徽标，按自定义图标色渲染且悬停可编辑）、新建/编辑文件夹弹窗（名称、图标与颜色选择）与底部设置按钮
  components/TopBar.tsx: 单行顶栏，含侧栏展开钮、视图标题与计数、搜索框、筛选、排布与排序双行视图菜单（待审核视图附带转盘模式）、信息卡片/纯图模式与右侧详情栏开关
  components/BottomBar.tsx: 主画布底栏，含素材计数、居中缩放滑杆控制，未分类视图右下角提供「全部 AI 识别」及进度，待审核视图右下角提供「全部采纳」一键批处理
  components/FilterBar.tsx: 多维筛选条，支持图片（PNG/JPEG/WEBP/GIF/HEIC/AVIF/TIFF/SVG）、视频（MP4/MOV/M4V/WEBM）、3D 模型（GLB/GLTF/OBJ/STL）与设计稿（FIGMA/PSD）、构图比例与主色调色板过滤
  components/MasonryGrid.tsx: 主画布画廊，瀑布流与网格共享扁平绝对定位舞台、二分窗口化虚拟滚动（O(log N + K)），主窗隐藏驻留托盘时释放卡片视图，列表视图支持平滑位移缩放，仅在待审核视图显示待审角标，支持收藏星标切换与置顶、右键菜单与原地共享元素放大
  components/ItemContextMenu.tsx: 共享素材右键上下文菜单，覆盖预览、收藏置顶、AI 整理、采纳建议、查看详情、图片工具、重命名、移动到文件夹子菜单（含移至未分类与新建并移入）、设置分类、管理标签、复制子菜单、访达定位、来源打开与删除确认
  components/ItemActionDialogs.tsx: 全局单例素材操作弹窗宿主，承载重命名、多选分类、管理标签、新建文件夹并移入与移除确认 AlertDialog，由 ItemContextMenu 与 InfoPanel 共享驱动
  components/InspectorSidebar.tsx: 右侧检查器薄壳容器，常规视图切换 InfoPanel / SimilarPanel / ToolsPanel，infoOnly 模式隐藏顶部页签直出 InfoPanel
  components/InfoPanel.tsx: 检查器信息页签，只读展示标题、AI 整理与建议、标签、分类、备注、主色与文件信息，标题/分类/标签复用全局 ItemActionDialogs，备注与来源链接保留局部 Dialog 编辑
  components/SimilarPanel.tsx: 检查器相似页签，双列视觉图卡网格展示色彩与语义匹配度百分比，支持 ItemContextMenu 右键操作
  components/ToolsPanel.tsx: 检查器工具页签，顶部图标化「新版本/新素材」分段切换器，四分区涵盖比例与自定义 X/Y/W/H 裁剪、旋转翻转、亮度/对比度/色相/模糊/锐化调色与灰度反相滤镜、等比缩放与锁比例自定义像素、圆角留白画框、压缩/转格式与清 EXIF，支持前后体积对比与版本快照切换
  components/ImageDetailStage.tsx: 画布原地共享元素放大舞台（非弹窗），顶部集成返回、可点击弹出带缩略图版本历史 Popover 的标题区、收藏/AI 整理与右侧详情开关，图片挂载 ItemContextMenu 右键菜单与缩放滑杆，3D 模型独立挂载原生 GPU 4× MSAA ModelViewer 查看器，视频使用原生播放器居中适配播放，底部左侧标签与右侧分段切图按钮
  components/ModelViewer.tsx: 内置原生 GPU 3D 模型查看器，基于 NSH gpuView 与 Rust nsh-gpu/wgpu（4× 硬件 MSAA + Studio IBL PBR，零 WebView），支持 GLB/glTF/OBJ/STL 拖拽轨道旋转、滚轮与捏合缩放、预设视角、白模（C）与抗锯齿线框（W）切换及几何统计
  components/ImportDialog.tsx: 多源素材采集弹窗（本地多图/视频/.fig、文件夹扫描、macOS 区域截图、剪贴板与远程图片/视频/Figma URL）
  components/Carousel.tsx: 移植自 MIT 许可 Bencho Carousel 的无尽 3D 环形转盘组件，保留完整物理调优注释，映射 Curio 主题令牌，支持拖拽惯性甩动、自然悬浮漂移与按压 3D 倾斜
  components/MorphSlider.tsx: 全屏无黑边 GPU 融化（melt）轮播图组件，采用 NSGo 原生 WGSL ShaderTransition 实现噪波融化、RGB 色差分离、呼吸动效、拖拽切卡与毛玻璃导航控件
  components/ReviewDeck.tsx: 待审核工作台，占满全区域的融化 MorphSlider 舞台（仅通过放大按钮预览）+ 无阴影扁平一体式底部操作栏（标签/文件夹/放大/撤销 | 采纳/忽略 | AI 重识别），详情与建议由右侧纯信息 InspectorSidebar 承载
  components/OnboardingOverlay.tsx: 极简原生居中三步引导舞台（56px 红绿灯避让顶栏含语言 Select 与进度胶囊、Step 1 明暗与 10 套实时换肤主题矩阵、Step 2 三列快捷采集卡与快捷键、Step 3 可选 AI 接口配置与固定操作底栏），空库自动弹出，支持从设置页通用栏重新查看
  components/SettingsDialog.tsx: 双栏 macOS 风格设置弹窗（左侧搜索与六区导航 + 右侧标题与圆角分组卡片），语言切换采用 Select 下拉菜单，AI 分类委托 AISettingsPanel，云盘备份委托 BackupSettingsPanel，收敛外观（跟随系统/浅色/深色与 10 套主题卡片网格）、素材库与缩略图磁盘缓存面板（双档占用统计/LRU 上限/旧图压缩/清理与重建）、云盘备份、重新查看引导入口与快捷键速查，支持跨区设置搜索
  components/AISettingsPanel.tsx: AI 分类设置面板，提供分组服务商选择器（已配置项绿点提示）、每服务商独立 API Key/Base URL/Model/协议持久化（OpenAI 兼容与 Responses API 双协议）、本地免密支持、分类行为开关与连通测试
  components/BackupSettingsPanel.tsx: 云盘备份设置面板，支持 iCloud 云盘、谷歌云盘、OneDrive 本机自动探测与手动选目录连接、立即增量备份、自动定时策略与历史快照恢复
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
