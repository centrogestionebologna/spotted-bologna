import { useCallback, useEffect, useMemo, useState } from "react";

import { auth } from "../firebase";
import Post from "./Post";
import { formattaDataIso, oggiIso } from "../utils/eventi";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

const ETICHETTE_STATO = {
  approvato: "✅ Approvato",
  automatico: "♻️ Automatico",
  rifiutato: "❌ Rifiutato",
  inAttesa: "⏳ In attesa"
};

async function chiamaWorker(percorso, opzioni = {}) {
  const token = await auth.currentUser?.getIdToken();

  if (!token) {
    throw new Error("Sessione scaduta: rifai l'accesso.");
  }

  const risposta = await fetch(`${WORKER_URL}${percorso}`, {
    ...opzioni,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(opzioni.headers || {})
    }
  });
  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || dati?.success === false) {
    throw new Error(dati?.error || `Errore (${risposta.status}).`);
  }

  return dati || {};
}

/*
 * Sezione «📷 Da pubblicare su Instagram» del Centro di controllo:
 * qui admin e moderatori approvano o rifiutano spotted ed eventi per
 * la lista «📸 Instagram», e gli admin scelgono la pubblicazione
 * automatica o manuale.
 */
function DaPubblicareInstagram({
  posts = [],
  comments = [],
  likes = [],
  isAdmin = false,
  approvaPostInstagram = async () => {},
  rifiutaPostInstagram = async () => {},
  instagramAutoSpotted = true,
  instagramAutoEventi = true,
  toggleInstagramAutoSpotted = async () => {},
  toggleInstagramAutoEventi = async () => {}
}) {
  const [eventi, setEventi] = useState([]);
  const [caricamentoEventi, setCaricamentoEventi] = useState(true);
  const [erroreEventi, setErroreEventi] = useState("");
  const [azioneInCorso, setAzioneInCorso] = useState("");
  const [nota, setNota] = useState("");
  const [postVisibili, setPostVisibili] = useState(10);
  const [eventiVisibili, setEventiVisibili] = useState(10);
  const [soloInAttesa, setSoloInAttesa] = useState(false);

  const ricaricaEventi = useCallback(async () => {
    setCaricamentoEventi(true);
    setErroreEventi("");

    try {
      const dati = await chiamaWorker("/eventi/dati");
      setEventi(Array.isArray(dati?.eventi) ? dati.eventi : []);
    } catch (errore) {
      console.error(
        "Errore nel caricamento degli eventi per Instagram:",
        errore
      );
      setErroreEventi(
        errore.message ||
          "Non è stato possibile caricare gli eventi."
      );
    } finally {
      setCaricamentoEventi(false);
    }
  }, []);

  useEffect(() => {
    ricaricaEventi();
  }, [ricaricaEventi]);

  const oggi = oggiIso();

  const eventiDaPubblicare = useMemo(
    () =>
      eventi
        .filter((evento) => {
          if (!evento || evento.stato === "inAttesa") return false;

          const data = String(evento.data || "");
          const ripetuto =
            Array.isArray(evento.ripetizioni) &&
            evento.ripetizioni.length > 0;

          if (!data && !ripetuto) return false;

          return data >= oggi || ripetuto;
        })
        .sort((a, b) =>
          String(a.data || "").localeCompare(String(b.data || ""))
        ),
    [eventi, oggi]
  );

  const statoPost = (post) => {
    if (post.instagramStato === "rifiutato") return "rifiutato";
    if (post.instagramStato === "approvato") return "approvato";
    if (post.museApprovato === true) return "approvato";
    return instagramAutoSpotted ? "automatico" : "inAttesa";
  };

  const statoEvento = (evento) => {
    if (evento.instagramStato === "rifiutato") return "rifiutato";
    if (evento.instagramStato === "approvato") return "approvato";
    return instagramAutoEventi ? "automatico" : "inAttesa";
  };

  const postsDaMostrare = useMemo(() => {
    const lista = soloInAttesa
      ? posts.filter((post) => statoPost(post) === "inAttesa")
      : posts;

    return lista.slice(0, postVisibili);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    posts,
    postVisibili,
    soloInAttesa,
    instagramAutoSpotted
  ]);

  const eventiDaMostrare = useMemo(() => {
    const lista = soloInAttesa
      ? eventiDaPubblicare.filter(
          (evento) => statoEvento(evento) === "inAttesa"
        )
      : eventiDaPubblicare;

    return lista.slice(0, eventiVisibili);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    eventiDaPubblicare,
    eventiVisibili,
    soloInAttesa,
    instagramAutoEventi
  ]);

  const gestisciPost = async (azione, post) => {
    if (!post?.id || azioneInCorso) return;

    setAzioneInCorso(`post-${post.id}`);
    setNota("");

    try {
      if (azione === "approva") {
        await approvaPostInstagram(post);
        setNota("Spotted approvato: ora è nella lista 📸 Instagram.");
      } else {
        await rifiutaPostInstagram(post);
        setNota("Spotted rifiutato: tolto dalla lista 📸 Instagram.");
      }
    } catch (errore) {
      setNota(
        errore?.message ||
          "Non è stato possibile aggiornare lo spotted."
      );
    } finally {
      setAzioneInCorso("");
    }
  };

  const gestisciEvento = async (azione, evento) => {
    if (!evento?.id || azioneInCorso) return;

    setAzioneInCorso(`evento-${evento.id}`);
    setNota("");

    try {
      const dati = await chiamaWorker("/eventi/instagram", {
        method: "POST",
        body: JSON.stringify({ id: evento.id, azione })
      });

      setEventi((correnti) =>
        correnti.map((voce) =>
          voce.id === evento.id
            ? {
                ...voce,
                instagramStato: dati.instagramStato,
                instagramApprovatoIl:
                  dati.instagramApprovatoIl ?? "",
                instagramApprovatoDa:
                  dati.instagramApprovatoDa ?? "",
                instagramRifiutatoIl:
                  dati.instagramRifiutatoIl ?? "",
                instagramRifiutatoDa:
                  dati.instagramRifiutatoDa ?? ""
              }
            : voce
        )
      );

      setNota(
        azione === "approva"
          ? "Evento approvato: ora è nella lista 📸 Instagram."
          : "Evento rifiutato: tolto dalla lista 📸 Instagram."
      );
    } catch (errore) {
      setNota(
        errore?.message ||
          "Non è stato possibile aggiornare l'evento."
      );
    } finally {
      setAzioneInCorso("");
    }
  };

  return (
    <>
      <section className="admin-hub-card instagram-impostazioni">
        <h3>📷 Da pubblicare su Instagram</h3>
        <p>
          Scegli se gli spotted e gli eventi entrano da soli nella lista
          📸 Instagram oppure se vuoi approvarli o rifiutarli qui. Con
          la selezione manuale, gli spotted devono essere approvati per
          finire in Spotted pubblicati e, se non vengono approvati entro
          7 giorni, vengono eliminati da «Spotted da approvare». Per gli
          eventi non approvati entro 7 giorni scatta il rifiuto automatico.
        </p>

        <div className="instagram-impostazioni-tasti">
          <button
            type="button"
            role="switch"
            aria-checked={instagramAutoSpotted}
            className={`community-switch-row${
              instagramAutoSpotted ? " is-on" : ""
            }`}
            onClick={toggleInstagramAutoSpotted}
            disabled={!isAdmin}
            title={
              isAdmin
                ? undefined
                : "Solo gli admin possono cambiare questa impostazione"
            }
          >
            <span className="community-switch-copy">
              <strong>📝 Spotted</strong>
              <small>
                {instagramAutoSpotted
                  ? "Pubblicazione automatica: i nuovi spotted entrano da soli in lista"
                  : "Selezione manuale: approva o rifiuta qui ogni spotted; senza approvazione resta in Spotted da approvare e dopo 7 giorni viene eliminato"}
              </small>
            </span>

            <span className="community-switch" aria-hidden="true">
              <span />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={instagramAutoEventi}
            className={`community-switch-row${
              instagramAutoEventi ? " is-on" : ""
            }`}
            onClick={toggleInstagramAutoEventi}
            disabled={!isAdmin}
            title={
              isAdmin
                ? undefined
                : "Solo gli admin possono cambiare questa impostazione"
            }
          >
            <span className="community-switch-copy">
              <strong>📅 Eventi</strong>
              <small>
                {instagramAutoEventi
                  ? "Pubblicazione automatica: gli eventi approvati entrano da soli in lista"
                  : "Pubblicazione manuale: approva o rifiuta qui ogni evento; dopo 7 giorni senza approvazione viene rifiutato"}
              </small>
            </span>

            <span className="community-switch" aria-hidden="true">
              <span />
            </span>
          </button>
        </div>

        {!isAdmin && (
          <p className="community-chart-note">
            Solo gli admin possono cambiare la modalità automatica o
            manuale. Tu puoi approvare o rifiutare.
          </p>
        )}

        <div className="instagram-impostazioni-filtro">
          <button
            type="button"
            className={`community-secondary-btn${
              soloInAttesa ? " is-attivo" : ""
            }`}
            aria-pressed={soloInAttesa}
            onClick={() => setSoloInAttesa((valore) => !valore)}
          >
            {soloInAttesa
              ? "Mostra tutti"
              : "Mostra solo quelli in attesa"}
          </button>

          {nota && (
            <span className="instagram-impostazioni-nota" role="status">
              {nota}
            </span>
          )}
        </div>
      </section>

      <section className="admin-hub-card">
        <h3>📝 Spotted ({posts.length})</h3>

        {posts.length === 0 && (
          <p>Nessuno spotted pubblicato.</p>
        )}

        {postsDaMostrare.map((post) => {
          const stato = statoPost(post);
          const occupato = azioneInCorso === `post-${post.id}`;

          return (
            <div
              key={post.id}
              className="admin-pubblicato-blocco instagram-decisione"
            >
              <div className="instagram-decisione-testa">
                <span
                  className={`instagram-stato is-${stato}`}
                >
                  {ETICHETTE_STATO[stato]}
                </span>

                <div className="instagram-decisione-azioni">
                  <button
                    type="button"
                    className="instagram-approva-btn"
                    onClick={() =>
                      gestisciPost("approva", post)
                    }
                    disabled={
                      occupato ||
                      stato === "approvato" ||
                      stato === "automatico"
                    }
                  >
                    ✅ Approva
                  </button>

                  <button
                    type="button"
                    className="instagram-rifiuta-btn"
                    onClick={() =>
                      gestisciPost("rifiuta", post)
                    }
                    disabled={occupato || stato === "rifiutato"}
                  >
                    ❌ Rifiuta
                  </button>
                </div>
              </div>

              <Post
                post={post}
                comments={comments}
                likes={likes}
                user={null}
                isAdmin={false}
              />
            </div>
          );
        })}

        {!soloInAttesa && posts.length > postVisibili && (
          <button
            type="button"
            className="community-secondary-btn"
            onClick={() =>
              setPostVisibili((valore) => valore + 10)
            }
          >
            Mostra altri spotted
          </button>
        )}
      </section>

      <section className="admin-hub-card">
        <h3>📅 Eventi ({eventiDaPubblicare.length})</h3>

        {caricamentoEventi && (
          <p>Caricamento degli eventi…</p>
        )}

        {!caricamentoEventi && erroreEventi && (
          <>
            <p role="alert">{erroreEventi}</p>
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
          eventiDaPubblicare.length === 0 && (
            <p>Nessun evento in programma da pubblicare.</p>
          )}

        {!caricamentoEventi &&
          !erroreEventi &&
          eventiDaMostrare.map((evento) => {
            const stato = statoEvento(evento);
            const occupato =
              azioneInCorso === `evento-${evento.id}`;

            return (
              <article
                key={evento.id}
                className="instagram-decisione instagram-evento"
              >
                <div className="instagram-decisione-testa">
                  <span
                    className={`instagram-stato is-${stato}`}
                  >
                    {ETICHETTE_STATO[stato]}
                  </span>

                  <div className="instagram-decisione-azioni">
                    <button
                      type="button"
                      className="instagram-approva-btn"
                      onClick={() =>
                        gestisciEvento("approva", evento)
                      }
                      disabled={
                        occupato ||
                        stato === "approvato" ||
                        stato === "automatico"
                      }
                    >
                      ✅ Approva
                    </button>

                    <button
                      type="button"
                      className="instagram-rifiuta-btn"
                      onClick={() =>
                        gestisciEvento("rifiuta", evento)
                      }
                      disabled={
                        occupato || stato === "rifiutato"
                      }
                    >
                      ❌ Rifiuta
                    </button>
                  </div>
                </div>

                <strong className="instagram-evento-titolo">
                  {evento.titolo || "Evento"}
                </strong>

                <div className="instagram-evento-meta">
                  <span>
                    📅{" "}
                    {formattaDataIso(evento.data, true) ||
                      evento.data ||
                      "Data da definire"}
                    {evento.ora
                      ? ` · 🕒 ${evento.ora}${
                          evento.oraFine
                            ? `–${evento.oraFine}`
                            : ""
                        }`
                      : ""}
                  </span>

                  {evento.luogo && (
                    <span>📍 {evento.luogo}</span>
                  )}
                </div>

                {evento.descrizione && (
                  <p className="instagram-evento-descrizione">
                    {String(evento.descrizione).slice(0, 240)}
                  </p>
                )}
              </article>
            );
          })}

        {!soloInAttesa &&
          eventiDaPubblicare.length > eventiVisibili && (
            <button
              type="button"
              className="community-secondary-btn"
              onClick={() =>
                setEventiVisibili((valore) => valore + 10)
              }
            >
              Mostra altri eventi
            </button>
          )}
      </section>
    </>
  );
}

export default DaPubblicareInstagram;
