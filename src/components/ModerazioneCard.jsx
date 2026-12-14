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

/*
 * Una sola card per tutta la moderazione: IA di Gemini, istruzioni
 * personalizzate e parole vietate. La chiave API si scrive qui e resta
 * sul Worker: il browser non la rilegge mai.
 */
function ModerazioneCard({
  paroleVietate = [],
  nuovaParola = "",
  setNuovaParola = () => {},
  aggiungiParolaVietata = () => {},
  eliminaParolaVietata = () => {}
}) {
  const [attiva, setAttiva] = useState(false);
  const [modello, setModello] = useState(
    "gemini-3.5-flash-lite"
  );
  const [apiKey, setApiKey] = useState("");
  const [chiaveConfigurata, setChiaveConfigurata] =
    useState(false);
  const [chiaveSuggerimento, setChiaveSuggerimento] =
    useState("");
  const [chiaveGroq, setChiaveGroq] = useState("");
  const [chiaveGroqConfigurata, setChiaveGroqConfigurata] =
    useState(false);
  const [chiaveGroqSuggerimento, setChiaveGroqSuggerimento] =
    useState("");
  const [workersAiCollegato, setWorkersAiCollegato] =
    useState(false);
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

  const applicaConfigurazione = (risultato) => {
    setAttiva(risultato.attiva === true);
    setModello(
      risultato.modello || "gemini-3.5-flash-lite"
    );
    setChiaveConfigurata(risultato.chiaveConfigurata === true);
    setChiaveSuggerimento(risultato.chiaveSuggerimento || "");
    setChiaveGroqConfigurata(
      risultato.chiaveGroqConfigurata === true
    );
    setChiaveGroqSuggerimento(
      risultato.chiaveGroqSuggerimento || ""
    );
    setWorkersAiCollegato(
      risultato.workersAiCollegato === true
    );
    setIstruzioni(
      Array.isArray(risultato.istruzioni)
        ? risultato.istruzioni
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
              : modello,
          apiKey:
            cambiamenti.apiKey !== undefined
              ? cambiamenti.apiKey
              : apiKey,
          groqKey:
            cambiamenti.groqKey !== undefined
              ? cambiamenti.groqKey
              : chiaveGroq,
          istruzioni:
            cambiamenti.istruzioni !== undefined
              ? cambiamenti.istruzioni
              : istruzioni
        });

      applicaConfigurazione(risultato);
      setApiKey("");
      setChiaveGroq("");
      setMessaggio("✅ Moderazione aggiornata.");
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

  /*
   * Il modello suggerito dalla verifica è già provato sul campo: lo
   * salvo e ricontrollo subito, senza altri passaggi a mano.
   */
  const usaModelloSuggerito = async (nome) => {
    if (!nome) return;

    setModello(nome);
    await salva({ modello: nome });
    await eseguiVerifica();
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

  return (
    <section className="community-card community-rules-wide moderazione-card">
      <div className="community-card-head">
        <div>
          <h3>🧠 Moderazione</h3>
          <span>
            IA, istruzioni e parole vietate in un unico posto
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
          <strong>🤖 Controllo con Gemini</strong>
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

      <div className="moderazione-campi">
        <label className="moderazione-campo">
          <span>Modello Gemini</span>

          <input
            type="text"
            value={modello}
            onChange={(evento) =>
              setModello(evento.target.value)
            }
            placeholder="gemini-2.5-flash"
            aria-label="Modello Gemini"
          />
        </label>

        <label className="moderazione-campo">
          <span>Chiave API Groq (riserva)</span>

          <input
            type="password"
            value={chiaveGroq}
            onChange={(evento) =>
              setChiaveGroq(evento.target.value)
            }
            placeholder={
              chiaveGroqConfigurata
                ? `Già salvata ${chiaveGroqSuggerimento}`
                : "Facoltativa: console.groq.com/keys"
            }
            aria-label="Chiave API Groq"
            autoComplete="off"
          />
        </label>

        <label className="moderazione-campo">
          <span>Chiave API Google</span>

          <input
            type="password"
            value={apiKey}
            onChange={(evento) =>
              setApiKey(evento.target.value)
            }
            placeholder={
              chiaveConfigurata
                ? `Già salvata ${chiaveSuggerimento}`
                : "Incolla la chiave API di Gemini"
            }
            aria-label="Chiave API Gemini"
            autoComplete="off"
          />
        </label>
      </div>

      <p className="community-chart-note">
        La chiave si crea su Google AI Studio
        (aistudio.google.com/apikey) e resta sul Worker: non
        viene salvata nel browser.
        {chiaveConfigurata
          ? " Una chiave è già collegata: lascia il campo vuoto per tenerla."
          : ""}
      </p>

      <p className="community-chart-note">
        <strong>Ordine dei controlli:</strong> Gemini, poi Groq
        (chiave gratuita su console.groq.com/keys), poi
        Workers AI. Ogni fornitore ha 3,5 secondi: se non
        risponde passa il successivo, così il controllo non
        resta appeso. Tutti i piani gratuiti non chiedono una
        carta.
        {workersAiCollegato
          ? " Workers AI è collegato al Worker, nessuna chiave da inserire."
          : " Per usare Workers AI aggiungi il collegamento AI al Worker su Cloudflare (Settings, Bindings)."}
      </p>

      <button
        type="button"
        className="community-primary-btn"
        onClick={() => salva()}
        disabled={salvataggio}
      >
        {salvataggio ? "Salvo…" : "Salva impostazioni IA"}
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
            ? "Controllo Gemini…"
            : "🔍 Verifica funzionamento"}
        </button>

        {esitoVerifica?.suggerimento && (
          <button
            type="button"
            className="community-primary-btn"
            onClick={() =>
              usaModelloSuggerito(
                esitoVerifica.suggerimento
              )
            }
            disabled={verificaInCorso || salvataggio}
          >
            Usa {esitoVerifica.suggerimento}
          </button>
        )}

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
            {esitoVerifica.suggerimento
              ? ` Modello consigliato: ${esitoVerifica.suggerimento}.`
              : ""}
          </p>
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
