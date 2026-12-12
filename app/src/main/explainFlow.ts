// The explain hotkey: probe the selected text, freeze the screen, let the user drag a box,
// then hand the selection to the panel. One run at a time.
import { app, screen, type BrowserWindow } from "electron";
import type { AppConfig } from "@shared/appConfig";
import { isUsableSelection, placeBar } from "@shared/geometry";
import { Channels, type SelectionCaptured, type UiLanguage } from "@shared/ipc/channels";
import { captureDisplay, cropSelection, inkMapOf, screenContextJpeg } from "./capture";
import { probeSelectedText } from "./clipboardProbe";
import type { Highlighter } from "./highlighter";
import { displayRectToPhysical } from "./screenCoords";
import type { SettingsStore } from "./settings";
import type { WindowsHelper } from "./windowsHelper";
import { selectRegion } from "./windows";

/** "Same as Windows": the system's language (Chinese for any zh locale, else English). */
function systemLanguage(): UiLanguage {
  return app.getLocale().toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface ExplainFlowDeps {
  panel: BrowserWindow;
  helper: WindowsHelper;
  highlighter: Highlighter;
  settings: SettingsStore;
  config: AppConfig;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ExplainFlow {
  private busy = false;

  constructor(private readonly deps: ExplainFlowDeps) {}

  async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.explain();
    } catch (error) {
      console.error("[explain]", error);
    } finally {
      this.busy = false;
    }
  }

  private async explain(): Promise<void> {
    const { panel, helper, highlighter, settings, config } = this.deps;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const panelWasVisible = panel.isVisible();

    // Keep TuJie itself out of the probe and the screenshot.
    highlighter.clear();
    if (panelWasVisible) {
      panel.hide();
      await wait(80);
    }

    const documentHint = await helper.foregroundTitle();
    const clipboardText = config.clipboardProbe.enabled
      ? await probeSelectedText(helper, config.clipboardProbe.timeoutMs)
      : null;
    const screenshot = await captureDisplay(display);

    const rect = await selectRegion(display, screenshot.toDataURL(), settings.get().language ?? systemLanguage());
    if (!rect || !isUsableSelection(rect)) {
      if (panelWasVisible) panel.show();
      return;
    }

    const crop = cropSelection(screenshot, rect, display);
    // The glass writes light notes (dark areas are no place for them); the board's notes sit on
    // dark sheets, so a viewer's flat grey margin is room for them.
    highlighter.setInk(display.id, inkMapOf(screenshot, display), inkMapOf(screenshot, display, true));
    const selection: SelectionCaptured = {
      clipboardText,
      cropPngBase64: crop.toPNG().toString("base64"),
      screenJpegBase64: config.screenContext.enabled
        ? screenContextJpeg(screenshot, rect, display, config.screenContext.maxWidth).toString("base64")
        : null,
      screenRect: displayRectToPhysical(rect, display),
      documentHint,
    };

    const [width, height] = panel.getSize() as [number, number];
    panel.setBounds(placeBar(display.workArea, { width, height }));
    panel.webContents.send(Channels.selectionCaptured, selection);
    panel.show();
    // The bar now asks what to explain: give it the keyboard.
    panel.focus();
  }
}
