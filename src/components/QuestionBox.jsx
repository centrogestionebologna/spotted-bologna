import { useEffect, useRef, useState } from "react";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where
} from "../datiSql";

import { db } from "../firebase";
import { caricaVideo, eVideo } from "../utils/video";

const ORDINA_PER_DATA = (prima, seconda) =>
  new Date(seconda.createdAt || 0) -
  new Date(prima.createdAt || 0);

const dataBreve = (valore) => {
  if (!valore) return "";

  const data = new Date(valore);

  return Number.isNaN(data.getTime())
    ? ""
    : data.toLocaleDateString("it-IT");
};

/* Distanza circolare tra una domanda e quella al centro della ruota. */
const offsetRuota = (indice, centro, totale) => {
  if (!totale) return 0;

  let scarto = (indice - centro) % totale;

  if (scarto > totale / 2) scarto -= totale;
  if (scarto < -totale / 2) scarto += totale;

  return scarto;
};

/* Posizione 3D delle tre domande visibili nella ruota. */
const stileCardRuota = (offset) => {
  if (offset === 0) {
    return {
      transform:
        "translateY(0) translateZ(0) rotateX(0deg) scale(1)",
      opacity: 1,
      zIndex: 3
    };
  }

  if (offset === -1) {
    return {
      transform:
        "translateY(-68px) translateZ(-70px) rotateX(22deg) scale(0.92)",
      opacity: 0.55,
      zIndex: 2
    };
  }

  if (offset === 1) {
    return {
      transform:
        "translateY(68px) translateZ(-70px) rotateX(-22deg) scale(0.92)",
      opacity: 0.55,
      zIndex: 2
    };
  }

  return {
    transform: `translateY(${
      offset < 0 ? -160 : 160
    }px) translateZ(-160px) rotateX(${
      offset < 0 ? 40 : -40
    }deg) scale(0.85)`,
    opacity: 0,
    zIndex: 1,
    pointerEvents: "none"
  };
};

/*
 * Formato della risposta scelto da chi crea la domanda: testo,
 * testo con immagine oppure solo immagine.
 */
const TIPI_RISPOSTA = [
  {
    valore: "testo",
    etichetta: "Solo testo"
  },
  {
    valore: "testo-immagine",
    etichetta: "Testo e/o foto/video"
  },
  {
    valore: "immagine",
    etichetta: "Solo foto/video"
  }
];

const tipoRispostaDi = (domanda) =>
  TIPI_RISPOSTA.some(
    (tipo) => tipo.valore === domanda?.answerType
  )
    ? domanda.answerType
    : "testo";

const etichettaTipoRisposta = (tipo) =>
  TIPI_RISPOSTA.find(
    (voce) => voce.valore === tipo
  )?.etichetta || "Solo testo";

