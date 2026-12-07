import { join } from "node:path";
import { Menu, Tray, nativeImage } from "electron";
import type { UiLanguage } from "@shared/ipc/channels";

export interface TrayActions {
  explain: () => void;
  showPanel: () => void;
  setLanguage: (language: UiLanguage) => void;
  quit: () => void;
}

export interface TrayHandle {
  tray: Tray;
  /** Rebuilds the menu, e.g. after the language changed. */
  refresh: () => void;
}

export function createTray(actions: TrayActions, language: () => UiLanguage | null, hotkey: string): TrayHandle {
  const icon = nativeImage.createFromPath(join(__dirname, "../../resources/icon.png"));
  const tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("图解 TuJie");

  const rebuild = () => {
    const current = language();
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Explain a selection (${hotkey.replace("CommandOrControl", "Ctrl")})`, click: actions.explain },
        { label: "Show panel", click: actions.showPanel },
        { type: "separator" },
        {
          label: "Language / 语言",
          submenu: [
            { label: "中文", type: "radio", checked: current === "zh", click: () => actions.setLanguage("zh") },
            { label: "English", type: "radio", checked: current === "en", click: () => actions.setLanguage("en") },
          ],
        },
        { type: "separator" },
        { label: "Quit TuJie", click: actions.quit },
      ]),
    );
  };
  rebuild();
  tray.on("click", actions.showPanel);
  return { tray, refresh: rebuild };
}
