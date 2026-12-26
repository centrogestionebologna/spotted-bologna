import { useState } from "react";

/*
 * Proposta moderatore: chiunque abbia un account puo' proporsi per
 * aiutare a moderare il feed. La proposta arriva agli admin tra i
 * pending e non viene pubblicata nel feed.
 */
function ModeratoriCard({
  user,
  puoModerare = false,
  inviaRichiestaModeratore,
  onApriModerazione,
  onRichiediAccesso,
  inPopup = false
}) {
  const [testo, setTesto] = useState("");
  const [invio, setInvio] = useState(false);
  const [messaggio, setMessaggio] = useState("");
  const [errore, setErrore] = useState("");

  const invia = async (evento) => {
    evento.preventDefault();

    if (invio) return;

    setErrore("");
    setMessaggio("");

    if (typeof inviaRichiestaModeratore !== "function") {
      setErrore("Invio non disponibile. Riprova più tardi.");
      return;
    }

    const pulito = testo.trim();

    if (pulito.length < 10) {
      setErrore("Scrivi almeno 10 caratteri sulla tua proposta.");
      return;
    }

    if (pulito.length > 600) {
      setErrore("Massimo 600 caratteri.");
      return;
    }

    setInvio(true);

    try {
      const esito = await inviaRichiestaModeratore({
        testo: pulito
      });

      if (esito?.error) {
        setErrore(esito.error);
        return;
      }

      setTesto("");
      setMessaggio(
        "Proposta inviata. Un admin la controlla e ti farà sapere."
      );
    } catch (erroreInvio) {
      setErrore(
        erroreInvio?.message ||
          "Non è stato possibile inviare la proposta. Riprova."
      );
    } finally {
      setInvio(false);
    }
  };

  return (
    <section
      className={`section-card moderatori-box${
        inPopup ? " is-in-popup" : ""
      }`}
      aria-label="Proposta moderatore"
    >
      <p className="moderatori-intro">
        Vuoi aiutarci a tenere il feed pulito?{" "}
        <strong>Chiunque può proporsi come moderatore.</strong>{" "}
        Racconta perché ti interessa e come gestiresti segnalazioni,
        pubblicità e comportamenti scorretti.
      </p>

      {puoModerare && typeof onApriModerazione === "function" && (
        <button
          type="button"
          className="moderatori-admin-btn"
          onClick={onApriModerazione}
        >
          🛡️ Apri centro di controllo
        </button>
      )}

      {puoModerare ? (
        <p className="moderatori-nota">
          Fai già parte dello staff di moderazione: non serve inviare
          una proposta.
        </p>
      ) : !user ? (
        <div className="moderatori-accesso">
          <p>
            Per proporti come moderatore devi accedere o registrarti:
            serve un account.
          </p>

          {typeof onRichiediAccesso === "function" && (
            <button
              type="button"
              className="composer-submit moderatori-invia"
              onClick={onRichiediAccesso}
            >
              Accedi o registrati
            </button>
          )}
        </div>
      ) : (
        <form className="moderatori-form" onSubmit={invia}>
          <label
            className="moderatori-label"
            htmlFor="moderatori-testo"
          >
            Perché vuoi fare il moderatore?
          </label>

          <div className="composer-editor">
            <textarea
              id="moderatori-testo"
              className="composer-textarea moderatori-textarea"
              rows="5"
              maxLength={600}
              value={testo}
              onChange={(evento) =>
                setTesto(evento.target.value)
              }
              placeholder="Es. Sono spesso su Spotted e vorrei aiutare a togliere spam e contenuti scorretti..."
              aria-label="Motivazione per proporsi come moderatore"
            />

            <span className="composer-count">
              {testo.length}/600
            </span>
          </div>

          <button
            type="submit"
            className="composer-submit moderatori-invia"
            disabled={invio}
          >
            {invio
              ? "⏳ Invio…"
              : "🛡️ Proponiti come moderatore"}
          </button>
        </form>
      )}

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

export default ModeratoriCard;
