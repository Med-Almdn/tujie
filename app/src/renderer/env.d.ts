import type { HighlighterBridge, HomeBridge, OverlayBridge, PanelBridge } from "@shared/ipc/channels";

declare global {
  interface Window {
    tujie: PanelBridge;
    tujieOverlay: OverlayBridge;
    tujieHighlighter: HighlighterBridge;
    tujieHome: HomeBridge;
  }
}

export {};
