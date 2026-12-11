// Quiz me, for the Study page: the main process asks the agent (the token stays here) to make
// questions from a saved lesson and to grade a learner's own words.
import type { GradeRequest, GradeResult, Quiz } from "@shared/contracts";
import type { AgentInfo, QuizAnswer } from "@shared/ipc/channels";
import type { LessonRecord } from "@shared/lessonRecord";
import { quizRequestOf } from "@shared/quiz";

const QUIZ_TIMEOUT_MS = 90_000;
const GRADE_TIMEOUT_MS = 45_000;

type Answer<T> = QuizAnswer<T>;

async function post<T>(info: AgentInfo, path: string, body: unknown, timeoutMs: number): Promise<Answer<T>> {
  try {
    const response = await fetch(`${info.baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-TuJie-Token": info.token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) return { error: "old-agent" };
    if (!response.ok) return { error: `agent ${response.status}` };
    return { ok: (await response.json()) as T };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { error: timedOut ? "timeout" : "offline" };
  }
}

export function makeQuiz(info: AgentInfo, record: LessonRecord): Promise<Answer<Quiz>> {
  return post<Quiz>(info, "/quiz", quizRequestOf(record), QUIZ_TIMEOUT_MS);
}

export function gradeAnswer(info: AgentInfo, request: GradeRequest): Promise<Answer<GradeResult>> {
  return post<GradeResult>(info, "/quiz/grade", request, GRADE_TIMEOUT_MS);
}
