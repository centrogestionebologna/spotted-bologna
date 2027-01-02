import { useEffect, useState } from "react";

import {
  leggiConfigurazioneModerazione,
  salvaConfigurazioneModerazione,
  verificaModerazione
} from "../services/moderazioneAI";

const formattaVerifica = (valore) => {
  if (!valore) return "Mai";

  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "Mai";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const MODELLI_INIZIALI = {
  gemini: "gemini-3.5-flash-lite",
  groq: "llama-3.3-70b-versatile",
  openrouter: "nvidia/nemotron-3.5-super-vl:free",
  huggingface: "meta-llama/Llama-3.1-8B-Instruct"
};

const CHIAVI_VUOTE = {
  gemini: "",
  groq: "",
  openrouter: "",
  huggingface: "",
  cfApiToken: ""
};

/* Nomi leggibili per i fornitori di verifica. */
const NOMI_FORNITORI = {
  Gemini: "Google Gemini",
  Groq: "Groq",
  OpenRouter: "OpenRouter",
  "Hugging Face": "Hugging Face",
  "Workers AI": "Cloudflare Workers AI"
};

/*
 * Una sola card per tutta la moderazione: fornitori IA, chiavi,
 * istruzioni personalizzate e parole vietate. Le chiavi si scrivono
 * qui, viaggiano solo via HTTPS verso il Worker e restano sul server:
 * il browser non le rilegge mai, vede solo le ultime 4 cifre.
 */
function ModerazioneCard({
  paroleVietate = [],
  nuovaParola = "",
  setNuovaParola = () => {},
  aggiungiParolaVietata = () => {},
  eliminaParolaVietata = () => {}
}) {
  const [attiva, setAttiva] = useState(false);
  const [modelli, setModelli] = useState(MODELLI_INIZIALI);
  const [chiavi, setChiavi] = useState(CHIAVI_VUOTE);
  const [accountCloudflare, setAccountCloudflare] =
    useState("");
  const [config, setConfig] = useState({});
  const [istruzioni, setIstruzioni] = useState([]);
  const [nuovaIstruzione, setNuovaIstruzione] = useState("");
  const [caricamento, setCaricamento] = useState(true);
  const [salvataggio, setSalvataggio] = useState(false);
  const [errore, setErrore] = useState("");
  const [messaggio, setMessaggio] = useState("");
  const [verificaInCorso, setVerificaInCorso] = useState(false);
  const [erroreVerifica, setErroreVerifica] = useState("");
  const [ultimaVerifica, setUltimaVerifica] = useState(null);
  const [ultimaVerificaOk, setUltimaVerificaOk] =
    useState(false);
  const [ultimaVerificaMessaggio, setUltimaVerificaMessaggio] =
    useState("");
  const [esitoVerifica, setEsitoVerifica] = useState(null);
  const [statoFornitori, setStatoFornitori] = useState([]);

  const applicaConfigurazione = (risultato) => {
    setAttiva(risultato.attiva === true);
    setModelli({
      gemini:
        risultato.modello ||
        MODELLI_INIZIALI.gemini,
      groq:
        risultato.modelloGroq ||
        MODELLI_INIZIALI.groq,
      openrouter:
        risultato.modelloOpenrouter ||
        MODELLI_INIZIALI.openrouter,
      huggingface:
        risultato.modelloHuggingface ||
        MODELLI_INIZIALI.huggingface
    });
    setConfig(risultato || {});
    setIstruzioni(
      Array.isArray(risultato.istruzioni)
        ? risultato.istruzioni
        : []
    );
    setStatoFornitori(
      Array.isArray(risultato.statoFornitori)
        ? risultato.statoFornitori
        : []
    );
    setUltimaVerifica(risultato.ultimaVerifica || null);
    setUltimaVerificaOk(
      risultato.ultimaVerificaOk === true
    );
    setUltimaVerificaMessaggio(
      risultato.ultimaVerificaMessaggio || ""
    );
  };

  useEffect(() => {
    let attivo = true;

    const carica = async () => {
      try {
        const risultato =
          await leggiConfigurazioneModerazione();

        if (!attivo) return;

        applicaConfigurazione(risultato);
      } catch (erroreCaricamento) {
        if (!attivo) return;

        setErrore(
          erroreCaricamento.message ||
            "Impossibile leggere la configurazione della moderazione."
        );
      } finally {
        if (attivo) setCaricamento(false);
      }
    };

    carica();

    return () => {
      attivo = false;
    };
  }, []);

  const cambiaModello = (campo, valore) => {
    setModelli((precedenti) => ({
      ...precedenti,
      [campo]: valore
    }));
  };

  const cambiaChiave = (campo, valore) => {
    setChiavi((precedenti) => ({
      ...precedenti,
      [campo]: valore
    }));
  };

  const salva = async (cambiamenti = {}) => {
    setErrore("");
    setMessaggio("");
    setSalvataggio(true);

    try {
      const risultato =
        await salvaConfigurazioneModerazione({
          attivo:
            cambiamenti.attivo !== undefined
              ? cambiamenti.attivo
              : attiva,
          modello:
            cambiamenti.modello !== undefined
              ? cambiamenti.modello
              : modelli.gemini,
          modelloGroq:
            cambiamenti.modelloGroq !== undefined
              ? cambiamenti.modelloGroq
              : modelli.groq,
          modelloOpenrouter:
            cambiamenti.modelloOpenrouter !== undefined
              ? cambiamenti.modelloOpenrouter
              : modelli.openrouter,
          modelloHuggingface:
            cambiamenti.modelloHuggingface !==
            undefined
              ? cambiamenti.modelloHuggingface
              : modelli.huggingface,
          apiKey: chiavi.gemini,
          groqKey: chiavi.groq,
          openrouterKey: chiavi.openrouter,
          huggingfaceKey: chiavi.huggingface,
          cfAccountId: accountCloudflare,
          cfApiToken: chiavi.cfApiToken,
          istruzioni:
            cambiamenti.istruzioni !== undefined
              ? cambiamenti.istruzioni
              : istruzioni
        });

      applicaConfigurazione(risultato);
      setChiavi(CHIAVI_VUOTE);
      setAccountCloudflare("");
      setMessaggio(
        "✅ Impostazioni IA salvate. Le chiavi restano sul Worker."
      );
    } catch (erroreSalvataggio) {
      setErrore(
        erroreSalvataggio.message ||
          "Salvataggio non riuscito."
      );

      /* Interruttore non salvato: torna allo stato del server. */
      if (cambiamenti.attivo !== undefined) {
        setAttiva(!cambiamenti.attivo);
      }
    } finally {
      setSalvataggio(false);
    }
  };

  const cambiaInterruttore = () => {
    const nuovo = !attiva;

    setAttiva(nuovo);
    salva({ attivo: nuovo });
  };

  const eseguiVerifica = async () => {
    setErroreVerifica("");
    setEsitoVerifica(null);
    setVerificaInCorso(true);

    try {
      const risultato = await verificaModerazione();

      setEsitoVerifica(risultato);
      setUltimaVerifica(
        risultato.controllatoIl ||
          new Date().toISOString()
      );
      setUltimaVerificaOk(risultato.ok === true);
      setUltimaVerificaMessaggio(
        risultato.messaggio || ""
      );

      setModelli((precedenti) => ({
        ...precedenti,
        ...(risultato.modello
          ? { gemini: risultato.modello }
          : {}),
        ...(risultato.modelloGroq
          ? { groq: risultato.modelloGroq }
          : {}),
        ...(risultato.modelloOpenrouter
          ? { openrouter: risultato.modelloOpenrouter }
          : {}),
        ...(risultato.modelloHuggingface
          ? {
              huggingface:
                risultato.modelloHuggingface
            }
          : {})
      }));

      if (Array.isArray(risultato.fornitori)) {
        setStatoFornitori(risultato.fornitori);
      }
    } catch (erroreChiamata) {
      const testo = erroreChiamata.message || "";

      setErroreVerifica(
        /non trovato|404/i.test(testo)
          ? "Il Worker online non ha ancora questo controllo: pubblica di nuovo il file del Worker e riprova."
          : testo || "Verifica non riuscita."
      );
    } finally {
      setVerificaInCorso(false);
    }
  };

  const aggiungiIstruzione = () => {
    const pulita = nuovaIstruzione
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);

    if (!pulita) return;

    if (
      istruzioni.some(
        (voce) =>
          voce.toLowerCase() === pulita.toLowerCase()
      )
    ) {
      setErrore("Questa istruzione è già presente.");
      return;
    }

    const aggiornate = [...istruzioni, pulita].slice(0, 30);

    setIstruzioni(aggiornate);
    setNuovaIstruzione("");
    salva({ istruzioni: aggiornate });
  };

  const eliminaIstruzione = (istruzione) => {
    const aggiornate = istruzioni.filter(
      (voce) => voce !== istruzione
    );

    setIstruzioni(aggiornate);
    salva({ istruzioni: aggiornate });
  };

  const fornitori = [
    {
      campo: "gemini",
      nome: "Google Gemini",
      icona: "✨",
      descrizione:
        "Google AI Studio: livello gratuito generoso, ottimo per iniziare.",
      link: "aistudio.google.com/apikey",
      segnaposto: "AIza…",
      segnapostoModello: "gemini-3.5-flash-lite",
      configurata: config.chiaveConfigurata === true,
      suggerimento: config.chiaveSuggerimento || ""
    },
    {
      campo: "groq",
      nome: "Groq",
      icona: "⚡",
      descrizione:
        "Modelli open source (Llama e altri) molto veloci, livello gratuito con limite di richieste.",
      link: "console.groq.com/keys",
      segnaposto: "gsk_…",
      segnapostoModello: "llama-3.3-70b-versatile",
      configurata:
        config.chiaveGroqConfigurata === true,
      suggerimento: config.chiaveGroqSuggerimento || ""
    },
    {
      campo: "openrouter",
      nome: "OpenRouter",
      icona: "🔀",
      descrizione:
        "Un solo accesso a tanti modelli. Il Worker usa solo quelli marcati \"free\".",
      link: "openrouter.ai/keys",
      segnaposto: "sk-or-…",
      segnapostoModello:
        "nvidia/nemotron-3.5-super-vl:free",
      configurata:
        config.chiaveOpenrouterConfigurata === true,
      suggerimento:
        config.chiaveOpenrouterSuggerimento || ""
    },
    {
      campo: "huggingface",
      nome: "Hugging Face Inference",
      icona: "🤗",
      descrizione:
        "Token gratuito con quota giornaliera per i modelli ospitati da Hugging Face.",
      link: "huggingface.co/settings/tokens",
      segnaposto: "hf_…",
      segnapostoModello:
        "meta-llama/Llama-3.1-8B-Instruct",
      configurata:
        config.chiaveHuggingfaceConfigurata === true,
      suggerimento:
        config.chiaveHuggingfaceSuggerimento || ""
    }
  ];

  const fornitoriDaMostrare =
    esitoVerifica?.fornitori?.length > 0
      ? esitoVerifica.fornitori
      : statoFornitori;

  return (
    <section className="community-card community-rules-wide moderazione-card">
      <div className="community-card-head">
        <div>
          <h3>🧠 Moderazione</h3>
          <span>
            IA, chiavi API, istruzioni e parole vietate in un
            unico posto
          </span>
        </div>

        <span className="community-card-badge">
          {attiva ? "IA attiva" : "IA spenta"}
        </span>
      </div>

      <p className="community-rules-text">
        L'IA legge ogni spotted e lo manda in approvazione se
        trova insulti, allusioni sessuali, pubblicità o un
        contatto personale (Instagram, altri social, email,
        telefono, inviti a scrivere in privato). Le parole
        vietate e il controllo di pubblicità e link restano
        attivi anche con l'IA spenta.
      </p>

      <button
        type="button"
        role="switch"
        aria-checked={attiva}
        className={`community-switch-row ${
          attiva ? "is-on" : ""
        }`}
        onClick={cambiaInterruttore}
        disabled={caricamento || salvataggio}
      >
        <span className="community-switch-copy">
          <strong>🤖 Controllo automatico con IA</strong>
          <small>
            {caricamento
              ? "Leggo la configurazione…"
              : attiva
              ? "Ogni nuovo testo passa dall'IA prima di essere pubblicato"
              : "Spento: restano solo parole vietate e regole automatiche"}
          </small>
        </span>

        <span className="community-switch" aria-hidden="true">
          <span />
        </span>
      </button>

      <p className="community-chart-note">
        <strong>Come vengono usate le chiavi:</strong> viaggiano
        solo via HTTPS verso il Worker e vengono salvate nel
        database del server. Il browser non le rilegge mai: qui
        vedi solo le ultime 4 cifre. Puoi inserirne una o più
        anche tutte insieme.
      </p>

      <div className="moderazione-provider-grid">
        {fornitori.map((fornitore) => (
          <div
            className="moderazione-provider"
            key={fornitore.campo}
          >
            <div className="moderazione-provider-head">
              <strong>
                {fornitore.icona} {fornitore.nome}
              </strong>

              <span
                className={`moderazione-badge${
                  fornitore.configurata
                    ? " is-pronta"
                    : ""
                }`}
              >
                {fornitore.configurata
                  ? "Collegata"
                  : "Da collegare"}
              </span>
            </div>

            <p className="community-chart-note">
              {fornitore.descrizione} Chiave gratuita su{" "}
              <a
                href={`https://${fornitore.link}`}
                target="_blank"
                rel="noreferrer"
              >
                {fornitore.link}
              </a>
              .
            </p>

            <div className="moderazione-campi">
              <label className="moderazione-campo">
                <span>Chiave API</span>

                <input
                  type="password"
                  value={chiavi[fornitore.campo] || ""}
                  onChange={(evento) =>
                    cambiaChiave(
                      fornitore.campo,
                      evento.target.value
                    )
                  }
                  placeholder={
                    fornitore.configurata
                      ? `Già salvata ${fornitore.suggerimento} — lascia vuoto per tenerla`
                      : fornitore.segnaposto
                  }
                  aria-label={`Chiave API ${fornitore.nome}`}
                  autoComplete="off"
                />
              </label>

              <label className="moderazione-campo">
                <span>Modello</span>

                <input
                  type="text"
                  value={modelli[fornitore.campo] || ""}
                  onChange={(evento) =>
                    cambiaModello(
                      fornitore.campo,
                      evento.target.value
                    )
                  }
                  placeholder={fornitore.segnapostoModello}
                  aria-label={`Modello ${fornitore.nome}`}
                />
              </label>
            </div>
          </div>
        ))}

        <div className="moderazione-provider">
          <div className="moderazione-provider-head">
            <strong>☁️ Cloudflare Workers AI</strong>

            <span
              className={`moderazione-badge${
                config.workersAiCollegato
                  ? " is-pronta"
                  : ""
              }`}
            >
              {config.workersAiCollegato
                ? "Collegato"
                : "Da collegare"}
            </span>
          </div>

          <p className="community-chart-note">
            {config.workersAiBinding
              ? "Il collegamento AI del Worker è già attivo: non serve una chiave."
              : "Se il collegamento AI del Worker non è attivo, inserisci Account ID e token API Cloudflare (facoltativi)."}{" "}
            Quota gratuita giornaliera inclusa.
          </p>

          <div className="moderazione-campi">
            <label className="moderazione-campo">
              <span>Account ID Cloudflare</span>

              <input
                type="text"
                value={accountCloudflare}
                onChange={(evento) =>
                  setAccountCloudflare(evento.target.value)
                }
                placeholder={
                  config.cfAccountIdConfigurato
                    ? `Già salvato ${config.cfAccountIdSuggerimento || ""}`
                    : "Facoltativo se il collegamento AI è attivo"
                }
                aria-label="Account ID Cloudflare"
                autoComplete="off"
              />
            </label>

            <label className="moderazione-campo">
              <span>Token API Cloudflare</span>

              <input
                type="password"
                value={chiavi.cfApiToken}
                onChange={(evento) =>
                  cambiaChiave(
                    "cfApiToken",
                    evento.target.value
                  )
                }
                placeholder={
                  config.cfApiTokenConfigurato
                    ? `Già salvato ${config.cfApiTokenSuggerimento || ""}`
                    : "Facoltativo se il collegamento AI è attivo"
                }
                aria-label="Token API Cloudflare"
                autoComplete="off"
              />
            </label>
          </div>
        </div>
      </div>

      <p className="community-chart-note">
        <strong>Ordine dei controlli e problemi tecnici:</strong>{" "}
        il Worker prova Gemini, poi Groq, poi OpenRouter, poi
        Hugging Face, poi Workers AI, uno alla volta. Se un
        fornitore finisce la quota, non risponde o la chiave non è
        valida, lo mette in pausa e passa in automatico al
        successivo. Se un modello non esiste più, il Worker ne
        sceglie uno funzionante dall'elenco dello stesso
        fornitore, lo prova e lo salva in automatico. Tutti i
        piani gratuiti non chiedono una carta.
      </p>

      <button
        type="button"
        className="community-primary-btn"
        onClick={() => salva()}
        disabled={salvataggio}
      >
        {salvataggio
          ? "Salvo…"
          : "Salva impostazioni IA"}
      </button>

      {errore && (
        <p className="moderazione-avviso is-errore">{errore}</p>
      )}

      {messaggio && (
        <p className="moderazione-avviso">{messaggio}</p>
      )}

      <div className="moderazione-verifica">
        <p className="community-chart-note">
          {ultimaVerifica
            ? `Ultimo controllo: ${formattaVerifica(
                ultimaVerifica
              )} · ${
                ultimaVerificaOk
                  ? "funziona"
                  : "da controllare"
              }${
                ultimaVerificaMessaggio
                  ? ` — ${ultimaVerificaMessaggio}`
                  : ""
              }`
            : "Controllo automatico non ancora eseguito: parte da solo entro un'ora dall'attivazione."}
        </p>

        <button
          type="button"
          className="community-secondary-btn"
          onClick={eseguiVerifica}
          disabled={verificaInCorso || caricamento}
        >
          {verificaInCorso
            ? "Controllo e riparo…"
            : "🔍 Verifica e risolvi automaticamente"}
        </button>

        {erroreVerifica && (
          <p className="moderazione-avviso is-errore">
            {erroreVerifica}
          </p>
        )}

        {esitoVerifica && (
          <p
            className={`moderazione-avviso${
              esitoVerifica.ok ? "" : " is-errore"
            }`}
          >
            {esitoVerifica.ok ? "✅ " : "⚠️ "}
            {esitoVerifica.messaggio}
          </p>
        )}

        {fornitoriDaMostrare.length > 0 && (
          <div className="moderazione-stato-list">
            {fornitoriDaMostrare.map((voce) => (
              <div
                className={`moderazione-stato-row${
                  voce.ok ? " is-ok" : ""
                }`}
                key={voce.nome}
              >
                <span aria-hidden="true">
                  {voce.ok
                    ? "✅"
                    : voce.configurato === false
                    ? "⚪"
                    : "⚠️"}
                </span>

                <span>
                  <strong>
                    {NOMI_FORNITORI[voce.nome] ||
                      voce.nome}
                  </strong>
                  {voce.modello &&
                  voce.modello !== "automatico"
                    ? ` · ${voce.modello}`
                    : ""}

                  {voce.riparato ? " · riparato" : ""}

                  {voce.messaggio
                    ? ` — ${voce.messaggio}`
                    : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="moderazione-sezione">
        <div className="community-card-head">
          <div>
            <h3>📝 Comandi per l'IA</h3>
            <span>
              {istruzioni.length === 0
                ? "Nessuna istruzione aggiunta"
                : `${istruzioni.length} ${
                    istruzioni.length === 1
                      ? "istruzione"
                      : "istruzioni"
                  }`}
            </span>
          </div>
        </div>

        <form
          className="community-word-form"
          onSubmit={(evento) => {
            evento.preventDefault();
            aggiungiIstruzione();
          }}
        >
          <input
            type="text"
            placeholder="Es. Blocca i riferimenti a scommesse e casino"
            value={nuovaIstruzione}
            onChange={(evento) =>
              setNuovaIstruzione(evento.target.value)
            }
            aria-label="Nuova istruzione per l'IA"
          />

          <button
            type="submit"
            className="community-primary-btn"
            disabled={salvataggio}
          >
            Aggiungi
          </button>
        </form>

        <div className="community-word-list">
          {istruzioni.length === 0 && (
            <div className="community-empty">
              Nessuna istruzione: l'IA usa le regole standard.
            </div>
          )}

          {istruzioni.map((istruzione) => (
            <div
              className="community-word-row"
              key={istruzione}
            >
              <span>{istruzione}</span>

              <button
                type="button"
                className="community-word-delete"
                onClick={() =>
                  eliminaIstruzione(istruzione)
                }
                disabled={salvataggio}
              >
                Elimina
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="moderazione-sezione">
        <div className="community-card-head">
          <div>
            <h3>🚫 Parole vietate</h3>
            <span>
              {paroleVietate.length}{" "}
              {paroleVietate.length === 1
                ? "parola bloccata"
                : "parole bloccate"}
            </span>
          </div>
        </div>

        <form
          className="community-word-form"
          onSubmit={(evento) => {
            evento.preventDefault();
            aggiungiParolaVietata();
          }}
        >
          <input
            type="text"
            placeholder="Nuova parola vietata"
            value={nuovaParola}
            onChange={(evento) =>
              setNuovaParola(evento.target.value)
            }
            aria-label="Nuova parola vietata"
          />

          <button
            type="submit"
            className="community-primary-btn"
          >
            Aggiungi
          </button>
        </form>

        <div className="community-word-list">
          {paroleVietate.length === 0 && (
            <div className="community-empty">
              Nessuna parola vietata.
            </div>
          )}

          {paroleVietate.map((parola) => (
            <div
              className="community-word-row"
              key={parola.id}
            >
              <span>{parola.word}</span>

              <button
                type="button"
                className="community-word-delete"
                onClick={() =>
                  eliminaParolaVietata(parola.id)
                }
              >
                Elimina
              </button>
            </div>
          ))}
        </div>
      </div>

      <p className="community-chart-note">
        Link a social, marketplace, email, numeri di telefono,
        linguaggio promozionale e profili citati vanno sempre in
        approvazione, anche quando l'IA è spenta.
      </p>

      <p className="community-chart-note">
        L'IA riceve anche l'elenco delle parole vietate: le
        controlla insieme al resto, anche quando sono scritte
        staccate o con simboli in mezzo. Il controllo diretto
        resta attivo, quindi uno spotted con una parola
        vietata va in approvazione anche se l'IA non risponde.
      </p>
    </section>
  );
}

export default ModerazioneCard;
