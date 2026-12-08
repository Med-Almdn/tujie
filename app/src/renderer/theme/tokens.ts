// Design tokens: change a colour or size here and every renderer follows.
export const tokens = {
  color: {
    ink: "#1f2328",
    muted: "#59636e",
    surface: "#ffffff",
    subtle: "#f6f8fa",
    line: "#d0d7de",
    node: "#eef4ff",
    nodeBorder: "#3b6fd8",
    accent: "#3b6fd8",
    accentInk: "#ffffff",
    added: "#8a5cf6",
    highlight: "#ffb020",
    highlightFill: "rgba(255, 214, 102, 0.28)",
    speaking: "#fff4cc",
    good: "#1a7f37",
    error: "#c62828",
    /** Two series colours for side-by-side comparisons and plots. */
    series: ["#3b6fd8", "#d9822b"],
  },
  /** The toolbar: a dark floating bar; the explanation itself is drawn on the page. */
  /** The toolbar: dark glass, silver at the top, deep blue-teal below; blue accents. Opaque: Electron
   * cannot blur the page behind a window, and unblurred text showing through is hard to read. */
  bar: {
    surface:
      "linear-gradient(180deg, rgb(96, 101, 110) 0%, rgb(56, 64, 76) 48%, rgb(15, 42, 60) 100%)",
    /** Light catching the glass's top edge, and its darker bottom edge. */
    sheen: "inset 0 1px 0 rgba(255, 255, 255, 0.24), inset 0 -1px 0 rgba(0, 0, 0, 0.28)",
    border: "rgba(255, 255, 255, 0.16)",
    ink: "#f3f6f9",
    muted: "rgba(232, 238, 245, 0.64)",
    /** A glass control: a faint fill and a ring. */
    control: "rgba(255, 255, 255, 0.07)",
    controlBorder: "rgba(255, 255, 255, 0.17)",
    hover: "rgba(255, 255, 255, 0.15)",
    pressed: "rgba(255, 255, 255, 0.22)",
    accent: "#2f8fff",
    accentFill: "linear-gradient(180deg, #47a0ff 0%, #1b78f2 100%)",
    accentGlow: "0 4px 14px rgba(31, 128, 255, 0.40)",
    accentSoft: "rgba(47, 143, 255, 0.20)",
    live: "#ff5f6d",
    error: "#ff9a8f",
    shadow: "0 18px 44px rgba(4, 12, 24, 0.45), 0 3px 8px rgba(4, 12, 24, 0.30)",
    radius: 30,
    sheetRadius: 28,
    /** The light card the diagram, source and glossary sit on, inside the sheet. */
    sheet: "rgba(248, 250, 252, 0.97)",
    font: '"Segoe UI Variable Display", "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif',
  },
  /** The glass: a teacher's pen over the real document. */
  glass: {
    pen: "#d6336c",
    halo: "rgba(255, 255, 255, 0.92)",
    /** A faint sheet behind each note, so it reads over text, pictures or dark pages. */
    paper: "rgba(255, 255, 255, 0.9)",
    mark: "rgba(255, 212, 59, 0.38)",
    markNow: "rgba(255, 196, 0, 0.62)",
    /** A pink marker over a phrase that runs over several lines (word marks stay yellow). */
    highlighter: "rgba(214, 51, 108, 0.16)",
    handwriting: '"Ink Free", "Segoe Print", "Comic Sans MS", cursive',
    brush: 'KaiTi, STKaiti, "楷体", "Microsoft YaHei", serif',
  },
  font: {
    family: '"Segoe UI", "Microsoft YaHei", system-ui, sans-serif',
    mono: '"Cascadia Code", Consolas, "Courier New", monospace',
    size: { small: 11, body: 13, title: 16 },
  },
  node: { width: 120, height: 56, radius: 10, gap: 36 },
  space: { xs: 4, s: 8, m: 12, l: 16 },
  radius: 8,
} as const;

export const color = tokens.color;
