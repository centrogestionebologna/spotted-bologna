/*
 * Navigazione per computer: sostituisce gli swipe laterali con una
 * fila di pulsanti in alto. La pagina attuale e' evidenziata.
 */
function DesktopNav({ pagina, voci = [] }) {
  if (
    !Array.isArray(voci) ||
    voci.length === 0 ||
    (voci.length === 1 && pagina === "feed")
  ) {
    return null;
  }

  return (
    <nav
      className="desktop-nav"
      aria-label="Navigazione tra le sezioni"
    >
      {voci.map((voce) => {
        const attiva = voce.id === pagina;

        return (
          <button
            key={voce.id}
            type="button"
            className={`desktop-nav-btn${
              attiva ? " is-attiva" : ""
            }`}
            aria-current={attiva ? "page" : undefined}
            onClick={() => {
              if (!attiva && typeof voce.onClick === "function") {
                voce.onClick();
              }
            }}
          >
            {voce.label}
          </button>
        );
      })}
    </nav>
  );
}

export default DesktopNav;
