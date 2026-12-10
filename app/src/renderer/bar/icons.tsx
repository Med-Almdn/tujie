// Line icons for the toolbar: one stroke width, drawn on a 24-unit grid, coloured by the button.

type IconName =
  | "bulb"
  | "mic"
  | "pause"
  | "play"
  | "replay"
  | "details"
  | "close"
  | "sound"
  | "muted"
  | "send"
  | "chevron"
  | "check"
  | "board"
  | "gear"
  | "pen"
  | "prev"
  | "next";

const PATHS: Record<IconName, string> = {
  bulb: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3",
  pause: "M8 5v14 M16 5v14",
  play: "M7 4.5v15l12-7.5z",
  replay: "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4.5h4.5",
  details: "M4 6h16 M4 12h16 M4 18h10",
  close: "M6 6l12 12 M18 6L6 18",
  sound: "M4 9.5h3.5L12 5v14l-4.5-4.5H4z M16 9a4 4 0 0 1 0 6 M18.5 6.5a7.5 7.5 0 0 1 0 11",
  muted: "M4 9.5h3.5L12 5v14l-4.5-4.5H4z M16.5 9.5l5 5 M21.5 9.5l-5 5",
  send: "M5 12h13 M13 6l6 6-6 6",
  chevron: "M6 9l6 6 6-6",
  check: "M5 12.5l4.5 4.5L19 7",
  pen: "M4 20l4-1 11-11-3-3L5 16l-1 4z M14 6l3 3",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  prev: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  board: "M3.5 5h17v11.5h-17z M7 9h6 M7 12.5h9 M9 16.5l-2 3.5 M15 16.5l2 3.5",
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: "block" }}>
      <path
        d={PATHS[name]}
        fill={name === "play" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
