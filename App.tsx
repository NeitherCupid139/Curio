// [INPUT]: 依赖 ./curio/CurioApp、./curio/native/desktop-shell、./curio/native/window-state、nsh 的 mount/platform 与 nsh/desktop 的 Window
// [OUTPUT]: 挂载 Curio 默认应用（主窗口 1440×900 隐藏标题栏保留红绿灯、关窗原生隐藏保活重开零空白 + 菜单栏托盘与透明刘海灵动岛）
// [POS]: NSH 应用入口（window model v2）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount, platform } from "nsh";
import { Window } from "nsh/desktop";
import { CurioApp } from "./curio/CurioApp";
import { DesktopShell } from "./curio/native/desktop-shell";
import { hideMainWindow } from "./curio/native/window-state";

const TITLE_BAR_HEIGHT = platform.os === "macos" ? 56 : 38;
const TITLE_BAR_OPTIONS =
  platform.os === "macos"
    ? ({
        style: "hidden",
        height: TITLE_BAR_HEIGHT,
        controls: "system",
        // Concentric with macOS 26/27 corner radius and optically centered (y=20 + 7 = 27px)
        // across both the 56px sidebar header and the 6px-inset 42px center island TopBar.
        controlsOffset: { x: 20, y: 20 },
      } as const)
    : ({ style: "hidden", height: TITLE_BAR_HEIGHT, controls: "system" } as const);

function Root() {
  return (
    <>
      <Window
        id="main"
        kind="normal"
        title="Curio"
        closeOnPress={false}
        onClosePress={() => hideMainWindow()}
        defaultSize={{ width: 1440, height: 900 }}
        defaultPosition="center"
        minSize={{ width: 920, height: 600 }}
        titleBar={TITLE_BAR_OPTIONS}
        closable
        minimizable
        maximizable
        resizable
        restoreBounds
      >
        <CurioApp />
      </Window>
      <DesktopShell />
    </>
  );
}

mount(Root);
