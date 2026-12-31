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

/* Parti dell'app misurate. Le stesse chiavi sono nel Worker. */
export const SEZIONI_UTILIZZO = [
  "spotted",
  "domande",
  "chat",
  "direct",
  "gruppi",
  "profilo",
  "admin",
  "mappa"
];

let sezioneCorrente = "spotted";

/*
 * Cambia la parte dell'app da misurare. Si chiama quando cambia la
 * schermata o la parte visibile del feed.
 */
export const impostaSezioneUtilizzo = (chiave) => {
  sezioneCorrente = SEZIONI_UTILIZZO.includes(chiave)
    ? chiave
    : "spotted";
};

/*
 * Registra l'utilizzo dell'app per la Dashboard Community.
 *
 * Ogni cinque minuti manda al Worker i secondi passati con la pagina
 * visibile, divisi per parte dell'app. Il primo invio di ogni apertura
 * segna una nuova sessione. Il tempo in cui la scheda resta in
 * background non viene contato.
 */
const CHIAVE_VISITATORE = "spotted_visitatore_anonimo";
let visitaLoginInviata = false;

const generaIdVisitatore = () => {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `v-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
};

const leggiIdVisitatore = () => {
  try {
    const salvato = window.localStorage.getItem(CHIAVE_VISITATORE);

    if (salvato && /^[A-Za-z0-9_-]{8,64}$/.test(salvato)) {
      return salvato;
    }

    const nuovo = generaIdVisitatore();
    window.localStorage.setItem(CHIAVE_VISITATORE, nuovo);
    return nuovo;
  } catch (errore) {
    return generaIdVisitatore();
  }
};

/*
 * Registra una visita alla pagina di login, cioe' la schermata con
 * "Accedi" che vedono gli utenti non registrati.
 *
 * Il browser tiene un identificativo anonimo in localStorage: serve
 * a contare i visitatori diversi del giorno. Non si inviano nome,
 * email o altri dati. Si invia una volta per apertura della pagina.
 */
export const registraVisitaLogin = async () => {
  if (visitaLoginInviata) return;

  visitaLoginInviata = true;

  try {
    const visitorId = leggiIdVisitatore();

    const risposta = await fetch(
      `${WORKER_URL}/usage-login-visit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ visitorId }),
        keepalive: true
      }
    );

    if (!risposta.ok) {
      console.warn(
        "Visita login non registrata:",
        risposta.status
      );
    }
  } catch (errore) {
    console.warn(
      "Visita login non registrata:",
      errore
    );
  }
};

/*
 * Mappa del Centro eventi per chi non ha un account: manda al Worker
 * i secondi passati sulla mappa con un identificativo anonimo del
 * browser. Conta solo quando la pagina e' visibile.
 */
export const avviaTracciamentoMappaOspite = () => {
  const visitorId = leggiIdVisitatore();
  let secondi = 0;
  let ultimoIstante = Date.now();
  let primaSessione = true;
  let fermato = false;

  const accumula = () => {
    const adesso = Date.now();
    const delta = Math.round((adesso - ultimoIstante) / 1000);

    ultimoIstante = adesso;

    if (
      document.visibilityState === "visible" &&
      delta > 0 &&
      delta <= MASSIMO_SECONDI
    ) {
      secondi += delta;
    }
  };

  const invia = async (secondiInviati, nuovaSessione) => {
    try {
      const risposta = await fetch(
        `${WORKER_URL}/usage-mappa-ospite`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            visitorId,
            seconds: secondiInviati,
            newSession: nuovaSessione
          }),
          keepalive: true
        }
      );

      if (!risposta.ok) {
        console.warn(
          "Uso della mappa da ospite non registrato:",
          risposta.status
        );
      }
    } catch (errore) {
      console.warn(
        "Uso della mappa da ospite non registrato:",
        errore
      );
    }
  };

  const ping = (forzato = false) => {
    if (fermato) return;

    accumula();

    const nuovaSessione = primaSessione;
    const totale = Math.min(
      MASSIMO_SECONDI,
      Math.round(secondi)
    );

    if (
      !nuovaSessione &&
      totale < (forzato ? 1 : SECONDI_MINIMI)
    ) {
      return;
    }

    primaSessione = false;
    secondi = 0;
    invia(totale, nuovaSessione);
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

    const totale = Math.min(
      MASSIMO_SECONDI,
      Math.round(secondi)
    );

    fermato = true;
    secondi = 0;

    window.clearInterval(intervallo);
    document.removeEventListener(
      "visibilitychange",
      suVisibilita
    );
    window.removeEventListener("pagehide", suUscita);

    if (totale > 0) {
      invia(totale, false);
    }
  };
};

export const avviaTracciamentoUtilizzo = () => {
  let secondiPerSezione = {};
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
      secondiPerSezione[sezioneCorrente] =
        (secondiPerSezione[sezioneCorrente] || 0) + delta;
    }
  };

  const leggiSezioni = () => {
    const sezioni = {};
    let totale = 0;

    SEZIONI_UTILIZZO.forEach((chiave) => {
      const secondi = Math.min(
        MASSIMO_SECONDI,
        Math.round(secondiPerSezione[chiave] || 0)
      );

      if (secondi > 0) {
        sezioni[chiave] = secondi;
        totale += secondi;
      }
    });

    return { sezioni, totale };
  };

  const invia = async (nuovaSessione) => {
    const utente = auth.currentUser;

    const { sezioni, totale } = leggiSezioni();

    secondiPerSezione = {};

    if (!utente) return;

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
            seconds: totale,
            sections: sezioni,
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
    const { totale } = leggiSezioni();

    /*
     * Un cambio scheda non deve produrre un ping se sono passati
     * pochi secondi: si aspetta il controllo dei 5 minuti. L'unica
     * eccezione e' la chiusura della pagina, che svuota il residuo.
     */
    if (
      !nuovaSessione &&
      totale < (forzato ? 1 : SECONDI_MINIMI)
    ) {
      return;
    }

    primaSessione = false;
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

    const { totale } = leggiSezioni();

    if (totale > 0) {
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
