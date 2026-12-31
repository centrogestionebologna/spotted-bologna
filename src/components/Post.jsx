import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import CommentSection from "./CommentSection";
import GroupChat from "./GroupChat";
import { scaricaImmagineSpotted } from "../utils/immagineSpotted";
import {
  CATEGORIE_PREDEFINITE,
  emojiCategoria,
  formattaDataIso
} from "../utils/eventi";

const linkValido = (link) => /^https?:\/\//i.test(link || "");

const chiaveUtente = (utente) => utente?.id || utente?.uid || "";

const nomeDaUid = (uid, utenti) => {
  if (!uid || uid === "anonimo") {
    return "Utente anonimo";
  }

  const utente = utenti.find(
    (voce) => chiaveUtente(voce) === uid
  );

  return (
    utente?.nickname ||
    utente?.name ||
    "Utente sconosciuto"
  );
};

const nomiSegnalatori = (reportedBy, utenti) =>
  (Array.isArray(reportedBy) ? reportedBy : []).map(
    (uid) => nomeDaUid(uid, utenti)
  );

/*
 * Dati compatti dell'evento per le proposte gruppo nate dalla mappa
 * degli eventi. Le proposte vecchie senza eventoInfo vengono lette dal
 * testo salvato (righe con 📅, 🕒, 📍, 🏷️).
 */
const leggiEventoMappa = (post) => {
  if (post?.type !== "groupProposal") return null;

  const info = post.eventoInfo;

  if (post.eventoCollegato || info) {
    return {
      titolo: String(info?.titolo || post.groupName || "Evento"),
      data: info?.data || "",
      ora: info?.ora || "",
      oraFine: info?.oraFine || "",
      luogo: info?.luogo || "",
      categorie: Array.isArray(info?.categorie) ? info.categorie : [],
      descrizioneUtente: String(post.descrizioneUtente || "")
    };
  }

  const testo = String(post.text || "");

  if (!testo.trimStart().startsWith("📅")) return null;

  const righe = testo.split("\n");
  const evento = {
    titolo: "Evento",
    data: "",
    ora: "",
    oraFine: "",
    luogo: "",
    categorie: [],
    descrizioneUtente: ""
  };
  const resto = [];

  righe.forEach((riga) => {
    const pulita = riga.trim();

    if (pulita.startsWith("📅")) {
      evento.titolo = pulita.replace(/^📅\uFE0F?\s*/, "") || "Evento";
    } else if (pulita.startsWith("🕒")) {
      const testoData = pulita.replace(/^🕒\uFE0F?\s*/, "");
      const parti = testoData.split(" · ");
      evento.data = parti[0] || "";
      evento.ora = parti.slice(1).join(" · ");
    } else if (pulita.startsWith("📍")) {
      evento.luogo = pulita.replace(/^📍\uFE0F?\s*/, "");
    } else if (pulita.startsWith("🏷")) {
      evento.categorie = pulita
        .replace(/^🏷\uFE0F?\s*/, "")
        .split(" · ")
        .filter(Boolean);
    } else {
      resto.push(riga);
    }
  });

  evento.descrizioneUtente = resto.join("\n").trim();

  return evento;
};

