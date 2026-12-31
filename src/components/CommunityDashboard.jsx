import { useEffect, useMemo, useState } from "react";

import ModerazioneCard from "./ModerazioneCard";

import UsageDashboard from "./UsageDashboard";
import ImmaginiEventi from "./ImmaginiEventi";

const PAGINA_UTENTI = 10;

const SEZIONI = [
  { key: "panoramica", etichetta: "Panoramica", icona: "📊" },
  { key: "utenti", etichetta: "Utenti", icona: "👥" },
  { key: "eventi", etichetta: "Immagini eventi", icona: "🖼️" },
  { key: "muse", etichetta: "Approvati Muse", icona: "📸" },
  { key: "regole", etichetta: "Regole", icona: "⚙️" },
  {
    key: "registro",
    etichetta: "Registro",
    icona: "📜"
  }
];

const NEWSLETTER_OPTIONS = [
  {
    key: "immediata",
    etichetta: "Immediata",
    descrizione: "Push a ogni nuovo spotted",
    colore: "#f4c542"
  },
  {
    key: "giornaliera",
    etichetta: "Giornaliera",
    descrizione: "Ogni giorno alle 14",
    colore: "#4fc3f7"
  },
  {
    key: "settimanale",
    etichetta: "Settimanale",
    descrizione: "Domenica alle 14",
    colore: "#b388ff"
  },
  {
    key: "mai",
    etichetta: "Mai",
    descrizione: "Nessun riepilogo",
    colore: "#6b7280"
  }
];

const PREFERENZE_ADMIN = [
  {
    key: "notifyNewUsers",
    short: "Iscritti",
    etichetta: "Nuovi iscritti",
    predefinito: true
  },
  {
    key: "notifyNewPosts",
    short: "Post",
    etichetta: "Nuovi post pubblicati",
    predefinito: true
  },
  {
    key: "notifyPending",
    short: "Pending",
    etichetta: "Spotted in moderazione",
    predefinito: true
  },
  {
    key: "notifyReports",
    short: "Segnal.",
    etichetta: "Segnalazioni",
    predefinito: true
  },
  {
    key: "notifyAllComments",
    short: "Commenti",
    etichetta: "Tutti i commenti",
    predefinito: false
  },
  {
    key: "notifyAllLikes",
    short: "Like",
    etichetta: "Tutti i like",
    predefinito: false
  }
];

const ATTIVITA_VUOTA = Object.freeze({
  posts: 0,
  comments: 0,
  likes: 0,
  follows: 0
});

const FORMATO_NUMERO = new Intl.NumberFormat("it-IT");

const COLORI_AVATAR = [
  "#f4c542",
  "#4fc3f7",
  "#b388ff",
  "#fb7185",
  "#34d399",
  "#fb923c"
];

const chiaveUtente = (utente) => utente?.uid || utente?.id || "";

const ETICHETTE_RUOLO = {
  admin: "Admin",
  moderatore: "Moderatore",
  collaboratore: "Collaboratore",
  muse: "Accesso eventi",
  user: "Utente"
};

const etichettaRuolo = (ruolo) =>
  ETICHETTE_RUOLO[ruolo] || "Utente";

const dataDaValore = (valore) => {
  if (!valore) return null;

  if (typeof valore.toDate === "function") {
    return valore.toDate();
  }

  if (valore instanceof Date) {
    return valore;
  }

  if (
    typeof valore === "object" &&
    Number.isFinite(valore.seconds)
  ) {
    return new Date(valore.seconds * 1000);
  }

  const data = new Date(valore);

  return Number.isNaN(data.getTime()) ? null : data;
};

const dataBreve = (valore) => {
  const data = dataDaValore(valore);

  if (!data) return "—";

  return data.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
};

