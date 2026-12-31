import { useEffect } from "react";
import { createPortal } from "react-dom";
import { doc, deleteDoc } from "../datiSql";
import { db } from "../firebase";

function CommentSection({
  aperto = false,
  onClose = () => {},
  post,
  comments,
  user,
  commentInputs,
  setCommentInputs,
  inviaCommento,
  isAdmin,
  caricaCommenti
}) {
  const commentiPost = comments.filter(
    (commento) => commento.postId === post.id
  );

  useEffect(() => {
    if (!aperto) return undefined;

    const chiudiConEsc = (evento) => {
      if (evento.key === "Escape") onClose();
    };

    document.addEventListener("keydown", chiudiConEsc);
    return () => document.removeEventListener("keydown", chiudiConEsc);
  }, [aperto, onClose]);

  if (!aperto) return null;

  const eliminaCommento = async (id) => {
    try {
      await deleteDoc(doc(db, "comments", id));
      caricaCommenti();
    } catch (error) {
      console.error(error);
      alert("Errore durante l'eliminazione del commento");
    }
  };

  const invia = () => {
    if (!(commentInputs[post.id] || "").trim()) return;
    inviaCommento(post.id);
  };

  return createPortal(
    <div
      className="post-popup-sfondo"
      role="presentation"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) onClose();
      }}
    >
      <div
        className="post-popup post-popup-commenti"
        role="dialog"
        aria-modal="true"
        aria-label="Commenti dello spotted"
      >
        <div className="post-popup-testa">
          <h4>
            <span className="post-popup-titolo-icona">💬</span> Commenti
            <span className="post-popup-conteggio">{commentiPost.length}</span>
          </h4>
          <button
            type="button"
            className="post-popup-chiudi"
            aria-label="Chiudi commenti"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="post-popup-commenti-lista">
          {commentiPost.length === 0 ? (
            <p className="post-popup-vuoto">
              Ancora nessun commento. Scrivi il primo.
            </p>
          ) : (
            commentiPost.map((commento) => (
              <div className="post-popup-commento" key={commento.id}>
                <span className="post-popup-avatar" aria-hidden="true">
                  {(commento.nickname || "U").charAt(0).toUpperCase()}
                </span>
                <div className="post-popup-commento-testo">
                  <strong>{commento.nickname || "Utente"}</strong>
                  <p>{commento.text}</p>
                </div>

                {user &&
                  (commento.userId === user.uid || isAdmin) &&
                  !String(commento.id).startsWith("temp-comment-") && (
                  <button
                    type="button"
                    className="post-popup-elimina"
                    aria-label="Elimina commento"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Vuoi davvero eliminare questo commento?"
                        )
                      ) {
                        eliminaCommento(commento.id);
                      }
                    }}
                  >
                    🗑
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {user ? (
          <div className="post-popup-commenti-form">
            <input
              type="text"
              placeholder="Scrivi un commento..."
              aria-label="Scrivi un commento"
              value={commentInputs[post.id] || ""}
              maxLength={500}
              onChange={(evento) =>
                setCommentInputs({
                  ...commentInputs,
                  [post.id]: evento.target.value
                })
              }
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  invia();
                }
              }}
            />
            <button
              type="button"
              onClick={invia}
              disabled={!(commentInputs[post.id] || "").trim()}
            >
              Invia
            </button>
          </div>
        ) : (
          <p className="post-popup-vuoto">Accedi per commentare.</p>
        )}
      </div>
    </div>,
    document.body
  );
}

export default CommentSection;
