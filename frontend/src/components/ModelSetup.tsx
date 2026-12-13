import { useState } from "react";
import { complete, PROVIDERS, type ProviderId } from "../core/llm";
import { saveSettings, type AppSettings } from "../core/settings";

/** Pick the model that coaches you and store its key on this device. */
export default function ModelSetup({ settings, onSaved, compact = false }: { settings: AppSettings; onSaved: (s: AppSettings) => void; compact?: boolean }) {
  const [provider, setProvider] = useState<ProviderId>(settings.provider === "mock" && !compact ? "gemini" : settings.provider);
  const [key, setKey] = useState(settings.keys[provider] || "");
  const [model, setModel] = useState(settings.model);
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl);
  const [state, setState] = useState<{ busy: boolean; ok?: string; err?: string }>({ busy: false });
  const info = PROVIDERS[provider];

  function pick(p: ProviderId) {
    setProvider(p);
    setKey(settings.keys[p] || "");
    setModel("");
    setState({ busy: false });
  }

  async function save() {
    setState({ busy: true });
    const cfg = { provider, model: model.trim(), keys: { ...settings.keys, [provider]: key.trim() }, baseUrl: baseUrl.trim() };
    try {
      if (provider !== "mock") {
        const reply = await complete({ provider, model: cfg.model || info.defaultModel, apiKey: key.trim(), baseUrl: cfg.baseUrl, maxTokens: 20 },
          "Reply with the single word OK.", [{ role: "user", content: "ping" }]);
        if (!reply.trim()) throw new Error("Model boş cevap verdi.");
      }
      const saved = await saveSettings(cfg);
      setState({ busy: false, ok: provider === "mock" ? "Demo moduna geçildi." : "Bağlantı çalışıyor, kaydedildi." });
      onSaved(saved);
    } catch (e) {
      setState({ busy: false, err: (e as Error).message });
    }
  }

  return (
    <div>
      <div className="field">
        <span>Koçun hangi modelle çalışsın?</span>
        <div className="choices">
          {(Object.keys(PROVIDERS) as ProviderId[]).filter((p) => compact || p !== "mock").map((p) => (
            <button key={p} type="button" className={`choice ${provider === p ? "on" : ""}`} onClick={() => pick(p)}>{PROVIDERS[p].label}</button>
          ))}
        </div>
      </div>

      {provider === "gemini" && !compact && (
        <ol className="key-steps small">
          <li><a href={info.keyUrl} target="_blank" rel="noreferrer">Google AI Studio</a>'yu aç ve Google hesabınla giriş yap.</li>
          <li>"Create API key" düğmesine bas, oluşan anahtarı kopyala.</li>
          <li>Aşağıya yapıştır. Ücretsiz kota günlük çalışma için genelde yeterli.</li>
        </ol>
      )}

      {provider !== "mock" && (
        <>
          <label className="field">
            <span>API anahtarı {info.needsKey ? "" : "(gerekmiyorsa boş bırak)"}</span>
            <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={provider === "gemini" ? "AIza…" : ""} />
            <small>Anahtar yalnızca bu tarayıcıda saklanır ve doğrudan {info.label} sunucusuna gönderilir.{info.keyUrl && compact ? <> Anahtar al: <a href={info.keyUrl} target="_blank" rel="noreferrer">{new URL(info.keyUrl).host}</a></> : null}</small>
          </label>
          {provider === "openai" && (
            <label className="field"><span>Adres</span>
              <input type="url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
              <small>OpenAI: https://api.openai.com/v1 · OpenRouter: https://openrouter.ai/api/v1 · Ollama: http://localhost:11434/v1</small>
            </label>
          )}
          <label className="field"><span>Model adı</span>
            <input type="text" value={model} onChange={(e) => setModel(e.target.value)} placeholder={info.defaultModel} />
            <small>Boş bırakırsan {info.defaultModel} kullanılır.</small>
          </label>
        </>
      )}
      {state.err && <div className="alert">{state.err}</div>}
      {state.ok && <div className="notice">{state.ok}</div>}
      <button className="btn" disabled={state.busy || (info.needsKey && !key.trim())} onClick={save}>
        {state.busy ? "Bağlantı deneniyor…" : provider === "mock" ? "Demo modunu kullan" : "Bağlan ve kaydet"}
      </button>
    </div>
  );
}