const dataEstesa = (valore) => {
  const data = dataDaValore(valore);

  if (!data) return "—";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const iniziali = (utente) => {
  const testo = String(
    utente?.nickname ||
      utente?.name ||
      utente?.email ||
      "?"
  ).trim();

  const parti = testo.split(/\s+/).filter(Boolean);

  if (parti.length === 0) return "?";
  if (parti.length === 1) return parti[0].slice(0, 2).toUpperCase();

  return (
    parti[0].charAt(0) +
    parti[parti.length - 1].charAt(0)
  ).toUpperCase();
};

const coloreAvatar = (utente) => {
  const base = String(
    chiaveUtente(utente) ||
      utente?.nickname ||
      utente?.email ||
      "?"
  );

  let hash = 0;

  for (let indice = 0; indice < base.length; indice += 1) {
    hash = (hash * 31 + base.charCodeAt(indice)) >>> 0;
  }

  return COLORI_AVATAR[hash % COLORI_AVATAR.length];
};

const stileAvatar = (utente) => {
  const colore = coloreAvatar(utente);

  return {
    color: colore,
    background: `${colore}1f`,
    borderColor: `${colore}55`
  };
};

const valoreNewsletter = (valore) =>
  NEWSLETTER_OPTIONS.some((opzione) => opzione.key === valore)
    ? valore
    : "mai";

const opzioneNewsletter = (valore) =>
  NEWSLETTER_OPTIONS.find(
    (opzione) => opzione.key === valoreNewsletter(valore)
  ) || NEWSLETTER_OPTIONS[NEWSLETTER_OPTIONS.length - 1];

const attivaPreferenza = (utente, preferenza) => {
  if (!utente || utente.role !== "admin") return false;

  if (utente.adminNotificationsConfigured !== true) {
    return preferenza.predefinito;
  }

  return preferenza.predefinito
    ? utente[preferenza.key] !== false
    : utente[preferenza.key] === true;
};

const totaleAttivita = (attivita) =>
  attivita.posts +
  attivita.comments +
  attivita.likes +
  attivita.follows;

function DonutChart({ segmenti, totale, centro }) {
  let offset = 0;

  return (
    <div className="community-donut-wrap">
      <svg
        className="community-donut"
        viewBox="0 0 42 42"
        role="img"
        aria-label={`${totale} utenti divisi per frequenza dei riepiloghi`}
      >
        <circle
          className="community-donut-bg"
          cx="21"
          cy="21"
          r="15.9155"
        />

        {segmenti.map((segmento) => {
          const percentuale = totale
            ? (segmento.valore / totale) * 100
            : 0;

          const cerchio = (
            <circle
              key={segmento.key}
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke={segmento.colore}
              strokeWidth="5"
              strokeDasharray={`${percentuale} ${100 - percentuale}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 21 21)"
            />
          );

          offset += percentuale;

          return cerchio;
        })}
      </svg>

      <div className="community-donut-center" aria-hidden="true">
        <strong>{FORMATO_NUMERO.format(totale)}</strong>
        <span>{centro}</span>
      </div>
    </div>
  );
}

const valoreLeggibile = (valore) => {
  if (valore === null || valore === undefined) return "—";

  if (typeof valore === "object") {
    try {
      return JSON.stringify(valore);
    } catch {
      return String(valore);
    }
  }

  return String(valore);
};

function ModaleUtente({
  utente,
  attivita,
  dispositiviPush,
  conteggioPushInCorso,
  caricaDispositiviPush,
  toggleBan,
  eliminaUtente,
  cambiaRuolo = async () => false,
  onClose,
  descriviNewsletter,
  descriviSiNo,
  altriDatiUtente
}) {
  const uid = chiaveUtente(utente);
  const push =
    dispositiviPush[uid] ?? utente.pushDevices;
  const extra = altriDatiUtente(utente) || [];
  const [ruoloScelto, setRuoloScelto] = useState(
    utente.role || "user"
  );
  const [cambioRuoloInCorso, setCambioRuoloInCorso] =
    useState(false);

  useEffect(() => {
    const gestisciTasto = (evento) => {
      if (evento.key === "Escape") onClose();
    };

    document.addEventListener("keydown", gestisciTasto);

    return () =>
      document.removeEventListener("keydown", gestisciTasto);
  }, [onClose]);

  return (
    <div
      className="pannello-sfondo"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="pannello community-user-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-user-modal-title"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="pannello-testa">
          <h2 id="community-user-modal-title">👤 Scheda utente</h2>

          <button
            type="button"
            className="pannello-chiudi"
            onClick={onClose}
            aria-label="Chiudi scheda utente"
          >
            ×
          </button>
        </div>

        <div className="pannello-corpo community-modal-body">
          <div className="community-modal-profile">
            <span
              className="community-avatar community-avatar-lg"
              style={stileAvatar(utente)}
            >
              {iniziali(utente)}
            </span>

            <div className="community-modal-identity">
              <h3>{utente.nickname || "Senza nickname"}</h3>
              <p>{utente.name || "Nome non disponibile"}</p>
              <p className="community-modal-email">
                {utente.email || "Email non disponibile"}
              </p>

              <div className="community-profile-badges">
                <span
                  className={`community-badge ${
                    utente.role === "admin" ? "is-admin" : ""
                  }`}
                >
                  {etichettaRuolo(utente.role)}
                </span>

                <span
                  className={`community-badge ${
                    utente.banned ? "is-banned" : "is-active"
                  }`}
                >
                  {utente.banned ? "Bannato" : "Attivo"}
                </span>
              </div>
            </div>
          </div>

          <div className="community-modal-kpis">
            <div>
              <strong>{attivita.posts}</strong>
              <span>Spotted</span>
            </div>

            <div>
              <strong>{attivita.comments}</strong>
              <span>Commenti</span>
            </div>

            <div>
              <strong>{attivita.likes}</strong>
              <span>Like</span>
            </div>

            <div>
              <strong>{attivita.follows}</strong>
              <span>Spotted seguiti</span>
            </div>
          </div>

          <section className="community-modal-section">
            <h4>Preferenze</h4>

            <div className="community-detail-row">
              <span>Riepilogo</span>
              <strong>{descriviNewsletter(utente.newsletter)}</strong>
            </div>

            <div className="community-detail-row">
              <span>Notifiche impostate</span>
              <strong>
                {descriviSiNo(utente.notificheImpostate)}
              </strong>
            </div>

            <div className="community-detail-row">
              <span>Push abilitate sul profilo</span>
              <strong>
                {descriviSiNo(
                  utente.pushEnabled === true ||
                    Number(utente.pushDevices) > 0
                )}
              </strong>
            </div>

            <div className="community-detail-row">
              <span>Dispositivi push</span>
              <strong>
                {push === undefined
                  ? "Non verificato"
                  : push === null
                  ? "Non disponibile"
                  : `${push} ${
                      push === 1 ? "dispositivo" : "dispositivi"
                    }`}
              </strong>
            </div>

            <button
              type="button"
              className="community-secondary-btn"
              onClick={() => caricaDispositiviPush(uid)}
              disabled={Boolean(conteggioPushInCorso[uid])}
            >
              {conteggioPushInCorso[uid]
                ? "Controllo in corso..."
                : "📱 Verifica dispositivi push"}
            </button>
          </section>

          {utente.role === "admin" && (
            <section className="community-modal-section">
              <h4>Notifiche admin</h4>

              <div className="community-pref-list">
                {PREFERENZE_ADMIN.map((preferenza) => {
                  const attiva = attivaPreferenza(
                    utente,
                    preferenza
                  );

                  return (
                    <div
                      className={`community-pref-row ${
                        attiva ? "is-on" : ""
                      }`}
                      key={preferenza.key}
                    >
                      <span>{preferenza.etichetta}</span>
                      <span className="community-pref-state">
                        {attiva ? "Attiva" : "Disattivata"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {utente.role !== "admin" && (
            <section className="community-modal-section">
              <h4>Ruolo</h4>

              <p className="community-modal-note">
                Il collaboratore aggiunge e modifica i propri
                eventi. Il moderatore gestisce Pending e approva
                gli eventi in ingresso.
              </p>

              <select
                className="community-role-select"
                value={ruoloScelto}
                disabled={cambioRuoloInCorso}
                aria-label="Ruolo dell'utente"
                onChange={async (evento) => {
                  const nuovoRuolo = evento.target.value;
                  setRuoloScelto(nuovoRuolo);
                  setCambioRuoloInCorso(true);
                  const salvato = await cambiaRuolo(
                    uid,
                    nuovoRuolo
                  );
                  if (!salvato) {
                    setRuoloScelto(
                      utente.role || "user"
                    );
                  }
                  setCambioRuoloInCorso(false);
                }}
              >
                <option value="user">Utente</option>
                <option value="collaboratore">
                  Collaboratore
                </option>
                <option value="moderatore">
                  Moderatore
                </option>
                <option value="muse">
                  Accesso eventi (solo lista eventi)
                </option>
              </select>
            </section>
          )}

          <section className="community-modal-section">
            <h4>Dati account</h4>

            <div className="community-detail-row">
              <span>UID</span>
              <code className="community-uid">{uid}</code>
            </div>

            <div className="community-detail-row">
              <span>Registrato il</span>
              <strong>{dataEstesa(utente.createdAt)}</strong>
            </div>

            <div className="community-detail-row">
              <span>Stato</span>
              <strong>
                {utente.banned ? "Bannato" : "Attivo"}
              </strong>
            </div>
          </section>

          {extra.length > 0 && (
            <details className="community-extra">
              <summary>
                Altri dati ({extra.length})
              </summary>

              <div className="community-extra-list">
                {extra.map(([chiave, valore]) => (
                  <div key={chiave}>
                    <span>{chiave}</span>
                    <code>{valoreLeggibile(valore)}</code>
                  </div>
                ))}
              </div>
            </details>
          )}

          <div className="community-modal-actions">
            {utente.role !== "admin" ? (
              <>
                <button
                  type="button"
                  className="community-secondary-btn"
                  onClick={() =>
                    toggleBan(uid, Boolean(utente.banned))
                  }
                >
                  {utente.banned
                    ? "✅ Sblocca utente"
                    : "🚫 Banna utente"}
                </button>

                <button
                  type="button"
                  className="community-danger-btn"
                  onClick={() => eliminaUtente(utente)}
                >
                  🗑 Elimina utente
                </button>
              </>
            ) : (
              <p className="community-modal-note">
                Gli account admin non possono essere bannati o
                eliminati da questa scheda.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CommunityDashboard({
  utenti = [],
  posts = [],
  comments = [],
  likes = [],
  postFollowers = [],
  pendingPosts = [],
  pendingRifiutati = [],
  registro = [],
  richiesteNickname = [],
  approvalEnabledPosts = true,
  approvalEnabledGroups = true,
  approvalEnabledPhotos = true,
  toggleApprovalPosts = () => {},
  toggleApprovalGroups = () => {},
  toggleApprovalPhotos = () => {},
  approvazioneEventiDrive = false,
  approvazioneEventiCollaboratori = false,
  toggleApprovazioneEventiDrive = () => {},
  toggleApprovazioneEventiCollaboratori = () => {},
  manutenzioneAttiva = false,
  manutenzioneInCorso = false,
  toggleManutenzione = () => {},
  paroleVietate = [],
  nuovaParola = "",
  setNuovaParola = () => {},
  aggiungiParolaVietata = () => {},
  eliminaParolaVietata = () => {},
  dispositiviPush = {},
  conteggioPushInCorso = {},
  caricaDispositiviPush = () => {},
  toggleBan = () => {},
  eliminaUtente = () => {},
  cambiaRuolo = async () => false,
  descriviNewsletter = (valore) =>
    opzioneNewsletter(valore).etichetta,
  descriviSiNo = (valore, predefinito = false) =>
    (valore === undefined ? predefinito : valore)
      ? "Sì"
      : "No",
  altriDatiUtente = () => [],
  onVaiModerazione = () => {},
  onApriSpotted = () => {}
}) {
  const [sezione, setSezione] = useState("panoramica");
  const [ricerca, setRicerca] = useState("");
  const [filtroRuolo, setFiltroRuolo] = useState("tutti");
  const [filtroNewsletter, setFiltroNewsletter] =
    useState("tutte");
  const [filtroStato, setFiltroStato] = useState("tutti");
  const [ordinamento, setOrdinamento] = useState("recenti");
  const [pagina, setPagina] = useState(1);
  const [utenteApertoId, setUtenteApertoId] = useState(null);

  useEffect(() => {
    setPagina(1);
  }, [
    ricerca,
    filtroRuolo,
    filtroNewsletter,
    filtroStato,
    ordinamento
  ]);

  const attivitaPerUtente = useMemo(() => {
    const mappa = new Map();

    utenti.forEach((utente) => {
      mappa.set(chiaveUtente(utente), {
        posts: 0,
        comments: 0,
        likes: 0,
        follows: 0
      });
    });

    const incrementa = (uid, campo) => {
      if (!uid) return;

      const attivita = mappa.get(uid);

      if (attivita) attivita[campo] += 1;
    };

    posts.forEach((post) => incrementa(post.authorId, "posts"));
    comments.forEach((commento) =>
      incrementa(commento.userId, "comments")
    );
    likes.forEach((like) => incrementa(like.userId, "likes"));
    postFollowers.forEach((follow) =>
      incrementa(follow.userId, "follows")
    );

    return mappa;
  }, [utenti, posts, comments, likes, postFollowers]);

  const attivitaDi = (utente) =>
    attivitaPerUtente.get(chiaveUtente(utente)) || ATTIVITA_VUOTA;

  const amministratori = useMemo(
    () => utenti.filter((utente) => utente.role === "admin"),
    [utenti]
  );

  const utentiFiltrati = useMemo(() => {
    const testoRicerca = ricerca.trim().toLowerCase();

    const lista = utenti.filter((utente) => {
      if (testoRicerca) {
        const testo = [
          utente.nickname,
          utente.name,
          utente.email,
          chiaveUtente(utente)
        ]
          .join(" ")
          .toLowerCase();

        if (!testo.includes(testoRicerca)) return false;
      }

      if (filtroRuolo !== "tutti") {
        if (filtroRuolo === "utenti") {
          if (utente.role === "admin") return false;
        } else if ((utente.role || "user") !== filtroRuolo) {
          return false;
        }
      }

      if (filtroStato === "attivi" && utente.banned) {
        return false;
      }

      if (filtroStato === "bannati" && !utente.banned) {
        return false;
      }

      if (
        filtroNewsletter !== "tutte" &&
        valoreNewsletter(utente.newsletter) !== filtroNewsletter
      ) {
        return false;
      }

      return true;
    });

    return lista.sort((a, b) => {
      if (ordinamento === "nickname") {
        return String(a.nickname || a.name || "").localeCompare(
          String(b.nickname || b.name || ""),
          "it"
        );
      }

      if (ordinamento === "attivita") {
        return (
          totaleAttivita(
            attivitaPerUtente.get(chiaveUtente(b)) ||
              ATTIVITA_VUOTA
          ) -
          totaleAttivita(
            attivitaPerUtente.get(chiaveUtente(a)) ||
              ATTIVITA_VUOTA
          )
        );
      }

      const dataA =
        dataDaValore(a.createdAt)?.getTime() || 0;
      const dataB =
        dataDaValore(b.createdAt)?.getTime() || 0;

      return ordinamento === "meno-recenti"
        ? dataA - dataB
        : dataB - dataA;
    });
  }, [
    utenti,
    ricerca,
    filtroRuolo,
    filtroStato,
    filtroNewsletter,
    ordinamento,
    attivitaPerUtente
  ]);

  const totalePagine = Math.max(
    1,
    Math.ceil(utentiFiltrati.length / PAGINA_UTENTI)
  );

  const paginaCorrente = Math.min(pagina, totalePagine);

  const utentiPagina = utentiFiltrati.slice(
    (paginaCorrente - 1) * PAGINA_UTENTI,
    paginaCorrente * PAGINA_UTENTI
  );

  const filtriAttivi =
    Boolean(ricerca.trim()) ||
    filtroRuolo !== "tutti" ||
    filtroNewsletter !== "tutte" ||
    filtroStato !== "tutti" ||
    ordinamento !== "recenti";

  const resetFiltri = () => {
    setRicerca("");
    setFiltroRuolo("tutti");
    setFiltroNewsletter("tutte");
    setFiltroStato("tutti");
    setOrdinamento("recenti");
  };

  const postsMuse = useMemo(() => {
    return posts
      .filter((post) => post.museApprovato === true)
      .sort((a, b) => {
        const dataA = new Date(
          a.museApprovatoIl || a.createdAt || 0
        ).getTime();
        const dataB = new Date(
          b.museApprovatoIl || b.createdAt || 0
        ).getTime();

        return (
          (Number.isFinite(dataB) ? dataB : 0) -
          (Number.isFinite(dataA) ? dataA : 0)
        );
      });
  }, [posts]);

  const utenteAperto = utenteApertoId
    ? utenti.find(
        (utente) => chiaveUtente(utente) === utenteApertoId
      ) || null
    : null;

  const apriUtente = (utente) => {
    setUtenteApertoId(chiaveUtente(utente));
  };

  const gestisciEliminazione = async (utente) => {
    await eliminaUtente(chiaveUtente(utente));
  };

  const conteggiNewsletter = useMemo(() => {
    const conteggi = {};

    NEWSLETTER_OPTIONS.forEach((opzione) => {
      conteggi[opzione.key] = 0;
    });

    utenti.forEach((utente) => {
      const chiave = valoreNewsletter(utente.newsletter);
      conteggi[chiave] = (conteggi[chiave] || 0) + 1;
    });

    return conteggi;
  }, [utenti]);

  const segmentiNewsletter = NEWSLETTER_OPTIONS.map((opzione) => ({
    ...opzione,
    valore: conteggiNewsletter[opzione.key] || 0,
    percentuale: utenti.length
      ? Math.round(
          ((conteggiNewsletter[opzione.key] || 0) /
            utenti.length) *
            100
        )
      : 0
  }));

  return (
    <div className="community-dashboard">
      <div className="community-dashboard-head">
        <div>
          <span className="community-eyebrow">
            Amministrazione
          </span>
          <h2>Community in numeri</h2>
          <p className="community-dashboard-subtitle">
            Persone, preferenze e attività di Spotted Bologna in
            un unico posto.
          </p>
        </div>

        <span className="community-status">
          <span className="community-status-dot" />
          Dati aggiornati
        </span>
      </div>

      <div
        className="community-tabs"
        role="tablist"
        aria-label="Sezioni della dashboard"
      >
        {SEZIONI.map((voce) => (
          <button
            key={voce.key}
            type="button"
            role="tab"
            aria-selected={sezione === voce.key}
            className={`community-tab ${
              sezione === voce.key ? "is-active" : ""
            }`}
            onClick={() => setSezione(voce.key)}
          >
            <span aria-hidden="true">{voce.icona}</span>
            {voce.etichetta}

            {voce.key === "utenti" && (
              <span className="community-tab-count">
                {utenti.length}
              </span>
            )}

            {voce.key === "muse" && postsMuse.length > 0 && (
              <span className="community-tab-count">
                {postsMuse.length}
              </span>
            )}

            {voce.key === "regole" &&
              paroleVietate.length > 0 && (
                <span className="community-tab-count">
                  {paroleVietate.length}
                </span>
              )}
          </button>
        ))}
      </div>

      {sezione === "panoramica" && (
        <UsageDashboard
          utenti={utenti}
          posts={posts}
          comments={comments}
          likes={likes}
          postFollowers={postFollowers}
          registro={registro}
          pendingPosts={pendingPosts}
          richiesteNickname={richiesteNickname}
          onApriUtente={apriUtente}
          onVaiModerazione={onVaiModerazione}
          onApriSpotted={onApriSpotted}
        />
      )}

      {sezione === "utenti" && (
        <>
        <section className="community-card community-chart-card community-newsletter-card">
          <div className="community-card-head">
            <div>
              <h3>Riepiloghi</h3>
              <span>Come gli iscritti vogliono essere aggiornati</span>
            </div>

            <span className="community-card-badge">
              {utenti.length} utenti
            </span>
          </div>

          <div className="community-donut-layout">
            <DonutChart
              segmenti={segmentiNewsletter}
              totale={utenti.length}
              centro="iscritti"
            />

            <div className="community-legend">
              {segmentiNewsletter.map((segmento) => (
                <div
                  className="community-legend-row"
                  key={segmento.key}
                >
                  <span
                    className="community-dot"
                    style={{
                      background: segmento.colore
                    }}
                  />
                  <span className="community-legend-label">
                    {segmento.etichetta}
                  </span>
                  <strong>{segmento.valore}</strong>
                  <span className="community-legend-percent">
                    {segmento.percentuale}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="community-chart-note">
            “Immediata” riceve una push a ogni nuovo spotted;
            le altre frequenze ricevono il riepilogo scelto.
          </p>
        </section>

        <section className="community-card community-users-card">
          <div className="community-users-head">
            <div>
              <h3>Utenti e preferenze</h3>
              <p>
                {utentiFiltrati.length} di {utenti.length} utenti
                {" · "}
                {amministratori.length} admin
              </p>
            </div>

            <span className="community-card-badge">
              Tutti i dati
            </span>
          </div>

          <div className="community-toolbar">
            <label className="community-search">
              <span aria-hidden="true">🔎</span>
              <input
                type="search"
                placeholder="Cerca nickname, nome, email o UID..."
                value={ricerca}
                onChange={(evento) =>
                  setRicerca(evento.target.value)
                }
                aria-label="Cerca utenti"
              />
            </label>

            <select
              value={filtroRuolo}
              onChange={(evento) =>
                setFiltroRuolo(evento.target.value)
              }
              aria-label="Filtra per ruolo"
            >
              <option value="tutti">Tutti i ruoli</option>
              <option value="admin">Solo admin</option>
              <option value="moderatore">Moderatori</option>
              <option value="collaboratore">
                Collaboratori
              </option>
              <option value="utenti">Solo utenti</option>
            </select>

            <select
              value={filtroNewsletter}
              onChange={(evento) =>
                setFiltroNewsletter(evento.target.value)
              }
              aria-label="Filtra per riepilogo"
            >
              <option value="tutte">Tutti i riepiloghi</option>

              {NEWSLETTER_OPTIONS.map((opzione) => (
                <option key={opzione.key} value={opzione.key}>
                  {opzione.etichetta}
                </option>
              ))}
            </select>

            <select
              value={filtroStato}
              onChange={(evento) =>
                setFiltroStato(evento.target.value)
              }
              aria-label="Filtra per stato"
            >
              <option value="tutti">Tutti gli stati</option>
              <option value="attivi">Attivi</option>
              <option value="bannati">Bannati</option>
            </select>

            <select
              value={ordinamento}
              onChange={(evento) =>
                setOrdinamento(evento.target.value)
              }
              aria-label="Ordina utenti"
            >
              <option value="recenti">Più recenti</option>
              <option value="meno-recenti">Meno recenti</option>
              <option value="attivita">Più attivi</option>
              <option value="nickname">Nickname A-Z</option>
            </select>

            {filtriAttivi && (
              <button
                type="button"
                className="community-reset"
                onClick={resetFiltri}
              >
                Azzera
              </button>
            )}
          </div>

          {utentiFiltrati.length === 0 ? (
            <div className="community-empty">
              <p>Nessun utente corrisponde ai filtri.</p>
              <button
                type="button"
                className="community-secondary-btn"
                onClick={resetFiltri}
              >
                Azzera filtri
              </button>
            </div>
          ) : (
            <>
              <div className="community-table-wrap">
                <table className="community-users-table">
                  <thead>
                    <tr>
                      <th>Utente</th>
                      <th>Ruolo</th>
                      <th className="community-col-newsletter">
                        Riepilogo
                      </th>
                      <th className="community-col-prefs">
                        Notifiche admin
                      </th>
                      <th className="community-col-activity">
                        Attività
                      </th>
                      <th className="community-col-push">Push</th>
                      <th className="community-col-date">
                        Registrato
                      </th>
                      <th aria-label="Apri scheda" />
                    </tr>
                  </thead>

                  <tbody>
                    {utentiPagina.map((utente) => {
                      const uid = chiaveUtente(utente);
                      const attivita = attivitaDi(utente);
                      const push =
                        dispositiviPush[uid] ??
                        utente.pushDevices;
                      const newsletter =
                        opzioneNewsletter(utente.newsletter);

                      return (
                        <tr
                          key={uid}
                          onClick={() => apriUtente(utente)}
                        >
                          <td>
                            <div className="community-user-cell">
                              <span
                                className="community-avatar"
                                style={stileAvatar(utente)}
                              >
                                {iniziali(utente)}
                              </span>

                              <span className="community-user-text">
                                <strong>
                                  {utente.nickname ||
                                    "Senza nickname"}
                                </strong>
                                <small>
                                  {utente.name ||
                                    utente.email ||
                                    "—"}
                                </small>
                              </span>
                            </div>
                          </td>

                          <td>
                            <span
                              className={`community-badge ${
                                utente.role === "admin"
                                  ? "is-admin"
                                  : utente.banned
                                  ? "is-banned"
                                  : "is-active"
                              }`}
                            >
                              {etichettaRuolo(utente.role)}
                              {utente.banned ? " · bannato" : ""}
                            </span>
                          </td>

                          <td className="community-col-newsletter">
                            <span
                              className="community-newsletter"
                              style={{ color: newsletter.colore }}
                            >
                              <span
                                className="community-dot"
                                style={{
                                  background: newsletter.colore
                                }}
                              />
                              {newsletter.etichetta}
                            </span>
                          </td>

                          <td className="community-col-prefs">
                            {utente.role === "admin" ? (
                              <div className="community-chips">
                                {PREFERENZE_ADMIN.map(
                                  (preferenza) => {
                                    const attiva =
                                      attivaPreferenza(
                                        utente,
                                        preferenza
                                      );

                                    return (
                                      <span
                                        key={preferenza.key}
                                        className={`community-chip ${
                                          attiva ? "is-on" : ""
                                        }`}
                                        title={`${preferenza.etichetta}: ${
                                          attiva
                                            ? "attiva"
                                            : "disattivata"
                                        }`}
                                      >
                                        {preferenza.short}
                                      </span>
                                    );
                                  }
                                )}
                              </div>
                            ) : (
                              <span className="community-muted">
                                —
                              </span>
                            )}
                          </td>

                          <td className="community-col-activity">
                            <div className="community-activity-list">
                              <span title="Spotted pubblicati">
                                <strong>{attivita.posts}</strong> 📝
                              </span>
                              <span title="Commenti">
                                <strong>{attivita.comments}</strong>{" "}
                                💬
                              </span>
                              <span title="Like">
                                <strong>{attivita.likes}</strong> ❤️
                              </span>
                            </div>
                          </td>

                          <td className="community-col-push">
                            {push === undefined ? (
                              <button
                                type="button"
                                className="community-mini-btn"
                                onClick={(evento) => {
                                  evento.stopPropagation();
                                  caricaDispositiviPush(uid);
                                }}
                                disabled={Boolean(
                                  conteggioPushInCorso[uid]
                                )}
                              >
                                {conteggioPushInCorso[uid]
                                  ? "..."
                                  : "Verifica"}
                              </button>
                            ) : push === null ? (
                              <span className="community-muted">
                                n/d
                              </span>
                            ) : (
                              <span className="community-push-count">
                                📱 {push}
                              </span>
                            )}
                          </td>

                          <td className="community-col-date">
                            <span className="community-date">
                              {dataBreve(utente.createdAt)}
                            </span>
                          </td>

                          <td>
                            <button
                              type="button"
                              className="community-open-btn"
                              onClick={(evento) => {
                                evento.stopPropagation();
                                apriUtente(utente);
                              }}
                              aria-label={`Apri scheda di ${
                                utente.nickname || "questo utente"
                              }`}
                            >
                              ›
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="community-pagination">
                <span>
                  Pagina {paginaCorrente} di {totalePagine}
                  {" · "}
                  {utentiFiltrati.length} utenti
                </span>

                <div>
                  <button
                    type="button"
                    className="community-page-btn"
                    onClick={() =>
                      setPagina((corrente) =>
                        Math.max(1, corrente - 1)
                      )
                    }
                    disabled={paginaCorrente <= 1}
                  >
                    ← Precedente
                  </button>

                  <button
                    type="button"
                    className="community-page-btn"
                    onClick={() =>
                      setPagina((corrente) =>
                        Math.min(totalePagine, corrente + 1)
                      )
                    }
                    disabled={paginaCorrente >= totalePagine}
                  >
                    Successiva →
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
        </>
      )}

      {sezione === "eventi" && (
        <section className="community-card community-eventi-immagini">
          <ImmaginiEventi />
        </section>
      )}

      {sezione === "muse" && (
        <section className="community-card community-muse-sezione">
          <div className="community-card-head">
            <div>
              <h3>📸 Spotted approvati per Muse</h3>
              <span>
                Chi li ha approvati e quando · {postsMuse.length}
              </span>
            </div>

            <span className="community-card-badge">
              📸
            </span>
          </div>

          {postsMuse.length === 0 ? (
            <p className="community-rules-text">
              Nessuno spotted approvato per Muse. Si approvano dalla
              sezione «📸 Pubblicati» del Centro di controllo.
            </p>
          ) : (
            <ul className="community-muse-lista">
              {postsMuse.map((post) => (
                <li key={post.id} className="community-muse-riga">
                  <div className="community-muse-testa">
                    <strong>
                      {post.nickname ||
                        post.authorName ||
                        "Anonimo"}
                    </strong>
                    <span>
                      ✅ {post.museApprovatoDa || "Staff"}
                      {post.museApprovatoIl
                        ? ` · ${new Date(
                            post.museApprovatoIl
                          ).toLocaleString("it-IT", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit"
                          })}`
                        : ""}
                    </span>
                  </div>

                  <p>
                    {post.text
                      ? String(post.text).slice(0, 240)
                      : "📷 Foto"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {sezione === "regole" && (
        <div className="community-rules-grid">
          <section className="community-card">
            <div className="community-card-head">
              <div>
                <h3>Flusso di pubblicazione</h3>
                <span>Decidi cosa deve passare dalla moderazione</span>
              </div>

              <span className="community-card-badge">
                impostazioni live
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={approvalEnabledPosts}
              className={`community-switch-row ${
                approvalEnabledPosts ? "is-on" : ""
              }`}
              onClick={toggleApprovalPosts}
            >
              <span className="community-switch-copy">
                <strong>📝 Spotted</strong>
                <small>
                  {approvalEnabledPosts
                    ? "Approvazione manuale prima della pubblicazione"
                    : "Pubblicazione automatica"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={approvalEnabledGroups}
              className={`community-switch-row ${
                approvalEnabledGroups ? "is-on" : ""
              }`}
              onClick={toggleApprovalGroups}
            >
              <span className="community-switch-copy">
                <strong>📚 Gruppi</strong>
                <small>
                  {approvalEnabledGroups
                    ? "Approvazione manuale prima della pubblicazione"
                    : "Pubblicazione automatica"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={approvalEnabledPhotos}
              className={`community-switch-row ${
                approvalEnabledPhotos ? "is-on" : ""
              }`}
              onClick={toggleApprovalPhotos}
            >
              <span className="community-switch-copy">
                <strong>📷 Spotted con foto o video</strong>
                <small>
                  {approvalEnabledPhotos
                    ? "Sempre in approvazione, anche con pubblicazione automatica"
                    : "Pubblicazione automatica come gli altri spotted"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <p className="community-chart-note">
              Le foto e i video non si possono controllare con le parole
              vietate: con l'interruttore attivo passano sempre dalla
              moderazione.
            </p>

            <p className="community-chart-note">
              Le modifiche sono immediate per tutti gli utenti.
            </p>
          </section>

          <section className="community-card">
            <div className="community-card-head">
              <div>
                <h3>Eventi</h3>
                <span>
                  Approvazione automatica degli eventi in ingresso
                </span>
              </div>

              <span className="community-card-badge">
                impostazioni live
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={approvazioneEventiDrive}
              className={`community-switch-row ${
                approvazioneEventiDrive ? "is-on" : ""
              }`}
              onClick={toggleApprovazioneEventiDrive}
            >
              <span className="community-switch-copy">
                <strong>🟢 Eventi da Google Drive</strong>
                <small>
                  {approvazioneEventiDrive
                    ? "Approvazione automatica: entrano subito nel calendario"
                    : "Approvazione manuale: vanno in «Da controllare»"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={approvazioneEventiCollaboratori}
              className={`community-switch-row ${
                approvazioneEventiCollaboratori ? "is-on" : ""
              }`}
              onClick={toggleApprovazioneEventiCollaboratori}
            >
              <span className="community-switch-copy">
                <strong>✍️ Eventi dei collaboratori</strong>
                <small>
                  {approvazioneEventiCollaboratori
                    ? "Approvazione automatica: gli eventi dei collaboratori entrano subito"
                    : "Approvazione manuale: vanno in «Da controllare»"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <p className="community-chart-note">
              Le due opzioni sono separate: puoi approvare in
              automatico gli eventi del controllo Google Drive
              senza approvare anche quelli inseriti a mano dai
              collaboratori, o viceversa.
            </p>
          </section>

          <section className="community-card">
            <div className="community-card-head">
              <div>
                <h3>Manutenzione</h3>
                <span>
                  Chiudi il sito e lascia entrare solo gli admin
                </span>
              </div>

              <span className="community-card-badge">
                {manutenzioneAttiva
                  ? "sito bloccato"
                  : "sito online"}
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={manutenzioneAttiva}
              className={`community-switch-row community-switch-row--manutenzione${
                manutenzioneAttiva ? " is-on" : ""
              }`}
              onClick={toggleManutenzione}
              disabled={manutenzioneInCorso}
            >
              <span className="community-switch-copy">
                <strong>🚧 Manutenzione</strong>
                <small>
                  {manutenzioneInCorso
                    ? "Aggiorno lo stato del sito…"
                    : manutenzioneAttiva
                    ? "Solo gli admin entrano: tutti gli altri vedono la pagina di manutenzione"
                    : "Il sito è aperto a tutti"}
                </small>
              </span>

              <span
                className="community-switch"
                aria-hidden="true"
              >
                <span />
              </span>
            </button>

            <p className="community-chart-note">
              Il blocco è immediato per tutti, anche per chi ha la
              pagina già aperta. Il tuo accesso da admin resta attivo.
            </p>
          </section>

          <ModerazioneCard
            paroleVietate={paroleVietate}
            nuovaParola={nuovaParola}
            setNuovaParola={setNuovaParola}
            aggiungiParolaVietata={aggiungiParolaVietata}
            eliminaParolaVietata={eliminaParolaVietata}
          />
        </div>
      )}

      {sezione === "registro" && (
        <div className="community-registro-stack">
          <section className="community-card community-rules-wide">
            <div className="community-card-head">
              <div>
                <h3>📜 Registro generale</h3>
                <span>
                  Tutto quello che accade nell'app · ultime{" "}
                  {registro.length}
                </span>
              </div>

              <span className="community-card-badge">📜</span>
            </div>

            {registro.length === 0 ? (
              <p className="community-rules-text">
                Il registro è ancora vuoto: le prossime azioni
                compariranno qui.
              </p>
            ) : (
              <ul className="community-registro-lista">
                {registro.map((voce) => (
                  <li
                    key={voce.id}
                    className="community-registro-voce"
                  >
                    <div className="community-registro-riga">
                      <span className="community-registro-azione">
                        {voce.azione}
                      </span>

                      <span className="community-registro-quando">
                        {voce.createdAt
                          ? new Date(
                              voce.createdAt
                            ).toLocaleString("it-IT")
                          : "-"}
                      </span>
                    </div>

                    <p className="community-registro-dettaglio">
                      👤 {voce.autore || "Ospite"}
                      {voce.dettaglio
                        ? ` · ${voce.dettaglio}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="community-card community-rules-wide">
            <div className="community-card-head">
              <div>
                <h3>🗃 Pending rifiutati</h3>
                <span>
                  Memoria delle proposte scartate ·{" "}
                  {pendingRifiutati.length}
                </span>
              </div>

              <span className="community-card-badge">🗃</span>
            </div>

            {pendingRifiutati.length === 0 ? (
              <p className="community-rules-text">
                Nessun pending rifiutato.
              </p>
            ) : (
              <ul className="community-registro-lista">
                {pendingRifiutati.map((post) => (
                  <li
                    key={post.id}
                    className="community-registro-voce"
                  >
                    <div className="community-registro-riga">
                      <span className="community-registro-azione">
                        {post.type === "groupProposal"
                          ? "📚 Proposta gruppo"
                          : post.photo
                          ? "📷 Spotted con foto"
                          : post.video
                          ? "🎥 Spotted con video"
                          : "📝 Spotted"}
                      </span>

                      <span className="community-registro-quando">
                        {post.rifiutatoIl
                          ? new Date(
                              post.rifiutatoIl
                            ).toLocaleString("it-IT")
                          : "-"}
                      </span>
                    </div>

                    <p className="community-registro-dettaglio">
                      {post.text || "Senza testo"}
                    </p>

                    <p className="community-registro-nota">
                      Rifiutato da {post.rifiutatoDa || "admin"}
                      {post.groupName
                        ? ` · gruppo: ${post.groupName}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {utenteAperto && (
        <ModaleUtente
          utente={utenteAperto}
          attivita={attivitaDi(utenteAperto)}
          dispositiviPush={dispositiviPush}
          conteggioPushInCorso={conteggioPushInCorso}
          caricaDispositiviPush={caricaDispositiviPush}
          toggleBan={toggleBan}
          eliminaUtente={gestisciEliminazione}
          cambiaRuolo={cambiaRuolo}
          onClose={() => setUtenteApertoId(null)}
          descriviNewsletter={descriviNewsletter}
          descriviSiNo={descriviSiNo}
          altriDatiUtente={altriDatiUtente}
        />
      )}

    </div>
  );
}

export default CommunityDashboard;
