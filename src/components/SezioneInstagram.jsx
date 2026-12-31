import { useCallback, useEffect, useMemo, useState } from "react";

import { auth } from "../firebase";
import ImmaginiEventi from "./ImmaginiEventi";
import Post from "./Post";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

async function caricaEventi() {
  const token = await auth.currentUser?.getIdToken();
  const risposta = await fetch(`${WORKER_URL}/eventi/dati`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || dati?.success === false) {
    throw new Error(
      dati?.error || "Non è stato possibile leggere gli eventi."
    );
  }

  return Array.isArray(dati?.eventi) ? dati.eventi : [];
}

/*
 * Sezione «📸 Instagram» della dashboard community: raccoglie le
 * immagini degli eventi e gli spotted approvati per Instagram/Muse,
 * con tutte le immagini scaricabili.
 */
function SezioneInstagram({
  posts = [],
  comments = [],
  likes = [],
  instagramAutoSpotted = true,
  instagramAutoEventi = true
}) {
  const [sezione, setSezione] = useState("immagini");
  const [postsVisibili, setPostsVisibili] = useState(10);
  const [eventi, setEventi] = useState([]);
  const [caricamentoEventi, setCaricamentoEventi] = useState(true);
  const [erroreEventi, setErroreEventi] = useState("");

  const ricaricaEventi = useCallback(async () => {
    setCaricamentoEventi(true);
    setErroreEventi("");

    try {
      setEventi(await caricaEventi());
    } catch (errore) {
      console.error(
        "Errore nel caricamento degli eventi per Instagram:",
        errore
      );
      setErroreEventi(
        errore.message ||
          "Non è stato possibile caricare gli eventi. Riprova."
      );
    } finally {
      setCaricamentoEventi(false);
    }
  }, []);

  useEffect(() => {
    ricaricaEventi();
  }, [ricaricaEventi]);

  /*
   * Eventi che possono finire nelle immagini Instagram: quelli
   * approvati per Instagram, oppure tutti quelli approvati quando la
   * pubblicazione automatica degli eventi è attiva. I rifiutati restano
   * fuori.
   */
  const eventiInstagram = useMemo(
    () =>
      eventi.filter((evento) => {
        if (!evento || evento.stato === "inAttesa") return false;
        if (evento.instagramStato === "rifiutato") return false;
        if (evento.instagramStato === "approvato") return true;
        return instagramAutoEventi;
      }),
    [eventi, instagramAutoEventi]
  );

  /*
   * Spotted nella lista Instagram: approvati a mano, già approvati per
   * Muse, oppure tutti quelli pubblicati se lo spotted è in automatico.
   * I rifiutati restano sempre fuori.
   */
  const postsInstagram = useMemo(
    () =>
      posts
        .filter((post) => {
          if (post.instagramStato === "rifiutato") return false;
          if (post.instagramStato === "approvato") return true;
          if (post.museApprovato === true) return true;
          return instagramAutoSpotted;
        })
        .sort((a, b) => {
          const dataA = new Date(
            a.instagramApprovatoIl ||
              a.museApprovatoIl ||
              a.createdAt ||
              0
          ).getTime();
          const dataB = new Date(
            b.instagramApprovatoIl ||
              b.museApprovatoIl ||
              b.createdAt ||
              0
          ).getTime();

          return (
            (Number.isFinite(dataB) ? dataB : 0) -
            (Number.isFinite(dataA) ? dataA : 0)
          );
        }),
    [posts, instagramAutoSpotted]
  );

  return (
    <div className="community-instagram">
      <div
        className="community-tabs community-instagram-tabs"
        role="tablist"
        aria-label="Sezioni Instagram"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sezione === "immagini"}
          className={`community-tab${
            sezione === "immagini" ? " is-active" : ""
          }`}
          onClick={() => setSezione("immagini")}
        >
          <span aria-hidden="true">🖼️</span>
          Immagini eventi
          {!caricamentoEventi && (
            <span className="community-tab-count">
              {eventiInstagram.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={sezione === "muse"}
          className={`community-tab${
            sezione === "muse" ? " is-active" : ""
          }`}
          onClick={() => setSezione("muse")}
        >
          <span aria-hidden="true">📸</span>
          Approvati Muse
          <span className="community-tab-count">
            {postsInstagram.length}
          </span>
        </button>
      </div>

      {sezione === "immagini" && (
        <section className="community-card community-eventi-immagini">
          <div className="community-card-head">
            <div>
              <h3>🖼️ Immagini e caroselli eventi</h3>
              <span>
                {instagramAutoEventi
                  ? "Pubblicazione automatica: entrano tutti gli eventi approvati"
                  : "Pubblicazione manuale: entrano solo gli eventi approvati in «📷 Da pubblicare su Instagram»"}
              </span>
            </div>

            <span className="community-card-badge">📸 Instagram</span>
          </div>

          {caricamentoEventi && (
            <p className="community-rules-text">
              Caricamento degli eventi…
            </p>
          )}

          {!caricamentoEventi && erroreEventi && (
            <>
              <p className="community-rules-text" role="alert">
                {erroreEventi}
              </p>

              <button
                type="button"
                className="community-secondary-btn"
                onClick={ricaricaEventi}
              >
                Riprova
              </button>
            </>
          )}

          {!caricamentoEventi &&
            !erroreEventi &&
            eventiInstagram.length === 0 && (
              <p className="community-rules-text">
                Nessun evento nella lista Instagram. Approva gli eventi
                in «📷 Da pubblicare su Instagram» oppure attiva la
                pubblicazione automatica degli eventi.
              </p>
            )}

          {!caricamentoEventi &&
            !erroreEventi &&
            eventiInstagram.length > 0 && (
              <ImmaginiEventi eventi={eventiInstagram} />
            )}
        </section>
      )}

      {sezione === "muse" && (
        <section className="community-card community-muse-sezione">
          <div className="community-card-head">
            <div>
              <h3>📸 Approvati Muse</h3>
              <span>
                Spotted approvati per Instagram e Muse ·{" "}
                {postsInstagram.length}
              </span>
            </div>

            <span className="community-card-badge">📸 Instagram</span>
          </div>

          <p className="community-chart-note">
            {instagramAutoSpotted
              ? "Pubblicazione automatica attiva: entrano tutti i nuovi spotted, tranne quelli rifiutati."
              : "Pubblicazione manuale attiva: entrano solo gli spotted approvati in «📷 Da pubblicare su Instagram»."}
          </p>

          {postsInstagram.length === 0 ? (
            <p className="community-rules-text">
              Nessuno spotted approvato per Instagram/Muse. Approva gli
              spotted dalla sezione «📷 Da pubblicare su Instagram» del
              Centro di controllo.
            </p>
          ) : (
            <div className="community-instagram-posts">
              {postsInstagram
                .slice(0, postsVisibili)
                .map((post) => {
                const approvatoAMano =
                  post.instagramStato === "approvato";
                const daMuse =
                  !approvatoAMano && post.museApprovato === true;
                const daAutore = approvatoAMano
                  ? post.instagramApprovatoDa
                  : daMuse
                  ? post.museApprovatoDa
                  : "";
                const quando = approvatoAMano
                  ? post.instagramApprovatoIl
                  : daMuse
                  ? post.museApprovatoIl
                  : "";

                return (
                  <div
                    key={post.id}
                    className="community-instagram-post"
                  >
                    <div className="community-instagram-post-testa">
                      <strong>
                        {post.nickname ||
                          post.authorName ||
                          "Anonimo"}
                      </strong>

                      <span>
                        {approvatoAMano || daMuse
                          ? `✅ ${daAutore || "Staff"}${
                              quando
                                ? ` · ${new Date(
                                    quando
                                  ).toLocaleString("it-IT", {
                                    day: "2-digit",
                                    month: "short",
                                    hour: "2-digit",
                                    minute: "2-digit"
                                  })}`
                                : ""
                            }`
                          : "♻️ Automatico"}
                      </span>
                    </div>

                    <Post
                      post={post}
                      comments={comments}
                      likes={likes}
                      user={null}
                      isAdmin={false}
                      showDownloadImage
                    />
                  </div>
                );
              })}

              {postsInstagram.length > postsVisibili && (
                <button
                  type="button"
                  className="community-secondary-btn"
                  onClick={() =>
                    setPostsVisibili((valore) => valore + 10)
                  }
                >
                  Mostra altri spotted
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default SezioneInstagram;
