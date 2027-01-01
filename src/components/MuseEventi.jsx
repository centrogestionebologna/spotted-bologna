import { useEffect, useMemo, useState } from "react";

import Logo from "./Logo";
import {
  FORMATI_IMMAGINE,
  costruisciGiorniEventi,
  creaSlideEventi,
  pianificaSlideEventi,
  scaricaCanvasEventi
} from "../utils/immagineEventi";
import { formattaDataIso, isoDaData } from "../utils/eventi";
import { scaricaImmagineSpotted } from "../utils/immagineSpotted";
import { spottedMuse } from "../services/pushSender";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

/* Gli eventi si leggono solo quando si preme «Prepara carosello». */
const caricaEventi = async () => {
  const risposta = await fetch(
    `${WORKER_URL}/eventi/dati?ts=${Date.now()}`,
    { cache: "no-store" }
  );
  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || dati?.success === false) {
    throw new Error(
      dati?.error || "Non è stato possibile leggere gli eventi."
    );
  }

  return Array.isArray(dati?.eventi) ? dati.eventi : [];
};

/*
 * Solo gli spotted approvati per Instagram in «📷 Da pubblicare su
 * Instagram»: gli approvati dal solo workflow pending non entrano qui.
 */
const caricaSpotted = async () => {
  const dati = await spottedMuse();
  const lista = (Array.isArray(dati?.spotted) ? dati.spotted : []).filter(
    (post) =>
      post?.instagramStato !== "rifiutato" &&
      (post?.instagramStato === "approvato" ||
        post?.museApprovato === true)
  );

  return [...lista].sort((a, b) => {
    const dataA = new Date(
      a.createdAt || a.museApprovatoIl || 0
    ).getTime();
    const dataB = new Date(
      b.createdAt || b.museApprovatoIl || 0
    ).getTime();

    return (
      (Number.isFinite(dataB) ? dataB : 0) -
      (Number.isFinite(dataA) ? dataA : 0)
    );
  });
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
 * I due periodi fissi dei caroselli. I giorni sono quelli dei
 * prossimi 7 giorni a partire da oggi.
 */
const PERIODI = [
  {
    id: "lun-gio",
    etichetta: "Lunedì – Giovedì",
    breve: "lun–gio",
    giorniSettimana: [1, 2, 3, 4]
  },
  {
    id: "ven-dom",
    etichetta: "Venerdì – Domenica",
    breve: "ven–dom",
    giorniSettimana: [5, 6, 0]
  }
];

/*
 * Giorni del periodo: da oggi fino alla fine del periodo in corso.
 * Se il periodo non è ancora iniziato, prende il primo che arriva.
 */
const giorniDelPeriodo = (periodo) => {
  const base = new Date();
  const gruppo = periodo.giorniSettimana;
  const data = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    12
  );
  const lista = [];
  let partito = false;

  for (let passo = 0; passo < 8; passo += 1) {
    const dentro = gruppo.includes(data.getDay());

    if (!partito) {
      if (!dentro) {
        data.setDate(data.getDate() + 1);
        continue;
      }

      partito = true;
    }

    if (!dentro) break;

    lista.push(isoDaData(data));
    data.setDate(data.getDate() + 1);
  }

  return lista;
};

/*
 * Accesso personalizzato per muse@gmail.com: prepara i caroselli
 * degli eventi dei due periodi della settimana e mostra solo gli
 * spotted approvati per Instagram.
 */
