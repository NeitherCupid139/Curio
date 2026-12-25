// [INPUT]: 无运行时依赖（纯常量表）
// [OUTPUT]: 导出 OVERLAY_GAP/OVERLAY_EDGE 与 OVERLAY_DROPDOWN/OVERLAY_DATE_PICKER/OVERLAY_POPUP/OVERLAY_TOOLTIP 四组定位默认（placement/align/offset/margin）
// [POS]: components/ui 的浮层定位令牌源。锚定弹层一律在触发件外侧打开不遮挡：与触发件间距 GAP 8px、与窗口边缘最小距 EDGE 8px；下拉（Select/Combobox）下方与触发框齐左缘同宽，日历（DatePicker）下方水平居中于触发框，浮层卡（Popover/Menu/PreviewCard）下方齐左缘（调用方可改 placement/align，间距仍引此表），提示（Tooltip）上方水平居中。各组件 placement/align/offset/margin 一律引此表，禁散落数字与方向字面量。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

/** 触发件与弹层间距（px）：弹层始终让开触发框，不贴边、不遮挡。 */
export const OVERLAY_GAP = 8;

/** 弹层与窗口边缘最小距（px）。 */
export const OVERLAY_EDGE = 8;

/** 下拉类（Select/Combobox）：触发框下方、与触发框同宽齐左缘。 */
export const OVERLAY_DROPDOWN = { placement: "bottom", align: "start", offset: OVERLAY_GAP, margin: OVERLAY_EDGE } as const;

/** 日历（DatePicker）：触发框下方、水平居中于触发框（弹层宽于触发框时两侧等距）。 */
export const OVERLAY_DATE_PICKER = { placement: "bottom", align: "center", offset: OVERLAY_GAP, margin: OVERLAY_EDGE } as const;

/** 浮层卡（Popover/Menu/PreviewCard）默认：下方齐左缘；调用方传 placement/align 时仅方向覆盖，间距仍用 GAP/EDGE。 */
export const OVERLAY_POPUP = { placement: "bottom", align: "start", offset: OVERLAY_GAP, margin: OVERLAY_EDGE } as const;

/** 提示（Tooltip）：上方水平居中。 */
export const OVERLAY_TOOLTIP = { placement: "top", align: "center", offset: OVERLAY_GAP, margin: OVERLAY_EDGE } as const;
