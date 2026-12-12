// Settings: the AI model (TuJie's default, the user's own API key, or a local model), the voice,
// the interface language and the history folder. Model changes are saved with Save (after an
// optional connection test); the rest save at once.
import { useEffect, useState } from "react";
import type { ModelCheckResult, ModelMode, ModelSettings, Settings, UiLanguage } from "@shared/ipc/channels";
import { LOCAL_SERVERS, PROVIDERS, providerById } from "@shared/providers";
import { t } from "../i18n";
import { Button, Field, Group, Input, Row, Segmented, Select, Switch, ui } from "./ui";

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
    change({ provider: id, baseUrl: p.baseUrl || model.baseUrl, textModel: "" });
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

  const modelFields =
    model.mode === "cloud" ? (
      <>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(240px, 0.9fr) 1.1fr", gap: 12 }}>
          <Field label={t(lang, "provider")}>
            <Select value={model.provider} onChange={chooseProvider} options={PROVIDERS.map((p) => ({ value: p.id, label: p.name }))} />
          </Field>
          <Field label={t(lang, "address")}>
            <Input mono value={model.baseUrl} onChange={(baseUrl) => change({ baseUrl })} placeholder="https://…/v1" />
          </Field>
        </div>
        <Field
          label={t(lang, "apiKey")}
          hint={
            settings.apiKey.set ? (
              <span>
                {t(lang, "apiKeySaved", { hint: settings.apiKey.hint })} ·{" "}
                <a href="#" style={link} onClick={(e) => (e.preventDefault(), void bridge.setApiKey(null).then(props.onSettings))}>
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
        <Field label={t(lang, "textModel")}>
          <Input mono value={model.textModel} onChange={(textModel) => change({ textModel })} />
        </Field>
      </>
    ) : model.mode === "local" ? (
      <>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(240px, 0.9fr) 1.1fr", gap: 12 }}>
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
        <Field label={t(lang, "textModel")} hint={t(lang, "localHint")}>
          <Input mono value={model.localModel} onChange={(localModel) => change({ localModel })} placeholder="qwen2.5:7b" />
        </Field>
      </>
    ) : null;
  // Test and Save show only when there is something to test or save.
  const actions =
    model.mode !== "default" || dirty || check || justSaved ? (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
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
    ) : null;

  return (
    <div style={{ maxWidth: 680 }}>
      <h1 style={{ margin: "0 0 6px 4px", fontSize: 26, fontWeight: 650, letterSpacing: -0.4 }}>{t(lang, "homeSettings")}</h1>
      <p style={{ margin: "0 0 28px 4px", fontSize: 13.5, color: ui.faint }}>
        {lang === "zh" ? "模型、语音、语言和讲解记录。" : "Model, voice, language and saved explanations."}
      </p>

      <Group label={t(lang, "setModel")}>
        <Row
          title={lang === "zh" ? "模型来源" : "Source"}
          hint={model.mode === "default" ? t(lang, "modeDefaultHint") : t(lang, "setModelHint")}
          control={
            <Segmented<ModelMode>
              value={model.mode}
              onChange={(mode) => change({ mode })}
              options={[
                { value: "default", label: t(lang, "modeDefault") },
                { value: "cloud", label: t(lang, "modeCloud") },
                { value: "local", label: t(lang, "modeLocal") },
              ]}
            />
          }
          below={modelFields || actions ? (
            <>
              {modelFields}
              {actions}
            </>
          ) : undefined}
        />
      </Group>

      <Group label={lang === "zh" ? "通用" : "General"}>
        <Row
          title={t(lang, "voiceAloud")}
          hint={t(lang, "voiceAloudHint")}
          control={<Switch label={t(lang, "voiceAloud")} on={settings.voiceOutput} onChange={(voiceOutput) => void set({ voiceOutput })} />}
        />
        <Row
          title={t(lang, "setLanguage")}
          hint={t(lang, "setLanguageHint")}
          control={
            <Segmented<"system" | UiLanguage>
              value={settings.language ?? "system"}
              onChange={(value) => void set({ language: value === "system" ? null : value })}
              options={[
                { value: "system", label: t(lang, "langSystem") },
                { value: "zh", label: "中文" },
                { value: "en", label: "English" },
              ]}
            />
          }
        />
      </Group>

      <Group label={t(lang, "setHistory")}>
        <Row
          title={t(lang, "historySave")}
          hint={t(lang, "historySaveHint")}
          control={
            <Switch label={t(lang, "historySave")} on={settings.historyEnabled} onChange={(historyEnabled) => void set({ historyEnabled })} />
          }
        />
        <Row
          title={t(lang, "historyFolder")}
          hint={<span style={{ fontFamily: "Consolas, monospace", fontSize: 12 }}>{settings.historyDir ?? "Documents\\TuJie History"}</span>}
          control={
            <div style={{ display: "flex", gap: 8 }}>
              <Button onClick={() => void bridge.chooseHistoryDir().then(props.onSettings)}>{t(lang, "change")}</Button>
              <Button onClick={() => bridge.openHistoryFolder()}>{t(lang, "openFolder")}</Button>
            </div>
          }
        />
      </Group>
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

const link = { color: ui.cyan, textDecoration: "none" } as const;
