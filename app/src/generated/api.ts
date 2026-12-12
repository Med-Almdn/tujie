/* Generated from contracts/ by scripts/codegen-ts.mjs. Do not edit. */

/**
 * Screen rectangle in pixels: [x1, y1, x2, y2].
 *
 * @minItems 4
 * @maxItems 4
 */
export type Box = [number, number, number, number];
export type Language = "zh" | "en";

/**
 * HTTP request and response bodies of the agent service.
 */
export interface Api {
  [k: string]: unknown;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "ExplainRequest".
 */
export interface ExplainRequest {
  screen_rect: Box;
  crop_png_base64?: string | null;
  /**
   * The whole display at selection time, scaled down, with the selection outlined: context for the vision model. Read once, never stored.
   */
  screen_jpeg_base64?: string | null;
  clipboard_text?: string | null;
  question?: string | null;
  language_override?: Language | null;
  /**
   * Window title, used to group selections by document.
   */
  document_hint?: string | null;
  /**
   * Earlier lessons in this conversation (the Study window's thread), oldest first.
   *
   * @maxItems 6
   */
  earlier?:
    | []
    | [EarlierLesson]
    | [EarlierLesson, EarlierLesson]
    | [EarlierLesson, EarlierLesson, EarlierLesson]
    | [EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson]
    | [EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson]
    | [EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson, EarlierLesson];
  /**
   * Draw again instead of reusing a cached drawing; the new one replaces it.
   */
  fresh?: boolean;
}
/**
 * A lesson the learner already had in this conversation: the new one builds on it.
 *
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "EarlierLesson".
 */
export interface EarlierLesson {
  title: string;
  question?: string | null;
  /**
   * Its boards' titles, in order.
   *
   * @maxItems 12
   */
  boards?:
    | []
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string]
    | [string, string, string, string, string, string]
    | [string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string, string, string];
  /**
   * What it ended on: its last board's last words.
   */
  takeaway?: string | null;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "ExplainAccepted".
 */
export interface ExplainAccepted {
  request_id: string;
  /**
   * Path of the WebSocket to read events from.
   */
  stream_path: string;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "HealthResponse".
 */
export interface HealthResponse {
  status: "ok";
  version: string;
  protocol_version: number;
}
/**
 * A follow-up on a finished explanation. Answered like /explain: returns ExplainAccepted. kind 'aside': a question asked in the middle of a lesson; answered as a new board of that lesson, without stopping it.
 *
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "FollowupRequest".
 */
export interface FollowupRequest {
  /**
   * The explanation being followed up.
   */
  request_id: string;
  kind: "example" | "question" | "language" | "aside";
  question?: string | null;
  language?: Language | null;
  /**
   * aside: the lesson board the learner was on when they asked. The answer is written as a new board after it, in the same lesson, and the lesson goes on.
   */
  after_board?: string | null;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "VoiceRequest".
 */
export interface VoiceRequest {
  audio_base64: string;
  mime_type: string;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "VoiceResult".
 */
export interface VoiceResult {
  text: string;
  language: Language;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "GlossaryResponse".
 */
export interface GlossaryResponse {
  document_id: string;
  entries: GlossaryEntry[];
}
export interface GlossaryEntry {
  en: string;
  zh: string;
}
/**
 * A board of the lesson, as the quiz is made from it.
 *
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "QuizBoard".
 */
export interface QuizBoard {
  title: string;
  /**
   * What was said on it.
   */
  said?: string;
  /**
   * What was written on it.
   *
   * @maxItems 60
   */
  lines?: string[];
}
/**
 * Make a few questions that check the lesson was understood.
 *
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "QuizRequest".
 */
export interface QuizRequest {
  title: string;
  goal?: string | null;
  language: Language;
  /**
   * @minItems 1
   * @maxItems 12
   */
  boards:
    | [QuizBoard]
    | [QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard, QuizBoard]
    | [
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard
      ]
    | [
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard,
        QuizBoard
      ];
  count?: number;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "QuizQuestion".
 */
export interface QuizQuestion {
  id: string;
  kind: "choice" | "short" | "numeric";
  prompt: string;
  /**
   * For kind choice: the options, one of them the answer.
   *
   * @maxItems 5
   */
  choices?:
    | []
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string];
  /**
   * The right answer: a choice's text, a number, or a model answer.
   */
  answer: string;
  /**
   * Why it is the answer, shown after answering.
   */
  explain: string;
  /**
   * The board it checks (0-based).
   */
  board?: number | null;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "Quiz".
 */
export interface Quiz {
  /**
   * @minItems 1
   * @maxItems 5
   */
  questions:
    | [QuizQuestion]
    | [QuizQuestion, QuizQuestion]
    | [QuizQuestion, QuizQuestion, QuizQuestion]
    | [QuizQuestion, QuizQuestion, QuizQuestion, QuizQuestion]
    | [QuizQuestion, QuizQuestion, QuizQuestion, QuizQuestion, QuizQuestion];
}
/**
 * Grade a learner's own words against a question's model answer.
 *
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "GradeRequest".
 */
export interface GradeRequest {
  language: Language;
  prompt: string;
  expected: string;
  explain?: string;
  answer: string;
}
/**
 * This interface was referenced by `Api`'s JSON-Schema
 * via the `definition` "GradeResult".
 */
export interface GradeResult {
  verdict: "right" | "partly" | "wrong";
  /**
   * One or two sentences to the learner.
   */
  feedback: string;
}
