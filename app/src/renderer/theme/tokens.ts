// Design tokens: change a colour or size here and every renderer follows.
/** The palette: a premium dark UI, about 60% charcoal, 30% midnight blue, 10% white and accents. */
const palette = {
  charcoal: "#181818",
  midnight: "#244671",
  white: "#F3F3F3",
  gray: "#D5D5D5",
  steel: "#51709C",
  glassGray: "#797980",
  graphite: "#535353",
  sage: "#A1C2A1",
  gold: "#887228",
  red: "#76474E",
} as const;

export const tokens = {
  palette,
  /** The details card (diagram, source, glossary): soft white on graphite-charcoal, steel-blue accents. */
  color: {
    ink: palette.white,
    muted: palette.gray,
    surface: "#2f2f30",
    subtle: "#3a3a3c",
    line: palette.graphite,
    node: palette.midnight,
    nodeBorder: "#6f8db8",
    /** Fills under accentInk (5:1); use accentText for accent-coloured words. */
    accent: palette.steel,
    accentInk: "#ffffff",
    accentText: "#a3bbdc",
    added: "#a78bfa",
    highlight: "#ffb020",
    highlightFill: "rgba(255, 214, 102, 0.28)",
    /** The element being spoken: a dark, muted-gold wash. */
    speaking: "#4a3f1c",
    good: palette.sage,
    /** Muted red, lifted so it reads as text on the dark card. */
    error: "#e3a3ac",
    /** Two series colours for side-by-side comparisons and plots. */
    series: ["#8fb0da", "#d2b660"],
  },
  /** The toolbar: a pane of dark glass. The page shows through a smoky tint (Electron cannot blur what is
   * behind a window, so the tint is dark enough to keep the text readable); light catches the top edge,
   * and a blue glow sits in the lower corner, like on the logo's tile. */
  bar: {
    surface:
      "radial-gradient(70% 160% at 92% 130%, rgba(47, 128, 255, 0.42) 0%, rgba(47, 128, 255, 0) 62%), " +
      "linear-gradient(180deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.07) 42%, rgba(255, 255, 255, 0.02) 100%), " +
      "rgba(20, 22, 28, 0.86)",
    /** Text over the glass keeps a soft dark halo, so it reads over whatever is behind. */
    textShadow: "0 1px 2px rgba(0, 0, 0, 0.55)",
    /** Light catching the glass's top edge, and its darker bottom edge. */
    sheen:
      "inset 0 1px 0 rgba(255, 255, 255, 0.50), inset 0 -1px 0 rgba(255, 255, 255, 0.08), inset 0 0 18px rgba(255, 255, 255, 0.05)",
    border: "rgba(255, 255, 255, 0.24)",
    ink: palette.white,
    /** Secondary text: light gray, softened (still above 4.5:1 on the bar). */
    muted: "rgba(213, 213, 213, 0.74)",
    /** A glass control: a faint steel-blue fill and a ring. */
    control: "rgba(255, 255, 255, 0.09)",
    controlBorder: "rgba(255, 255, 255, 0.22)",
    controlSheen: "inset 0 1px 0 rgba(255, 255, 255, 0.28)",
    hover: "rgba(255, 255, 255, 0.18)",
    pressed: "rgba(81, 140, 230, 0.45)",
    accent: "#8aa8d2",
    accentInk: "#ffffff",
    accentFill: "linear-gradient(180deg, #5a7ba6 0%, #4a6892 100%)",
    accentGlow: "0 4px 14px rgba(36, 70, 113, 0.60)",
    accentSoft: "rgba(81, 112, 156, 0.26)",
    accentSoftBorder: "rgba(141, 168, 206, 0.45)",
    accentSoftInk: "#c6d5ea",
    /** Status: sage = ok, gold = busy or warning, red = error or recording (lifted to read on the bar). */
    ok: palette.sage,
    busy: "#c9ab52",
    live: "#d0808b",
    error: "#e8a9b1",
    shadow: "0 14px 36px rgba(0, 0, 0, 0.38), 0 2px 6px rgba(0, 0, 0, 0.25)",
    radius: 30,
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
