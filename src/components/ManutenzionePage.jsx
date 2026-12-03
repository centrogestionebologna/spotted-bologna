import Logo from "./Logo";

/*
 * Pagina di manutenzione: quando l'admin blocca il sito, chiunque non
 * sia admin vede solo questo. In basso resta un accesso discreto che
 * apre la schermata di ingresso: se chi entra è admin il sito si apre,
 * altrimenti si torna qui.
 */
function ManutenzionePage({
  messaggio = "",
  utenteConnesso = false,
  onAccediAdmin = () => {},
  onEsci = () => {}
}) {
  return (
    <div className="manutenzione-schermo">
      <div className="manutenzione-luci" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>

      <div className="manutenzione-card">
        <div className="manutenzione-marchio">
          <Logo variant="splash" />
        </div>

        <span className="manutenzione-occhiello">
          🚧 Lavori in corso
        </span>

        <h1>Spotted Bologna è in manutenzione</h1>

        <p className="manutenzione-testo">
          {messaggio ||
            "Stiamo sistemando qualcosa. Torna tra poco: gli spotted, le domande e il fiume saranno di nuovo qui."}
        </p>

        <div className="manutenzione-barra" aria-hidden="true">
          <span />
        </div>

        <p className="manutenzione-nota">
          Grazie per la pazienza. A presto 🧡
        </p>
      </div>

      {utenteConnesso ? (
        <button
          type="button"
          className="manutenzione-accesso"
          onClick={onEsci}
        >
          Esci dal tuo account
        </button>
      ) : (
        <button
          type="button"
          className="manutenzione-accesso"
          onClick={onAccediAdmin}
        >
          Area admin
        </button>
      )}
    </div>
  );
}

export default ManutenzionePage;
