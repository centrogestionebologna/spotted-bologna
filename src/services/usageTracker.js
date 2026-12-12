import { auth } from "../firebase";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

/*
 * Un ping ogni 5 minuti: bastano per contare il tempo e consumano
 * poche scritture Firestore. Ogni ping costa 2 scritture (giorno e
 * utente).
 */
const INTERVALLO_MS = 300000;
const MASSIMO_SECONDI = 600;
const SECONDI_MINIMI = 30;

/*
 * Registra l'utilizzo dell'app per la Dashboard Community.
 *
 * Ogni cinque minuti manda al Worker i secondi passati con la pagina
 * visibile. Il primo invio di ogni apertura segna una nuova sessione.
 * Il tempo in cui la scheda resta in background non viene contato.
 */
export const avviaTracciamentoUtilizzo = () => {
  let secondiDaInviare = 0;
  let ultimoIstante = Date.now();
  let primaSessione = true;
  let fermato = false;

  const accumula = () => {
    const adesso = Date.now();
    const delta = Math.round((adesso - ultimoIstante) / 1000);

    ultimoIstante = adesso;

    /*
     * Tra un controllo e l'altro passano cinque minuti: il limite
     * deve coprire l'intervallo, altrimenti il tempo non si conta.
     * I salti piu' lunghi (sospensione del computer) si ignorano.
     */
    if (
      document.visibilityState === "visible" &&
      delta > 0 &&
      delta <= MASSIMO_SECONDI
    ) {
      secondiDaInviare += delta;
    }
  };

  const invia = async (nuovaSessione) => {
    const utente = auth.currentUser;

    if (!utente) return;

    const secondi = Math.min(
      secondiDaInviare,
      MASSIMO_SECONDI
    );

    secondiDaInviare = Math.max(
      0,
      secondiDaInviare - secondi
    );

    try {
      const token = await utente.getIdToken();

      const risposta = await fetch(
        `${WORKER_URL}/usage-ping`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            seconds: secondi,
            newSession: nuovaSessione
          }),
          keepalive: true
        }
      );

      /*
       * Un errore del Worker non deve passare inosservato: senza questo
       * controllo le statistiche sarebbero vuote senza spiegazione.
       */
      if (!risposta.ok) {
        const dettaglio = await risposta
          .text()
          .catch(() => "");

        console.warn(
          "Utilizzo non registrato:",
          risposta.status,
          dettaglio.slice(0, 300)
        );
      }
    } catch (errore) {
      /* Il tracciamento non deve mai disturbare l'app. */
      console.warn(
        "Utilizzo non registrato:",
        errore
      );
    }
  };

  const ping = (forzato = false) => {
    if (fermato) return;

    accumula();

    const nuovaSessione = primaSessione;
    primaSessione = false;

    /*
     * Un cambio scheda non deve produrre un ping se sono passati
     * pochi secondi: si aspetta il controllo dei 5 minuti. L'unica
     * eccezione e' la chiusura della pagina, che svuota il residuo.
     */
    if (
      !nuovaSessione &&
      secondiDaInviare <
        (forzato ? 1 : SECONDI_MINIMI)
    ) {
      return;
    }

    invia(nuovaSessione);
  };

  const suVisibilita = () => {
    if (document.visibilityState === "visible") {
      ultimoIstante = Date.now();
      return;
    }

    ping();
  };

  const suUscita = () => {
    ping(true);
  };

  ultimoIstante = Date.now();
  ping();

  const intervallo = window.setInterval(
    () => ping(),
    INTERVALLO_MS
  );

  document.addEventListener(
    "visibilitychange",
    suVisibilita
  );
  window.addEventListener("pagehide", suUscita);

  return () => {
    accumula();

    if (secondiDaInviare > 0) {
      invia(false);
    }

    fermato = true;

    window.clearInterval(intervallo);
    document.removeEventListener(
      "visibilitychange",
      suVisibilita
    );
    window.removeEventListener("pagehide", suUscita);
  };
};
