// Demo mode: replays the recorded drawings in contracts/fixtures with their paired sources, so a
// live demo works with no agent and no network. The fixtures ship inside the packaged app
// (electron-builder copies them to resources/fixtures).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import type { Source, Spec } from "@shared/contracts";
import type { DemoReplay } from "@shared/ipc/channels";

export interface DemoItem {
  name: string;
  title: string;
}

/** Where the fixtures live: bundled next to the app when packaged, the repo's contracts/ in dev. */
export function fixturesDir(): string {
  return app.isPackaged ? join(process.resourcesPath, "fixtures") : join(app.getAppPath(), "../contracts/fixtures");
}

function readJson<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(join(fixturesDir(), ...parts), "utf8")) as T;
}

function pairs(): Record<string, string> {
  if (!existsSync(join(fixturesDir(), "pairs.json"))) return {};
  return readJson<{ pairs: Record<string, string> }>("pairs.json").pairs;
}

/** The demo menu: one item per spec fixture that has a paired source. Empty if the fixtures are missing. */
export function listDemos(): DemoItem[] {
  try {
    return Object.keys(pairs()).map((name) => ({ name, title: readJson<Spec>("specs", name).title }));
  } catch (error) {
    console.error("[demo]", error);
    return [];
  }
}

export function loadDemo(name: string): DemoReplay | null {
  const sourceName = pairs()[name];
  if (!sourceName) return null;
  return { name, spec: readJson<Spec>("specs", name), source: readJson<Source>("sources", sourceName) };
}
