import { useEffect, useMemo, useState } from "react";

import {
  EVENTI_PER_IMMAGINE,
  costruisciGiorniEventi,
  creaSlideEventi,
  scaricaCanvasEventi
} from "../utils/immagineEventi";
import { formattaDataIso, oggiIso } from "../utils/eventi";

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

const etichettaGiorno = (iso) => {
  const oggi = oggiIso();
  const domani = new Date();
  domani.setDate(domani.getDate() + 1);
  const domaniIso = `${domani.getFullYear()}-${String(
    domani.getMonth() + 1
  ).padStart(2, "0")}-${String(domani.getDate()).padStart(2, "0")}`;

  const base = formattaDataIso(iso, true) || iso;

  if (iso === oggi) return `Oggi · ${base}`;
  if (iso === domaniIso) return `Domani · ${base}`;
  return base;
};

function ImmaginiEventi({
  eventi: eventiProp = undefined,
  onClose = null
}) {
  const [eventi, setEventi] = useState(
    Array.isArray(eventiProp) ? eventiProp : []
  );
  const [caricamento, setCaricamento] = useState(
    !Array.isArray(eventiProp)
  );
  const [errore, setErrore] = useState("");
  const [giorniSelezionati, setGiorniSelezionati] = useState([]);
  const [slides, setSlides] = useState([]);
  const [indiceSlide, setIndiceSlide] = useState(0);
  const [generando, setGenerando] = useState(false);
  const [scaricandoTutte, setScaricandoTutte] = useState(false);
  const [esito, setEsito] = useState("");

  useEffect(() => {
    if (Array.isArray(eventiProp)) {
      setEventi(eventiProp);
      setCaricamento(false);
      return undefined;
    }

    let annullato = false;
    setCaricamento(true);
    setErrore("");

    caricaEventi()
      .then((lista) => {
        if (annullato) return;
        setEventi(lista);
      })
      .catch((erroreCaricamento) => {
        if (annullato) return;
        console.error(
          "Errore nel caricamento degli eventi per le immagini:",
          erroreCaricamento
        );
        setErrore(
          "Non è stato possibile caricare gli eventi. Riprova."
        );
      })
      .finally(() => {
        if (!annullato) setCaricamento(false);
      });

    return () => {
      annullato = true;
    };
  }, [eventiProp]);

  const giorni = useMemo(
    () => costruisciGiorniEventi(eventi),
    [eventi]
  );

  const selezionatiOrdinati = useMemo(
    () =>
      [...giorniSelezionati].sort((primo, secondo) =>
        primo.localeCompare(secondo)
      ),
    [giorniSelezionati]
  );

  /* Se un giorno selezionato non esiste più, lo togliamo. */
  useEffect(() => {
    if (giorni.length === 0) return;

    setGiorniSelezionati((correnti) => {
      const validi = new Set(giorni.map((giorno) => giorno.iso));
      const filtrati = correnti.filter((iso) => validi.has(iso));
      return filtrati.length === correnti.length
        ? correnti
        : filtrati;
    });
  }, [giorni]);

  const alternaGiorno = (iso) => {
    setEsito("");
    setGiorniSelezionati((correnti) =>
      correnti.includes(iso)
        ? correnti.filter((voce) => voce !== iso)
        : [...correnti, iso]
    );
  };

  const selezionaProssimiGiorni = (quanti) => {
    setEsito("");
    const oggi = oggiIso();
    const limite = new Date();
    limite.setDate(limite.getDate() + quanti - 1);
    const limiteIso = `${limite.getFullYear()}-${String(
      limite.getMonth() + 1
    ).padStart(2, "0")}-${String(limite.getDate()).padStart(2, "0")}`;

    setGiorniSelezionati(
      giorni
        .filter(
          (giorno) => giorno.iso >= oggi && giorno.iso <= limiteIso
        )
        .map((giorno) => giorno.iso)
    );
  };

  const svuotaSelezione = () => {
    setEsito("");
    setGiorniSelezionati([]);
    setSlides([]);
    setIndiceSlide(0);
  };

  const totaleEventiSelezionati = useMemo(
    () =>
      selezionatiOrdinati.reduce((totale, iso) => {
        const giorno = giorni.find((voce) => voce.iso === iso);
        return totale + (giorno?.eventi.length || 0);
      }, 0),
    [giorni, selezionatiOrdinati]
  );

  const generaCarosello = async () => {
    if (selezionatiOrdinati.length === 0 || generando) return;

    setGenerando(true);
    setErrore("");
    setEsito("");

    try {
      const nuoveSlides = [];

      for (const iso of selezionatiOrdinati) {
        const giorno = giorni.find((voce) => voce.iso === iso);

        if (!giorno || giorno.eventi.length === 0) continue;

        const blocchi = [];
        for (
          let inizio = 0;
          inizio < giorno.eventi.length;
          inizio += EVENTI_PER_IMMAGINE
        ) {
          blocchi.push(
            giorno.eventi.slice(
              inizio,
              inizio + EVENTI_PER_IMMAGINE
            )
          );
        }

        for (let indice = 0; indice < blocchi.length; indice += 1) {
          const canvas = await creaSlideEventi({
            iso,
            eventi: blocchi[indice],
            parte: indice + 1,
            parti: blocchi.length
          });

          nuoveSlides.push({
            chiave: `${iso}-${indice}`,
            iso,
            parte: indice + 1,
            parti: blocchi.length,
            eventi: blocchi[indice],
            canvas,
            url: canvas.toDataURL("image/jpeg", 0.92)
          });
        }
      }

      setSlides(nuoveSlides);
      setIndiceSlide(0);
      setEsito(
        nuoveSlides.length === 0
          ? "Nessun evento nei giorni scelti."
          : `Carosello pronto: ${nuoveSlides.length} ${
              nuoveSlides.length === 1 ? "immagine" : "immagini"
            }.`
      );
    } catch (erroreGenerazione) {
      console.error(
        "Errore nella creazione del carosello eventi:",
        erroreGenerazione
      );
      setErrore(
        "Non è stato possibile creare le immagini. Riprova."
      );
    } finally {
      setGenerando(false);
    }
  };

  const nomeFileSlide = (slide, indice) =>
    `spotted-bologna-eventi-${slide.iso}-${
      slide.parti > 1 ? `${slide.parte}-` : ""
    }${indice + 1}.png`;

  const scaricaSlide = (slide, indice) => {
    scaricaCanvasEventi(
      slide.canvas,
      nomeFileSlide(slide, indice)
    );
  };

  const scaricaTutte = async () => {
    if (slides.length === 0 || scaricandoTutte) return;

    setScaricandoTutte(true);

    try {
      for (let indice = 0; indice < slides.length; indice += 1) {
        scaricaSlide(slides[indice], indice);
        await new Promise((risolvi) =>
          window.setTimeout(risolvi, 350)
        );
      }
    } finally {
      setScaricandoTutte(false);
    }
  };

  const slideCorrente = slides[indiceSlide] || null;

  return (
    <div className="immagini-eventi">
      <div className="immagini-eventi-testa">
        <div>
          {onClose ? (
            <>
              <h3>🖼️ Immagini eventi</h3>
              <p>
                Scegli uno o più giorni. Ogni immagine riporta il
                locale in grassetto, il titolo dell&apos;evento,
                l&apos;orario e il prezzo quando ci sono.
              </p>
            </>
          ) : (
            <>
              <h2>🖼️ Immagini e caroselli eventi</h2>
              <p>
                Crea immagini verticali pronte per Instagram con gli
                eventi dei giorni che scegli. Ogni immagine contiene
                fino a {EVENTI_PER_IMMAGINE} eventi in righe.
              </p>
            </>
          )}
        </div>

        {onClose && (
          <button
            type="button"
            className="immagini-eventi-chiudi"
            aria-label="Chiudi immagini eventi"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </div>

      {caricamento && (
        <p className="immagini-eventi-stato">
          Caricamento degli eventi…
        </p>
      )}

      {errore && (
        <p className="immagini-eventi-errore" role="alert">
          {errore}
        </p>
      )}

      {!caricamento && giorni.length === 0 && !errore && (
        <p className="immagini-eventi-stato">
          Non ci sono eventi in programma da inserire nelle immagini.
        </p>
      )}

      {!caricamento && giorni.length > 0 && (
        <>
          <div className="immagini-eventi-selezione-testa">
            <strong>
              1. Scegli i giorni del carosello
            </strong>
            <span>
              {selezionatiOrdinati.length} giorni ·{" "}
              {totaleEventiSelezionati} eventi
            </span>
          </div>

          <div className="immagini-eventi-azioni">
            <button
              type="button"
              className="immagini-eventi-btn"
              onClick={() => selezionaProssimiGiorni(1)}
            >
              Oggi
            </button>
            <button
              type="button"
              className="immagini-eventi-btn"
              onClick={() => selezionaProssimiGiorni(7)}
            >
              Prossimi 7 giorni
            </button>
            <button
              type="button"
              className="immagini-eventi-btn"
              onClick={() => selezionaProssimiGiorni(30)}
            >
              Prossimi 30 giorni
            </button>
            <button
              type="button"
              className="immagini-eventi-btn is-secondario"
              onClick={svuotaSelezione}
              disabled={
                giorniSelezionati.length === 0 && slides.length === 0
              }
            >
              Svuota
            </button>
          </div>

          <div
            className="immagini-eventi-giorni"
            role="group"
            aria-label="Giorni da inserire nel carosello"
          >
            {giorni.map((giorno) => {
              const attivo = giorniSelezionati.includes(giorno.iso);

              return (
                <button
                  key={giorno.iso}
                  type="button"
                  className={`immagini-eventi-giorno${
                    attivo ? " is-attivo" : ""
                  }`}
                  aria-pressed={attivo}
                  onClick={() => alternaGiorno(giorno.iso)}
                >
                  <span className="immagini-eventi-check">
                    {attivo ? "✓" : "+"}
                  </span>
                  <span>{etichettaGiorno(giorno.iso)}</span>
                  <strong>{giorno.eventi.length}</strong>
                </button>
              );
            })}
          </div>

          <div className="immagini-eventi-selezione-testa">
            <strong>2. Genera e scarica</strong>
            <span>
              {slides.length > 0
                ? `${slides.length} ${
                    slides.length === 1
                      ? "immagine pronta"
                      : "immagini pronte"
                  }`
                : "Nessuna immagine generata"}
            </span>
          </div>

          <div className="immagini-eventi-azioni">
            <button
              type="button"
              className="immagini-eventi-btn is-principale"
              onClick={generaCarosello}
              disabled={
                generando || selezionatiOrdinati.length === 0
              }
            >
              {generando
                ? "Creazione in corso…"
                : `🖼️ Genera carosello (${
                    selezionatiOrdinati.length
                  } ${
                    selezionatiOrdinati.length === 1
                      ? "giorno"
                      : "giorni"
                  })`}
            </button>

            {slides.length > 0 && (
              <button
                type="button"
                className="immagini-eventi-btn"
                onClick={scaricaTutte}
                disabled={scaricandoTutte}
              >
                {scaricandoTutte
                  ? "Download in corso…"
                  : `⬇️ Scarica tutte (${slides.length})`}
              </button>
            )}
          </div>

          {esito && (
            <p className="immagini-eventi-esito" role="status">
              {esito}
            </p>
          )}

          {slideCorrente && (
            <div className="immagini-eventi-anteprima">
              <div className="immagini-eventi-anteprima-testa">
                <span>
                  Immagine {indiceSlide + 1} di {slides.length} ·{" "}
                  {etichettaGiorno(slideCorrente.iso)}
                  {slideCorrente.parti > 1
                    ? ` · parte ${slideCorrente.parte}/${slideCorrente.parti}`
                    : ""}
                </span>

                <button
                  type="button"
                  className="immagini-eventi-btn is-principale"
                  onClick={() =>
                    scaricaSlide(slideCorrente, indiceSlide)
                  }
                >
                  ⬇️ Scarica questa immagine
                </button>
              </div>

              <div className="immagini-eventi-carosello">
                <button
                  type="button"
                  className="immagini-eventi-freccia"
                  aria-label="Immagine precedente"
                  onClick={() =>
                    setIndiceSlide((corrente) =>
                      corrente <= 0 ? slides.length - 1 : corrente - 1
                    )
                  }
                >
                  ‹
                </button>

                <img
                  src={slideCorrente.url}
                  alt={`Anteprima immagine eventi del ${etichettaGiorno(
                    slideCorrente.iso
                  )}`}
                  className="immagini-eventi-immagine"
                />

                <button
                  type="button"
                  className="immagini-eventi-freccia"
                  aria-label="Immagine successiva"
                  onClick={() =>
                    setIndiceSlide((corrente) =>
                      corrente >= slides.length - 1 ? 0 : corrente + 1
                    )
                  }
                >
                  ›
                </button>
              </div>

              <div
                className="immagini-eventi-punti"
                role="group"
                aria-label="Immagini del carosello"
              >
                {slides.map((slide, indice) => (
                  <button
                    key={slide.chiave}
                    type="button"
                    className={`immagini-eventi-punto${
                      indice === indiceSlide ? " is-attivo" : ""
                    }`}
                    aria-label={`Vai all'immagine ${indice + 1}`}
                    aria-pressed={indice === indiceSlide}
                    onClick={() => setIndiceSlide(indice)}
                  >
                    {indice + 1}
                  </button>
                ))}
              </div>

              <div className="immagini-eventi-elenco">
                {slides.map((slide, indice) => (
                  <button
                    key={slide.chiave}
                    type="button"
                    className="immagini-eventi-download-riga"
                    onClick={() => scaricaSlide(slide, indice)}
                  >
                    ⬇️ {nomeFileSlide(slide, indice)}
                    <small>
                      {slide.eventi.length} eventi ·{" "}
                      {etichettaGiorno(slide.iso)}
                    </small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ImmaginiEventi;
