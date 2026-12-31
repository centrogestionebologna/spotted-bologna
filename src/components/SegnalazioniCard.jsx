import { useState } from "react";
import { caricaVideo, eVideo } from "../utils/video";

/*
 * Card sotto Domanda e risposta: segnalazioni, collab e oggetti
 * smarriti. Le segnalazioni di pubblica utilità e gli oggetti
 * smarriti seguono le regole degli spotted; le segnalazioni private
 * vanno in pending solo per gli admin. Le proposte Collab arrivano
 * solo come notifiche agli amministratori.
 */

export const SOTTO_TIPI_SEGNALAZIONE = [
  {
    id: "pubblica-utilita",
    label: "Pubblica utilità",
    emoji: "🚧",
    descrizione:
      "Buche, strade, rifiuti: compare nel feed come uno spotted.",
    nota:
      "La segnalazione di pubblica utilità segue le regole degli altri spotted e compare nel feed.",
    esempio:
      "Es. C'è una buca pericolosa in Via Indipendenza..."
  },
  {
    id: "solo-admin",
    label: "Solo amministratori",
    emoji: "🔒",
    descrizione:
      "La vedono solo gli admin e non viene pubblicata.",
    nota:
      "La segnalazione privata arriva solo agli amministratori, finisce nei pending e non viene pubblicata.",
    esempio:
      "Es. Segnalo un problema da mostrare solo agli amministratori..."
  }
];

export const TIPI_SEGNALAZIONE = [
  {
    id: "segnalazione",
    label: "Segnalazioni",
    emoji: "🚩",
    esempio:
      "Es. Segnalo una buca pericolosa in Via Indipendenza...",
    nota:
      "Scegli se pubblicarla nel feed o inviarla solo agli amministratori."
  },
  {
    id: "collab",
    label: "Collab",
    emoji: "🤝",
    esempio:
      "Es. Cerco un fotografo per un progetto insieme...",
    nota:
      "Le proposte Collab arrivano solo agli amministratori: non compaiono nel feed né tra i pending."
  },
  {
    id: "oggetti-smarriti",
    label: "Oggetti smarriti",
    emoji: "🎒",
    esempio:
      "Es. Ho perso un portafoglio in Piazza Maggiore...",
    nota:
      "Gli oggetti smarriti seguono le stesse regole degli altri spotted."
  }
];