function Post({
  post,
  comments,
  user,
  commentInputs,
  setCommentInputs,
  inviaCommento,
  likes,
  toggleLike,
  segnalaPost,
  isAdmin,
  caricaCommenti,
  eliminaPost,
  postFollowers,
  toggleFollowPost,
  followRequestInProgress,
  showDownloadImage = false,
  utenti = [],
  nickname = "",
  puoModerare = false,
}) {
  const [popupLike, setPopupLike] = useState(false);
  const [popupCommenti, setPopupCommenti] = useState(false);
  const [chatAperta, setChatAperta] = useState(false);

  useEffect(() => {
    if (!popupLike && !popupCommenti) return undefined;

    const chiudiConEsc = (evento) => {
      if (evento.key === "Escape") {
        setPopupLike(false);
        setPopupCommenti(false);
      }
    };

    document.addEventListener("keydown", chiudiConEsc);
    return () => document.removeEventListener("keydown", chiudiConEsc);
  }, [popupLike, popupCommenti]);

  /*
   * Solo gli admin vedono chi ha scritto lo spotted e chi lo ha
   * segnalato: per gli altri utenti lo spotted resta anonimo.
   */
  const autoreSpotted = isAdmin
    ? nomeDaUid(post.authorId, utenti)
    : "";

  const segnalatoriSpotted = isAdmin
    ? nomiSegnalatori(post.reportedBy, utenti)
    : [];

  const isGroupProposal = post.type === "groupProposal";
  const gruppoInterno =
    isGroupProposal && post.groupKind === "interno";
  const eventoMappa = leggiEventoMappa(post);
  const propostaDaMappa = Boolean(eventoMappa);

  const categorieMappa = (eventoMappa?.categorie || [])
    .map((id) => {
      const trovata = CATEGORIE_PREDEFINITE.find(
        (categoria) => categoria.id === id
      );

      const nome = trovata
        ? trovata.nome
        : String(id || "")
            .replace(/-/g, " ")
            .replace(/^./, (lettera) => lettera.toUpperCase());

      return { id, nome };
    })
    .filter((voce) => voce.nome);

  let quandoMappa = "";

  if (eventoMappa) {
    const dataTesto = eventoMappa.data
      ? formattaDataIso(eventoMappa.data, true) || eventoMappa.data
      : "";
    const oraTesto = eventoMappa.ora
      ? `${eventoMappa.ora}${
          eventoMappa.oraFine ? `–${eventoMappa.oraFine}` : ""
        }`
      : "";

    quandoMappa = [dataTesto, oraTesto].filter(Boolean).join(" · ");
  }
  const isQuestionAnswer =
    post.type === "questionAnswer" ||
    Boolean(post.questionText);

  const infoTipoCommunity =
    post.type === "communityCard"
      ? {
          segnalazione: {
            emoji: "🚩",
            etichetta: "Segnalazione di pubblica utilità"
          },
          collab: {
            emoji: "🤝",
            etichetta: "Collab"
          },
          "oggetti-smarriti": {
            emoji: "🎒",
            etichetta: "Oggetto smarrito"
          }
        }[post.tipo] || {
          emoji: "📣",
          etichetta: post.tipoLabel || "Community"
        }
      : null;

  const testoCondivisione = isQuestionAnswer
    ? `💬 ${post.questionText || "Domanda"}\n\n${
        post.text ||
        (post.video ? "Risposta con video" : "Risposta con immagine")
      }`
    : infoTipoCommunity
    ? `${infoTipoCommunity.emoji} ${infoTipoCommunity.etichetta}\n\n${
        post.text ||
        (post.video ? "Video allegato" : "Foto allegata")
      }`
    : post.text;

  const postLikes = likes.filter((like) => like.postId === post.id);
  const likesCount = postLikes.length;
  const commentsCount = comments.filter((c) => c.postId === post.id).length;

  /* Un gruppo nasce con almeno 3 utenti: sotto questa soglia non esiste. */
  const requiredLikes = Math.max(
    3,
    Number(post.requiredLikes ?? 10) || 10
  );
  const likesMancanti = Math.max(requiredLikes - likesCount, 0);
  const gruppoSbloccato = likesCount >= requiredLikes;

  const ora = Date.now();
  const GIORNI_GRUPPO = 7;
  const MS_GIORNO = 24 * 60 * 60 * 1000;
  const setteGiorni = GIORNI_GRUPPO * MS_GIORNO;

  const creatoIl = post.createdAt ? new Date(post.createdAt).getTime() : null;
  const sbloccatoIl = post.unlockedAt
    ? new Date(post.unlockedAt).getTime()
    : null;

  const giornoBreve = (valore) =>
    valore === null
      ? ""
      : new Date(valore).toLocaleDateString("it-IT", {
          day: "2-digit",
          month: "2-digit"
        });

  const giorniSblocco =
    creatoIl !== null
      ? Math.max(0, Math.ceil((creatoIl + setteGiorni - ora) / MS_GIORNO))
      : null;

  const giorniUso =
    sbloccatoIl !== null
      ? Math.max(0, Math.ceil((sbloccatoIl + setteGiorni - ora) / MS_GIORNO))
      : null;

  const scadutoSenzaTarget =
    !gruppoSbloccato && creatoIl !== null && ora > creatoIl + setteGiorni;

  const scadutoDopoSblocco =
    gruppoSbloccato && sbloccatoIl !== null && ora > sbloccatoIl + setteGiorni;

  /* Sotto i 3 giorni la deadline diventa un avviso rosso. */
  const urgenteSblocco = giorniSblocco !== null && giorniSblocco <= 3;
  const urgenteUso = giorniUso !== null && giorniUso <= 3;

  const giaSegnalato =
    !!user && !!post.reportedBy && post.reportedBy.includes(user.uid);

  const haMessoLike =
    !!user && postLikes.some((like) => like.userId === user.uid);

const seguePost =
  user &&
  postFollowers.some(
    (f) =>
      f.postId === post.id &&
      f.userId === user.uid
  );

  const condividi = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          text: testoCondivisione,
          url: window.location.origin
        });
      } else {
        await navigator.clipboard.writeText(
          `${testoCondivisione}\n\n${window.location.origin}`
        );
        alert("Link copiato!");
      }
    } catch (error) {
      // L'utente ha chiuso la finestra di condivisione: nessun problema
      console.error(error);
    }
  };

  // La conferma è già in App.js (eliminaPost): qui non la ripeto
  const confermaElimina = () => eliminaPost(post.id);

  const scaricaImmagine = async (formato = "verticale") => {
    try {
      await scaricaImmagineSpotted(post, likesCount, formato);
    } catch (error) {
      console.error("Errore durante la creazione dell'immagine dello spotted:", error);
      alert("Non è stato possibile creare l'immagine dello spotted.");
    }
  };

  return (

<div
  id={`post-${post.id}`}
  className={`post-card${propostaDaMappa ? " is-proposta-mappa" : ""}`}
>


{user && (
  <div className="post-follow-control">
    <button
      type="button"
      className={`post-follow-btn ${seguePost ? "is-following" : ""}`}
      aria-label={seguePost ? "Smetti di seguire gli aggiornamenti" : "Segui gli aggiornamenti"}
      aria-pressed={Boolean(seguePost)}
      disabled={Boolean(followRequestInProgress?.[post.id])}
      onClick={() => toggleFollowPost(post.id)}
    >
      🔔
    </button>
  </div>
)}

      {isGroupProposal && (
        <h3 style={{ color: "#f5c542", marginBottom: "15px" }}>
          📚{" "}
          {gruppoInterno && post.groupName
            ? post.groupName
            : "PROPOSTA GRUPPO"}
        </h3>
      )}

      {infoTipoCommunity && (
        <div className="post-community-tipo">
          <span>
            {infoTipoCommunity.emoji}{" "}
            {infoTipoCommunity.etichetta}
          </span>
        </div>
      )}

      {isQuestionAnswer ? (
        <div className="post-question-answer">
          <span className="post-question-answer-label">
            💬 Spotted · risposta a una domanda
          </span>

          <div className="post-question-block">
            <span className="post-question-label">
              Domanda
            </span>
            <p className="post-question-text">
              “{post.questionText || "Domanda della community"}”
            </p>
          </div>

          <div className="post-answer-block">
            <span className="post-answer-label">
              Risposta anonima
            </span>
            {user ? (
              post.text && (
                <p className="post-answer-text">
                  {post.text}
                </p>
              )
            ) : (
              <p className="post-answer-locked">
                🔒 Accedi per visualizzare la risposta
              </p>
            )}
          </div>
        </div>
      ) : propostaDaMappa ? (
        <div className="post-map-proposta">
          <div className="post-map-badge">
            <span aria-hidden="true">📍</span> Dalla mappa degli eventi
          </div>

          <div className="post-map-evento">
            <strong className="post-map-titolo">
              {eventoMappa.titolo}
            </strong>

            {(quandoMappa || eventoMappa.luogo) && (
              <div className="post-map-righe">
                {quandoMappa && (
                  <span>🗓 {quandoMappa}</span>
                )}
                {eventoMappa.luogo && (
                  <span>📍 {eventoMappa.luogo}</span>
                )}
              </div>
            )}

            {categorieMappa.length > 0 && (
              <div className="post-map-categorie">
                {categorieMappa.slice(0, 3).map((categoria, indice) => (
                  <span key={`${categoria.id}-${indice}`}>
                    {emojiCategoria(categoria.id)} {categoria.nome}
                  </span>
                ))}
              </div>
            )}
          </div>

          {eventoMappa.descrizioneUtente && (
            <p className="post-map-messaggio">
              {eventoMappa.descrizioneUtente}
            </p>
          )}
        </div>
      ) : (
        post.text && <p>{post.text}</p>
      )}

      {post.photo && (!isQuestionAnswer || user) && (
        <img
          className="post-photo"
          src={post.photo}
          alt="Foto allegata allo spotted"
          loading="lazy"
        />
      )}

      {post.video && (!isQuestionAnswer || user) && (
        <video
          className="post-video"
          src={post.video}
          controls
          playsInline
          preload="metadata"
          aria-label="Video allegato allo spotted"
        />
      )}

      {post.createdAt && (
        <p style={{ fontSize: "12px", color: "#999", marginTop: "8px" }}>
          {new Date(post.createdAt).toLocaleDateString("it-IT")}
        </p>
      )}

      {/* Sezione proposta gruppo */}
      {isGroupProposal && (
        <div style={{ marginTop: "15px" }}>
          <p style={{ fontWeight: user ? "bold" : "normal" }}>
            {user ? `❤️ ${likesCount} / ${requiredLikes}` : likesCount} like
          </p>

          {!user && (
            <p style={{ color: "#ffcc00", fontWeight: "bold" }}>
              {gruppoInterno
                ? "🔒 Accedi per aprire la chat del gruppo"
                : "🔒 Accedi per visualizzare il link"}
            </p>
          )}

          {user && (
            <>
              {scadutoSenzaTarget && (
                <>
                  <p style={{ color: "#ff5252", fontWeight: "bold" }}>
                    ⏰ Scaduto
                  </p>
                  <p style={{ color: "#999" }}>
                    Obiettivo non raggiunto entro 7 giorni.
                  </p>
                </>
              )}

              {!gruppoSbloccato && !scadutoSenzaTarget && (
                <>
                  <p style={{ color: "#ffcc00" }}>
                    {gruppoInterno
                      ? "🔒 Chat nascosta"
                      : "🔒 Link nascosto"}
                  </p>
                  <p style={{ color: "#999" }}>
                    Servono ancora {likesMancanti} like per sbloccare il gruppo.
                  </p>

                  {giorniSblocco !== null && (
                    <p
                      className={`gruppo-scadenza${
                        urgenteSblocco ? " is-urgente" : ""
                      }`}
                    >
                      <span>
                        ⏳ Deadline: {" "}
                        {giorniSblocco <= 0
                          ? "ultime ore per sbloccare"
                          : `${giorniSblocco} ${
                              giorniSblocco === 1 ? "giorno" : "giorni"
                            } per sbloccare`}
                      </span>
                      <small>
                        Il gruppo si crea solo se raggiunge {" "}
                        {requiredLikes} like entro il {" "}
                        {giornoBreve(creatoIl + setteGiorni)}.
                      </small>
                    </p>
                  )}
                </>
              )}

              {gruppoSbloccato && !scadutoDopoSblocco && (
                <>
                  <p style={{ color: "#4caf50", fontWeight: "bold" }}>
                    ✅ Gruppo sbloccato
                  </p>

                  {giorniUso !== null && (
                    <p
                      className={`gruppo-scadenza${
                        urgenteUso ? " is-urgente" : ""
                      }`}
                    >
                      <span>
                        ⏳ Deadline: {" "}
                        {giorniUso <= 0
                          ? "si chiude oggi"
                          : `si chiude tra ${giorniUso} ${
                              giorniUso === 1 ? "giorno" : "giorni"
                            }`}
                      </span>
                      <small>
                        Il gruppo si può usare per 7 giorni, fino al {" "}
                        {giornoBreve(sbloccatoIl + setteGiorni)}.
                      </small>
                    </p>
                  )}

                  {gruppoInterno ? (
                    <>
                      <button
                        type="button"
                        className="group-chat-open"
                        onClick={() => setChatAperta(true)}
                      >
                        {haMessoLike
                          ? "💬 Apri chat del gruppo"
                          : "🔐 Entra nel gruppo"}
                      </button>

                      {!haMessoLike && (
                        <p className="gruppo-privacy">
                          🔒 La chat è privata. Per leggere i messaggi devi
                          prima mettere like a questa proposta.
                        </p>
                      )}
                    </>
                  ) : (
                    linkValido(post.groupLink) && (
                      <a
                        href={post.groupLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        🔗 Apri gruppo
                      </a>
                    )
                  )}
                </>
              )}

              {scadutoDopoSblocco && (
                <>
                  <p style={{ color: "#ff5252", fontWeight: "bold" }}>
                    ⏰ Scaduto
                  </p>
                  <p style={{ color: "#999" }}>
                    Il periodo di accesso al gruppo è terminato.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Azioni utente: solo per le proposte gruppo.
          Stessi tasti degli altri spotted. Il like si mette e si toglie
          subito, senza elenchi: chi ha messo like resta privato. */}
      {user && isGroupProposal && (
        <div className="post-azioni" role="group" aria-label="Azioni della proposta gruppo">
          <button
            type="button"
            className={`post-azione${haMessoLike ? " is-attivo" : ""}`}
            onClick={() => toggleLike(post.id)}
            aria-label={
              haMessoLike
                ? "Togli il tuo like"
                : "Metti like alla proposta"
            }
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"
                fill={haMessoLike ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">Like</span>
            {likesCount > 0 && (
              <span className="post-azione-conteggio">{likesCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`post-azione post-azione-segnala${
              giaSegnalato ? " is-attivo is-segnalato" : ""
            }`}
            onClick={() => segnalaPost(post.id)}
            aria-label={
              giaSegnalato
                ? "Proposta gruppo segnalata"
                : "Segnala proposta gruppo"
            }
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M4 22V4m0 0h13l-2.2 4L17 12H4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">
              {giaSegnalato ? "Segnalato" : "Segnala"}
            </span>
          </button>

          <button
            type="button"
            className="post-azione"
            onClick={condividi}
            aria-label="Condividi proposta gruppo"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">Condividi</span>
          </button>
        </div>
      )}

      {showDownloadImage && (
        <div className="post-admin-tools">
          <button
            type="button"
            className="post-download-btn"
            onClick={() => scaricaImmagine()}
          >
            ⬇️ Scarica formato verticale
          </button>
          <button
            type="button"
            className="post-download-btn"
            onClick={() => scaricaImmagine("instagram")}
          >
            📸 Scarica formato orizzontale
          </button>
          <button
            type="button"
            className="post-download-btn"
            onClick={() => scaricaImmagine("foto")}
          >
            🖼️ Scarica formato foto
          </button>
        </div>
      )}

      {/* Azioni admin */}
      {isAdmin && (
        <div style={{ marginBottom: "10px" }}>
          <p className="post-admin-meta">
            👤 Autore: {autoreSpotted}
          </p>

          {segnalatoriSpotted.length > 0 && (
            <p className="post-admin-meta">
              🚩 Segnalato da:{" "}
              {segnalatoriSpotted.join(", ")}
            </p>
          )}

          <div style={{ textAlign: "right" }}>
            <button onClick={confermaElimina}>
              🗑 Elimina spotted
            </button>
          </div>
        </div>
      )}

      {/* Azioni in stile Instagram: like, commenti, segnala, condividi. */}
      {!isGroupProposal && user && (
        <div className="post-azioni" role="group" aria-label="Azioni dello spotted">
          <button
            type="button"
            className={`post-azione${haMessoLike ? " is-attivo" : ""}`}
            onClick={() => setPopupLike(true)}
            aria-label={`Like: ${likesCount}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"
                fill={haMessoLike ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">Like</span>
            {likesCount > 0 && (
              <span className="post-azione-conteggio">{likesCount}</span>
            )}
          </button>

          <button
            type="button"
            className="post-azione"
            onClick={() => setPopupCommenti(true)}
            aria-label={`Commenti: ${commentsCount}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">Commenti</span>
            {commentsCount > 0 && (
              <span className="post-azione-conteggio">{commentsCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`post-azione post-azione-segnala${
              giaSegnalato ? " is-attivo is-segnalato" : ""
            }`}
            onClick={() => segnalaPost(post.id)}
            aria-label={giaSegnalato ? "Spotted segnalato" : "Segnala spotted"}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M4 22V4m0 0h13l-2.2 4L17 12H4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">
              {giaSegnalato ? "Segnalato" : "Segnala"}
            </span>
          </button>

          <button
            type="button"
            className="post-azione"
            onClick={condividi}
            aria-label="Condividi spotted"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="post-azione-icona">
              <path
                d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="post-azione-etichetta">Condividi</span>
          </button>
        </div>
      )}

      {!isGroupProposal && !user && (
        <p className="post-counter-locked">
          🔒 Accedi per vedere like e commenti
        </p>
      )}

      {/* Popup dei like */}
      {user &&
        !isGroupProposal &&
        popupLike &&
        createPortal(
          <div
            className="post-popup-sfondo"
            role="presentation"
            onMouseDown={(evento) => {
              if (evento.target === evento.currentTarget) {
                setPopupLike(false);
              }
            }}
          >
            <div
              className="post-popup post-popup-like"
              role="dialog"
              aria-modal="true"
              aria-label="Like dello spotted"
            >
              <div className="post-popup-testa">
                <h4>
                  <span className="post-popup-titolo-icona">❤️</span> Like
                  <span className="post-popup-conteggio">{likesCount}</span>
                </h4>
                <button
                  type="button"
                  className="post-popup-chiudi"
                  aria-label="Chiudi like"
                  onClick={() => setPopupLike(false)}
                >
                  ×
                </button>
              </div>

              <div className="post-popup-lista">
                {postLikes.length === 0 ? (
                  <p className="post-popup-vuoto">
                    Ancora nessun like. Puoi essere il primo.
                  </p>
                ) : (
                  postLikes.map((like) => (
                    <div className="post-popup-like-riga" key={like.id}>
                      <span className="post-popup-avatar" aria-hidden="true">
                        {(like.nickname || "U").charAt(0).toUpperCase()}
                      </span>
                      <strong>{like.nickname || "Utente"}</strong>
                      <span className="post-popup-like-pos">❤️</span>
                    </div>
                  ))
                )}
              </div>

              <div className="post-popup-piede">
                <button
                  type="button"
                  className={`post-popup-like-btn${
                    haMessoLike ? " is-attivo" : ""
                  }`}
                  onClick={() => toggleLike(post.id)}
                >
                  {haMessoLike ? "💔 Togli like" : "❤️ Metti like"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Popup dei commenti */}
      {user && !isGroupProposal && (
        <CommentSection
          aperto={popupCommenti}
          onClose={() => setPopupCommenti(false)}
          post={post}
          comments={comments}
          user={user}
          commentInputs={commentInputs}
          setCommentInputs={setCommentInputs}
          inviaCommento={inviaCommento}
          isAdmin={isAdmin}
          caricaCommenti={caricaCommenti}
          likes={likes}
          toggleLike={toggleLike}
          segnalaPost={segnalaPost}
        />
      )}

      {/* Chat interna dei gruppi creati sulla piattaforma */}
      {user &&
        gruppoInterno &&
        gruppoSbloccato &&
        !scadutoDopoSblocco &&
        chatAperta && (
        <GroupChat
          group={{
            id: post.id,
            name: post.groupName || "Gruppo",
            photo: post.groupPhoto || ""
          }}
          user={user}
          nickname={nickname}
          onClose={() => setChatAperta(false)}
          puoEntrare={haMessoLike}
          isAdmin={isAdmin}
          puoModerare={puoModerare}
          onMettiLike={() => toggleLike(post.id)}
          giorniRimanenti={giorniUso}
          dataScadenza={
            sbloccatoIl !== null
              ? giornoBreve(sbloccatoIl + setteGiorni)
              : ""
          }
        />
      )}
    </div>
  


  );
}

export default Post;