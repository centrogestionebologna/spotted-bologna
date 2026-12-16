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

const formattaGiornoEsteso = (chiave) => {
  if (!chiave) return "-";

  const data = new Date(`${chiave}T12:00:00`);

  if (Number.isNaN(data.getTime())) return chiave;

  return data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "2-digit",
    month: "long"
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

/* Grafico cartesiano a linea, con assi e griglia. */
function CartesianChart({ dati, colore = "#22d3ee", altezza = 180 }) {
  const larghezza = 520;
  const margineSinistra = 34;
  const margineBasso = 26;
  const margineAlto = 12;
  const margineDestra = 10;

  const valori = dati.map((voce) => Number(voce.valore) || 0);
  const massimo = Math.max(1, ...valori);
  const passoY = Math.ceil(massimo / 4) || 1;
  const massimoArrotondato = passoY * 4;

  const areaUtileX = larghezza - margineSinistra - margineDestra;
  const areaUtileY = altezza - margineBasso - margineAlto;

  const punti = dati.map((voce, indice) => {
    const x =
      margineSinistra +
      (dati.length <= 1
        ? areaUtileX / 2
        : (indice / (dati.length - 1)) * areaUtileX);
    const y =
      margineAlto +
      areaUtileY -
      ((Number(voce.valore) || 0) / massimoArrotondato) *
        areaUtileY;

    return { x, y, voce };
  });

  const linea = punti
    .map((punto, indice) =>
      `${indice === 0 ? "M" : "L"} ${punto.x.toFixed(1)} ${punto.y.toFixed(1)}`
    )
    .join(" ");

  const taccheY = [0, 1, 2, 3, 4].map(
    (indice) => margineAlto + (indice / 4) * areaUtileY
  );

  const etichetteY = [0, 1, 2, 3, 4].map(
    (indice) => Math.round((4 - indice) * passoY)
  );

  return (
    <svg
      className="usage-cartesian"
      viewBox={`0 0 ${larghezza} ${altezza}`}
      role="img"
      aria-label="Grafico cartesiano"
    >
      {taccheY.map((y, indice) => (
        <g key={indice}>
          <line
            x1={margineSinistra}
            x2={larghezza - margineDestra}
            y1={y}
            y2={y}
            className="usage-cartesian-grid"
          />
          <text
            x={margineSinistra - 6}
            y={y + 3}
            textAnchor="end"
            className="usage-cartesian-tick"
          >
            {etichetteY[indice]}
          </text>
        </g>
      ))}

      <line
        x1={margineSinistra}
        x2={larghezza - margineDestra}
        y1={altezza - margineBasso}
        y2={altezza - margineBasso}
        className="usage-cartesian-axis"
      />
      <line
        x1={margineSinistra}
        x2={margineSinistra}
        y1={margineAlto}
        y2={altezza - margineBasso}
        className="usage-cartesian-axis"
      />

      {punti.length > 1 && (
        <path
          d={linea}
          fill="none"
          stroke={colore}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          className="usage-cartesian-line"
        />
      )}

      {punti.map((punto, indice) => (
        <circle
          key={indice}
          cx={punto.x}
          cy={punto.y}
          r="3.5"
          fill={colore}
          className="usage-cartesian-point"
        >
          <title>
            {punto.voce.etichettaCompleta || punto.voce.etichetta}:{" "}
            {punto.voce.valore}
          </title>
        </circle>
      ))}

      {punti.map((punto, indice) => {
        if (indice % Math.max(1, Math.floor(dati.length / 7)) !== 0) {
          return null;
        }

        return (
          <text
            key={`x-${indice}`}
            x={punto.x}
            y={altezza - 6}
            textAnchor="middle"
            className="usage-cartesian-label"
          >
            {punto.voce.etichetta}
          </text>
        );
      })}
    </svg>
  );
}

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
  const [escludiAdmin, setEscludiAdmin] = useState(false);
  const [giornoAperto, setGiornoAperto] = useState(null);

  const carica = useCallback(async () => {
    setCaricamento(true);
    setErrore("");

    try {
      const risultato = await statisticheUtilizzo(30, escludiAdmin);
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
  }, [escludiAdmin]);

  useEffect(() => {
    carica();
  }, [carica]);

  const giorni = useMemo(() => dati?.days || [], [dati]);

  const ultimi14 = useMemo(
    () => giorni.slice(-14),
    [giorni]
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
  const visiteLogin = dati?.logins || {
    today: { views: 0, visitors: 0 },
    month: { views: 0, visitors: 0 }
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

  /* Dati per i grafici cartesiani. */
  const datiPresenza = useMemo(
    () =>
      ultimi14.map((giorno) => ({
        etichetta: formattaGiorno(giorno.day),
        etichettaCompleta: formattaGiornoEsteso(giorno.day),
        valore: giorno.activeUsers
      })),
    [ultimi14]
  );

  const datiCrescita = useMemo(
    () =>
      iscritti.elenco.map((giorno) => ({
        etichetta: giorno.etichetta,
        etichettaCompleta: giorno.etichettaCompleta,
        valore: giorno.valore
      })),
    [iscritti]
  );

  /* Visite alla pagina di login per giorno. */
  const datiLogin = useMemo(
    () =>
      ultimi14.map((giorno) => ({
        etichetta: formattaGiorno(giorno.day),
        etichettaCompleta: formattaGiornoEsteso(giorno.day),
        valore: giorno.loginVisits || 0
      })),
    [ultimi14]
  );

  const giorniDettaglio = useMemo(
    () => giorni.slice(-7).reverse(),
    [giorni]
  );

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

        <div className="usage-head-actions">
          <button
            type="button"
            className={`usage-toggle ${escludiAdmin ? "is-on" : ""}`}
            onClick={() => setEscludiAdmin((valore) => !valore)}
            title="Esclude gli admin dalle statistiche"
          >
            {escludiAdmin
              ? "Admin esclusi"
              : "Rimuovi admin dalle statistiche"}
          </button>

          <button
            type="button"
            className="usage-refresh"
            onClick={carica}
            disabled={caricamento}
          >
            {caricamento ? "Aggiorno..." : "🔄 Aggiorna"}
          </button>
        </div>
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
                media {mediaAttiviGiorno} al giorno
              </small>
            </div>

            <div className="usage-kpi">
              <span>📆 Attivi 30 giorni</span>
              <strong>{mese.uniqueUsers}</strong>
              <small>
                {adesione}% degli iscritti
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

          {/* Card 1: presenza */}
          <section className="usage-card usage-card-wide">
            <div className="usage-card-head">
              <div>
                <h4>Presenza della community</h4>
                <span>
                  Attivi 30 giorni, tempo medio e chi si collega ogni giorno
                </span>
              </div>
            </div>

            <div className="usage-card-subkpis">
              <div>
                <strong>{mese.uniqueUsers}</strong>
                <span>Attivi 30 giorni</span>
              </div>
              <div>
                <strong>{formattaDurata(tempoMedioSessione)}</strong>
                <span>Tempo medio per sessione</span>
              </div>
              <div>
                <strong>{mediaAttiviGiorno}</strong>
                <span>Media attivi al giorno</span>
              </div>
            </div>

            <h5 className="usage-subtitle">
              Presenza ogni giorno (ultimi 14 giorni)
            </h5>
            <CartesianChart dati={datiPresenza} colore="#22d3ee" />

            <h5 className="usage-subtitle">
              Chi si collega ogni giorno
            </h5>
            <p className="usage-nota">
              Clicca su un giorno per vedere nomi, tempo e sessioni.
            </p>

            <div className="usage-day-list">
              {giorniDettaglio.map((giorno) => {
                const aperto = giornoAperto === giorno.day;
                const utentiGiorno = giorno.users || [];

                return (
                  <div
                    className={`usage-day ${aperto ? "is-open" : ""}`}
                    key={giorno.day}
                  >
                    <button
                      type="button"
                      className="usage-day-head"
                      onClick={() =>
                        setGiornoAperto(aperto ? null : giorno.day)
                      }
                    >
                      <span className="usage-day-date">
                        {formattaGiornoEsteso(giorno.day)}
                      </span>
                      <span className="usage-day-meta">
                        {giorno.activeUsers} attivi ·{" "}
                        {giorno.newActive || 0} nuovi ·{" "}
                        {giorno.returningUsers || 0} di ritorno ·{" "}
                        {formattaDurata(giorno.seconds)}
                      </span>
                      <span className="usage-day-toggle">
                        {aperto ? "▲" : "▼"}
                      </span>
                    </button>

                    {aperto && (
                      <div className="usage-day-body">
                        {utentiGiorno.length === 0 ? (
                          <p className="usage-vuoto">
                            Nessun accesso registrato.
                          </p>
                        ) : (
                          <ul className="usage-day-users">
                            {utentiGiorno.map((persona) => (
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
                                    {persona.sessions} sessioni
                                  </small>
                                </span>
                                <span className="usage-person-time">
                                  {formattaDurata(persona.seconds)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 2: crescita e interessi */}
          <section className="usage-card usage-card-wide">
            <div className="usage-card-head">
              <div>
                <h4>Crescita e interessi</h4>
                <span>
                  Iscritti, tempo per parte, orari, temi e persone più attive
                </span>
              </div>
            </div>

            <h5 className="usage-subtitle">
              Crescita iscritti (ultimi 14 giorni)
            </h5>
            <CartesianChart dati={datiCrescita} colore="#34d399" />
            <p className="usage-nota">
              {iscritti.totale} iscritti in tutto ·{" "}
              {mese.newSignups || 0} negli ultimi 30 giorni.
            </p>

            <h5 className="usage-subtitle">
              Visite alla pagina di login (ultimi 14 giorni)
            </h5>

            <div className="usage-card-subkpis">
              <div>
                <strong>{visiteLogin.today.views}</strong>
                <span>Visite oggi</span>
              </div>
              <div>
                <strong>{visiteLogin.today.visitors}</strong>
                <span>Visitatori oggi</span>
              </div>
              <div>
                <strong>{visiteLogin.month.views}</strong>
                <span>Visite nel mese</span>
              </div>
              <div>
                <strong>{visiteLogin.month.visitors}</strong>
                <span>Visitatori nel mese</span>
              </div>
            </div>

            <CartesianChart dati={datiLogin} colore="#f4c542" />

            <p className="usage-nota">
              Visite: aperture della pagina di login da chi non ha un
              account. Visitatori: browser diversi nello stesso giorno.
              Il mese conta dal primo giorno del mese.
            </p>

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
                    ? `Momento di punta: ${GIORNI_SETTIMANA[picco.giorno]} alle ${String(
                        picco.ora
                      ).padStart(2, "0")}:00 (${picco.valore} presenze).`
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
            (mese.sessions === 0 &&
              sezioni.length === 0 &&
              visiteLogin.month.views === 0) ? (
              <p className="usage-vuoto">
                Nessun dato di utilizzo. Le statistiche partono dalla
                prossima apertura dell'app.
              </p>
            ) : null}

            <p className="usage-nota">
              Il tempo conta solo la pagina visibile degli utenti
              connessi. Per la pagina di login si contano le aperture
              della pagina, non il tempo. Fonte: {registro.length}{" "}
              eventi nel registro.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

export default UsageDashboard;
