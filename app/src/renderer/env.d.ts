import type { BoardBridge, ExportBridge, HighlighterBridge, HomeBridge, OverlayBridge, PanelBridge } from "@shared/ipc/channels";

declare global {
  interface Window {
    tujie: PanelBridge;
    tujieOverlay: OverlayBridge;
    tujieHighlighter: HighlighterBridge;
    tujieHome: HomeBridge;
    /** Only in the hidden window that draws boards for export. */
    tujieExport?: ExportBridge;
    tujieBoard: BoardBridge;
  }
}

export {};
