import { useEffect, useMemo, useState } from "react";

import Logo from "./Logo";
import ImmaginiEventi from "./ImmaginiEventi";
import {
  costruisciGiorniEventi,
  estraiPrezzoEvento,
  nomeLocaleEvento,
  orarioEvento
} from "../utils/immagineEventi";
import { formattaDataIso, oggiIso } from "../utils/eventi";
import {
  collection,
  getDocs
} from "../datiSql";
import { db } from "../firebase";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

const caricaEventi = async () => {
  const risposta = await fetch(`${WORKER_URL}/eventi/dati`);
  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || dati?.success === false) {
    throw new Error(
      dati?.error || "Non è stato possibile leggere gli eventi."
    );
  }

  return Array.isArray(dati?.eventi) ? dati.eventi : [];
};

/*
 * Spotted approvati da admin o moderatori per l'accesso Muse.
 */
const caricaSpotted = async () => {
  const snapshot = await getDocs(
    collection(db, "posts")
  );

  const lista = [];

  snapshot.forEach((documento) => {
    const dati = documento.data() || {};

    if (dati.museApprovato === true) {
      lista.push({ id: documento.id, ...dati });
    }
  });

  return lista.sort((a, b) => {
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
};

const etichettaData = (iso) => {
  const oggi = oggiIso();
  const base = formattaDataIso(iso, true) || iso;
  return iso === oggi ? `Oggi · ${base}` : base;
};

const etichettaDataOra = (valore) => {
  if (!valore) return "";

  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

/*
 * Accesso personalizzato per muse@gmail.com: vede gli eventi di
 * Bologna con gli strumenti per creare le immagini e gli spotted
 * approvati da admin e moderatori.
 */
function MuseEventi({ user, logout = () => {} }) {
  const [sezione, setSezione] = useState("eventi");
  const [eventi, setEventi] = useState([]);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState("");
  const [mostraImmagini, setMostraImmagini] = useState(false);

  const [spotted, setSpotted] = useState([]);
  const [caricamentoSpotted, setCaricamentoSpotted] =
    useState(true);
  const [erroreSpotted, setErroreSpotted] = useState("");

  useEffect(() => {
    let annullato = false;

    caricaEventi()
      .then((lista) => {
        if (annullato) return;
        setEventi(lista);
      })
      .catch((erroreCaricamento) => {
        if (annullato) return;
        console.error(
          "Errore nel caricamento eventi per l'accesso dedicato:",
          erroreCaricamento
        );
        setErrore(
          "Non è stato possibile caricare gli eventi. Controlla la connessione e riprova."
        );
      })
      .finally(() => {
        if (!annullato) setCaricamento(false);
      });

    return () => {
      annullato = true;
    };
  }, []);

  useEffect(() => {
    let annullato = false;

    setCaricamentoSpotted(true);
    setErroreSpotted("");

    caricaSpotted()
      .then((lista) => {
        if (annullato) return;
        setSpotted(lista);
      })
      .catch((erroreCaricamento) => {
        if (annullato) return;
        console.error(
          "Errore nel caricamento spotted per l'accesso dedicato:",
          erroreCaricamento
        );
        setErroreSpotted(
          "Non è stato possibile caricare gli spotted. Controlla la connessione e riprova."
        );
      })
      .finally(() => {
        if (!annullato) setCaricamentoSpotted(false);
      });

    return () => {
      annullato = true;
    };
  }, []);

  const giorni = useMemo(
    () => costruisciGiorniEventi(eventi),
    [eventi]
  );

  const totaleEventi = useMemo(
    () =>
      giorni.reduce(
        (totale, giorno) => totale + giorno.eventi.length,
        0
      ),
    [giorni]
  );

  const ricaricaSpotted = async () => {
    setCaricamentoSpotted(true);
    setErroreSpotted("");

    try {
      setSpotted(await caricaSpotted());
    } catch (erroreCaricamento) {
      console.error(
        "Errore nel caricamento spotted:",
        erroreCaricamento
      );
      setErroreSpotted(
        "Non è stato possibile caricare gli spotted. Riprova."
      );
    } finally {
      setCaricamentoSpotted(false);
    }
  };

  return (
    <div className="muse-pagina">
      <header className="muse-testa">
        <div className="muse-testa-marchio">
          <Logo variant="header" />
          <div>
            <span className="muse-eyebrow">
              Spotted Bologna Official
            </span>
            <h1>
              {sezione === "eventi"
                ? "📅 Lista eventi"
                : "📸 Spotted approvati"}
            </h1>
          </div>
        </div>

        <div className="muse-testa-utente">
          <span>{user?.email || "Accesso eventi"}</span>
          <button
            type="button"
            className="muse-esci"
            onClick={logout}
          >
            Esci
          </button>
        </div>
      </header>

      <main className="muse-contenuto">
        <div
          className="muse-sezioni"
          role="tablist"
          aria-label="Sezioni accesso Muse"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sezione === "eventi"}
            className={`muse-sezione-btn${
              sezione === "eventi" ? " is-attiva" : ""
            }`}
            onClick={() => setSezione("eventi")}
          >
            📅 Eventi
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={sezione === "spotted"}
            className={`muse-sezione-btn${
              sezione === "spotted" ? " is-attiva" : ""
            }`}
            onClick={() => setSezione("spotted")}
          >
            📸 Spotted
            {spotted.length > 0 && (
              <span className="muse-sezione-conteggio">
                {spotted.length}
              </span>
            )}
          </button>
        </div>

        {sezione === "eventi" && (
          <>
            <div className="muse-intro">
              <p>
                Tutti gli eventi in programma a Bologna e provincia,
                divisi per giorno. Ogni riga mostra il locale in
                grassetto, il titolo dell&apos;evento, l&apos;orario e
                il prezzo quando ci sono.
              </p>

              <button
                type="button"
                className="muse-btn-immagini"
                onClick={() =>
                  setMostraImmagini((corrente) => !corrente)
                }
              >
                {mostraImmagini
                  ? "Chiudi immagini eventi"
                  : "🖼️ Crea immagini e caroselli"}
              </button>
            </div>

            {mostraImmagini && !caricamento && (
              <section className="muse-immagini">
                <ImmaginiEventi
                  eventi={eventi}
                  onClose={() => setMostraImmagini(false)}
                />
              </section>
            )}

            {caricamento && (
              <p className="muse-stato">Caricamento degli eventi…</p>
            )}

            {errore && (
              <p className="muse-errore" role="alert">
                {errore}
              </p>
            )}

            {!caricamento && !errore && giorni.length === 0 && (
              <p className="muse-stato">
                Nessun evento in programma al momento.
              </p>
            )}

            {!caricamento && !errore && giorni.length > 0 && (
              <>
                <p className="muse-conteggio">
                  {totaleEventi} eventi in {giorni.length}{" "}
                  {giorni.length === 1 ? "giorno" : "giorni"}
                </p>

                <div className="muse-giorni">
                  {giorni.map((giorno) => (
                    <section
                      key={giorno.iso}
                      className="muse-giorno"
                      aria-label={`Eventi del ${etichettaData(
                        giorno.iso
                      )}`}
                    >
                      <h2 className="muse-giorno-titolo">
                        <span>{etichettaData(giorno.iso)}</span>
                        <strong>{giorno.eventi.length}</strong>
                      </h2>

                      <ul className="muse-lista">
                        {giorno.eventi.map((evento, indice) => {
                          const orario = orarioEvento(evento);
                          const prezzo =
                            estraiPrezzoEvento(evento);

                          return (
                            <li
                              key={`${giorno.iso}-${
                                evento.id || indice
                              }`}
                              className="muse-evento"
                            >
                              <strong className="muse-locale">
                                {nomeLocaleEvento(evento)}
                              </strong>
                              <span className="muse-titolo">
                                {evento.titolo || "Evento"}
                              </span>
                              {(orario || prezzo) && (
                                <span className="muse-meta">
                                  {orario && (
                                    <span>🕒 {orario}</span>
                                  )}
                                  {prezzo && (
                                    <span>💶 {prezzo}</span>
                                  )}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {sezione === "spotted" && (
          <>
            <div className="muse-intro">
              <p>
                Gli spotted approvati da admin e moderatori. Qui
                compaiono appena vengono approvati dalla sezione
                «📸 Pubblicati».
              </p>

              <button
                type="button"
                className="muse-btn-immagini"
                onClick={ricaricaSpotted}
                disabled={caricamentoSpotted}
              >
                🔄 Aggiorna
              </button>
            </div>

            {caricamentoSpotted && (
              <p className="muse-stato">
                Caricamento degli spotted…
              </p>
            )}

            {erroreSpotted && (
              <p className="muse-errore" role="alert">
                {erroreSpotted}
              </p>
            )}

            {!caricamentoSpotted &&
              !erroreSpotted &&
              spotted.length === 0 && (
                <p className="muse-stato">
                  Nessuno spotted approvato per ora.
                </p>
              )}

            {!caricamentoSpotted &&
              !erroreSpotted &&
              spotted.length > 0 && (
                <>
                  <p className="muse-conteggio">
                    {spotted.length}{" "}
                    {spotted.length === 1
                      ? "spotted approvato"
                      : "spotted approvati"}
                  </p>

                  <div className="muse-spotted-lista">
                    {spotted.map((post) => (
                      <article
                        key={post.id}
                        className="muse-spotted-card"
                      >
                        <div className="muse-spotted-testa">
                          <strong>
                            {post.nickname ||
                              post.authorName ||
                              "Anonimo"}
                          </strong>
                          {post.museApprovatoIl && (
                            <span>
                              ✅{" "}
                              {etichettaDataOra(
                                post.museApprovatoIl
                              )}
                            </span>
                          )}
                        </div>

                        {post.text && (
                          <p className="muse-spotted-testo">
                            {post.text}
                          </p>
                        )}

                        {post.photo && (
                          <img
                            className="muse-spotted-foto"
                            src={post.photo}
                            alt="Foto dello spotted"
                            loading="lazy"
                          />
                        )}

                        {post.video && (
                          <video
                            className="muse-spotted-foto"
                            src={post.video}
                            controls
                            playsInline
                          />
                        )}

                        <div className="muse-spotted-piede">
                          {post.category && (
                            <span>🏷 {post.category}</span>
                          )}
                          {post.createdAt && (
                            <span>
                              🕒 {etichettaDataOra(post.createdAt)}
                            </span>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              )}
          </>
        )}
      </main>
    </div>
  );
}

export default MuseEventi;
