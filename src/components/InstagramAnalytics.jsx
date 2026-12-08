import { useEffect, useState } from "react";

import {
  aggiornaAnalisiInstagram,
  leggiAnalisiInstagram
} from "../services/instagramPublisher";

const formatoNumero = new Intl.NumberFormat("it-IT");

const testoNumero = (quantita) =>
  typeof quantita === "number" && Number.isFinite(quantita)
    ? formatoNumero.format(Math.round(quantita))
    : "n.d.";

const testoPercentuale = (quantita) =>
  typeof quantita === "number" && Number.isFinite(quantita)
    ? `${quantita.toFixed(2).replace(".", ",")}%`
    : "n.d.";

const linkProfilo = (handle) =>
  `https://www.instagram.com/${encodeURIComponent(handle)}/`;

const FEEDBACK_VUOTO = { tono: "", testo: "" };

/*
 * Il grafico dei follower esiste solo dal secondo giorno: lo storico
 * nasce da una fotografia al giorno, non da un'API.
 */
function AndamentoFollower({ serie }) {
  const punti = serie.filter(
    (voce) => typeof voce.follower === "number"
  );

  if (punti.length < 2) {
    return (
      <p className="community-chart-note">
        Il grafico parte dal secondo giorno di rilevazione: nessuna
        API restituisce i follower che un profilo aveva il mese
        scorso, quindi lo storico si costruisce una fotografia al
        giorno.
      </p>
    );
  }

  const valori = punti.map((voce) => voce.follower);
  const minimo = Math.min(...valori);
  const massimo = Math.max(...valori);
  const intervallo = massimo - minimo || 1;

  const coordinate = valori.map((valore, indice) => {
    const x = (indice / (valori.length - 1)) * 100;
    const y = 28 - ((valore - minimo) / intervallo) * 24;

    return `${x.toFixed(2)},${(y + 2).toFixed(2)}`;
  });

  return (
    <svg
      className="instagram-analytics-chart"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Andamento dei follower negli ultimi ${punti.length} giorni`}
    >
      <polyline
        points={coordinate.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/*
 * Analisi del profilo e dei concorrenti con i dati gratuiti dell'API
 * ufficiale di Instagram: niente carte, niente servizi a pagamento.
 * Dove Meta non dà il dato la card scrive "n.d.", mai zero.
 */
function InstagramAnalytics() {
  const [dati, setDati] = useState(null);
  const [caricamento, setCaricamento] = useState(true);
  const [aggiornamento, setAggiornamento] = useState(false);
  const [feedback, setFeedback] = useState(FEEDBACK_VUOTO);

  const carica = async () => {
    try {
      setDati(await leggiAnalisiInstagram());
    } catch (errore) {
      setDati(null);

      setFeedback({
        tono: "errore",
        testo:
          errore.message ||
          "Impossibile leggere l'analisi Instagram."
      });
    } finally {
      setCaricamento(false);
    }
  };

  useEffect(() => {
    carica();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const aggiorna = async () => {
    setAggiornamento(true);
    setFeedback(FEEDBACK_VUOTO);

    try {
      setDati(await aggiornaAnalisiInstagram());

      setFeedback({
        tono: "ok",
        testo: "Analisi aggiornata con i dati di oggi."
      });
    } catch (errore) {
      setFeedback({
        tono: "errore",
        testo:
          errore.message ||
          "Instagram non ha risposto all'aggiornamento."
      });
    } finally {
      setAggiornamento(false);
    }
  };

  const profilo = dati?.profilo || null;

  const concorrenti = Array.isArray(dati?.concorrenti)
    ? dati.concorrenti
    : [];

  const serie = Array.isArray(dati?.serie) ? dati.serie : [];

  const crescita = (() => {
    const conFollower = serie.filter(
      (voce) => typeof voce.follower === "number"
    );

    if (conFollower.length < 2) {
      return null;
    }

    const ultimo =
      conFollower[conFollower.length - 1].follower;

    const riferimento =
      conFollower[Math.max(0, conFollower.length - 8)]
        .follower;

    if (!riferimento) {
      return null;
    }

    return {
      assoluta: ultimo - riferimento,
      percentuale:
        Math.round(
          ((ultimo - riferimento) / riferimento) * 1000
        ) / 10
    };
  })();

  const postMigliori = [
    ...(profilo?.postRecenti || [])
  ]
    .filter((voce) => typeof voce.like === "number")
    .sort((primo, secondo) => secondo.like - primo.like)
    .slice(0, 5);

  return (
    <section className="community-card">
      <div className="community-card-head">
        <div>
          <h3>Analisi Instagram</h3>
          <span>
            Profilo e concorrenti con l&apos;API gratuita di Meta
          </span>
        </div>

        <span
          className={`community-card-badge${
            profilo ? " is-connected" : ""
          }`}
        >
          {caricamento
            ? "verifico…"
            : profilo
              ? "collegato"
              : "da aggiornare"}
        </span>
      </div>

      {caricamento && !dati && (
        <div className="community-empty">
          Leggo l&apos;ultima analisi salvata…
        </div>
      )}

      {dati && !dati.configurato && (
        <p className="community-rules-text">
          Manca il token Instagram sul Worker. Aggiungi il secret{" "}
          <code>INSTAGRAM_ACCESS_TOKEN</code> con un token che
          inizia per “IGA” (Instagram → API setup with Instagram
          login → Genera token) e ricarica questa pagina.
        </p>
      )}

      {profilo && (
        <>
          <div className="instagram-profile">
            <span className="instagram-profile-avatar">
              {profilo.avatar ? (
                <img src={profilo.avatar} alt="" />
              ) : (
                "📸"
              )}
            </span>

            <div className="instagram-profile-copy">
              <strong>
                {profilo.username
                  ? `@${profilo.username}`
                  : "Profilo collegato"}
              </strong>
              <small>
                {profilo.accountType || "account professionale"}
                {dati.aggiornatoIl
                  ? ` · aggiornato il ${new Date(
                      dati.aggiornatoIl
                    ).toLocaleString("it-IT")}`
                  : ""}
              </small>
            </div>
          </div>

          <div className="instagram-meta-grid">
            <div>
              <span>Follower</span>
              <strong>{testoNumero(profilo.follower)}</strong>
            </div>

            <div>
              <span>Post pubblicati</span>
              <strong>{testoNumero(profilo.post)}</strong>
            </div>

            <div>
              <span>Reach 28 giorni</span>
              <strong>{testoNumero(profilo.reach)}</strong>
            </div>

            <div>
              <span>Visite profilo 28 gg</span>
              <strong>
                {testoNumero(profilo.visiteProfilo)}
              </strong>
            </div>

            <div>
              <span>Engagement stimato</span>
              <strong>
                {testoPercentuale(profilo.engagement)}
              </strong>
            </div>

            <div>
              <span>Post a settimana</span>
              <strong>{testoNumero(profilo.cadenza)}</strong>
            </div>
          </div>

          {crescita && (
            <p className="community-chart-note">
              Negli ultimi {Math.min(serie.length, 8)} giorni di
              rilevazione: {crescita.assoluta >= 0 ? "+" : ""}
              {testoNumero(crescita.assoluta)} follower (
              {crescita.percentuale >= 0 ? "+" : ""}
              {crescita.percentuale.toString().replace(".", ",")}
              %).
            </p>
          )}

          <AndamentoFollower serie={serie} />

          {postMigliori.length > 0 && (
            <>
              <h4 className="instagram-analytics-title">
                Post con più like
              </h4>

              <div className="instagram-list">
                {postMigliori.map((post) => (
                  <a
                    key={post.id}
                    className="instagram-row is-link"
                    href={post.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="instagram-row-text">
                      {post.anteprima || post.tipo || "Post"}
                    </span>

                    <span className="instagram-row-badge">
                      ♥ {testoNumero(post.like)} · 💬{" "}
                      {testoNumero(post.commenti)}
                    </span>
                  </a>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {concorrenti.length > 0 && (
        <>
          <h4 className="instagram-analytics-title">
            Concorrenti · dati pubblici
          </h4>

          <div className="instagram-analytics-table">
            <div className="instagram-analytics-table-head">
              <span>Profilo</span>
              <span>Follower</span>
              <span>Post</span>
              <span>Engagement</span>
            </div>

            {concorrenti.map((concorrente) => (
              <div
                key={concorrente.handle}
                className="instagram-analytics-row"
              >
                <a
                  href={linkProfilo(concorrente.handle)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  @{concorrente.handle}
                </a>

                <span>
                  {testoNumero(concorrente.follower)}
                </span>

                <span>{testoNumero(concorrente.post)}</span>

                <span>
                  {testoPercentuale(concorrente.engagement)}
                </span>
              </div>
            ))}
          </div>

          {concorrenti.some((voce) => voce.errore) && (
            <p className="instagram-analytics-error">
              {concorrenti
                .filter((voce) => voce.errore)
                .map(
                  (voce) => `@${voce.handle}: ${voce.errore}`
                )
                .join(" · ")}
            </p>
          )}
        </>
      )}

      <ul className="community-rules-text">
        <li>
          Reach, visite del profilo e demografica esistono solo sul
          nostro account: dei concorrenti vediamo follower, post,
          like e commenti pubblici.
        </li>

        <li>
          Se un profilo nasconde i like compare “n.d.”: zero e non
          disponibile sono cose diverse.
        </li>

        <li>
          L&apos;engagement è una stima calcolata da noi:
          (like + commenti) / follower. I concorrenti vengono
          fotografati una volta al giorno, quindi il loro storico
          parte da oggi.
        </li>
      </ul>

      <div className="instagram-actions">
        <button
          type="button"
          className="community-primary-btn"
          onClick={aggiorna}
          disabled={aggiornamento}
        >
          {aggiornamento
            ? "Aggiorno…"
            : "🔄 Aggiorna ora"}
        </button>

        {profilo?.username && (
          <a
            className="community-secondary-btn"
            href={linkProfilo(profilo.username)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Apri il profilo
          </a>
        )}
      </div>

      {feedback.testo && (
        <p
          className={`instagram-feedback${
            feedback.tono === "errore" ? " is-error" : ""
          }`}
        >
          {feedback.testo}
        </p>
      )}
    </section>
  );
}

export default InstagramAnalytics;
