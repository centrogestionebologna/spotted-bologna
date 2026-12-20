import { useState } from "react";

/*
 * Card sotto Domanda e risposta: segnalazioni, collab e oggetti
 * smarriti. Segnalazioni e collab vanno sempre in approvazione;
 * oggetti smarriti seguono le regole degli altri spotted.
 */

export const TIPI_SEGNALAZIONE = [
  {
    id: "segnalazione",
    label: "Segnalazioni",
    emoji: "🚩",
    esempio:
      "Es. Segnalo una buca pericolosa in Via Indipendenza...",
    nota:
      "Le segnalazioni vanno sempre in approvazione prima di comparire nel feed."
  },
  {
    id: "collab",
    label: "Collab",
    emoji: "🤝",
    esempio:
      "Es. Cerco un fotografo per un progetto insieme...",
    nota:
      "Le proposte collab vanno sempre in approvazione prima di comparire nel feed."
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
  comprimiImmagine
}) {
  const [tipo, setTipo] = useState(
    TIPI_SEGNALAZIONE[0].id
  );
  const [testo, setTesto] = useState("");
  const [foto, setFoto] = useState("");
  const [caricamentoFoto, setCaricamentoFoto] =
    useState(false);
  const [invio, setInvio] = useState(false);
  const [messaggio, setMessaggio] = useState("");
  const [errore, setErrore] = useState("");

  const tipoScelto =
    TIPI_SEGNALAZIONE.find((voce) => voce.id === tipo) ||
    TIPI_SEGNALAZIONE[0];

  const scegliTipo = (nuovoTipo) => {
    setTipo(nuovoTipo);
    setMessaggio("");
    setErrore("");
  };

  const selezionaFoto = async (evento) => {
    const file = evento.target.files?.[0];

    evento.target.value = "";

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrore("Scegli un file immagine.");
      return;
    }

    if (typeof comprimiImmagine !== "function") {
      setErrore(
        "Caricamento immagini non disponibile. Riprova più tardi."
      );
      return;
    }

    setCaricamentoFoto(true);
    setErrore("");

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

    if (!pulito && !foto) {
      setErrore(
        "Scrivi un messaggio o aggiungi una foto."
      );
      return;
    }

    if (!foto && pulito.length < 10) {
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
        testo: pulito,
        foto
      });

      setTesto("");
      setFoto("");
      setMessaggio(
        esito?.pubblicato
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
      className="section-card segnalazioni-box"
      aria-label="Segnalazioni, collab e oggetti smarriti"
    >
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
        allegare una foto.
      </p>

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

      <p className="segnalazioni-nota">{tipoScelto.nota}</p>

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
            placeholder={tipoScelto.esempio}
            aria-label={`Messaggio per ${tipoScelto.label}`}
          />

          <span className="composer-count">
            {testo.length}/1000
          </span>
        </div>

        {foto && (
          <div className="composer-photo-preview">
            <img
              src={foto}
              alt="Foto allegata al messaggio"
            />

            <button
              type="button"
              className="composer-photo-remove"
              aria-label="Rimuovi la foto"
              onClick={() => setFoto("")}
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
              title="Aggiungi una foto"
            >
              <input
                type="file"
                accept="image/*"
                aria-label="Aggiungi una foto al messaggio"
                className="composer-photo-input"
                onChange={selezionaFoto}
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