function SegnalazioniCard({
  pubblica,
  comprimiImmagine,
  tipoIniziale,
  inPopup = false,
  onTipoChange
}) {
  const [tipo, setTipo] = useState(() =>
    TIPI_SEGNALAZIONE.some(
      (voce) => voce.id === tipoIniziale
    )
      ? tipoIniziale
      : TIPI_SEGNALAZIONE[0].id
  );
  const [sottoTipo, setSottoTipo] = useState(
    SOTTO_TIPI_SEGNALAZIONE[0].id
  );
  const [testo, setTesto] = useState("");
  const [foto, setFoto] = useState("");
  const [video, setVideo] = useState("");
  const [caricamentoFoto, setCaricamentoFoto] =
    useState(false);
  const [invio, setInvio] = useState(false);
  const [messaggio, setMessaggio] = useState("");
  const [errore, setErrore] = useState("");

  const tipoScelto =
    TIPI_SEGNALAZIONE.find((voce) => voce.id === tipo) ||
    TIPI_SEGNALAZIONE[0];
  const sottoTipoScelto =
    SOTTO_TIPI_SEGNALAZIONE.find(
      (voce) => voce.id === sottoTipo
    ) || SOTTO_TIPI_SEGNALAZIONE[0];
  const notaMostrata =
    tipo === "segnalazione"
      ? sottoTipoScelto.nota
      : tipoScelto.nota;
  const esempioMostrato =
    tipo === "segnalazione"
      ? sottoTipoScelto.esempio
      : tipoScelto.esempio;

  const scegliSottoTipo = (nuovoSottoTipo) => {
    setSottoTipo(nuovoSottoTipo);
    setMessaggio("");
    setErrore("");
  };

  const scegliTipo = (nuovoTipo) => {
    setTipo(nuovoTipo);
    setMessaggio("");
    setErrore("");

    if (typeof onTipoChange === "function") {
      onTipoChange(nuovoTipo);
    }
  };

  const selezionaMedia = async (evento) => {
    const file = evento.target.files?.[0];

    evento.target.value = "";

    if (!file) return;

    setErrore("");

    if (eVideo(file)) {
      setCaricamentoFoto(true);

      try {
        const url = await caricaVideo(file);
        setVideo(url);
        setFoto("");
      } catch (erroreVideo) {
        console.error(
          "Errore caricamento video segnalazione:",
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

      setFoto(base64);
      setVideo("");
    } catch (erroreFoto) {
      console.error(
        "Errore caricamento immagine segnalazione:",
        erroreFoto
      );
      setErrore(
        "Non riesco a leggere l'immagine: riprova."
      );
    } finally {
      setCaricamentoFoto(false);
    }
  };

  const invia = async (evento) => {
    evento.preventDefault();

    const pulito = testo.trim();

    const haMedia = Boolean(foto || video);

    if (!pulito && !haMedia) {
      setErrore(
        "Scrivi un messaggio o aggiungi una foto o un video."
      );
      return;
    }

    if (!haMedia && pulito.length < 10) {
      setErrore(
        "Il messaggio deve contenere almeno 10 caratteri."
      );
      return;
    }

    if (pulito.length > 1000) {
      setErrore("Massimo 1000 caratteri.");
      return;
    }

    if (typeof pubblica !== "function") {
      setErrore(
        "Invio non disponibile. Riprova più tardi."
      );
      return;
    }

    setInvio(true);
    setErrore("");
    setMessaggio("");

    try {
      const esito = await pubblica({
        tipo,
        sottoTipo:
          tipo === "segnalazione" ? sottoTipo : "",
        testo: pulito,
        foto,
        video
      });

      setTesto("");
      setFoto("");
      setVideo("");
      setMessaggio(
        esito?.notificatoAdmin
          ? "Proposta inviata agli amministratori."
          : esito?.soloAdmin
          ? "Segnalazione inviata solo agli amministratori: non verrà pubblicata."
          : esito?.pubblicato
          ? "Pubblicato nel feed."
          : esito?.inControllo
          ? "Inviato: lo controlliamo e poi lo trovi nel feed."
          : "Inviato per l'approvazione."
      );
    } catch (erroreInvio) {
      setErrore(
        erroreInvio?.message ||
          "Non è stato possibile inviare. Riprova."
      );
    } finally {
      setInvio(false);
    }
  };

  return (
    <section
      className={`section-card segnalazioni-box${
        inPopup ? " is-in-popup" : ""
      }`}
      aria-label="Segnalazioni, collab e oggetti smarriti"
    >
      {!inPopup && (
        <>
          <div className="segnalazioni-head">
            <div>
              <span className="segnalazioni-eyebrow">
                Community
              </span>
              <h2>
                📣 Segnalazioni / Collab / Oggetti smarriti
              </h2>
            </div>

            <span className="composer-anon-badge">
              🕶️ Anonimo
            </span>
          </div>

          <p className="segnalazioni-intro">
            Scegli il tipo e scrivi il tuo messaggio. Puoi anche
            allegare una foto o un video.
          </p>
        </>
      )}

      {!inPopup && (
        <div
          className="segnalazioni-tipi"
          role="radiogroup"
          aria-label="Tipo di messaggio"
        >
          {TIPI_SEGNALAZIONE.map((voce) => {
            const attivo = tipo === voce.id;

            return (
              <button
                key={voce.id}
                type="button"
                role="radio"
                aria-checked={attivo}
                className={`segnalazioni-tipo${
                  attivo ? " is-attivo" : ""
                }`}
                onClick={() => scegliTipo(voce.id)}
              >
                <span aria-hidden="true">{voce.emoji}</span>{" "}
                {voce.label}
              </button>
            );
          })}
        </div>
      )}

      {tipo === "segnalazione" && (
        <div
          className="segnalazioni-sotto-tipi"
          role="radiogroup"
          aria-label="Tipo di segnalazione"
        >
          {SOTTO_TIPI_SEGNALAZIONE.map((voce) => {
            const attivo = sottoTipo === voce.id;

            return (
              <button
                key={voce.id}
                type="button"
                role="radio"
                aria-checked={attivo}
                className={`segnalazioni-sotto-tipo${
                  attivo ? " is-attivo" : ""
                }`}
                onClick={() => scegliSottoTipo(voce.id)}
              >
                <span
                  className="segnalazioni-sotto-emoji"
                  aria-hidden="true"
                >
                  {voce.emoji}
                </span>

                <span className="segnalazioni-sotto-testi">
                  <strong>{voce.label}</strong>
                  <small>{voce.descrizione}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <p className="segnalazioni-nota">{notaMostrata}</p>

      <form className="segnalazioni-form" onSubmit={invia}>
        <div className="composer-editor">
          <textarea
            className="composer-textarea segnalazioni-textarea"
            rows="4"
            maxLength={1000}
            value={testo}
            onChange={(evento) =>
              setTesto(evento.target.value)
            }
            placeholder={esempioMostrato}
            aria-label={`Messaggio per ${tipoScelto.label}`}
          />

          <span className="composer-count">
            {testo.length}/1000
          </span>
        </div>

        {(foto || video) && (
          <div className="composer-photo-preview">
            {video ? (
              <video
                src={video}
                controls
                playsInline
                preload="metadata"
                aria-label="Video allegato al messaggio"
              />
            ) : (
              <img
                src={foto}
                alt="Foto allegata al messaggio"
              />
            )}

            <button
              type="button"
              className="composer-photo-remove"
              aria-label="Rimuovi il file"
              onClick={() => {
                setFoto("");
                setVideo("");
              }}
            >
              ✕
            </button>
          </div>
        )}

        <div className="composer-actions">
          <div className="composer-send-group">
            <button
              type="submit"
              className="composer-submit"
              disabled={invio || caricamentoFoto}
            >
              {invio ? "⏳ Invio…" : "🚀 Invia"}
            </button>

            <label
              className="composer-photo-btn"
              title="Aggiungi una foto o un video"
            >
              <input
                type="file"
                accept="image/*,video/*"
                aria-label="Aggiungi una foto o un video al messaggio"
                className="composer-photo-input"
                disabled={caricamentoFoto}
                onChange={selezionaMedia}
              />

              {caricamentoFoto ? (
                <span className="composer-photo-loading">
                  …
                </span>
              ) : (
                <svg
                  className="composer-photo-icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect
                    x="3"
                    y="7"
                    width="18"
                    height="13"
                    rx="2.6"
                  />
                  <path d="M8.5 7 10 4.9h4L15.5 7" />
                  <circle cx="12" cy="13.2" r="3.4" />
                </svg>
              )}
            </label>
          </div>
        </div>
      </form>

      {messaggio && (
        <p className="question-message" role="status">
          {messaggio}
        </p>
      )}

      {errore && (
        <p className="question-error" role="alert">
          {errore}
        </p>
      )}
    </section>
  );
}

export default SegnalazioniCard;
