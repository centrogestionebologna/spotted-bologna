import { useCallback, useEffect, useMemo, useState } from "react";

import { statisticheUtilizzo } from "../services/pushSender";

const LIMITI_FIRESTORE = [
  { etichetta: "Letture documento", valore: "50.000 / giorno" },
  { etichetta: "Scritture", valore: "20.000 / giorno" },
  { etichetta: "Eliminazioni", valore: "20.000 / giorno" },
  { etichetta: "Spazio totale", valore: "1 GiB" }
];

const LIMITI_CLOUDFLARE = [
  { etichetta: "Richieste al Worker", valore: "100.000 / giorno" },
  { etichetta: "Tempo CPU", valore: "10 ms per richiesta" },
  { etichetta: "Sotto-richieste", valore: "50 per richiesta" },
  { etichetta: "Piano", valore: "Free" }
];

const formattaDurata = (secondi) => {
  const totale = Math.max(0, Math.round(Number(secondi) || 0));

  if (totale < 60) return `${totale} s`;

  const minuti = Math.round(totale / 60);

  if (minuti < 60) return `${minuti} min`;

  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;

  return resto
    ? `${ore} h ${resto} min`
    : `${ore} h`;
};

const formattaGiorno = (chiave) => {
  if (!chiave) return "-";

  const data = new Date(`${chiave}T12:00:00`);

  if (Number.isNaN(data.getTime())) return chiave;

  return data.toLocaleDateString("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "short"
  });
};

