module: components/ui/
level: L2
parent: CLAUDE.md
domains:
  basic: 基础展示（画廊 basic 分类）
  form: 表单输入（画廊 form 分类）
  nav: 导航与展示（画廊 nav 分类）
  overlay: 浮层与反馈（画廊 overlay 分类）
  ai: AI 对话（画廊 ai 分类）
  core: 图标 / 动效 / 定位基础层（非画廊条目）
members:
  # basic · 基础展示
  alert.tsx: components/ui 的行内提示条。图标单独着色，标题在上、描述在下、动作靠右。
  avatar.tsx: components/ui 的人像。图片缺失时回落首字母（name 取首字或 fallback 文本）；组内按距离衰减上浮（MOTION.avatar 320ms），单枚悬停放大 105%（MOTION.fast）。
  badge.tsx: components/ui 的状态小标。纯展示容器，可带 onPress 作可点标记。
  button.tsx: components/ui 的动作入口。触发型控件的默认形态，loading 时以 Spinner 覆盖内容保持宽度；ButtonFace 同形无按压，供 Menu/Popover 触发面。
  card.tsx: components/ui 的内容容器。16px 圆角、描边、xs/5 投影与顶部内高光（暗色转顶部白光）；各区内边距按同卡存在性联动收紧，CardFrame 为 muted 衬底承载叠放卡片。
  empty.tsx: components/ui 的空状态。容器纵距 80px；Media icon 变体带两页展开（旋转 10°、缩放 84%）的衬底方块；整体按 texts-reveal 错峰淡入上移（40ms 错峰，400ms smoothOut）。
  frame.tsx: components/ui 的框中框容器。外层 muted 衬底 4px 内衬，Panel 白面承载内容，悬停上浮 2px（250ms smoothOut）。
  group.tsx: components/ui 的同排控件组。子项直接相邻（内部钮须自带去角边 class），Text 段落作组内固定文本并带 MOTION.quick 过渡。
  input.tsx: components/ui 的单行输入。外框承担边框/底色/悬停提亮与柔边羽化聚焦环（focused/hovered 信号单源驱动，MOTION.panel 200ms smoothOut 过渡并尊重 reduceMotion）；autoFocus 供行内字段聚焦；UNSTYLED_FIELD_CLASS 为无框字段面共用类。
  kbd.tsx: components/ui 的键盘键帽。快捷键提示的最小单元，状态变更走 MOTION.quick 过渡。
  label.tsx: components/ui 的表单标签。14px 中等字重，与输入框配对使用，颜色/透明变更走 MOTION.quick 过渡。
  separator.tsx: components/ui 的分隔线。横向占满宽，纵向拉满高，颜色/透明变更走 MOTION.quick 过渡。
  skeleton.tsx: components/ui 的加载占位。muted 底以平台内置 pulse 键帧 2s 往返呼吸，phase 换算延迟错峰成波浪，尺寸由 class 给定。
  spinner.tsx: components/ui 加载态。支持 arc（默认 loader-circle 描边弧）与 ring（MIT svg-spinners 90-ring-with-bg 轨道环）双变体，统一 MOTION_LOOP.spin 线性旋转并尊重 reduceMotion。
  textarea.tsx: components/ui 的多行输入。最小高度 70px，尺寸档位控制内边距。
  # form · 表单输入
  autocomplete.tsx: components/ui 的自动补全。自由输入加建议列表，是 Combobox 的单选自由形态。
  checkbox-group.tsx: components/ui 的勾选组入口文件，与 Checkbox 本体同源。
  checkbox.tsx: components/ui 的勾选框。16px 方框，选中填主色白勾，不确定态为横杠；Group 纵向间距 12px。
  combobox.tsx: components/ui 的可搜索下拉。输入框形态触发（内高光投影），行内边距右 16px，弹出列表选中行带勾，支持多选。
  composer.tsx: components/ui 的对话输入框。20px 圆角阴影卡片、无聚焦环多行输入、左侧附件圆钮与模式下拉、右侧模型下拉与圆形发送钮，支持顶部悬浮跳转圆钮与底部提示；按钮与触发器统一 MOTION.quick 过渡与按压缩放，悬浮跳转钮淡入上移入场。
  field.tsx: components/ui 的表单骨架。Field 纵排标签-控件-说明-错误，禁用时标签 150ms 降透明；FieldError 出现时水平抖动 ±6px 并淡入。
  fieldset.tsx: components/ui 的字段分组。Legend 为分组标题（MOTION.quick 过渡），子项归 Field 排列。
  form.tsx: components/ui 的表单容器。承载一组 Field，提交动作由调用方接管。
  input-group.tsx: components/ui 的输入组合框。边框在外框，前/后附加件贴边，内嵌输入无边框。
  number-field.tsx: components/ui 的数字输入。减/值/加同行成框，值居中，步进行为在组件内钳制，容器与步进钮统一 MOTION.quick 过渡与按压缩放 95%。
  otp-field.tsx: components/ui 的验证码输入。单格 32px 圆角方框，整组横排；填数 200ms 弹入高亮，无效时整组抖动。
  radio-group.tsx: components/ui 的单选。Group 纵向 12px 间距并向 Radio 分发当前值；Radio 16px 圆框选中点。
  select.tsx: components/ui 的下拉单选。触发器为输入框形态（内高光投影），弹出层白面描边 lg/5 投影，选中行带 16px 勾，右侧双向箭头图标收 4px。
  slider.tsx: components/ui 的滑杆。24px 命中热区、8px 输入色底轨（左右内缩半个拇指宽）、info 蓝已选 range 段（端点对齐拇指中心，单值左侧补齐至轨道起点）与无描边纯白 26×18 拇指，仅过渡 transform 与 box-shadow（hover 1.1×、拖动 1.3×）确保位移跟手。
  switch.tsx: components/ui 的开关。36x18 轨道，20x16 椭圆拇指（sm/5 投影）250ms 位移，选中 info 蓝，未选输入色。
  # nav · 导航与展示
  accordion.tsx: components/ui 的折叠组。每项底边线，触发行 16px 纵距，面板走原生 Reveal 弹簧，展开箭头旋转 180°。
  breadcrumb.tsx: components/ui 的路径导航。muted-foreground 小字，当前页前景色，分隔符为右箭头图标。
  calendar.tsx: components/ui 的日历。按月份数定宽（252px/月），36px 格，选中日主色底白字，范围态中段 accent 底。
  collapsible.tsx: components/ui 的折叠容器。受控优先，未控内建信号；单项 Accordion 引擎驱动，面板走原生 Reveal 弹簧。
  date-picker.tsx: components/ui 的日期选择。输入框形态触发（日历图标在左，文字中等字重），弹出日历在触发框下方打开，白面（xl 圆角、lg/5 投影）。
  meter.tsx: components/ui 的计量条。8px 输入色轨道、主色填充（按值比例），500ms 宽度过渡（MOTION.fill）。
  pagination.tsx: components/ui 的页码导航。页码钮走 Button 形态（当前页 outline，其余 ghost），上一/下一页为 default 尺寸钮，含省略号收拢；统一 MOTION.quick 过渡与按压缩放 95%。
  progress.tsx: components/ui 的进度条。6px 圆角轨道、主色填充（按值比例），500ms 宽度过渡。
  scroll-area.tsx: components/ui 的滚动区。原生滚动面加细滚动条（滑块 MOTION.quick 过渡），内容最小宽为 0 防溢出。
  table.tsx: components/ui 的表格。横向可滚，外框描边圆角，行底边线，表头高 40px 灰底，行悬停/选中态走 MOTION.quick 过渡。
  tabs.tsx: components/ui 的标签页。default 为胶囊轨道与胶囊指示层（280ms 弹性滑移、sm/5 投影），text 无指示层且无悬停；文字色 150ms 过渡，选中态由组值驱动。
  toggle-group.tsx: components/ui 的切换组入口文件，与 Toggle 本体同源；组内项拼接合边并可统一尺寸/朝向。
  toggle.tsx: components/ui 的双态钮。描边可选，按下填 input 色；Group 管理多/单选集合。
  toolbar.tsx: components/ui 的工具条。白面描边圆角容器，组内控件横排，组间竖线分隔，容器状态变更走 MOTION.quick 过渡。
  # overlay · 浮层与反馈
  alert-dialog.tsx: components/ui 的确认框。与 Dialog 同门面但无右上关闭钮，取消钮关窗、确认钮由调用方接管，关闭态自动卸载子树。
  command.tsx: components/ui 的命令面板。顶部搜索行（共用无框字段类），中部分组列表（行纵距 6px），底部快捷键提示；Palette 为受控弹层并独占 ⌘K，关闭态自动卸载子树，Dialog 在其外包搜索触发器；弹窗体走 popupScale 0.96→1 缩放入场（250ms/150ms）。
  context-menu.tsx: components/ui 的右键菜单。与 Menu 共用行形态，triggerClass/triggerStyle 透传触发容器尺寸，ContextMenuSubTrigger 为被动行并带右箭头供子菜单悬停/点击展开。
  dialog.tsx: components/ui 的模态框。根组件管开关并汇总各区存在性，根 View 可传 class 承接宿主高度，Popup 承载白面圆角容器与关闭钮，关闭态自动卸载子树，弹窗体走 popupScale 0.96→1 缩放入场（250ms/150ms）。
  drawer.tsx: components/ui 的抽屉。按 position 四向贴边（默认底），抓手条绝对悬浮对应边，各区内边距联动，由原生 BaseSheet 滑入滑出。
  menu.tsx: components/ui 的下拉菜单。白面小圆角（lg/5 投影加顶部内高光），行高 28px，危险变体红字，勾选/单选行左侧 16px 打勾；触发面须为 ButtonFace 被动面。
  popover.tsx: components/ui 的浮层卡。白面描边圆角，内边距 16px，触发面由调用方传入且须为 ButtonFace 被动面；受控 open 显式传入时下发，未传保持原生非受控。
  preview-card.tsx: components/ui 的悬停卡片。hover 延迟打开，白面描边，内容由调用方排版。
  sheet.tsx: components/ui 的侧滑面板。Popup 按 side 贴边成面（lg/5 投影），inset 变体四周留白圆角，各区内边距联动，由原生 BaseSheet 滑入滑出。
  sidebar.tsx: components/ui 的侧栏。唯一侧栏真相源：260px 宽、顶部搜索与收起钮、固定主操作行、分组滚动列表（kubai 图标/圆点/头像前导，支持自定义图标色、行尾 Badge 标签与 hover 行内编辑钮，List 虚拟化）与底部用户区；open=false 时 200ms 收至 0 宽，支持 borderless 供 island 壳层无竖线嵌入。
  toast.tsx: components/ui 的通知门面。Provider 挂载全局栈；相同内容复用同一 ID，重复触发原地刷新不排队。
  tooltip.tsx: components/ui 的提示浮层。小字白面描边，悬停触发，内边距 8px 横向。
  # ai · AI 对话
  approval-card.tsx: components/ui 的命令确认卡。展示待执行命令及允许/拒绝双态操作，统一 MOTION.quick 过渡与按压缩放。
  citation.tsx: components/ui 的来源引用行。以编号胶囊展示引用列表与页码元信息，统一 MOTION.quick 过渡与按压缩放。
  code-block.tsx: components/ui 的代码块卡片。带文件名/语言顶栏与一键复制（接通 Clipboard.writeText），统一 MOTION.quick 过渡。
  context-meter.tsx: components/ui 的上下文计量条。按 65%/85% 阈值切换语义色并走 MOTION.fill 宽度过渡。
  diff-block.tsx: components/ui 的代码差异块。展示文件名、+N/-M 计数、红绿底色行与一键复制，统一 MOTION.quick 过渡。
  message-actions.tsx: components/ui 的消息操作条。提供复制（真剪贴板）、赞/踩切换与重试按钮，统一 MOTION.quick 过渡与按压缩放。
  thinking-reasoning.tsx: components/ui 的思考推理轨迹组件。live 模式下头部以 Spinner ring 变体提示思考中，逐条播放思考步骤；完成后收束为已思考状态并保留左侧细线可展开步骤列表，统一 MOTION.quick 过渡。
  todo-list.tsx: components/ui 的任务待办卡。沿用 Card 的 18px 圆角与明暗顶部内高光阴影，支持分组折叠、点击循环切换状态与 live 逐项推进（active 态复用 Spinner ring 变体，done 态延迟从左到右划线），与右侧工作区浮层同源。
  tool-call.tsx: components/ui 的工具调用行。展示状态点、工具名、目标、耗时与可展开输出详情，统一 MOTION.quick 过渡。
  # core · 图标 / 动效 / 定位基础层
  entrance.ts: components/ui 的过渡编排辅助层。把 transitions.dev 配方落到 NSGo AnimatedValue：enterValues/enterStyle（入场淡入上移缩放）、popupScale（模态 0.96→1 缩放）、shakeOn（错误抖动）、numberChange（数值微动），遵循 reduceMotion 直接落位。
  icon.tsx: components/ui 的图标层。主体经 nsgo-icons-kubai Go 包原生渲染（accent 语义：入参优先、语义色作 accent、中性色按 kubai 名哈希轮换官方六色 ICON_ACCENTS，hover 动效由包承载），23 枚功能件（含 MIT svg-spinners 的 ring-spinner）保留 currentColor 单色 Image 路径，旧 lucide 名经别名映射；接口 Icon/iconUri/hasIcon/ICON_NAMES/ICON_ACCENTS。
  icons-data.ts: components/ui 的图标名数据源。KUBAI_NAMES 2945 枚 kebab 名表，由 scripts/gen-kubai-symbols.mjs 自 nsgo-icons-kubai v0.1.0 生成，勿手改。
  motion.ts: components/ui 的动效令牌源。MOTION 各档含 value/ms/className：micro 80、quick 150、panel 200、fast 250、shake 280、avatar 320、panelClose/numberChange 350、panelOpen 400、fill 500；MOTION_LOOP 循环时长（状态点 1200、文字 1800、不定态 1500、骨架 2000、旋转 1000）；缓动 smoothOut/bounce/bounceStrong/easeOut；距离/缩放标尺。
  overlay.ts: components/ui 的浮层定位令牌源。GAP/EDGE 各 8px；下拉齐左、日历居中、浮层卡默认下方齐左、提示上方居中四组定位默认。
  utils.ts: components/ui 的基础层。所有组件文件以此拼接变体类名。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
