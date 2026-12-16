import { auth } from "../firebase";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

const leggiTokenUtente = async () => {
  const utente = auth.currentUser;

  if (!utente) {
    throw new Error("Devi effettuare l'accesso.");
  }

  return utente.getIdToken(true);
};

/*
 * Chiede al Worker se il testo deve andare in approvazione.
 *
 * La chiave di Gemini resta sul Worker: qui non passa mai. Se il
 * controllo non e' disponibile (Worker vecchio, rete caduta, chiave
 * mancante) la funzione restituisce comunque un risultato neutro,
 * cosi' uno spotted non si blocca per un errore dell'IA.
 */
export const controllaTestoModerazione = async (testo) => {
  const pulito = String(testo || "").trim();

  if (!pulito) {
    return { attiva: false, flagged: false, motivo: "" };
  }

  try {
    const risposta = await fetch(`${WORKER_URL}/moderate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        testo: pulito.slice(0, 1000)
      })
    });

    const risultato = await risposta
      .json()
      .catch(() => ({}));

    if (!risposta.ok || !risultato.success) {
      console.warn(
        "Moderazione automatica non disponibile:",
        risultato.error || risposta.status
      );

      return { attiva: false, flagged: false, motivo: "" };
    }

    return {
      attiva: risultato.attiva === true,
      flagged: risultato.flagged === true,
      motivo: String(risultato.motivo || "").slice(0, 120)
    };
  } catch (errore) {
    console.warn(
      "Moderazione automatica non raggiungibile:",
      errore
    );

    return { attiva: false, flagged: false, motivo: "" };
  }
};

/*
 * Spotted appena salvato: il Worker risponde subito e controlla dopo.
 * Chi scrive non aspetta Gemini.
 */
export const moderazioneSpottedInCoda = async (
  pendingPostId
) => {
  const risposta = await fetch(
    `${WORKER_URL}/moderate-spotted`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        pendingPostId: String(pendingPostId || "")
      })
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => ({}));

  if (!risposta.ok || !risultato.success) {
    throw new Error(
      risultato.error ||
        `Errore Worker (${risposta.status}).`
    );
  }

  return risultato;
};

/*
 * Configurazione visibile dagli admin: mai la chiave intera, solo se
 * esiste e le ultime cifre.
 */
export const leggiConfigurazioneModerazione = async () => {
  const idToken = await leggiTokenUtente();

  const risposta = await fetch(
    `${WORKER_URL}/moderation/config`,
    {
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => ({}));

  if (!risposta.ok || !risultato.success) {
    throw new Error(
      risultato.error ||
        `Errore Worker (${risposta.status}).`
    );
  }

  return risultato;
};

/*
 * Verifica immediata: modello esistente, versione aggiornata e
 * risposta reale di Gemini sul testo di prova.
 */
export const verificaModerazione = async () => {
  const idToken = await leggiTokenUtente();

  const risposta = await fetch(
    `${WORKER_URL}/moderation/test`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => ({}));

  if (!risposta.ok || !risultato.success) {
    throw new Error(
      risultato.error ||
        `Errore Worker (${risposta.status}).`
    );
  }

  return risultato;
};

export const salvaConfigurazioneModerazione = async ({
  attivo,
  modello,
  modelloGroq,
  modelloOpenrouter,
  modelloHuggingface,
  apiKey,
  groqKey,
  openrouterKey,
  huggingfaceKey,
  cfAccountId,
  cfApiToken,
  istruzioni
}) => {
  const idToken = await leggiTokenUtente();

  const testo = (valore) =>
    typeof valore === "string"
      ? valore.trim()
      : "";

  const risposta = await fetch(
    `${WORKER_URL}/moderation/config`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({
        attivo: attivo === true,
        modello: testo(modello).slice(0, 80),
        modelloGroq: testo(modelloGroq).slice(0, 100),
        modelloOpenrouter: testo(
          modelloOpenrouter
        ).slice(0, 140),
        modelloHuggingface: testo(
          modelloHuggingface
        ).slice(0, 140),
        apiKey: testo(apiKey).slice(0, 300),
        groqKey: testo(groqKey).slice(0, 300),
        openrouterKey: testo(openrouterKey).slice(
          0,
          300
        ),
        huggingfaceKey: testo(
          huggingfaceKey
        ).slice(0, 300),
        cfAccountId: testo(cfAccountId).slice(0, 100),
        cfApiToken: testo(cfApiToken).slice(0, 300),
        istruzioni: Array.isArray(istruzioni)
          ? istruzioni.slice(0, 30)
          : []
      })
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => ({}));

  if (!risposta.ok || !risultato.success) {
    throw new Error(
      risultato.error ||
        `Errore Worker (${risposta.status}).`
    );
  }

  return risultato;
};