const formattaAccesso = (valore) => {
  if (!valore) return "mai";

  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "-";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

function UsageDashboard({
  utenti = [],
  posts = [],
  comments = [],
  likes = [],
  registro = [],
  pendingPosts = []
}) {
  const [dati, setDati] = useState(null);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState("");

  const carica = useCallback(async () => {
    setCaricamento(true);
    setErrore("");

    try {
      const risultato = await statisticheUtilizzo(30);
      setDati(risultato);
    } catch (erroreCaricamento) {
      console.error(
        "Statistiche di utilizzo non caricate:",
        erroreCaricamento
      );

      setErrore(
        "Non riesco a leggere le statistiche. Riprova."
      );
    } finally {
      setCaricamento(false);
    }
  }, []);

  useEffect(() => {
    carica();
  }, [carica]);

  const giorni = useMemo(
    () => dati?.days || [],
    [dati]
  );

  const ultimi14 = useMemo(
    () => giorni.slice(-14),
    [giorni]
  );

  const massimoGiorno = useMemo(
    () =>
      Math.max(
        1,
        ...ultimi14.map((giorno) => giorno.activeUsers)
      ),
    [ultimi14]
  );

  const documenti = useMemo(
    () => [
      { etichetta: "Utenti", valore: utenti.length },
      { etichetta: "Spotted", valore: posts.length },
      { etichetta: "Commenti", valore: comments.length },
      { etichetta: "Like", valore: likes.length },
      { etichetta: "Pending", valore: pendingPosts.length },
      { etichetta: "Registro", valore: registro.length }
    ],
    [
      utenti.length,
      posts.length,
      comments.length,
      likes.length,
      pendingPosts.length,
      registro.length
    ]
  );

  const totaleDocumenti = documenti.reduce(
    (totale, voce) => totale + voce.valore,
    0
  );

  /*
   * Stima prudente: un documento medio pesa circa 1 KB. Le foto negli
   * spotted sono piu' pesanti e non sono conteggiate qui.
   */
  const spazioStimatoMb =
    (totaleDocumenti * 1024) / (1024 * 1024);
  const percentualeSpazio = Math.min(
    100,
    (spazioStimatoMb / 1024) * 100
  );

  const settimana = dati?.week || {
    uniqueUsers: 0,
    activeUsers: 0,
    sessions: 0,
    seconds: 0,
    views: 0
  };
  const oggi = dati?.today || {
    activeUsers: 0,
    sessions: 0,
    seconds: 0,
    views: 0
  };
  const mese = dati?.month || settimana;

  const tempoMedio = settimana.sessions
    ? settimana.seconds / settimana.sessions
    : 0;

  return (
    <div className="usage-panel">
      <div className="usage-head">
        <div>
          <h3>📈 Utilizzo dell'app</h3>
          <p>
            Chi apre Spotted Bologna, per quanto tempo e
            cosa consuma. Dati degli ultimi 30 giorni.
          </p>
        </div>

        <button
          type="button"
          className="usage-refresh"
          onClick={carica}
          disabled={caricamento}
        >
          {caricamento ? "Aggiorno..." : "🔄 Aggiorna"}
        </button>
      </div>

      {errore && (
        <p className="usage-errore" role="alert">
          {errore}
        </p>
      )}

      {!errore && !dati && caricamento && (
        <p className="usage-vuoto">Carico i dati...</p>
      )}

      {dati && (
        <>
          <div className="usage-kpis">
            <div className="usage-kpi">
              <span>👤 Attivi oggi</span>
              <strong>{oggi.activeUsers}</strong>
              <small>
                {oggi.sessions} sessioni ·{" "}
                {oggi.views} rilevazioni
              </small>
            </div>

            <div className="usage-kpi">
              <span>📅 Attivi 7 giorni</span>
              <strong>{settimana.uniqueUsers}</strong>
              <small>
                {settimana.sessions} sessioni
              </small>
            </div>

            <div className="usage-kpi">
              <span>⏱ Tempo medio</span>
              <strong>{formattaDurata(tempoMedio)}</strong>
              <small>per sessione, ultimi 7 giorni</small>
            </div>

            <div className="usage-kpi">
              <span>🕒 Tempo totale</span>
              <strong>
                {formattaDurata(settimana.seconds)}
              </strong>
              <small>ultimi 7 giorni</small>
            </div>

            <div className="usage-kpi">
              <span>📆 Attivi 30 giorni</span>
              <strong>{mese.uniqueUsers}</strong>
              <small>su {utenti.length} iscritti</small>
            </div>
          </div>

          {giorni.length === 0 ||
          mese.sessions === 0 ? (
            <p className="usage-vuoto">
              Nessun dato di utilizzo. Le statistiche
              partono dalla prossima apertura dell'app,
              dopo il deploy del Worker aggiornato.
            </p>
          ) : (
            <div className="usage-charts">
              <section className="usage-card">
                <div className="usage-card-head">
                  <h4>Utenti attivi al giorno</h4>
                  <span>Ultimi 14 giorni</span>
                </div>

                <div className="usage-chart">
                  {ultimi14.map((giorno) => (
                    <div
                      className="usage-bar-wrap"
                      key={giorno.day}
                      title={`${formattaGiorno(
                        giorno.day
                      )}: ${giorno.activeUsers} utenti, ${formattaDurata(
                        giorno.seconds
                      )}`}
                    >
                      <span
                        className="usage-bar"
                        style={{
                          height: `${Math.max(
                            3,
                            (giorno.activeUsers /
                              massimoGiorno) *
                              100
                          )}%`
                        }}
                      />

                      <span className="usage-bar-value">
                        {giorno.activeUsers}
                      </span>

                      <span className="usage-bar-label">
                        {formattaGiorno(giorno.day)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="usage-card">
                <div className="usage-card-head">
                  <h4>Ultimi 7 giorni</h4>
                  <span>Attivi, sessioni e tempo</span>
                </div>

                <div className="usage-table-wrap">
                  <table className="usage-table">
                    <thead>
                      <tr>
                        <th>Giorno</th>
                        <th>Attivi</th>
                        <th>Sessioni</th>
                        <th>Tempo</th>
                      </tr>
                    </thead>

                    <tbody>
                      {giorni.slice(-7).map((giorno) => (
                        <tr key={giorno.day}>
                          <td>{formattaGiorno(giorno.day)}</td>
                          <td>{giorno.activeUsers}</td>
                          <td>{giorno.sessions}</td>
                          <td>
                            {formattaDurata(giorno.seconds)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="usage-card usage-people">
                <div className="usage-card-head">
                  <h4>Chi accede</h4>
                  <span>Per tempo totale nell'app</span>
                </div>

                {(dati.topUsers || []).length === 0 ? (
                  <p className="usage-vuoto">
                    Ancora nessun accesso registrato.
                  </p>
                ) : (
                  <ul>
                    {(dati.topUsers || []).map((persona) => (
                      <li key={persona.uid}>
                        <span className="usage-person-avatar">
                          {(persona.nickname || "U")
                            .slice(0, 1)
                            .toUpperCase()}
                        </span>

                        <span className="usage-person-main">
                          <strong>
                            {persona.nickname || "Utente"}
                          </strong>
                          <small>
                            Ultimo accesso:{" "}
                            {formattaAccesso(
                              persona.lastSeenAt
                            )}{" "}
                            · {persona.sessions} sessioni
                          </small>
                        </span>

                        <span className="usage-person-time">
                          {formattaDurata(
                            persona.totalSeconds
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          <div className="usage-charts">
            <section className="usage-card">
              <div className="usage-card-head">
                <h4>🔥 Firestore</h4>
                <span>Documenti e limiti del piano Free</span>
              </div>

              <div className="usage-docs">
                {documenti.map((voce) => (
                  <div key={voce.etichetta}>
                    <span>{voce.etichetta}</span>
                    <strong>{voce.valore}</strong>
                  </div>
                ))}
              </div>

              <p className="usage-nota">
                {totaleDocumenti.toLocaleString("it-IT")}{" "}
                documenti in tutto · spazio stimato{" "}
                {spazioStimatoMb < 1
                  ? "< 1 MB"
                  : `${spazioStimatoMb.toFixed(
                      1
                    )} MB`}{" "}
                su 1 GiB.
              </p>

              <div className="usage-limit-bar">
                <span
                  style={{
                    width: `${Math.max(
                      1,
                      percentualeSpazio
                    )}%`
                  }}
                />
              </div>

              <ul className="usage-limits">
                {LIMITI_FIRESTORE.map((limite) => (
                  <li key={limite.etichetta}>
                    <span>{limite.etichetta}</span>
                    <strong>{limite.valore}</strong>
                  </li>
                ))}
              </ul>

              <p className="usage-nota">
                La stima dello spazio non conta le foto, che
                pesano più di un documento normale. Il consumo
                esatto del giorno è nella console Firebase.
              </p>

              <a
                className="usage-link"
                href="https://console.firebase.google.com/"
                target="_blank"
                rel="noreferrer"
              >
                Apri la console Firebase ↗
              </a>
            </section>

            <section className="usage-card">
              <div className="usage-card-head">
                <h4>⚡ Cloudflare Worker</h4>
                <span>Limiti del piano Free</span>
              </div>

              <ul className="usage-limits">
                {LIMITI_CLOUDFLARE.map((limite) => (
                  <li key={limite.etichetta}>
                    <span>{limite.etichetta}</span>
                    <strong>{limite.valore}</strong>
                  </li>
                ))}
              </ul>

              <p className="usage-nota">
                Oggi ci sono state {oggi.sessions} aperture
                dell'app; {mese.sessions} negli ultimi 30
                giorni. Il numero esatto di richieste e il
                tempo CPU sono nella dashboard Cloudflare.
              </p>

              <a
                className="usage-link"
                href="https://dash.cloudflare.com/"
                target="_blank"
                rel="noreferrer"
              >
                Apri Cloudflare ↗
              </a>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default UsageDashboard;
