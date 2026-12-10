// Settings: the AI model (TuJie's default, the user's own API key, or a local model), the voice,
// the interface language and the history folder. Model changes are saved with Save (after an
// optional connection test); the rest save at once.
import { useEffect, useState } from "react";
import type { ModelCheckResult, ModelMode, ModelSettings, Settings, UiLanguage } from "@shared/ipc/channels";
import { LOCAL_SERVERS, PROVIDERS, providerById } from "@shared/providers";
import { t } from "../i18n";
import { Button, Card, Field, Input, Segmented, Select, Toggle, ui } from "./ui";

export function SettingsView(props: { settings: Settings; language: UiLanguage; onSettings: (s: Settings) => void }) {
  const { settings, language: lang } = props;
  const bridge = window.tujieHome;
  const [model, setModel] = useState<ModelSettings>(settings.model);
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<ModelCheckResult | "testing" | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // Follow saves made elsewhere (another window) when there is nothing unsaved here.
  const dirty = JSON.stringify(model) !== JSON.stringify(settings.model) || key.trim() !== "";
  useEffect(() => {
    if (!dirty) setModel(settings.model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.model]);

  const change = (patch: Partial<ModelSettings>) => {
    setModel((m) => ({ ...m, ...patch }));
    setCheck(null);
    setJustSaved(false);
  };
  const chooseProvider = (id: string) => {
    const p = providerById(id);
    change({ provider: id, baseUrl: p.baseUrl || model.baseUrl, textModel: p.textModel, visionModel: p.visionModel });
  };

  const test = async () => {
    setCheck("testing");
    setCheck(await bridge.checkModel({ model, apiKey: key || undefined }));
  };
  const save = async () => {
    let next = await bridge.setSettings({ model });
    if (key.trim()) next = await bridge.setApiKey(key.trim());
    setKey("");
    props.onSettings(next);
    setJustSaved(true);
  };

  const provider = providerById(model.provider);
  const set = async (patch: Partial<Omit<Settings, "apiKey">>) => props.onSettings(await bridge.setSettings(patch));

  return (
    <div style={{ maxWidth: 720 }}>
      <Card title={t(lang, "setModel")} hint={t(lang, "setModelHint")}>
        <Segmented<ModelMode>
          value={model.mode}
          onChange={(mode) => change({ mode })}
          options={[
            { value: "default", label: t(lang, "modeDefault") },
            { value: "cloud", label: t(lang, "modeCloud") },
            { value: "local", label: t(lang, "modeLocal") },
          ]}
        />
        {model.mode === "default" ? <p style={hintText}>{t(lang, "modeDefaultHint")}</p> : null}

        {model.mode === "cloud" ? (
          <>
            <Field label={t(lang, "provider")}>
              <Select
                value={model.provider}
                onChange={chooseProvider}
                options={PROVIDERS.map((p) => ({ value: p.id, label: p.name }))}
              />
            </Field>
            <Field label={t(lang, "address")}>
              <Input
                mono
                value={model.baseUrl}
                onChange={(baseUrl) => change({ baseUrl })}
                placeholder="https://…/v1"
              />
            </Field>
            <Field
              label={t(lang, "apiKey")}
              hint={
                settings.apiKey.set ? (
                  <span>
                    {t(lang, "apiKeySaved", { hint: settings.apiKey.hint })} ·{" "}
                    <a
                      href="#"
                      style={link}
                      onClick={(e) => (e.preventDefault(), void bridge.setApiKey(null).then(props.onSettings))}
                    >
                      {t(lang, "removeKey")}
                    </a>
                  </span>
                ) : provider.keyUrl ? (
                  <span>
                    {t(lang, "getKey")}: {provider.keyUrl}
                  </span>
                ) : undefined
              }
            >
              <Input
                type="password"
                mono
                value={key}
                onChange={(value) => (setKey(value), setCheck(null), setJustSaved(false))}
                placeholder={settings.apiKey.set ? `••••••••${settings.apiKey.hint}` : t(lang, "apiKeyNew")}
              />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <Field label={t(lang, "textModel")}>
                <Input mono value={model.textModel} onChange={(textModel) => change({ textModel })} />
              </Field>
              <Field label={t(lang, "visionModel")}>
                <Input mono value={model.visionModel} onChange={(visionModel) => change({ visionModel })} />
              </Field>
            </div>
            <p style={hintText}>{t(lang, "visionHint")}</p>
          </>
        ) : null}

        {model.mode === "local" ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 14 }}>
              <Field label={t(lang, "localServer")}>
                <Select
                  value={LOCAL_SERVERS.find((s) => s.baseUrl === model.localUrl)?.id ?? "ollama"}
                  onChange={(id) => {
                    const server = LOCAL_SERVERS.find((s) => s.id === id)!;
                    change({ localUrl: server.baseUrl, localModel: model.localModel || server.example });
                  }}
                  options={LOCAL_SERVERS.map((s) => ({ value: s.id, label: s.name }))}
                />
              </Field>
              <Field label={t(lang, "address")}>
                <Input mono value={model.localUrl} onChange={(localUrl) => change({ localUrl })} />
              </Field>
            </div>
            <Field label={t(lang, "textModel")}>
              <Input
                mono
                value={model.localModel}
                onChange={(localModel) => change({ localModel })}
                placeholder="qwen2.5:7b"
              />
            </Field>
            <p style={hintText}>{t(lang, "localHint")}</p>
          </>
        ) : null}

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
          {model.mode !== "default" ? (
            <Button onClick={() => void test()} disabled={check === "testing"}>
              {check === "testing" ? t(lang, "testing") : t(lang, "testConnection")}
            </Button>
          ) : null}
          <Button primary onClick={() => void save()} disabled={!dirty}>
            {t(lang, "save")}
          </Button>
          <CheckLine check={check} saved={justSaved && !dirty} dirty={dirty} lang={lang} />
        </div>
      </Card>

      <Card title={t(lang, "setVoice")}>
        <Toggle
          label={t(lang, "voiceAloud")}
          hint={t(lang, "voiceAloudHint")}
          on={settings.voiceOutput}
          onChange={(voiceOutput) => void set({ voiceOutput })}
        />
      </Card>

      <Card title={t(lang, "setLanguage")} hint={t(lang, "setLanguageHint")}>
        <Segmented<"system" | UiLanguage>
          value={settings.language ?? "system"}
          onChange={(value) => void set({ language: value === "system" ? null : value })}
          options={[
            { value: "system", label: t(lang, "langSystem") },
            { value: "zh", label: "中文" },
            { value: "en", label: "English" },
          ]}
        />
      </Card>

      <Card title={t(lang, "setHistory")}>
        <Toggle
          label={t(lang, "historySave")}
          hint={t(lang, "historySaveHint")}
          on={settings.historyEnabled}
          onChange={(historyEnabled) => void set({ historyEnabled })}
        />
        <Field label={t(lang, "historyFolder")}>
          <div style={{ display: "flex", gap: 8 }}>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                height: 38,
                display: "flex",
                alignItems: "center",
                padding: "0 12px",
                borderRadius: 10,
                background: ui.bg,
                border: `1px solid ${ui.line}`,
                color: ui.muted,
                fontSize: 13,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {settings.historyDir ?? "Documents\\TuJie History"}
            </div>
            <Button onClick={() => void bridge.chooseHistoryDir().then(props.onSettings)}>{t(lang, "change")}</Button>
            <Button onClick={() => bridge.openHistoryFolder()}>{t(lang, "openFolder")}</Button>
          </div>
        </Field>
      </Card>
    </div>
  );
}

function CheckLine(props: {
  check: ModelCheckResult | "testing" | null;
  saved: boolean;
  dirty: boolean;
  lang: UiLanguage;
}) {
  const { check, lang } = props;
  let text = "";
  let color = ui.muted;
  if (check && check !== "testing") {
    if (check.ok) {
      text = t(lang, "testOk", { ms: check.ms });
      color = ui.ok;
    } else {
      text = check.message === "agent-down" ? t(lang, "agentDown") : t(lang, "testFail", { message: check.message });
      color = ui.error;
    }
  } else if (props.saved) {
    text = `✓ ${t(lang, "saved")}`;
    color = ui.ok;
  } else if (props.dirty) text = t(lang, "unsaved");
  return (
    <span
      style={{ fontSize: 13, color, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
      title={text}
    >
      {text}
    </span>
  );
}

const hintText = { margin: 0, fontSize: 12.5, color: ui.faint, lineHeight: 1.5 } as const;
const link = { color: ui.cyan, textDecoration: "none" } as const;
