const linkValido = (link) =>
  /^https?:\/\//i.test(link || "");

const pubblicitaRilevata = (post) =>
  /^Pubblicità rilevata:/i.test(
    String(post.flagReason || "")
  );

const dettaglioPubblicita = (post) =>
  String(post.flagReason || "")
    .replace(/^Pubblicità rilevata:\s*/i, "")
    .trim();

const chiaveUtente = (utente) => utente?.id || utente?.uid || "";

const TITOLI_TIPI = {
  segnalazione: "🚩 Segnalazione di pubblica utilità",
  "segnalazione-admin":
    "🔒 Segnalazione per gli amministratori",
  collab: "🤝 Collab",
  "oggetti-smarriti": "🎒 Oggetto smarrito"
};

/*
 * Uno spotted puo' arrivare da un utente loggato oppure senza autore:
 * le risposte alle domande e i vecchi spotted non hanno un authorId.
 */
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

function AdminPanel({
  pendingPosts,
  approvaPost,
  rifiutaPost,
  utenti = [],
  isAdmin = false
}) {
  return (
    <>
      {pendingPosts
        .filter(
          (post) =>
            isAdmin || post.tipo !== "segnalazione-admin"
        )
        .map((post) => {
        const isPubblicita = pubblicitaRilevata(post);
        const dettaglio = dettaglioPubblicita(post);
        const segnalatori = nomiSegnalatori(
          post.reportedBy,
          utenti
        );

        return (
          <article
            key={post.id}
            className={`admin-pending-card${
              isPubblicita ? " is-advertising" : ""
            }`}
          >
            <div className="admin-pending-head">
              <h3>
                {post.type === "moderatorRequest"
                  ? "🛡️ Proposta moderatore"
                  : post.type === "groupProposal"
                  ? "📚 Proposta Gruppo"
                  : post.type === "communityCard" &&
                    TITOLI_TIPI[post.tipo]
                  ? TITOLI_TIPI[post.tipo]
                  : post.photo
                  ? "📷 Spotted con foto"
                  : post.video
                  ? "🎥 Spotted con video"
                  : "📝 Spotted Normale"}
              </h3>

              {isPubblicita && (
                <span className="admin-pending-ad-badge">
                  🛡️ Pubblicità
                </span>
              )}
            </div>

            {isPubblicita && (
              <div className="admin-pending-ad-alert">
                <strong>
                  Pubblicità rilevata automaticamente
                </strong>

                <p>{dettaglio}</p>

                <p className="admin-pending-ad-help">
                  Controlla link, profili, contatti e linguaggio
                  promozionale prima di approvare.
                </p>
              </div>
            )}

            {post.photo && (
              <img
                className="admin-pending-photo"
                src={post.photo}
                alt="Foto allegata allo spotted"
                loading="lazy"
              />
            )}

            {post.video && (
              <video
                className="admin-pending-photo admin-pending-video"
                src={post.video}
                controls
                playsInline
                preload="metadata"
                aria-label="Video allegato allo spotted"
              />
            )}

            <p className="admin-pending-text">
              {post.text ||
                (post.video
                  ? "Spotted con video, senza testo."
                  : post.photo
                  ? "Spotted con foto, senza testo."
                  : "Testo non disponibile.")}
            </p>

            {post.type === "moderatorRequest" && (
              <p className="admin-pending-meta">
                <strong>🛡️ Candidatura:</strong> moderatore
                {post.nickname
                  ? ` · ${post.nickname}`
                  : ""}
              </p>
            )}

            {post.tipo === "segnalazione-admin" && (
              <p className="admin-pending-meta">
                <strong>🔒 Solo amministratori:</strong>{" "}
                non viene pubblicata nel feed.
              </p>
            )}

            {post.type === "groupProposal" && (
              <>
                {post.groupKind === "interno" ? (
                  <p className="admin-pending-meta">
                    <strong>💬 Gruppo interno:</strong>
                    <br />
                    {post.groupName || "Senza nome"} — chat
                    nella piattaforma
                  </p>
                ) : (
                  <p className="admin-pending-meta">
                    <strong>🔗 Link gruppo:</strong>
                    <br />
                    {linkValido(post.groupLink) ? (
                      <a
                        className="admin-pending-link"
                        href={post.groupLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {post.groupLink}
                      </a>
                    ) : (
                      <span className="admin-pending-invalid-link">
                        Link non valido: {post.groupLink}
                      </span>
                    )}
                  </p>
                )}

                <p className="admin-pending-meta">
                  <strong>❤️ Like richiesti:</strong>{" "}
                  {post.requiredLikes}
                </p>
              </>
            )}

            <p className="admin-pending-meta">
              <strong>👤 Autore:</strong>{" "}
              {nomeDaUid(post.authorId, utenti)}
            </p>

            {post.reports > 0 && (
              <p className="admin-pending-meta">
                🚩 Segnalazioni: {post.reports}
                {segnalatori.length > 0 &&
                  ` — ${segnalatori.join(", ")}`}
              </p>
            )}

            {post.flagReason && !isPubblicita && (
              <p className="admin-pending-meta">
                🚩 Motivo: {post.flagReason}
              </p>
            )}

            {post.tipo === "segnalazione-admin" ? (
              <div className="admin-pending-actions">
                <button onClick={() => rifiutaPost(post.id)}>
                  ✅ Ho letto, archivia
                </button>
              </div>
            ) : post.type === "moderatorRequest" ? (
              isAdmin ? (
                <div className="admin-pending-actions">
                  <button onClick={() => approvaPost(post)}>
                    ✅ Nomina moderatore
                  </button>

                  <button onClick={() => rifiutaPost(post.id)}>
                    ❌ Rifiuta
                  </button>
                </div>
              ) : (
                <p className="admin-pending-meta">
                  Solo un admin può nominare moderatori.
                </p>
              )
            ) : (
              <div className="admin-pending-actions">
                <button onClick={() => approvaPost(post)}>
                  ✅ Approva
                </button>

                <button onClick={() => rifiutaPost(post.id)}>
                  ❌ Rifiuta
                </button>
              </div>
            )}
          </article>
        );
      })}
    </>
  );
}

export default AdminPanel;