function QuestionBox({
  user,
  isAdmin,
  nickname,
  pubblicaRisposta,
  comprimiImmagine,
  inPopup = false
}) {
  const [domandeAttive, setDomandeAttive] =
    useState([]);
  const [proposte, setProposte] = useState([]);
  const [
    domandaSelezionata,
    setDomandaSelezionata
  ] = useState("");
  const [risposta, setRisposta] = useState("");
  const [fotoRisposta, setFotoRisposta] = useState("");
  const [videoRisposta, setVideoRisposta] = useState("");
  const [caricamentoFoto, setCaricamentoFoto] =
    useState(false);
  const [nuovaDomanda, setNuovaDomanda] =
    useState("");
  const [
    tipoNuovaDomanda,
    setTipoNuovaDomanda
  ] = useState("testo");
  const [proposta, setProposta] = useState("");
  const [tipoProposta, setTipoProposta] =
    useState("testo");
  const [
    mostraProposta,
    setMostraProposta
  ] = useState(false);
  const [
    invioRisposta,
    setInvioRisposta
  ] = useState(false);
  const [invioDomanda, setInvioDomanda] =
    useState(false);
  const [
    invioProposta,
    setInvioProposta
  ] = useState(false);
  const [
    propostaInCorso,
    setPropostaInCorso
  ] = useState("");
  const [messaggio, setMessaggio] = useState("");
  const [errore, setErrore] = useState("");

  /*
   * Pop up della domanda: si apre con un clic sulla ruota e offre due
   * scelte, rispondere oppure leggere le risposte già pubblicate.
   */
  const [
    domandaPopup,
    setDomandaPopup
  ] = useState(null);
  /* Vista del pop up: scelte, modulo di risposta, altre risposte. */
  const [vistaPopup, setVistaPopup] =
    useState("scelte");
  const [
    rispostePopup,
    setRispostePopup
  ] = useState([]);
  const [
    caricamentoRisposte,
    setCaricamentoRisposte
  ] = useState(false);
  const [
    erroreRisposte,
    setErroreRisposte
  ] = useState("");

  /* La card parte compressa: il titolo apre il resto, il tocco sul
     titolo la richiude. Nel popup e' gia' aperta. */
  const [compressa, setCompressa] = useState(!inPopup);
  const [indiceRuota, setIndiceRuota] = useState(0);
  const [pausaRuota, setPausaRuota] = useState(false);
  const [
    trascinamentoAttivo,
    setTrascinamentoAttivo
  ] = useState(false);
  const trascinamento = useRef(null);
  const trascinato = useRef(false);

  useEffect(() => {
    const domandeQuery = query(
      collection(db, "questions"),
      where("status", "==", "active")
    );

    const unsubscribe = onSnapshot(
      domandeQuery,
      (snapshot) => {
        const lista = snapshot.docs
          .map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
          .filter((domanda) => domanda.text)
          .sort(ORDINA_PER_DATA);

        setDomandeAttive(lista);
        setDomandaSelezionata((corrente) =>
          lista.some(
            (domanda) => domanda.id === corrente
          )
            ? corrente
            : ""
        );
      },
      (erroreQuery) => {
        console.error(
          "Errore caricamento domande:",
          erroreQuery
        );

        setErrore(
          "Non riesco a caricare le domande. Riprova più tardi."
        );
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      setProposte([]);
      return undefined;
    }

    const proposteQuery = query(
      collection(db, "questions"),
      where("status", "==", "pending")
    );

    const unsubscribe = onSnapshot(
      proposteQuery,
      (snapshot) => {
        setProposte(
          snapshot.docs
            .map((documento) => ({
              id: documento.id,
              ...documento.data()
            }))
            .filter((domanda) => domanda.text)
            .sort(ORDINA_PER_DATA)
        );
      },
      (erroreQuery) => {
        console.error(
          "Errore caricamento proposte:",
          erroreQuery
        );

        setErrore(
          "Non riesco a caricare le proposte in attesa."
        );
      }
    );

    return unsubscribe;
  }, [isAdmin]);

  useEffect(() => {
    setIndiceRuota((corrente) =>
      domandeAttive.length
        ? corrente % domandeAttive.length
        : 0
    );
  }, [domandeAttive]);

  useEffect(() => {
    if (
      domandeAttive.length < 2 ||
      domandaSelezionata ||
      pausaRuota ||
      trascinamentoAttivo
    ) {
      return undefined;
    }

    const movimentoRidotto =
      typeof window.matchMedia === "function" &&
      window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;

    if (movimentoRidotto) {
      return undefined;
    }

    const intervallo = window.setInterval(() => {
      setIndiceRuota(
        (corrente) =>
          (corrente + 1) % domandeAttive.length
      );
    }, 4200);

    return () => window.clearInterval(intervallo);
  }, [
    domandeAttive.length,
    domandaSelezionata,
    pausaRuota,
    trascinamentoAttivo
  ]);

  const domandaAttiva =
    domandeAttive.find(
      (domanda) => domanda.id === domandaSelezionata
    ) || null;

  const tipoRisposta = tipoRispostaDi(domandaAttiva);
  const rispostaConTesto =
    tipoRisposta !== "immagine";
  const rispostaConFoto =
    tipoRisposta !== "testo";
  const rispostaFlessibile =
    tipoRisposta === "testo-immagine";

  const giraRuota = (passo) => {
    if (domandeAttive.length < 2) return;

    setDomandaSelezionata("");
    setIndiceRuota((corrente) => {
      const totale = domandeAttive.length;

      return (corrente + passo + totale) % totale;
    });
  };

  const apriDomanda = (domanda, indice) => {
    setIndiceRuota(indice);
    setErrore("");
    setMessaggio("");
    setDomandaPopup(domanda);
    setVistaPopup("scelte");
    setRispostePopup([]);
    setErroreRisposte("");
  };

  const chiudiDomanda = () => {
    setDomandaPopup(null);
    setVistaPopup("scelte");
  };

  const cliccaDomanda = (domanda, indice) => {
    if (trascinato.current) {
      trascinato.current = false;
      return;
    }

    apriDomanda(domanda, indice);
  };

  /* Dal pop up si passa al modulo di risposta, dentro lo stesso pop up. */
  const rispondiDalPopup = () => {
    const domanda = domandaPopup;

    if (!domanda) return;

    setRisposta("");
    setFotoRisposta("");
    setVideoRisposta("");
    setErrore("");
    setDomandaSelezionata(domanda.id);
    setVistaPopup("risposta");
  };

  /*
   * Le risposte sono gli spotted anonimi con questionId uguale alla
   * domanda. La lettura e' pubblica: qui si leggono una volta sola,
   * quando si apre il pop up.
   */
  const caricaRisposte = async (domanda) => {
    if (!domanda) return;

    setCaricamentoRisposte(true);
    setErroreRisposte("");

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "posts"),
          where("questionId", "==", domanda.id)
        )
      );

      const lista = snapshot.docs
        .map((documento) => ({
          id: documento.id,
          ...documento.data()
        }))
        .filter(
          (post) =>
            post.type === "questionAnswer" ||
            Boolean(post.questionText)
        )
        .sort(
          (prima, seconda) =>
            new Date(seconda.createdAt || 0) -
            new Date(prima.createdAt || 0)
        );

      setRispostePopup(lista.slice(0, 20));
    } catch (erroreCaricamento) {
      console.error(
        "Errore caricamento risposte:",
        erroreCaricamento
      );

      setErroreRisposte(
        "Non riesco a caricare le risposte. Riprova."
      );
    } finally {
      setCaricamentoRisposte(false);
    }
  };

  const vediAltreRisposte = () => {
    setVistaPopup("risposte");
    caricaRisposte(domandaPopup);
  };

  const iniziaTrascinamento = (evento) => {
    if (domandeAttive.length < 2) return;

    trascinamento.current = {
      x: evento.clientX,
      y: evento.clientY
    };
    trascinato.current = false;
    setTrascinamentoAttivo(true);

    if (evento.currentTarget.setPointerCapture) {
      evento.currentTarget.setPointerCapture(
        evento.pointerId
      );
    }
  };

  const muoviTrascinamento = (evento) => {
    if (!trascinamento.current) return;

    const dx =
      evento.clientX - trascinamento.current.x;
    const dy =
      evento.clientY - trascinamento.current.y;

    if (Math.abs(dx) + Math.abs(dy) > 12) {
      trascinato.current = true;
    }
  };

  const terminaTrascinamento = (evento) => {
    const inizio = trascinamento.current;

    trascinamento.current = null;
    setTrascinamentoAttivo(false);

    if (!inizio) return;

    const dx = evento.clientX - inizio.x;
    const dy = evento.clientY - inizio.y;
    const soglia = 34;

    if (
      Math.abs(dy) > soglia &&
      Math.abs(dy) >= Math.abs(dx)
    ) {
      giraRuota(dy < 0 ? 1 : -1);
      return;
    }

    if (Math.abs(dx) > soglia) {
      giraRuota(dx < 0 ? 1 : -1);
    }
  };

  const annullaTrascinamento = () => {
    trascinamento.current = null;
    trascinato.current = false;
    setTrascinamentoAttivo(false);
  };

  /* Il pop up si chiude con Esc. */
  useEffect(() => {
    if (!domandaPopup) return undefined;

    const gestisciTasto = (evento) => {
      if (evento.key === "Escape") {
        setDomandaPopup(null);
        setVistaPopup("scelte");
      }
    };

    window.addEventListener("keydown", gestisciTasto);

    return () =>
      window.removeEventListener("keydown", gestisciTasto);
  }, [domandaPopup]);

  /*
   * La foto della risposta resta in memoria come data URL compresso:
   * viaggia insieme allo spotted. Il video va su Supabase Storage
   * tramite il Worker e viaggia come URL pubblico, con le stesse
   * regole della foto.
   */
  const selezionaMediaRisposta = async (evento) => {
    const file = evento.target.files?.[0];

    evento.target.value = "";

    if (!file) return;

    setErrore("");

    if (eVideo(file)) {
      setCaricamentoFoto(true);

      try {
        const url = await caricaVideo(file);
        setVideoRisposta(url);
        setFotoRisposta("");
      } catch (erroreVideo) {
        console.error(
          "Errore caricamento video risposta:",
          erroreVideo
        );

        setErrore(
          erroreVideo?.message ||
            "Non riesco a caricare il video: riprova."
        );
      } finally {
        setCaricamentoFoto(false);
      }

      return;
    }

    if (!String(file.type || "").startsWith("image/")) {
      setErrore("Scegli una foto o un video.");
      return;
    }

    if (typeof comprimiImmagine !== "function") {
      setErrore(
        "Caricamento immagini non disponibile. Riprova più tardi."
      );
      return;
    }

    setCaricamentoFoto(true);

    try {
      const base64 = await comprimiImmagine(
        file,
        900,
        0.7
      );

      if (base64.length > 600000) {
        setErrore(
          "Immagine troppo pesante: scegline una più leggera."
        );
        return;
      }

      setFotoRisposta(base64);
      setVideoRisposta("");
    } catch (erroreFoto) {
      console.error(
        "Errore caricamento immagine risposta:",
        erroreFoto
      );

      setErrore(
        "Non riesco a leggere l'immagine: riprova."
      );
    } finally {
      setCaricamentoFoto(false);
    }
  };

  const inviaRisposta = async (event) => {
    event.preventDefault();

    const testo = rispostaConTesto
      ? risposta.trim()
      : "";
    const immagine = rispostaConFoto
      ? fotoRisposta
      : "";
    const video = rispostaConFoto
      ? videoRisposta
      : "";
    const haMedia = Boolean(immagine || video);

    if (!domandaSelezionata) {
      setErrore(
        "Scegli la domanda a cui rispondere."
      );
      return;
    }

    if (rispostaFlessibile && !testo && !haMedia) {
      setErrore(
        "Scrivi una risposta o aggiungi una foto o un video."
      );
      return;
    }

    if (tipoRisposta === "testo" && !testo) {
      setErrore(
        "Scrivi una risposta prima di inviarla."
      );
      return;
    }

    if (tipoRisposta === "immagine" && !haMedia) {
      setErrore(
        "Aggiungi una foto o un video alla risposta."
      );
      return;
    }

    setInvioRisposta(true);
    setErrore("");
    setMessaggio("");

    const domanda = domandeAttive.find(
      (elemento) =>
        elemento.id === domandaSelezionata
    );

    if (!domanda) {
      setErrore(
        "La domanda selezionata non è più disponibile."
      );
      setInvioRisposta(false);
      return;
    }

    try {
      if (typeof pubblicaRisposta !== "function") {
        throw new Error(
          "Pubblicazione risposta non disponibile."
        );
      }

      /*
       * La risposta viene pubblicata nella collezione posts come
       * uno spotted normale: domanda + risposta, senza autore.
       */
      await pubblicaRisposta(domanda, {
        testo,
        immagine,
        video
      });

      setRisposta("");
      setFotoRisposta("");
      setVideoRisposta("");
      setDomandaSelezionata("");
      setMessaggio(
        "Risposta pubblicata come spotted anonimo. La trovi nel feed."
      );

      chiudiDomanda();
    } catch (erroreInvio) {
      console.error(
        "Errore invio risposta:",
        erroreInvio
      );

      setErrore(
        "Non è stato possibile inviare la risposta. Riprova."
      );
    } finally {
      setInvioRisposta(false);
    }
  };

  const aggiungiDomanda = async () => {
    const testo = nuovaDomanda.trim();

    if (!testo) {
      setErrore("Scrivi il testo della domanda.");
      return;
    }

    setInvioDomanda(true);
    setErrore("");
    setMessaggio("");

    try {
      await addDoc(
        collection(db, "questions"),
        {
          text: testo.slice(0, 200),
          answerType: tipoNuovaDomanda,
          status: "active",
          createdAt: new Date().toISOString(),
          authorId: user?.uid || "admin",
          authorName:
            nickname || "Admin"
        }
      );

      setNuovaDomanda("");
      setTipoNuovaDomanda("testo");
      setMessaggio(
        "Domanda pubblicata: ora è selezionabile da tutti."
      );
    } catch (erroreInvio) {
      console.error(
        "Errore creazione domanda:",
        erroreInvio
      );

      setErrore(
        "Non è stato possibile pubblicare la domanda."
      );
    } finally {
      setInvioDomanda(false);
    }
  };

  const inviaProposta = async () => {
    const testo = proposta.trim();

    if (!testo || !user) return;

    setInvioProposta(true);
    setErrore("");
    setMessaggio("");

    try {
      await addDoc(
        collection(db, "questions"),
        {
          text: testo.slice(0, 200),
          answerType: tipoProposta,
          status: "pending",
          createdAt: new Date().toISOString(),
          authorId: user.uid,
          authorName:
            nickname || "Utente"
        }
      );

      setProposta("");
      setTipoProposta("testo");
      setMostraProposta(false);
      setMessaggio(
        "Proposta inviata: sarà visibile solo dopo l'approvazione di un admin."
      );
    } catch (erroreInvio) {
      console.error(
        "Errore invio proposta:",
        erroreInvio
      );

      setErrore(
        "Non è stato possibile inviare la proposta."
      );
    } finally {
      setInvioProposta(false);
    }
  };

  const cambiaStatoProposta = async (
    id,
    stato
  ) => {
    setPropostaInCorso(`${id}-${stato}`);
    setErrore("");
    setMessaggio("");

    try {
      await updateDoc(doc(db, "questions", id), {
        status: stato,
        reviewedAt: new Date().toISOString(),
        reviewedBy: user?.uid || null
      });

      setMessaggio(
        stato === "active"
          ? "Domanda approvata: ora è selezionabile."
          : "Proposta rifiutata."
      );
    } catch (erroreInvio) {
      console.error(
        "Errore revisione proposta:",
        erroreInvio
      );

      setErrore(
        "Non è stato possibile aggiornare la proposta."
      );
    } finally {
      setPropostaInCorso("");
    }
  };

  const eliminaDomanda = async (domanda) => {
    if (!domanda?.id) return;

    const testoBreve = String(domanda.text || "")
      .trim()
      .slice(0, 80);

    if (
      !window.confirm(
        `Eliminare la domanda "${testoBreve}"?`
      )
    ) {
      return;
    }

    setPropostaInCorso(`${domanda.id}-elimina`);
    setErrore("");
    setMessaggio("");

    try {
      await deleteDoc(doc(db, "questions", domanda.id));

      if (domandaPopup?.id === domanda.id) {
        chiudiDomanda();
      }

      if (domandaSelezionata === domanda.id) {
        setDomandaSelezionata("");
      }

      setMessaggio("Domanda eliminata.");
    } catch (erroreEliminazione) {
      console.error(
        "Errore eliminazione domanda:",
        erroreEliminazione
      );

      setErrore(
        "Non è stato possibile eliminare la domanda."
      );
    } finally {
      setPropostaInCorso("");
    }
  };

  /*
   * Il modulo di risposta vive nel pop up, non nella card: si apre
   * con «Rispondi» e resta sullo stesso sfondo scuro.
   */
  const moduloRisposta = (
    <form
      className="question-answer-area"
      onSubmit={inviaRisposta}
    >
      <span className="question-answer-for">
        Rispondi a
      </span>

      <p className="question-answer-for-text">
        “{(domandaAttiva || domandaPopup)?.text}”
      </p>

      <span className="question-answer-type">
        Risposta richiesta:{" "}
        {etichettaTipoRisposta(tipoRisposta)}
      </span>

      {rispostaConTesto && (
        <>
          <label htmlFor="risposta-domanda">
            La tua risposta
            {rispostaFlessibile ? " (facoltativa)" : ""}
          </label>

          <textarea
            id="risposta-domanda"
            rows="4"
            maxLength={500}
            value={risposta}
            onChange={(evento) =>
              setRisposta(evento.target.value)
            }
            placeholder="Scrivi qui la tua risposta anonima..."
          />
        </>
      )}

      {rispostaConFoto && (
        <div className="question-image-field">
          <span className="question-image-label">
            Foto o video della risposta
            {rispostaFlessibile ? " (facoltativa)" : ""}
          </span>

          {fotoRisposta || videoRisposta ? (
            <div className="question-image-preview">
              {videoRisposta ? (
                <video
                  src={videoRisposta}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label="Anteprima video della risposta"
                />
              ) : (
                <img
                  src={fotoRisposta}
                  alt="Anteprima della risposta"
                />
              )}

              <button
                type="button"
                className="question-image-remove"
                onClick={() => {
                  setFotoRisposta("");
                  setVideoRisposta("");
                }}
              >
                Cambia foto o video
              </button>
            </div>
          ) : (
            <label className="question-image-picker">
              {caricamentoFoto
                ? "Carico il file..."
                : "📷 Scegli una foto o un video"}

              <input
                type="file"
                accept="image/*,video/*"
                onChange={selezionaMediaRisposta}
                disabled={caricamentoFoto}
              />
            </label>
          )}
        </div>
      )}

      <p className="question-publish-note">
        🕶️ La risposta sarà pubblicata come spotted
        anonimo, con domanda e{" "}
        {tipoRisposta === "immagine"
          ? "foto o video"
          : tipoRisposta === "testo-immagine"
          ? "testo, foto, video o entrambi"
          : "testo"}
        .
      </p>

      <div className="question-form-footer">
        <span>{risposta.length}/500</span>

        <button
          type="submit"
          className="question-submit"
          disabled={
            invioRisposta ||
            caricamentoFoto ||
            (tipoRisposta === "testo" &&
              !risposta.trim()) ||
            (tipoRisposta === "immagine" &&
              !fotoRisposta &&
              !videoRisposta) ||
            (rispostaFlessibile &&
              !risposta.trim() &&
              !fotoRisposta &&
              !videoRisposta)
          }
        >
          {invioRisposta
            ? "Pubblicazione..."
            : "Pubblica risposta anonima"}
        </button>
      </div>
    </form>
  );

  return (
    <section
      className={`section-card question-box${
        compressa ? " is-compressa" : ""
      }${inPopup ? " is-in-popup" : ""}`}
      onClick={() => {
        if (!inPopup) setCompressa(false);
      }}
    >
      {!inPopup && (
        <div
          className="question-head"
          role="button"
          tabIndex={0}
          aria-expanded={!compressa}
          aria-label={
            compressa
              ? "Apri la domanda della community"
              : "Comprimi la domanda della community"
          }
          onClick={(evento) => {
            evento.stopPropagation();
            setCompressa((corrente) => !corrente);
          }}
          onKeyDown={(evento) => {
            if (
              evento.key === "Enter" ||
              evento.key === " "
            ) {
              evento.preventDefault();
              setCompressa(
                (corrente) => !corrente
              );
            }
          }}
        >
          <div>
            <span className="question-eyebrow">
              Domanda della community
            </span>
            <h2>💬 Rispondi a questa domanda...</h2>
          </div>

          <div className="card-testa-extra">
            <span className="question-anon-badge">
              🕶️ Anonimo
            </span>

            <span className="card-testa-apri">
              {compressa
                ? "Tocca per aprire ▾"
                : "Tocca il titolo per chiudere ▴"}
            </span>
          </div>
        </div>
      )}

      <p className="question-intro">
        Scegli una domanda e racconta la tua esperienza.
        La risposta diventerà uno spotted anonimo nel feed,
        con domanda e risposta.
      </p>

      {domandeAttive.length === 0 ? (
        <p className="question-empty">
          Nessuna domanda attiva al momento.
          {isAdmin
            ? " Aggiungine una qui sotto."
            : " Torna a trovarci presto."}
        </p>
      ) : (
        <div className="question-answer-form">
          <span
            className="question-list-label"
            id="domanda-community-label"
          >
            Scegli la domanda
          </span>

          <div
            className="question-wheel-wrap"
            onPointerEnter={(evento) => {
              if (evento.pointerType === "mouse") {
                setPausaRuota(true);
              }
            }}
            onPointerLeave={(evento) => {
              if (evento.pointerType === "mouse") {
                setPausaRuota(false);
              }
            }}
          >
            <div
              className="question-wheel"
              role="group"
              aria-labelledby="domanda-community-label"
              onPointerDown={iniziaTrascinamento}
              onPointerMove={muoviTrascinamento}
              onPointerUp={terminaTrascinamento}
              onPointerCancel={annullaTrascinamento}
            >
              {domandeAttive.map(
                (domanda, indice) => {
                  const offset = offsetRuota(
                    indice,
                    indiceRuota,
                    domandeAttive.length
                  );
                  const nascosta =
                    Math.abs(offset) > 1;
                  const selezionata =
                    domandaSelezionata ===
                    domanda.id;

                  return (
                    <button
                      key={domanda.id}
                      type="button"
                      className={`question-wheel-card ${
                        selezionata
                          ? "is-selected"
                          : ""
                      }`}
                      style={stileCardRuota(
                        offset
                      )}
                      aria-pressed={selezionata}
                      aria-hidden={
                        nascosta
                          ? "true"
                          : undefined
                      }
                      tabIndex={
                        nascosta ? -1 : 0
                      }
                      onClick={() =>
                        cliccaDomanda(
                          domanda,
                          indice
                        )
                      }
                    >
                      <span className="question-wheel-text">
                        {domanda.text}
                      </span>
                    </button>
                  );
                }
              )}
            </div>

            {domandeAttive.length > 1 && (
              <div className="question-wheel-controls">
                <button
                  type="button"
                  className="question-wheel-arrow"
                  aria-label="Domanda precedente"
                  onClick={() => giraRuota(-1)}
                >
                  ↑
                </button>

                <span className="question-wheel-hint">
                  Scorri per cambiare domanda
                </span>

                <button
                  type="button"
                  className="question-wheel-arrow"
                  aria-label="Domanda successiva"
                  onClick={() => giraRuota(1)}
                >
                  ↓
                </button>
              </div>
            )}
          </div>

          <p className="question-wheel-empty">
            Tocca una domanda per rispondere o vedere le
            altre risposte.
          </p>
        </div>
      )}

      {messaggio && (
        <p
          className="question-message"
          role="status"
        >
          {messaggio}
        </p>
      )}

      {errore && (
        <p
          className="question-error"
          role="alert"
        >
          {errore}
        </p>
      )}

      {isAdmin && (
        <div className="question-admin-panel">
          <h3>🛠️ Aggiungi una domanda</h3>

          <p>
            La domanda sarà subito selezionabile da tutti
            gli utenti.
          </p>

          {domandeAttive.length > 0 && (
            <div className="question-admin-list">
              <h4>
                Domande attive ({domandeAttive.length})
              </h4>

              {domandeAttive.map((domanda) => (
                <div
                  className="question-admin-item"
                  key={domanda.id}
                >
                  <span>{domanda.text}</span>

                  <button
                    type="button"
                    className="question-delete-btn"
                    onClick={() => eliminaDomanda(domanda)}
                    disabled={Boolean(propostaInCorso)}
                  >
                    🗑 Elimina
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            rows="3"
            maxLength={200}
            value={nuovaDomanda}
            onChange={(evento) =>
              setNuovaDomanda(evento.target.value)
            }
            placeholder="Es. Qual è il tuo posto preferito a Bologna?"
          />

          <label className="question-field">
            <span>Risposta richiesta</span>

            <select
              value={tipoNuovaDomanda}
              onChange={(evento) =>
                setTipoNuovaDomanda(
                  evento.target.value
                )
              }
            >
              {TIPI_RISPOSTA.map((tipo) => (
                <option
                  key={tipo.valore}
                  value={tipo.valore}
                >
                  {tipo.etichetta}
                </option>
              ))}
            </select>

            <small className="question-field-hint">
              Chi risponde usa il formato scelto. Con «Testo
              e/o foto/video» basta il testo, la foto, il video
              o entrambi.
            </small>
          </label>

          <div className="question-form-footer">
            <span>{nuovaDomanda.length}/200</span>

            <button
              type="button"
              onClick={aggiungiDomanda}
              disabled={
                invioDomanda ||
                !nuovaDomanda.trim()
              }
            >
              {invioDomanda
                ? "Pubblicazione..."
                : "Aggiungi domanda"}
            </button>
          </div>

          {proposte.length > 0 && (
            <div className="question-pending">
              <h4>
                Proposte in attesa ({proposte.length})
              </h4>

              {proposte.map((domanda) => (
                <article
                  className="question-pending-item"
                  key={domanda.id}
                >
                  <p>{domanda.text}</p>

                  <small>
                    {domanda.authorName ||
                      "Utente"}{" "}
                    · {dataBreve(domanda.createdAt)} ·
                    risposta:{" "}
                    {etichettaTipoRisposta(
                      tipoRispostaDi(domanda)
                    ).toLowerCase()}
                  </small>

                  <div className="question-pending-actions">
                    <button
                      type="button"
                      onClick={() =>
                        cambiaStatoProposta(
                          domanda.id,
                          "active"
                        )
                      }
                      disabled={Boolean(
                        propostaInCorso
                      )}
                    >
                      ✅ Approva
                    </button>

                    <button
                      type="button"
                      className="question-reject-btn"
                      onClick={() =>
                        cambiaStatoProposta(
                          domanda.id,
                          "rejected"
                        )
                      }
                      disabled={Boolean(
                        propostaInCorso
                      )}
                    >
                      Rifiuta
                    </button>

                    <button
                      type="button"
                      className="question-reject-btn"
                      onClick={() => eliminaDomanda(domanda)}
                      disabled={Boolean(
                        propostaInCorso
                      )}
                    >
                      🗑 Elimina
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {user && !isAdmin && (
        <div className="question-proposal">
          <button
            type="button"
            className="question-proposal-toggle"
            onClick={() =>
              setMostraProposta(
                (corrente) => !corrente
              )
            }
          >
            {mostraProposta
              ? "Chiudi proposta"
              : "+ Proponi una domanda"}
          </button>

          {mostraProposta && (
            <div className="question-proposal-form">
              <p>
                La proposta sarà visibile agli admin e
                comparirà tra le domande solo dopo
                l'approvazione.
              </p>

              <textarea
                rows="3"
                maxLength={200}
                value={proposta}
                onChange={(evento) =>
                  setProposta(evento.target.value)
                }
                placeholder="Scrivi la domanda che vorresti vedere..."
              />

              <label className="question-field">
                <span>Risposta richiesta</span>

                <select
                  value={tipoProposta}
                  onChange={(evento) =>
                    setTipoProposta(
                      evento.target.value
                    )
                  }
                >
                  {TIPI_RISPOSTA.map((tipo) => (
                    <option
                      key={tipo.valore}
                      value={tipo.valore}
                    >
                      {tipo.etichetta}
                    </option>
                  ))}
                </select>
              </label>

              <div className="question-form-footer">
                <span>{proposta.length}/200</span>

                <button
                  type="button"
                  onClick={inviaProposta}
                  disabled={
                    invioProposta ||
                    !proposta.trim()
                  }
                >
                  {invioProposta
                    ? "Invio..."
                    : "Invia proposta"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pop up della domanda: rispondi oppure vedi le altre risposte. */}
      {domandaPopup && (
        <div
          className="question-popup-sfondo"
          role="presentation"
          onClick={(evento) => {
            evento.stopPropagation();
            chiudiDomanda();
          }}
        >
          <div
            className="question-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="question-popup-titolo"
            onClick={(evento) => evento.stopPropagation()}
          >
            <button
              type="button"
              className="question-popup-chiudi"
              aria-label="Chiudi"
              onClick={chiudiDomanda}
            >
              ×
            </button>

            <span className="question-popup-eyebrow">
              Domanda della community
            </span>

            <h3 id="question-popup-titolo">
              {domandaPopup.text}
            </h3>

            {vistaPopup === "scelte" && (
              <div className="question-popup-azioni">
                <button
                  type="button"
                  className="question-popup-azione is-primaria"
                  onClick={rispondiDalPopup}
                >
                  ✍️ Rispondi
                </button>

                <button
                  type="button"
                  className="question-popup-azione"
                  onClick={vediAltreRisposte}
                >
                  💬 Vedi altre risposte
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    className="question-popup-azione is-pericolo"
                    onClick={() =>
                      eliminaDomanda(domandaPopup)
                    }
                    disabled={Boolean(propostaInCorso)}
                  >
                    🗑 Elimina domanda
                  </button>
                )}
              </div>
            )}

            {vistaPopup === "risposta" && moduloRisposta}

            {vistaPopup === "risposte" && (
              <div className="question-popup-risposte">
                <div className="question-popup-risposte-testa">
                  <strong>Altre risposte</strong>

                  <button
                    type="button"
                    onClick={() =>
                      setVistaPopup("scelte")
                    }
                  >
                    ← Indietro
                  </button>
                </div>

                {caricamentoRisposte && (
                  <p className="question-popup-vuoto">
                    Carico le risposte...
                  </p>
                )}

                {erroreRisposte && (
                  <p
                    className="question-popup-vuoto"
                    role="alert"
                  >
                    {erroreRisposte}
                  </p>
                )}

                {!caricamentoRisposte &&
                  !erroreRisposte &&
                  rispostePopup.length === 0 && (
                    <p className="question-popup-vuoto">
                      Nessuna risposta per ora. Scrivi tu la
                      prima.
                    </p>
                  )}

                {rispostePopup.map((rispostaPost) => (
                  <article
                    key={rispostaPost.id}
                    className="question-popup-risposta"
                  >
                    {rispostaPost.text && (
                      <p>{rispostaPost.text}</p>
                    )}

                    {rispostaPost.photo && (
                      <img
                        src={rispostaPost.photo}
                        alt="Immagine della risposta"
                        loading="lazy"
                      />
                    )}

                    {rispostaPost.video && (
                      <video
                        className="question-popup-video"
                        src={rispostaPost.video}
                        controls
                        playsInline
                        preload="metadata"
                        aria-label="Video della risposta"
                      />
                    )}

                    <small>
                      🕶️ Anonimo
                      {rispostaPost.createdAt
                        ? ` · ${dataBreve(
                            rispostaPost.createdAt
                          )}`
                        : ""}
                    </small>
                  </article>
                ))}

                <button
                  type="button"
                  className="question-popup-azione is-primaria"
                  onClick={rispondiDalPopup}
                >
                  ✍️ Rispondi anche tu
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default QuestionBox;