function MuseEventi({ user, logout = () => {} }) {
  const [sezione, setSezione] = useState("eventi");

  const [formato, setFormato] = useState("verticale");
  const [periodoInCorso, setPeriodoInCorso] = useState("");
  const [carosello, setCarosello] = useState(null);
  const [erroreCarosello, setErroreCarosello] = useState("");
  const [esitoCarosello, setEsitoCarosello] = useState("");

  const [spotted, setSpotted] = useState([]);
  const [caricamentoSpotted, setCaricamentoSpotted] =
    useState(true);
  const [erroreSpotted, setErroreSpotted] = useState("");
  const [ricerca, setRicerca] = useState("");
  const [downloadInCorso, setDownloadInCorso] = useState("");
  const [erroreDownload, setErroreDownload] = useState("");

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

  const testoRicerca = ricerca.trim().toLowerCase();

  const spottedFiltrati = useMemo(() => {
    if (!testoRicerca) return spotted;

    return spotted.filter((post) =>
      [
        post.text,
        post.nickname,
        post.authorName,
        post.category
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(testoRicerca)
    );
  }, [spotted, testoRicerca]);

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

  const scaricaSpotted = async (post, formato) => {
    if (downloadInCorso) return;

    setErroreDownload("");
    setDownloadInCorso(`${post.id}-${formato}`);

    try {
      await scaricaImmagineSpotted(post, 0, formato);
    } catch (erroreDownloadImmagine) {
      console.error(
        "Errore durante la creazione dell'immagine dello spotted:",
        erroreDownloadImmagine
      );
      setErroreDownload(
        "Non è stato possibile creare l'immagine dello spotted. Riprova."
      );
    } finally {
      setDownloadInCorso("");
    }
  };

  const scegliFormato = (nuovoFormato) => {
    if (periodoInCorso || nuovoFormato === formato) return;

    setFormato(nuovoFormato);
    setCarosello(null);
    setEsitoCarosello("");
    setErroreCarosello("");
  };

  const preparaCarosello = async (periodo) => {
    if (periodoInCorso) return;

    setPeriodoInCorso(periodo.id);
    setErroreCarosello("");
    setEsitoCarosello("");
    setCarosello(null);

    try {
      /*
       * Lettura fresca degli eventi: ogni clic parte dal dato
       * aggiornato in questo momento.
       */
      const listaEventi = await caricaEventi();
      const giorni = costruisciGiorniEventi(listaEventi, {
        giorniMassimi: 6
      });
      const giorniScelti = giorniDelPeriodo(periodo);
      const giorniPeriodo = giorni.filter((giorno) =>
        giorniScelti.includes(giorno.iso)
      );
      const slides = [];

      for (const giorno of giorniPeriodo) {
        const blocchi = await pianificaSlideEventi({
          eventi: giorno.eventi,
          formato
        });

        for (let indice = 0; indice < blocchi.length; indice += 1) {
          const canvas = await creaSlideEventi({
            iso: giorno.iso,
            eventi: blocchi[indice],
            formato
          });

          slides.push({
            chiave: `${giorno.iso}-${indice}`,
            iso: giorno.iso,
            parte: indice + 1,
            parti: blocchi.length,
            eventi: blocchi[indice],
            canvas,
            url: canvas.toDataURL("image/jpeg", 0.92)
          });
        }
      }

      setCarosello({ periodo, formato, slides });

      if (slides.length === 0) {
        setEsitoCarosello(
          `Nessun evento in programma per ${periodo.etichetta.toLowerCase()} in queste date.`
        );
      } else {
        const giorniConEventi = new Set(
          slides.map((slide) => slide.iso)
        ).size;

        setEsitoCarosello(
          `${periodo.etichetta}: ${slides.length} ${
            slides.length === 1
              ? "immagine pronta"
              : "immagini pronte"
          } (${giorniConEventi} ${
            giorniConEventi === 1 ? "giorno" : "giorni"
          }, aggiornate ad ora).`
        );
      }
    } catch (errorePreparazione) {
      console.error(
        "Errore nella preparazione del carosello eventi:",
        errorePreparazione
      );
      setErroreCarosello(
        "Non è stato possibile preparare il carosello. Controlla la connessione e riprova."
      );
    } finally {
      setPeriodoInCorso("");
    }
  };

  const nomeFileSlide = (slide) =>
    `spotted-bologna-eventi-${slide.iso}${
      slide.parti > 1
        ? `-parte-${slide.parte}-di-${slide.parti}`
        : ""
    }.png`;

  const scaricaSlide = (slide) => {
    scaricaCanvasEventi(slide.canvas, nomeFileSlide(slide));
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
                ? "📅 Caroselli eventi"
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

        {sezione === "spotted" && (
          <div className="muse-ricerca">
            <input
              type="search"
              value={ricerca}
              placeholder="🔍 Cerca negli spotted…"
              aria-label="Cerca negli spotted"
              onChange={(evento) =>
                setRicerca(evento.target.value)
              }
            />

            {ricerca.trim() && (
              <button
                type="button"
                className="muse-ricerca-pulisci"
                aria-label="Cancella la ricerca"
                onClick={() => setRicerca("")}
              >
                ✕
              </button>
            )}
          </div>
        )}

        {sezione === "eventi" && (
          <>
            <div className="muse-intro">
              <p>
                Scegli il formato e il periodo. Gli eventi vengono
                letti aggiornati al momento in cui premi «Prepara
                carosello». Sotto ogni pulsante trovi le date che
                entrano nel carosello.
              </p>
            </div>

            <section
              className="muse-blocco"
              aria-label="Formato immagini"
            >
              <h2 className="muse-blocco-titolo">
                1. Formato Instagram
              </h2>

              <div
                className="muse-formati"
                role="group"
                aria-label="Scegli il formato delle immagini"
              >
                {FORMATI_IMMAGINE.map((voce) => {
                  const attivo = formato === voce.id;

                  return (
                    <button
                      key={voce.id}
                      type="button"
                      className={`muse-formato-btn${
                        attivo ? " is-attivo" : ""
                      }`}
                      aria-pressed={attivo}
                      disabled={Boolean(periodoInCorso)}
                      onClick={() => scegliFormato(voce.id)}
                    >
                      <strong>{voce.etichetta}</strong>
                      <span>{voce.dimensioni}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section
              className="muse-blocco"
              aria-label="Periodi degli eventi"
            >
              <h2 className="muse-blocco-titolo">
                2. Prepara il carosello
              </h2>

              <div className="muse-periodi">
                {PERIODI.map((periodo) => {
                  const giorni = giorniDelPeriodo(periodo);
                  const inCorso = periodoInCorso === periodo.id;

                  return (
                    <button
                      key={periodo.id}
                      type="button"
                      className={`muse-periodo-btn${
                        inCorso ? " is-in-corso" : ""
                      }`}
                      disabled={Boolean(periodoInCorso)}
                      onClick={() => preparaCarosello(periodo)}
                    >
                      <span className="muse-periodo-occhiello">
                        Periodo
                      </span>
                      <strong className="muse-periodo-nome">
                        {periodo.etichetta}
                      </strong>
                      <small className="muse-periodo-giorni">
                        {giorni
                          .map((iso) => formattaDataIso(iso))
                          .join(" · ")}
                      </small>
                      <span className="muse-periodo-azione">
                        {inCorso
                          ? "Preparazione in corso…"
                          : `🖼️ Prepara carosello ${periodo.breve}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="muse-nota">
                Gli eventi vengono letti di nuovo ogni volta che
                premi «Prepara carosello».
              </p>
            </section>

            {erroreCarosello && (
              <p className="muse-errore" role="alert">
                {erroreCarosello}
              </p>
            )}

            {esitoCarosello && (
              <p className="muse-esito" role="status">
                {esitoCarosello}
              </p>
            )}

            {carosello && carosello.slides.length > 0 && (
              <section
                className="muse-carosello"
                aria-label="Carosello pronto"
              >
                <div className="muse-carosello-testa">
                  <div>
                    <h2>{carosello.periodo.etichetta}</h2>
                    <p>
                      {carosello.formato === "quadrato"
                        ? "Quadrato 1080 × 1080"
                        : "Verticale Instagram 1080 × 1350"}{" "}
                      · {carosello.slides.length}{" "}
                      {carosello.slides.length === 1
                        ? "immagine"
                        : "immagini"}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="muse-btn-immagini"
                    disabled={Boolean(periodoInCorso)}
                    onClick={() =>
                      preparaCarosello(carosello.periodo)
                    }
                  >
                    🔄 Aggiorna
                  </button>
                </div>

                <div className="muse-carosello-griglia">
                  {carosello.slides.map((slide, indice) => (
                    <article
                      key={slide.chiave}
                      className="muse-slide"
                    >
                      <img
                        className="muse-slide-anteprima"
                        src={slide.url}
                        alt={`Immagine ${indice + 1}: eventi del ${formattaDataIso(
                          slide.iso
                        )}`}
                        loading="lazy"
                      />

                      <div className="muse-slide-info">
                        <strong>Immagine {indice + 1}</strong>
                        <span>
                          {formattaDataIso(slide.iso)}
                          {slide.parti > 1
                            ? ` · parte ${slide.parte}/${slide.parti}`
                            : ""}
                        </span>
                        <small>
                          {slide.eventi.length} eventi
                        </small>
                      </div>

                      <button
                        type="button"
                        className="muse-slide-scarica"
                        onClick={() => scaricaSlide(slide)}
                      >
                        ⬇️ Scarica immagine
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {sezione === "spotted" && (
          <>
            <div className="muse-intro">
              <p>
                Solo gli spotted approvati per Instagram in «📷 Da
                pubblicare su Instagram». Puoi scaricare ogni spotted
                in formato verticale, quadrato o foto.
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

            {erroreDownload && (
              <p className="muse-errore" role="alert">
                {erroreDownload}
              </p>
            )}

            {!caricamentoSpotted &&
              !erroreSpotted &&
              spottedFiltrati.length === 0 && (
                <p className="muse-stato">
                  {testoRicerca
                    ? "Nessuno spotted trovato con questa ricerca."
                    : "Nessuno spotted approvato per Instagram per ora."}
                </p>
              )}

            {!caricamentoSpotted &&
              !erroreSpotted &&
              spottedFiltrati.length > 0 && (
                <>
                  <p className="muse-conteggio">
                    {spottedFiltrati.length}{" "}
                    {spottedFiltrati.length === 1
                      ? "spotted approvato per Instagram"
                      : "spotted approvati per Instagram"}
                  </p>

                  <div className="muse-spotted-lista">
                    {spottedFiltrati.map((post) => (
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

                        <div
                          className="muse-spotted-scarica"
                          role="group"
                          aria-label="Scarica lo spotted"
                        >
                          {[
                            {
                              formato: "verticale",
                              etichetta:
                                "Scarica formato verticale"
                            },
                            {
                              formato: "instagram",
                              etichetta:
                                "Scarica formato quadrato"
                            },
                            {
                              formato: "foto",
                              etichetta: "Scarica formato foto"
                            }
                          ].map((voce) => {
                            const inCorso =
                              downloadInCorso ===
                              `${post.id}-${voce.formato}`;

                            return (
                              <button
                                key={voce.formato}
                                type="button"
                                className="muse-spotted-scarica-btn"
                                disabled={Boolean(
                                  downloadInCorso
                                )}
                                onClick={() =>
                                  scaricaSpotted(
                                    post,
                                    voce.formato
                                  )
                                }
                              >
                                {inCorso
                                  ? "Preparazione…"
                                  : `⬇️ ${voce.etichetta}`}
                              </button>
                            );
                          })}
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
