// [INPUT]: 依赖 nsgo 的 signal/Text/token/View、components/ui 的 Button/Dialog/DialogPopup/Icon/Input、../i18n、../store 与 ../theme
// [OUTPUT]: 导出 ImportDialog（支持本地多图选择、文件夹批量导入、区域截图、剪贴板导入与远程图片链接收藏）
// [POS]: curio/components 的采集导入弹窗，由 ⌘O 快捷键或空态引导触发。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View } from "nsh";
import { Button } from "../../components/ui/button";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { t } from "../i18n";
import type { CurioStore } from "../store";
import { C, FONT } from "../theme";

export function ImportDialog(props: { store: CurioStore }) {
  const { store } = props;
  const urlInput = signal("");

  const runAndClose = (fn: () => Promise<unknown>) => {
    store.importDialogOpen.set(false);
    void fn();
  };

  return (
    <Dialog open={store.importDialogOpen()} onOpenChange={(o) => store.importDialogOpen.set(o)}>
      <DialogPopup class="max-w-[520px] p-5">
        <View class="flex flex-col gap-4">
          <View class="flex flex-col gap-1">
            <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>
              {t("import.title")}
            </Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>
              {t("import.desc")}
            </Text>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <ImportTile
              icon="image-plus"
              title={t("import.localFilesTitle")}
              desc={t("import.localFilesDesc")}
              onPress={() => runAndClose(store.importLocalFiles)}
            />
            <ImportTile
              icon="folder-open"
              title={t("import.localFolderTitle")}
              desc={t("import.localFolderDesc")}
              onPress={() => runAndClose(store.importLocalFolder)}
            />
            <ImportTile
              icon="crop"
              title={t("import.regionTitle")}
              desc={t("import.regionDesc")}
              onPress={() => runAndClose(store.captureScreenRegion)}
            />
            <ImportTile
              icon="clipboard-paste"
              title={t("import.clipboardTitle")}
              desc={t("import.clipboardDesc")}
              onPress={() => runAndClose(store.importFromClipboard)}
            />
          </View>

          <View style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.border }}>
            <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "600", color: C.text }}>
              {t("import.remoteTitle")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Input
                  size="sm"
                  value={urlInput()}
                  onChange={(v) => urlInput.set(v)}
                  placeholder={t("import.remotePlaceholder")}
                  onSubmit={() => {
                    if (urlInput().trim()) {
                      void store.importRemoteURL(urlInput().trim());
                      urlInput.set("");
                    }
                  }}
                />
              </View>
              <Button
                size="sm"
                onPress={() => {
                  if (urlInput().trim()) {
                    void store.importRemoteURL(urlInput().trim());
                    urlInput.set("");
                  }
                }}
              >
                {t("import.remoteAction")}
              </Button>
            </View>
          </View>
        </View>
      </DialogPopup>
    </Dialog>
  );
}

function ImportTile(props: { icon: string; title: string; desc: string; onPress: () => void }) {
  return (
    <View
      role="button"
      onPress={props.onPress}
      style={{
        width: "48%",
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.sidebar,
        gap: 6,
      }}
    >
      <Icon name={props.icon} size={18} color={token("foreground")} />
      <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text }}>
        {props.title}
      </Text>
      <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text2 }}>
        {props.desc}
      </Text>
    </View>
  );
}
