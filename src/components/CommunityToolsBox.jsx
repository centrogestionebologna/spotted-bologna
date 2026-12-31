import { useEffect, useState } from "react";
import ModeratoriCard from "./ModeratoriCard";
import QuestionBox from "./QuestionBox";
import SegnalazioniCard from "./SegnalazioniCard";

const TITOLI = {
  segnalazione: "🚩 Segnalazioni",
  collab: "🤝 Collab",
  "oggetti-smarriti": "🎒 Oggetti smarriti",
  domanda: "💬 Domanda e risposta",
  moderatori: "🛡️ Moderatori"
};

/*
 * Riquadro compatto sotto lo spotted: tutte le sezioni della community
 * stanno qui come pulsanti. Il clic apre il modulo in un popup, cosi'
 * il feed resta corto.
 */
function CommunityToolsBox({
  user,
  isAdmin,
  nickname,
  pubblicaRisposta,
  pubblicaSegnalazione,
  inviaRichiestaModeratore = null,
  onRichiediAccesso = null,
  comprimiImmagine,
  puoModerare = false,
  onApriModerazione
}) {
  const [popup, setPopup] = useState(null);

  useEffect(() => {
    if (!popup) return undefined;

    const gestisciTasto = (evento) => {
      if (evento.key === "Escape") {
        setPopup(null);
      }
    };

    window.addEventListener("keydown", gestisciTasto);

    return () =>
      window.removeEventListener("keydown", gestisciTasto);
  }, [popup]);

  const apri = (tipo) => setPopup({ tipo });
  const chiudi = () => setPopup(null);

  const titolo = popup
    ? TITOLI[popup.tipo] || "Community"
    : "";

  return (
    <>
      <section
        className="section-card community-tools"
        aria-label="Strumenti della community"
      >
        <div className="community-tools-riga">
          <button
            type="button"
            className="community-tools-chip"
            onClick={() => apri("segnalazione")}
          >
            <span aria-hidden="true">🚩</span> Segnalazioni
          </button>

          <button
            type="button"
            className="community-tools-chip"
            onClick={() => apri("collab")}
          >
            <span aria-hidden="true">🤝</span> Collab
          </button>

          <button
            type="button"
            className="community-tools-chip"
            onClick={() => apri("oggetti-smarriti")}
          >
            <span aria-hidden="true">🎒</span> Oggetti smarriti
          </button>

          <button
            type="button"
            className="community-tools-chip"
            onClick={() => apri("domanda")}
          >
            <span aria-hidden="true">💬</span> Domanda e risposta
          </button>

          <button
            type="button"
            className="community-tools-chip is-moderatori"
            onClick={() => apri("moderatori")}
          >
            <span aria-hidden="true">🛡️</span> Moderatori
          </button>
        </div>
      </section>

      {popup && (
        <div
          className="community-tools-sfondo"
          role="presentation"
          onClick={chiudi}
        >
          <div
            className="community-tools-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="community-tools-titolo"
            onClick={(evento) => evento.stopPropagation()}
          >
            <div className="community-tools-testa">
              <h2
                id="community-tools-titolo"
                className="community-tools-titolo"
              >
                {titolo}
              </h2>

              <button
                type="button"
                className="community-tools-chiudi"
                aria-label="Chiudi"
                onClick={chiudi}
              >
                ×
              </button>
            </div>

            {popup.tipo === "domanda" ? (
              <QuestionBox
                user={user}
                isAdmin={isAdmin}
                nickname={nickname}
                pubblicaRisposta={pubblicaRisposta}
                comprimiImmagine={comprimiImmagine}
                inPopup
              />
            ) : popup.tipo === "moderatori" ? (
              <ModeratoriCard
                user={user}
                puoModerare={puoModerare}
                inviaRichiestaModeratore={
                  inviaRichiestaModeratore
                }
                onRichiediAccesso={() => {
                  chiudi();

                  if (typeof onRichiediAccesso === "function") {
                    onRichiediAccesso();
                  }
                }}
                onApriModerazione={() => {
                  chiudi();

                  if (typeof onApriModerazione === "function") {
                    onApriModerazione();
                  }
                }}
                inPopup
              />
            ) : (
              <SegnalazioniCard
                pubblica={pubblicaSegnalazione}
                comprimiImmagine={comprimiImmagine}
                tipoIniziale={popup.tipo}
                inPopup
                onTipoChange={(nuovoTipo) =>
                  setPopup((corrente) =>
                    corrente
                      ? { ...corrente, tipo: nuovoTipo }
                      : corrente
                  )
                }
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default CommunityToolsBox;
