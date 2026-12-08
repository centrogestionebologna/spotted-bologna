import { useEffect, useState } from "react";

import {
  leggiIntegrazioniInstagram,
  salvaIntegrazioniInstagram
} from "../services/instagramPublisher";

const PAGINA_CHIAVE_BUFFER =
  "https://publish.buffer.com/settings/api";

const APP_BUFFER = "https://publish.buffer.com";

const APP_METRICOOL = "https://app.metricool.com/";

const MASSIMO_CONCORRENTI = 5;

const vuoti = (quanti) =>
  Array.from({ length: quanti }, () => "");

const handlePulito = (valore) =>
  String(valore || "")
    .replace(/^@/, "")
    .replace(/\s|\//g, "")
    .trim();

const linkProfilo = (handle) =>
  `https://www.instagram.com/${encodeURIComponent(handle)}/`;

const etichettaCanale = (canale) => {
  const nome = canale.nome || canale.id;

  return canale.servizio
    ? `${nome} · ${canale.servizio}`
    : nome;
};

const feedbackVuoto = { tono: "", testo: "" };

/*
 * Buffer e Metricool nella sezione Instagram della dashboard: Buffer
 * mette in coda gli spotted quando li approvi (piano gratuito, nessuna
 * carta), Metricool resta il cruscotto di analisi del profilo e dei
 * concorrenti.
 */
function SocialIntegrations() {
  const [dati, setDati] = useState(null);
  const [caricamento, setCaricamento] = useState(true);
  const [salvataggio, setSalvataggio] = useState("");
  const [canaleId, setCanaleId] = useState("");
  const [attivo, setAttivo] = useState(false);
  const [profilo, setProfilo] = useState("");
  const [concorrenti, setConcorrenti] = useState(
    vuoti(MASSIMO_CONCORRENTI)
  );
  const [feedbackBuffer, setFeedbackBuffer] =
    useState(feedbackVuoto);
  const [feedbackMetricool, setFeedbackMetricool] =
    useState(feedbackVuoto);

  const applicaDati = (risultato) => {
    setDati(risultato);

    setCanaleId(risultato?.buffer?.canaleId || "");
    setAttivo(risultato?.buffer?.attivo === true);

    setProfilo(risultato?.metricool?.profilo || "");

    const elenco = Array.isArray(
      risultato?.metricool?.concorrenti
    )
      ? risultato.metricool.concorrenti
      : [];

    setConcorrenti(
      vuoti(MASSIMO_CONCORRENTI).map(
        (_, indice) => elenco[indice] || ""
      )
    );
  };

  const carica = async ({ silenzioso = false } = {}) => {
    if (!silenzioso) {
      setFeedbackBuffer(feedbackVuoto);
      setCaricamento(true);
    }

    try {
      applicaDati(await leggiIntegrazioniInstagram());
    } catch (erroreCaricamento) {
      setDati(null);

      setFeedbackBuffer({
        tono: "errore",
        testo:
          erroreCaricamento.message ||
          "Impossibile leggere le integrazioni social."
      });
    } finally {
      setCaricamento(false);
    }
  };

  useEffect(() => {
    carica();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buffer = dati?.buffer || null;
  const canali = buffer?.canali || [];

  const salvaBuffer = async () => {
    setFeedbackBuffer(feedbackVuoto);
    setSalvataggio("buffer");

    try {
      await salvaIntegrazioniInstagram({
        buffer: { canaleId, attivo }
      });

      setFeedbackBuffer({
        tono: "ok",
        testo:
          attivo && canaleId
            ? "Canale salvato: da adesso gli spotted approvati finiscono nella coda di Buffer."
            : "Preferenza salvata: si continua a pubblicare direttamente su Instagram."
      });

      await carica({ silenzioso: true });
    } catch (erroreSalvataggio) {
      setFeedbackBuffer({
        tono: "errore",
        testo:
          erroreSalvataggio.message ||
          "Impossibile salvare il canale Buffer."
      });
    } finally {
      setSalvataggio("");
    }
  };

  const salvaMetricool = async () => {
    setFeedbackMetricool(feedbackVuoto);
    setSalvataggio("metricool");

    try {
      await salvaIntegrazioniInstagram({
        metricool: { profilo, concorrenti }
      });

      setFeedbackMetricool({
        tono: "ok",
        testo:
          "Profilo e concorrenti salvati per il cruscotto Metricool."
      });

      await carica({ silenzioso: true });
    } catch (erroreSalvataggio) {
      setFeedbackMetricool({
        tono: "errore",
        testo:
          erroreSalvataggio.message ||
          "Impossibile salvare i dati Metricool."
      });
    } finally {
      setSalvataggio("");
    }
  };

  const cambiaConcorrente = (indice, valore) => {
    setConcorrenti((precedenti) =>
      precedenti.map((voce, posizione) =>
        posizione === indice ? valore : voce
      )
    );
  };

  const concorrentiSalvati = (
    dati?.metricool?.concorrenti || []
  )
    .slice(0, MASSIMO_CONCORRENTI)
    .filter((voce) => handlePulito(voce));

  return (
    <div className="community-rules-grid">
      <section className="community-card community-rules-wide">
        <div className="community-card-head">
          <div>
            <h3>Buffer</h3>
            <span>
              Pubblicazione automatica su Instagram, gratuita
            </span>
          </div>

          <span
            className={`community-card-badge${
              buffer?.configurato && buffer?.attivo
                ? " is-connected"
                : ""
            }`}
          >
            {caricamento
              ? "verifico…"
              : !buffer?.configurato
                ? "non collegato"
                : buffer.attivo && buffer.canaleId
                  ? "in coda automatica"
                  : "pronto"}
          </span>
        </div>

        {caricamento && !dati && (
          <div className="community-empty">
            Verifico il collegamento con Buffer…
          </div>
        )}

        {dati && !buffer?.configurato && (
          <>
            <p className="community-rules-text">
              Buffer non è ancora collegato. Il piano gratuito
              non scade e non chiede carta: 3 canali, 10 post
              in coda per canale (lo slot si libera appena uno
              viene pubblicato) e API inclusa con 1.000
              richieste per canale al mese.
            </p>

            <ol className="community-rules-text">
              <li>
                Crea l&apos;account gratuito su Buffer e collega
                il profilo Instagram di Spotted Bologna.
              </li>

              <li>
                Apri la pagina della chiave API e copiala.
              </li>

              <li>
                Sul Worker aggiungi il secret{" "}
                <code>BUFFER_API_KEY</code> con quella chiave,
                poi ricarica questa pagina.
              </li>
            </ol>

            <div className="instagram-actions">
              <a
                className="community-secondary-btn"
                href={PAGINA_CHIAVE_BUFFER}
                target="_blank"
                rel="noopener noreferrer"
              >
                🔑 Chiave API Buffer
              </a>

              <a
                className="community-secondary-btn"
                href={APP_BUFFER}
                target="_blank"
                rel="noopener noreferrer"
              >
                Apri Buffer
              </a>
            </div>
          </>
        )}

        {dati && buffer?.configurato && (
          <>
            {buffer.errore && (
              <p className="instagram-feedback is-error">
                Buffer risponde: {buffer.errore}
              </p>
            )}

            <div className="social-form-grid">
              <label className="social-field">
                <span>Canale di pubblicazione</span>

                <select
                  value={canaleId}
                  onChange={(evento) =>
                    setCanaleId(evento.target.value)
                  }
                  aria-label="Canale Buffer"
                >
                  <option value="">
                    Nessuno · pubblicazione diretta
                  </option>

                  {canali.map((canale) => (
                    <option key={canale.id} value={canale.id}>
                      {etichettaCanale(canale)}
                      {canale.codaInPausa
                        ? " · coda in pausa"
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {canali.length === 0 && !buffer.errore && (
              <p className="community-chart-note">
                L&apos;API risponde ma non ci sono canali:
                collega il profilo Instagram dentro Buffer e
                poi premi “Ricarica canali”.
              </p>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={attivo}
              className={`community-switch-row${
                attivo ? " is-on" : ""
              }`}
              onClick={() => setAttivo(!attivo)}
              disabled={!canaleId}
            >
              <span className="community-switch-copy">
                <strong>
                  ⚡ Metti in coda su Buffer all&apos;approvazione
                </strong>
                <small>
                  {!canaleId
                    ? "Scegli prima il canale: senza canale la pubblicazione resta diretta su Instagram"
                    : attivo
                      ? "Quando approvi uno spotted, la card e la descrizione vanno nella coda del canale scelto: pubblica Buffer al posto tuo"
                      : "Gli spotted approvati vengono pubblicati subito con l'API di Instagram, senza passare da Buffer"}
                </small>
              </span>

              <span className="community-switch" aria-hidden="true">
                <span />
              </span>
            </button>

            <div className="instagram-meta-grid">
              <div>
                <span>Canale scelto</span>
                <strong>
                  {buffer.canaleNome || "nessuno"}
                </strong>
              </div>

              <div>
                <span>Canali visibili</span>
                <strong>{canali.length}</strong>
              </div>

              <div>
                <span>Coda gratuita</span>
                <strong>10 post per canale</strong>
              </div>
            </div>

            <div className="instagram-actions">
              <button
                type="button"
                className="community-primary-btn"
                onClick={salvaBuffer}
                disabled={salvataggio === "buffer"}
              >
                {salvataggio === "buffer"
                  ? "Salvo…"
                  : "Salva impostazioni Buffer"}
              </button>

              <button
                type="button"
                className="community-secondary-btn"
                onClick={() => carica()}
                disabled={caricamento}
              >
                Ricarica canali
              </button>
            </div>

            <p className="community-chart-note">
              La coda gratuita è un tetto di post in attesa, non
              un tetto mensile: pubblicando si libera subito uno
              slot. Le immagini arrivano a Buffer dallo stesso
              URL pubblico usato da Instagram.
            </p>
          </>
        )}

        {feedbackBuffer.testo && (
          <p
            className={`instagram-feedback${
              feedbackBuffer.tono === "errore"
                ? " is-error"
                : ""
            }`}
          >
            {feedbackBuffer.testo}
          </p>
        )}
      </section>

      <section className="community-card community-rules-wide">
        <div className="community-card-head">
          <div>
            <h3>Metricool</h3>
            <span>Analisi del profilo e dei concorrenti</span>
          </div>

          <span className="community-card-badge">solo analisi</span>
        </div>

        <p className="community-rules-text">
          Il piano gratuito di Metricool non scade e non chiede
          carta: 1 brand, 20 post al mese, 30 giorni di
          analytics e fino a 5 concorrenti per social network.
          L&apos;API però è riservata ai piani a pagamento, quindi
          da qui si salvano solo i profili da controllare:
          numeri e grafici si leggono dentro Metricool.
        </p>

        <div className="social-form-grid">
          <label className="social-field">
            <span>Profilo Instagram</span>

            <input
              type="text"
              value={profilo}
              onChange={(evento) => setProfilo(evento.target.value)}
              placeholder="spottedbologna"
              aria-label="Profilo Instagram da analizzare"
            />
          </label>
        </div>

        <div className="social-form-grid">
          {concorrenti.map((voce, indice) => (
            <label
              className="social-field"
              key={`concorrente-${indice}`}
            >
              <span>Concorrente {indice + 1}</span>

              <input
                type="text"
                value={voce}
                onChange={(evento) =>
                  cambiaConcorrente(indice, evento.target.value)
                }
                placeholder="@profilo"
                aria-label={`Profilo concorrente ${indice + 1}`}
              />
            </label>
          ))}
        </div>

        <div className="instagram-actions">
          <button
            type="button"
            className="community-primary-btn"
            onClick={salvaMetricool}
            disabled={salvataggio === "metricool"}
          >
            {salvataggio === "metricool"
              ? "Salvo…"
              : "Salva profili Metricool"}
          </button>

          <a
            className="community-secondary-btn"
            href={APP_METRICOOL}
            target="_blank"
            rel="noopener noreferrer"
          >
            📊 Apri Metricool
          </a>
        </div>

        {(handlePulito(profilo) || concorrentiSalvati.length > 0) && (
          <div className="social-link-row">
            {handlePulito(profilo) && (
              <a
                className="social-link"
                href={linkProfilo(handlePulito(profilo))}
                target="_blank"
                rel="noopener noreferrer"
              >
                @{handlePulito(profilo)} · il tuo profilo
              </a>
            )}

            {concorrentiSalvati.map((voce) => (
              <a
                className="social-link"
                key={voce}
                href={linkProfilo(handlePulito(voce))}
                target="_blank"
                rel="noopener noreferrer"
              >
                @{handlePulito(voce)}
              </a>
            ))}
          </div>
        )}

        <p className="community-chart-note">
          Su Metricool gratuito i concorrenti non si possono
          cambiare dopo averli aggiunti: scegli i 5 profili giusti
          prima di collegarli lì. I profili salvati qui restano
          modificabili in ogni momento.
        </p>

        {feedbackMetricool.testo && (
          <p
            className={`instagram-feedback${
              feedbackMetricool.tono === "errore"
                ? " is-error"
                : ""
            }`}
          >
            {feedbackMetricool.testo}
          </p>
        )}
      </section>
    </div>
  );
}

export default SocialIntegrations;
