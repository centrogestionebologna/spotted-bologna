import { useCallback, useEffect, useMemo, useState } from "react";

import { statisticheUtilizzo } from "../services/pushSender";
import { scegliTemaSpotted } from "../utils/temaSpotted";

const ETICHETTE_SEZIONI = {
  spotted: { etichetta: "Spotted nel feed", icona: "📰" },
  domande: { etichetta: "Domande della community", icona: "❓" },
  chat: { etichetta: "Chat temporanea", icona: "🌊" },
  direct: { etichetta: "Direct e chat dei gruppi", icona: "💬" },
  gruppi: { etichetta: "Gruppi", icona: "👥" },
  profilo: { etichetta: "Profilo e notifiche", icona: "🔔" },
  admin: { etichetta: "Dashboard admin", icona: "🛠" }
};

const GIORNI_SETTIMANA = [
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
  "Domenica"
];

const formattaDurata = (secondi) => {
  const totale = Math.max(0, Math.round(Number(secondi) || 0));

  if (totale < 60) return `${totale} s`;

  const minuti = Math.round(totale / 60);

  if (minuti < 60) return `${minuti} min`;

  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;

  return resto ? `${ore} h ${resto} min` : `${ore} h`;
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

const dataDaValore = (valore) => {
  if (!valore) return null;

  if (typeof valore.toDate === "function") {
    return valore.toDate();
  }

  if (valore instanceof Date) return valore;

  if (
    typeof valore === "object" &&
    Number.isFinite(valore.seconds)
  ) {
    return new Date(valore.seconds * 1000);
  }

  const data = new Date(valore);

  return Number.isNaN(data.getTime()) ? null : data;
};

const percentuale = (parte, totale) =>
  totale > 0 ? Math.round((parte / totale) * 100) : 0;

function UsageDashboard({
  utenti = [],
  posts = [],
  comments = [],
  likes = [],
  registro = [],
  pendingPosts = [],
  richiesteNickname = [],
  onApriUtente = () => {}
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
        "Statistiche non caricate:",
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

  const giorni = useMemo(() => dati?.days || [], [dati]);

  const ultimi14 = useMemo(
    () => giorni.slice(-14),
    [giorni]
  );

  const massimoAttivi = useMemo(
    () =>
      Math.max(
        1,
        ...ultimi14.map((giorno) => giorno.activeUsers)
      ),
    [ultimi14]
  );

  /* Nuovi iscritti per giorno, dagli account registrati. */
  const iscritti = useMemo(() => {
    const oggi = new Date();
    const inizioOggi = new Date(
      oggi.getFullYear(),
      oggi.getMonth(),
      oggi.getDate()
    );
    const domani = new Date(inizioOggi);
    domani.setDate(inizioOggi.getDate() + 1);

    const perGiorno = new Map();

    utenti.forEach((utente) => {
      const data = dataDaValore(utente.createdAt);
      if (!data) return;

      const chiave = `${data.getFullYear()}-${String(
        data.getMonth() + 1
      ).padStart(2, "0")}-${String(data.getDate()).padStart(
        2,
        "0"
      )}`;

      perGiorno.set(chiave, (perGiorno.get(chiave) || 0) + 1);
    });

    const elenco = [];

    for (let indietro = 13; indietro >= 0; indietro -= 1) {
      const inizio = new Date(inizioOggi);
      inizio.setDate(inizioOggi.getDate() - indietro);

      const fine = new Date(inizio);
      fine.setDate(inizio.getDate() + 1);

      const chiave = `${inizio.getFullYear()}-${String(
        inizio.getMonth() + 1
      ).padStart(2, "0")}-${String(inizio.getDate()).padStart(
        2,
        "0"
      )}`;

      const valore = perGiorno.get(chiave) || 0;

      elenco.push({
        chiave,
        etichetta: inizio.toLocaleDateString("it-IT", {
          day: "2-digit",
          month: "short"
        }),
        etichettaCompleta: inizio.toLocaleDateString("it-IT", {
          weekday: "long",
          day: "2-digit",
          month: "long"
        }),
        valore
      });
    }

    const contaTra = (da, a) =>
      utenti.filter((utente) => {
        const data = dataDaValore(utente.createdAt);
        return data && data >= da && data < a;
      }).length;

    const inizio7 = new Date(inizioOggi);
    inizio7.setDate(inizioOggi.getDate() - 6);
    const inizio7Prima = new Date(inizio7);
    inizio7Prima.setDate(inizio7.getDate() - 7);

    return {
      elenco,
      nuovi7: contaTra(inizio7, domani),
      precedenti7: contaTra(inizio7Prima, inizio7),
      totale: utenti.length
    };
  }, [utenti]);

  const massimoIscritti = useMemo(
    () =>
      Math.max(
        1,
        ...iscritti.elenco.map((giorno) => giorno.valore)
      ),
    [iscritti]
  );

  /* Interazioni degli ultimi 30 giorni. */
  const interazioni30 = useMemo(() => {
    const inizio = new Date();
    inizio.setDate(inizio.getDate() - 30);

    const recente = (valore) => {
      const data = dataDaValore(valore);
      return data && data >= inizio;
    };

    return {
      commenti: comments.filter((voce) =>
        recente(voce.createdAt)
      ).length,
      like: likes.filter((voce) => recente(voce.createdAt))
        .length
    };
  }, [comments, likes]);

  /* Interessi: temi degli spotted e spotted con più reazioni. */
  const interessi = useMemo(() => {
    const nomiUtenti = new Map();

    utenti.forEach((utente) =>
      nomiUtenti.set(
        utente.uid || utente.id,
        utente.nickname || utente.name || "Utente"
      )
    );

    const temi = new Map();
    const commentiPerPost = new Map();
    const likePerPost = new Map();

    comments.forEach((commento) => {
      commentiPerPost.set(
        commento.postId,
        (commentiPerPost.get(commento.postId) || 0) + 1
      );
    });

    likes.forEach((like) => {
      likePerPost.set(
        like.postId,
        (likePerPost.get(like.postId) || 0) + 1
      );
    });

    const spotted = posts.filter(
      (post) => post.type !== "groupProposal"
    );

    spotted.forEach((post) => {
      const tema = scegliTemaSpotted(post.text || "");

      if (!tema || tema.chiave === "bologna") return;

      const voce = temi.get(tema.chiave) || {
        chiave: tema.chiave,
        etichetta: tema.etichetta,
        icona: tema.icona,
        valore: 0
      };

      voce.valore += 1;
      temi.set(tema.chiave, voce);
    });

    const topPost = spotted
      .map((post) => {
        const numeroCommenti =
          commentiPerPost.get(post.id) || 0;
        const numeroLike = likePerPost.get(post.id) || 0;

        return {
          id: post.id,
          testo: String(post.text || "").trim(),
          autore:
            nomiUtenti.get(post.authorId) || "Anonimo",
          commenti: numeroCommenti,
          like: numeroLike,
          totale: numeroCommenti + numeroLike,
          tema: scegliTemaSpotted(post.text || "")
        };
      })
      .filter((voce) => voce.totale > 0)
      .sort((a, b) => b.totale - a.totale)
      .slice(0, 5);

    return {
      temi: Array.from(temi.values())
        .sort((a, b) => b.valore - a.valore)
        .slice(0, 6),
      totaleSpotted: spotted.length,
      topPost
    };
  }, [posts, comments, likes, utenti]);

  /* Chi anima la community (spotted, commenti, like). */
  const topContributor = useMemo(() => {
    const attivita = new Map();

    const incrementa = (uid, campo) => {
      if (!uid) return;

      const voce = attivita.get(uid) || {
        posts: 0,
        commenti: 0,
        like: 0
      };

      voce[campo] += 1;
      attivita.set(uid, voce);
    };

    posts.forEach((post) => incrementa(post.authorId, "posts"));
    comments.forEach((commento) =>
      incrementa(commento.userId, "commenti")
    );
    likes.forEach((like) => incrementa(like.userId, "like"));

    return utenti
      .map((utente) => {
        const voce =
          attivita.get(utente.uid || utente.id) || {
            posts: 0,
            commenti: 0,
            like: 0
          };

        return {
          utente,
          attivita: voce,
          totale: voce.posts + voce.commenti + voce.like
        };
      })
      .filter((voce) => voce.totale > 0)
      .sort((a, b) => b.totale - a.totale)
      .slice(0, 5);
  }, [utenti, posts, comments, likes]);

  const oggi = dati?.today || {
    activeUsers: 0,
    sessions: 0,
    seconds: 0,
    views: 0,
    returningUsers: 0
  };
  const settimana = dati?.week || {
    uniqueUsers: 0,
    activeUsers: 0,
    sessions: 0,
    seconds: 0,
    views: 0,
    returningUsers: 0,
    nuoviAttivi: 0
  };
  const mese = dati?.month || {
    uniqueUsers: 0,
    seconds: 0,
    sessions: 0,
    newSignups: 0
  };

  const sezioni = useMemo(
    () =>
      (dati?.sezioni || [])
        .filter((voce) => voce.seconds > 0)
        .map((voce) => ({
          ...voce,
          ...(ETICHETTE_SEZIONI[voce.key] || {
            etichetta: voce.key,
            icona: "📊"
          })
        })),
    [dati]
  );

  const totaleSecondiSezioni = useMemo(
    () =>
      sezioni.reduce(
        (totale, voce) => totale + voce.seconds,
        0
      ),
    [sezioni]
  );

  const fasce = useMemo(
    () =>
      Array.isArray(dati?.fasce) && dati.fasce.length === 7
        ? dati.fasce
        : Array.from({ length: 7 }, () => Array(24).fill(0)),
    [dati]
  );

  const massimoFascia = useMemo(
    () =>
      Math.max(
        1,
        ...fasce.flatMap((riga) => riga)
      ),
    [fasce]
  );

  const picco = useMemo(() => {
    let migliore = { giorno: 0, ora: 0, valore: 0 };

    fasce.forEach((riga, giorno) => {
      riga.forEach((valore, ora) => {
        if (valore > migliore.valore) {
          migliore = { giorno, ora, valore };
        }
      });
    });

    return migliore;
  }, [fasce]);

  const tempoMedioSessione = settimana.sessions
    ? settimana.seconds / settimana.sessions
    : 0;

  const mediaAttiviGiorno = giorni.length
    ? Math.round(
        giorni
          .slice(-7)
          .reduce(
            (totale, giorno) => totale + giorno.activeUsers,
            0
          ) / Math.max(1, Math.min(7, giorni.length))
      )
    : 0;

  const adesione = percentuale(
    mese.uniqueUsers,
    iscritti.totale
  );

  const ritorno = percentuale(
    settimana.returningUsers,
    settimana.activeUsers
  );

  const differenzaIscritti =
    iscritti.nuovi7 - iscritti.precedenti7;

  const inModerazione =
    pendingPosts.length + richiesteNickname.length;

  const esperienza = { mediaAttiviGiorno, adesione };

  return (
    <div className="usage-panel">
      <div className="usage-head">
        <div>
          <h3>📊 Panoramica della community</h3>
          <p>
            Crescita, presenza, tempo passato e interessi di Spotted
            Bologna. Dati degli ultimi 30 giorni.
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
                {oggi.sessions} sessioni
                {oggi.returningUsers
                  ? ` · ${oggi.returningUsers} di ritorno`
                  : ""}
              </small>
            </div>

            <div className="usage-kpi">
              <span>📅 Attivi 7 giorni</span>
              <strong>{settimana.uniqueUsers}</strong>
              <small>
                media {esperienza.mediaAttiviGiorno} al giorno
              </small>
            </div>

            <div className="usage-kpi">
              <span>📆 Attivi 30 giorni</span>
              <strong>{mese.uniqueUsers}</strong>
              <small>
                {esperienza.adesione}% degli iscritti
              </small>
            </div>

            <div className="usage-kpi">
              <span>🔁 Ritorno</span>
              <strong>{ritorno}%</strong>
              <small>
                {settimana.returningUsers} di {settimana.activeUsers}{" "}
                attivi in 7 giorni erano già stati visti
              </small>
            </div>

            <div className="usage-kpi">
              <span>⏱ Tempo medio</span>
              <strong>
                {formattaDurata(tempoMedioSessione)}
              </strong>
              <small>per sessione, ultimi 7 giorni</small>
            </div>

            <div className="usage-kpi">
              <span>🕒 Tempo totale</span>
              <strong>{formattaDurata(mese.seconds)}</strong>
              <small>ultimi 30 giorni</small>
            </div>

            <div className="usage-kpi">
              <span>🌱 Nuovi iscritti</span>
              <strong>{iscritti.nuovi7}</strong>
              <small>
                ultimi 7 giorni ·{" "}
                {differenzaIscritti === 0
                  ? "come i 7 precedenti"
                  : `${differenzaIscritti > 0 ? "+" : "−"}${Math.abs(
                      differenzaIscritti
                    )} sui 7 precedenti`}
              </small>
            </div>

            <div className="usage-kpi">
              <span>💬 Interazioni</span>
              <strong>
                {interazioni30.commenti + interazioni30.like}
              </strong>
              <small>
                ultimi 30 giorni · {interazioni30.commenti} commenti ·{" "}
                {interazioni30.like} like
              </small>
            </div>

            <div className="usage-kpi">
              <span>⏳ In moderazione</span>
              <strong>{inModerazione}</strong>
              <small>
                {pendingPosts.length} spotted · {richiesteNickname.length}{" "}
                nickname
              </small>
            </div>
          </div>

          <div className="usage-charts">
            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Presenza ogni giorno</h4>
                <span>Chi apre l'app, ultimi 14 giorni</span>
              </div>

              <div className="usage-chart">
                {ultimi14.map((giorno) => (
                  <div
                    className="usage-bar-wrap"
                    key={giorno.day}
                    title={`${formattaGiorno(giorno.day)}: ${
                      giorno.activeUsers
                    } attivi · ${
                      giorno.returningUsers || 0
                    } di ritorno · ${giorno.sessions} sessioni · ${formattaDurata(
                      giorno.seconds
                    )}`}
                  >
                    <span
                      className="usage-bar"
                      style={{
                        height: `${Math.max(
                          3,
                          (giorno.activeUsers / massimoAttivi) * 100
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

              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>Giorno</th>
                      <th>Attivi</th>
                      <th>Nuovi</th>
                      <th>Di ritorno</th>
                      <th>Tempo</th>
                    </tr>
                  </thead>

                  <tbody>
                    {giorni
                      .slice(-7)
                      .reverse()
                      .map((giorno) => (
                        <tr key={giorno.day}>
                          <td>{formattaGiorno(giorno.day)}</td>
                          <td>{giorno.activeUsers}</td>
                          <td>{giorno.newActive || 0}</td>
                          <td>{giorno.returningUsers || 0}</td>
                          <td>{formattaDurata(giorno.seconds)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Crescita iscritti</h4>
                <span>Nuovi account, ultimi 14 giorni</span>
              </div>

              <div className="usage-chart">
                {iscritti.elenco.map((giorno) => (
                  <div
                    className="usage-bar-wrap"
                    key={giorno.chiave}
                    title={`${giorno.etichettaCompleta}: ${giorno.valore} nuovi iscritti`}
                  >
                    <span
                      className="usage-bar is-growth"
                      style={{
                        height: `${Math.max(
                          3,
                          (giorno.valore / massimoIscritti) * 100
                        )}%`
                      }}
                    />

                    <span className="usage-bar-value">
                      {giorno.valore}
                    </span>

                    <span className="usage-bar-label">
                      {giorno.etichetta}
                    </span>
                  </div>
                ))}
              </div>

              <p className="usage-nota">
                {iscritti.totale} iscritti in tutto ·{" "}
                {mese.newSignups || 0} negli ultimi 30 giorni.
              </p>
            </section>
          </div>

          <div className="usage-charts">
            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Dove passano il tempo</h4>
                <span>Secondi per parte dell'app, ultimi 30 giorni</span>
              </div>

              {sezioni.length === 0 ? (
                <p className="usage-vuoto">
                  Ancora nessun tempo registrato per parte. I dati
                  partono dall'apertura dell'app dopo questo
                  aggiornamento.
                </p>
              ) : (
                <div className="usage-section-bars">
                  {sezioni.map((voce) => (
                    <div
                      className="usage-section-row"
                      key={voce.key}
                    >
                      <div className="usage-section-top">
                        <span className="usage-section-label">
                          <span aria-hidden="true">{voce.icona}</span>{" "}
                          {voce.etichetta}
                        </span>

                        <span className="usage-section-value">
                          {formattaDurata(voce.seconds)} ·{" "}
                          {percentuale(
                            voce.seconds,
                            totaleSecondiSezioni
                          )}
                          %
                        </span>
                      </div>

                      <div className="usage-section-track">
                        <span
                          className="usage-section-fill"
                          style={{
                            width: `${Math.max(
                              3,
                              percentuale(
                                voce.seconds,
                                totaleSecondiSezioni
                              )
                            )}%`
                          }}
                        />
                      </div>

                      <small className="usage-section-meta">
                        {voce.users}{" "}
                        {voce.users === 1 ? "persona" : "persone"} ·
                        media{" "}
                        {formattaDurata(
                          voce.users
                            ? voce.seconds / voce.users
                            : 0
                        )}{" "}
                        a testa
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Quando sono attivi</h4>
                <span>Giorno e ora in Italia, ultimi 30 giorni</span>
              </div>

              <div className="usage-heatmap">
                <div className="usage-heat-grid">
                  {fasce.map((riga, indiceGiorno) => (
                    <div
                      className="usage-heat-row"
                      key={GIORNI_SETTIMANA[indiceGiorno]}
                    >
                      <span className="usage-heat-day">
                        {GIORNI_SETTIMANA[indiceGiorno].slice(0, 3)}
                      </span>

                      {riga.map((valore, ora) => (
                        <span
                          key={ora}
                          className="usage-heat-cell"
                          style={{
                            background: valore
                              ? `rgba(244, 197, 66, ${Math.max(
                                  0.16,
                                  (valore / massimoFascia) * 0.92
                                )})`
                              : "rgba(255, 255, 255, 0.04)"
                          }}
                          title={`${GIORNI_SETTIMANA[indiceGiorno]} alle ${String(
                            ora
                          ).padStart(2, "0")}:00 · ${valore} presenze`}
                        />
                      ))}
                    </div>
                  ))}

                  <div className="usage-heat-hour-labels">
                    <span />
                    {Array.from({ length: 24 }, (_, ora) => (
                      <span key={ora}>
                        {ora % 3 === 0 ? ora : ""}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <p className="usage-nota">
                {picco.valore > 0
                  ? `Momento di punta: ${
                      GIORNI_SETTIMANA[picco.giorno]
                    } alle ${String(picco.ora).padStart(
                      2,
                      "0"
                    )}:00 (${picco.valore} presenze).`
                  : "Ancora nessun dato sugli orari di accesso."}
              </p>
            </section>
          </div>

          <div className="usage-charts">
            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Interessi della community</h4>
                <span>Temi più presenti negli spotted</span>
              </div>

              {interessi.temi.length === 0 ? (
                <p className="usage-vuoto">
                  Nessun tema riconosciuto negli spotted.
                </p>
              ) : (
                <div className="usage-section-bars">
                  {interessi.temi.map((tema) => (
                    <div
                      className="usage-section-row"
                      key={tema.chiave}
                    >
                      <div className="usage-section-top">
                        <span className="usage-section-label">
                          <span aria-hidden="true">{tema.icona}</span>{" "}
                          {tema.etichetta}
                        </span>

                        <span className="usage-section-value">
                          {tema.valore} spotted ·{" "}
                          {percentuale(
                            tema.valore,
                            interessi.totaleSpotted
                          )}
                          %
                        </span>
                      </div>

                      <div className="usage-section-track">
                        <span
                          className="usage-section-fill"
                          style={{
                            width: `${Math.max(
                              3,
                              percentuale(
                                tema.valore,
                                interessi.temi[0].valore
                              )
                            )}%`
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="usage-card">
              <div className="usage-card-head">
                <h4>Spotted più discussi</h4>
                <span>Per commenti e like totali</span>
              </div>

              {interessi.topPost.length === 0 ? (
                <p className="usage-vuoto">
                  Ancora nessuno spotted con commenti o like.
                </p>
              ) : (
                <ol className="usage-top-posts">
                  {interessi.topPost.map((voce, indice) => (
                    <li key={voce.id}>
                      <span className="usage-top-post-rank">
                        {indice + 1}
                      </span>

                      <div className="usage-top-post-main">
                        <p>
                          {voce.tema?.icona ? (
                            <span aria-hidden="true">
                              {voce.tema.icona}{" "}
                            </span>
                          ) : null}
                          {voce.testo.length > 95
                            ? `${voce.testo.slice(0, 95).trim()}…`
                            : voce.testo || "Senza testo"}
                        </p>

                        <small>
                          {voce.autore} · {voce.commenti} commenti ·{" "}
                          {voce.like} like
                        </small>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="usage-charts">
            <section className="usage-card usage-people">
              <div className="usage-card-head">
                <h4>Chi anima la community</h4>
                <span>Più attivi per spotted, commenti e like</span>
              </div>

              {topContributor.length === 0 ? (
                <p className="usage-vuoto">
                  Ancora nessuna attività registrata.
                </p>
              ) : (
                <ul>
                  {topContributor.map(
                    ({ utente, attivita, totale }) => (
                      <li key={utente.uid || utente.id}>
                        <button
                          type="button"
                          className="usage-person-button"
                          onClick={() => onApriUtente(utente)}
                        >
                          <span className="usage-person-avatar">
                            {(utente.nickname ||
                              utente.name ||
                              "U")
                              .slice(0, 1)
                              .toUpperCase()}
                          </span>

                          <span className="usage-person-main">
                            <strong>
                              {utente.nickname ||
                                utente.name ||
                                "Utente"}
                            </strong>
                            <small>
                              {attivita.posts} spotted ·{" "}
                              {attivita.commenti} commenti ·{" "}
                              {attivita.like} like
                            </small>
                          </span>

                          <span className="usage-person-time">
                            {totale}
                          </span>
                        </button>
                      </li>
                    )
                  )}
                </ul>
              )}
            </section>

            <section className="usage-card usage-people">
              <div className="usage-card-head">
                <h4>Chi ci passa più tempo</h4>
                <span>Tempo totale nell'app</span>
              </div>

              {(dati.topUsers || []).length === 0 ? (
                <p className="usage-vuoto">
                  Ancora nessun accesso registrato.
                </p>
              ) : (
                <ul>
                  {(dati.topUsers || [])
                    .slice(0, 8)
                    .map((persona) => (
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

          {giorni.length === 0 ||
          (mese.sessions === 0 && sezioni.length === 0) ? (
            <p className="usage-vuoto">
              Nessun dato di utilizzo. Le statistiche partono dalla
              prossima apertura dell'app.
            </p>
          ) : null}

          <p className="usage-nota">
            Il tempo conta solo la pagina visibile. Le statistiche
            partono dagli account connessi; gli ospiti non sono
            conteggiati. Fonte: {registro.length} eventi nel registro.
          </p>
        </>
      )}
    </div>
  );
}

export default UsageDashboard;
