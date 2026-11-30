import { useState } from "react";
import CommentSection from "./CommentSection";
import GroupChat from "./GroupChat";
import { scaricaImmagineSpotted } from "../utils/immagineSpotted";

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
}) {
  const [showLikes, setShowLikes] = useState(false);
  const [chatAperta, setChatAperta] = useState(false);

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
  const isQuestionAnswer =
    post.type === "questionAnswer" ||
    Boolean(post.questionText);

  const testoCondivisione = isQuestionAnswer
    ? `💬 ${post.questionText || "Domanda"}\n\n${
        post.text || "Risposta con immagine"
      }`
    : post.text;

  const postLikes = likes.filter((like) => like.postId === post.id);
  const likesCount = postLikes.length;
  const commentsCount = comments.filter((c) => c.postId === post.id).length;

  const requiredLikes = post.requiredLikes ?? 10;
  const likesMancanti = Math.max(requiredLikes - likesCount, 0);
  const gruppoSbloccato = likesCount >= requiredLikes;

  const ora = Date.now();
  const setteGiorni = 7 * 24 * 60 * 60 * 1000;

  const creatoIl = post.createdAt ? new Date(post.createdAt).getTime() : null;
  const sbloccatoIl = post.unlockedAt
    ? new Date(post.unlockedAt).getTime()
    : null;

  const scadutoSenzaTarget =
    !gruppoSbloccato && creatoIl !== null && ora > creatoIl + setteGiorni;

  const scadutoDopoSblocco =
    gruppoSbloccato && sbloccatoIl !== null && ora > sbloccatoIl + setteGiorni;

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
  className="post-card"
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
                </>
              )}

              {gruppoSbloccato && !scadutoDopoSblocco && (
                <>
                  <p style={{ color: "#4caf50", fontWeight: "bold" }}>
                    ✅ Gruppo sbloccato
                  </p>
                  {gruppoInterno ? (
                    <button
                      type="button"
                      className="group-chat-open"
                      onClick={() => setChatAperta(true)}
                    >
                      💬 Apri chat del gruppo
                    </button>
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
          Negli spotted normali i tasti stanno in fondo, in CommentSection. */}
      {user && isGroupProposal && (
        <div style={{ display: "flex", gap: "12px", marginTop: "20px" }}>
          <button onClick={() => toggleLike(post.id)}>
            {haMessoLike ? "❤️" : "🤍"}
          </button>

          <button
            onClick={() => segnalaPost(post.id)}
            style={{
              backgroundColor: giaSegnalato ? "#d32f2f" : "white",
              color: giaSegnalato ? "white" : "black",
              fontSize: "18px"
            }}
          >
            🚩
          </button>

          <button onClick={condividi}>🔗</button>
        </div>
      )}

      {showDownloadImage && (
        <div className="post-admin-tools">
          <button
            type="button"
            className="post-download-btn"
            onClick={() => scaricaImmagine()}
          >
            ⬇️ Scarica immagine
          </button>
          <button
            type="button"
            className="post-download-btn"
            onClick={() => scaricaImmagine("instagram")}
          >
            📸 Scarica per Instagram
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

      {/* Contatori (solo post normali) */}
      {!isGroupProposal && user && (
        <div className="interaction-bar">
          <div className="interaction-left"></div>
          <div
            className="interaction-right"
            onClick={() => setShowLikes(!showLikes)}
          >
            {likesCount} like - {commentsCount} commenti
          </div>
        </div>
      )}

      {!isGroupProposal && !user && (
        <p style={{ color: "#cfcfcf", marginTop: "15px" }}>
          {likesCount} like - {commentsCount} commenti
        </p>
      )}

      {/* Lista di chi ha messo like */}
      {user && showLikes && !isGroupProposal && (
        <div className="like-panel" style={{ marginBottom: "20px" }}>
          <strong>Hanno messo like:</strong>
          {postLikes.map((like) => (
            <div key={like.id}>{like.nickname}</div>
          ))}
        </div>
      )}

      {/* Commenti */}
      {user && !isGroupProposal && (
        <CommentSection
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
            name: post.groupName || "Gruppo"
          }}
          user={user}
          nickname={nickname}
          onClose={() => setChatAperta(false)}
        />
      )}
    </div>
  


  );
}

export default Post;