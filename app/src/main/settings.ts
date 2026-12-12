import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app, safeStorage } from "electron";
import type { ModelSettings, Settings, UiLanguage } from "@shared/ipc/channels";
import { LOCAL_SERVERS, PROVIDERS } from "@shared/providers";

export const DEFAULT_MODEL: ModelSettings = {
  mode: "default",
  provider: PROVIDERS[0]!.id,
  baseUrl: PROVIDERS[0]!.baseUrl,
  textModel: "",
  localUrl: LOCAL_SERVERS[0].baseUrl,
  localModel: LOCAL_SERVERS[0].example,
};

/** Model names older versions filled in when a provider was picked. */
const PREFILLED_MODELS = new Set([
  "gpt-4o-mini",
  "deepseek-chat",
  "moonshot-v1-8k",
  "anthropic/claude-sonnet-4.5",
  "qwen-plus",
  "glm-4-plus",
]);

type Stored = Omit<Settings, "apiKey"> & { apiKeyEncrypted: string | null };

const DEFAULTS: Stored = {
  language: null,
  voiceOutput: true,
  model: DEFAULT_MODEL,
  historyEnabled: true,
  historyDir: null,
  apiKeyEncrypted: null,
};

/** User settings, saved as JSON in the app's user-data folder. The API key is encrypted with
 * the system's keychain (DPAPI on Windows) and never sent to a renderer: only whether one is
 * set and its last characters. */
export class SettingsStore {
  private stored: Stored;
  private readonly path = join(app.getPath("userData"), "settings.json");
  private readonly listeners = new Set<(settings: Settings) => void>();
  /** No settings file yet: TuJie runs for the first time on this computer. */
  readonly firstRun = !existsSync(this.path);

  constructor() {
    const read = this.read();
    const model = { ...DEFAULT_MODEL, ...(read.model ?? {}) };
    // A preset that was removed (DashScope, Zhipu): back to the default preset's address.
    if (!PROVIDERS.some((p) => p.id === model.provider)) {
      model.provider = DEFAULT_MODEL.provider;
      model.baseUrl = DEFAULT_MODEL.baseUrl;
    }
    // The model box starts empty: a name the app used to fill in for a preset is cleared.
    if (PREFILLED_MODELS.has(model.textModel)) model.textModel = "";
    this.stored = { ...DEFAULTS, ...read, model };
  }

  get(): Settings {
    const { language, voiceOutput, model, historyEnabled, historyDir } = this.stored;
    const key = this.apiKey();
    return {
      language,
      voiceOutput,
      model: { ...model },
      historyEnabled,
      historyDir,
      apiKey: { set: key !== null, hint: key ? key.slice(-4) : "" },
    };
  }

  set(patch: Partial<Omit<Settings, "apiKey">>): Settings {
    const clean = pick(patch);
    this.stored = { ...this.stored, ...clean, model: { ...this.stored.model, ...(clean.model ?? {}) } };
    return this.save();
  }

  /** The decrypted key, for main only (the agent call). */
  apiKey(): string | null {
    const encrypted = this.stored.apiKeyEncrypted;
    if (!encrypted) return null;
    try {
      return safeStorage.decryptString(Buffer.from(encrypted, "base64"));
    } catch {
      return null;
    }
  }

  setApiKey(key: string | null): Settings {
    const value = key?.trim() ?? "";
    if (!value) this.stored.apiKeyEncrypted = null;
    else if (safeStorage.isEncryptionAvailable())
      this.stored.apiKeyEncrypted = safeStorage.encryptString(value.slice(0, 500)).toString("base64");
    else throw new Error("The system cannot encrypt the key on this computer.");
    return this.save();
  }

  onChange(listener: (settings: Settings) => void): void {
    this.listeners.add(listener);
  }

  private save(): Settings {
    writeFileSync(this.path, JSON.stringify(this.stored, null, 2), "utf8");
    const current = this.get();
    for (const listener of this.listeners) listener(current);
    return current;
  }

  private read(): Partial<Stored> {
    try {
      if (!existsSync(this.path)) return {};
      const raw = JSON.parse(readFileSync(this.path, "utf8")) as Partial<Stored>;
      const encrypted = typeof raw.apiKeyEncrypted === "string" ? raw.apiKeyEncrypted : null;
      return { ...pick(raw), apiKeyEncrypted: encrypted };
    } catch {
      return {};
    }
  }
}

const text = (value: unknown, max = 500): string | undefined =>
  typeof value === "string" ? value.trim().slice(0, max) : undefined;

/** Only known keys with valid values get through (the renderer is not trusted blindly). */
export function pick(patch: Partial<Omit<Settings, "apiKey">>): Partial<Stored> {
  const out: Partial<Stored> = {};
  const language = patch.language as UiLanguage | null | undefined;
  if (language === "zh" || language === "en" || language === null) out.language = language;
  if (typeof patch.voiceOutput === "boolean") out.voiceOutput = patch.voiceOutput;
  if (typeof patch.historyEnabled === "boolean") out.historyEnabled = patch.historyEnabled;
  if (patch.historyDir === null || typeof patch.historyDir === "string") out.historyDir = patch.historyDir;
  const model = patch.model as Partial<ModelSettings> | undefined;
  if (model && typeof model === "object") {
    const m: Partial<ModelSettings> = {};
    if (model.mode === "default" || model.mode === "cloud" || model.mode === "local") m.mode = model.mode;
    for (const key of ["provider", "baseUrl", "textModel", "localUrl", "localModel"] as const) {
      const value = text(model[key]);
      if (value !== undefined) m[key] = value;
    }
    out.model = m as ModelSettings;
  }
  return out;
}
