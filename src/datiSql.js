/*
 * Ponte verso le 9 tabelle pubbliche su Supabase.
 *
 * Le collezioni posts, comments, likes, postFollowers, questions,
 * groups, users, bannedWords e serviceNotices vivono su Supabase e si
 * leggono/scrivono solo dal Worker (che tiene la chiave segreta e la
 * cache). Tutte le altre collezioni restano su Firestore e passano
 * direttamente da qui.
 *
 * Le funzioni hanno la stessa forma di quelle di firebase/firestore,
 * cosi' il resto dell'app non cambia.
 */
import * as firestore from "firebase/firestore";
import { auth } from "./firebase";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

const TABELLE = new Set([
  "posts",
  "comments",
  "likes",
  "postFollowers",
  "questions",
  "groups",
  "users",
  "bannedWords",
  "serviceNotices"
]);

const INTERVALLO_ASCOLTO_MS = 60000;

/* ------------------------------------------------------------------ *
 * Riferimenti e vincoli di query
 * ------------------------------------------------------------------ */

export const collection = (db, ...segmenti) => {
  if (
    segmenti.length === 1 &&
    typeof segmenti[0] === "string" &&
    TABELLE.has(segmenti[0])
  ) {
    return {
      __sql: true,
      tipo: "collection",
      tabella: segmenti[0]
    };
  }
  return firestore.collection(db, ...segmenti);
};

const ALFABETO_ID =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function generaId() {
  const byte = new Uint8Array(20);
  crypto.getRandomValues(byte);
  let id = "";
  for (let i = 0; i < 20; i += 1) {
    id += ALFABETO_ID[byte[i] % ALFABETO_ID.length];
  }
  return id;
}

export const doc = (db, ...args) => {
  if (args.length === 0) return firestore.doc(db);

  if (args[0] && args[0].__sql) {
    const tabella = args[0].tabella;
    if (args.length === 1) {
      return {
        __sql: true,
        tipo: "doc",
        tabella,
        id: generaId()
      };
    }
    if (args.length === 2) {
      return {
        __sql: true,
        tipo: "doc",
        tabella,
        id: String(args[1])
      };
    }
    return firestore.doc(db, tabella, ...args.slice(1));
  }

  if (
    args.length === 2 &&
    typeof args[0] === "string" &&
    TABELLE.has(args[0])
  ) {
    return {
      __sql: true,
      tipo: "doc",
      tabella: args[0],
      id: String(args[1])
    };
  }

  return firestore.doc(db, ...args);
};

export const where = (campo, operazione, valore) => ({
  __vincolo: "where",
  campo,
  operazione,
  valore
});

export const orderBy = (campo, direzione = "asc") => ({
  __vincolo: "orderBy",
  campo,
  direzione
});

export const limit = (numero) => ({
  __vincolo: "limit",
  numero
});

export const limitToLast = (numero) => ({
  __vincolo: "limitToLast",
  numero
});

export const startAfter = (...valori) => ({
  __vincolo: "startAfter",
  valori
});

function vincoloFirestore(vincolo) {
  if (!vincolo || !vincolo.__vincolo) return vincolo;
  if (vincolo.__vincolo === "where") {
    return firestore.where(
      vincolo.campo,
      vincolo.operazione,
      vincolo.valore
    );
  }
  if (vincolo.__vincolo === "orderBy") {
    return firestore.orderBy(
      vincolo.campo,
      vincolo.direzione
    );
  }
  if (vincolo.__vincolo === "limit") {
    return firestore.limit(vincolo.numero);
  }
  if (vincolo.__vincolo === "limitToLast") {
    return firestore.limitToLast(vincolo.numero);
  }
  if (vincolo.__vincolo === "startAfter") {
    return firestore.startAfter(...vincolo.valori);
  }
  return vincolo;
}

export const query = (riferimento, ...vincoli) => {
  if (riferimento && riferimento.__sql) {
    const q = { w: [], o: [], l: null, sa: null };
    let cursore = null;
    for (const vincolo of vincoli) {
      if (!vincolo || !vincolo.__vincolo) continue;
      if (vincolo.__vincolo === "where") {
        q.w.push([
          vincolo.campo,
          vincolo.operazione,
          vincolo.valore
        ]);
      } else if (vincolo.__vincolo === "orderBy") {
        q.o.push([vincolo.campo, vincolo.direzione]);
      } else if (
        vincolo.__vincolo === "limit" ||
        vincolo.__vincolo === "limitToLast"
      ) {
        q.l = vincolo.numero;
      } else if (vincolo.__vincolo === "startAfter") {
        cursore = vincolo.valori;
      }
    }
    if (cursore && cursore.length > 0) {
      const primo = cursore[0];
      if (primo && primo.__sqlSnapshot) {
        q.sa = {
          id: primo.id,
          valori: q.o.map(
            ([campo]) => primo.__dati?.[campo]
          )
        };
      } else if (primo !== undefined) {
        q.sa = {
          id: null,
          valori: [primo]
        };
      }
    }
    return {
      __sql: true,
      tipo: "query",
      tabella: riferimento.tabella,
      q
    };
  }
  return firestore.query(
    riferimento,
    ...vincoli.map(vincoloFirestore)
  );
};

/* ------------------------------------------------------------------ *
 * Snapshot con la stessa forma di Firestore
 * ------------------------------------------------------------------ */

function creaDocSnap(riga) {
  const esiste = Boolean(riga);
  let dati;
  if (esiste) {
    const { id, ...resto } = riga;
    void id;
    dati = resto;
  }
  return {
    id: riga?.id || "",
    exists: () => esiste,
    data: () => dati,
    metadata: {
      hasPendingWrites: false,
      fromCache: false
    },
    __dati: dati || {},
    __sqlSnapshot: true
  };
}

function creaSnapshot(righe) {
  const docs = righe.map(creaDocSnap);
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    metadata: {
      fromCache: false,
      hasPendingWrites: false
    },
    forEach: (funzione) => {
      docs.forEach(funzione);
    },
    docChanges: () =>
      docs.map((documento) => ({
        type: "added",
        doc: documento
      })),
    __sqlSnapshot: true
  };
}

/* ------------------------------------------------------------------ *
 * Chiamate al Worker
 * ------------------------------------------------------------------ */

async function tokenUtente() {
  try {
    return (await auth.currentUser?.getIdToken()) || "";
  } catch (errore) {
    return "";
  }
}

async function chiamaWorker(percorso, opzioni = {}) {
  const token = await tokenUtente();
  const intestazioni = { ...(opzioni.headers || {}) };
  if (token) {
    intestazioni.Authorization = `Bearer ${token}`;
  }
  let risposta;
  try {
    risposta = await fetch(`${WORKER_URL}${percorso}`, {
      ...opzioni,
      headers: intestazioni
    });
  } catch (errore) {
    const nuovo = new Error("Worker non raggiungibile.");
    nuovo.code = "unavailable";
    throw nuovo;
  }
  const testo = await risposta.text();
  let dati = null;
  try {
    dati = testo ? JSON.parse(testo) : null;
  } catch (errore) {
    dati = null;
  }
  if (!risposta.ok || dati?.ok === false) {
    const nuovo = new Error(
      dati?.error || `Errore dati (${risposta.status}).`
    );
    nuovo.code =
      risposta.status === 403
        ? "permission-denied"
        : risposta.status === 401
          ? "unauthenticated"
          : risposta.status === 404
            ? "not-found"
            : risposta.status === 409
              ? "already-exists"
              : "unknown";
    throw nuovo;
  }
  return dati;
}

async function leggiSql(riferimento) {
  if (riferimento.tipo === "doc") {
    const dati = await chiamaWorker(
      `/data/${riferimento.tabella}/${encodeURIComponent(
        riferimento.id
      )}`
    );
    return creaDocSnap(dati.riga);
  }
  const q = riferimento.q || {};
  const dati = await chiamaWorker(
    `/data/${riferimento.tabella}?q=${encodeURIComponent(
      JSON.stringify(q)
    )}`
  );
  return creaSnapshot(dati.righe || []);
}

/* ------------------------------------------------------------------ *
 * Letture
 * ------------------------------------------------------------------ */

export const getDocs = (riferimento) => {
  if (riferimento && riferimento.__sql) {
    return leggiSql(riferimento);
  }
  return firestore.getDocs(riferimento);
};

export const getDoc = (riferimento) => {
  if (riferimento && riferimento.__sql) {
    return leggiSql(riferimento);
  }
  return firestore.getDoc(riferimento);
};

/* ------------------------------------------------------------------ *
 * Ascolti: le collezioni Supabase si aggiornano subito dopo una
 * scrittura fatta da questa scheda e appena cambia la versione della
 * cache (per esempio dopo una modifica admin). Una richiesta leggera
 * resta in attesa della nuova versione; l'intervallo di 60 secondi
 * resta come controllo di riserva per le scritture degli altri utenti.
 * ------------------------------------------------------------------ */

const ascoltatori = new Map();
const ascoltatoriVersione = new Set();
let versioneConosciuta = null;
let controlloVersioneAttivo = false;

function svegliaAscoltatori(tabella) {
  const insieme = ascoltatori.get(tabella);
  if (!insieme) return;
  insieme.forEach((ascoltatore) => {
    ascoltatore();
  });
}

function numeroAscoltatori() {
  let totale = ascoltatoriVersione.size;
  ascoltatori.forEach((insieme) => {
    totale += insieme.size;
  });
  return totale;
}

function svegliaTuttiAscoltatori() {
  ascoltatori.forEach((insieme) => {
    insieme.forEach((ascoltatore) => {
      ascoltatore();
    });
  });
}

function svegliaAscoltatoriVersione() {
  ascoltatoriVersione.forEach((ascoltatore) => {
    try {
      ascoltatore();
    } catch (errore) {
      console.warn("Aggiornamento dati non riuscito:", errore);
    }
  });
}

async function attendiVersione(versione) {
  const controller =
    typeof AbortController !== "undefined"
      ? new AbortController()
      : null;
  const scadenza = controller
    ? setTimeout(() => controller.abort(), 35000)
    : null;
  try {
    const parametro = versione
      ? `?versione=${encodeURIComponent(versione)}`
      : "";
    const risposta = await fetch(
      `${WORKER_URL}/data/attendi${parametro}`,
      {
        method: "GET",
        cache: "no-store",
        signal: controller?.signal
      }
    );
    if (!risposta.ok) {
      throw new Error("Versione non disponibile.");
    }
    return await risposta.json();
  } finally {
    if (scadenza) clearTimeout(scadenza);
  }
}

async function cicloVersione() {
  if (controlloVersioneAttivo) return;
  controlloVersioneAttivo = true;
  try {
    while (numeroAscoltatori() > 0) {
      let esito = null;
      try {
        esito = await attendiVersione(versioneConosciuta);
      } catch (errore) {
        await new Promise((risolvi) => setTimeout(risolvi, 3000));
        continue;
      }
      const nuova =
        typeof esito?.versione === "string"
          ? esito.versione
          : "";
      if (!nuova) {
        await new Promise((risolvi) => setTimeout(risolvi, 3000));
        continue;
      }
      if (nuova !== versioneConosciuta) {
        const primaVersione = versioneConosciuta === null;
        versioneConosciuta = nuova;
        svegliaTuttiAscoltatori();
        if (!primaVersione) {
          svegliaAscoltatoriVersione();
        }
      }
    }
  } finally {
    controlloVersioneAttivo = false;
  }
}

function avviaControlloVersione() {
  if (!controlloVersioneAttivo && numeroAscoltatori() > 0) {
    cicloVersione();
  }
}

/*
 * Avvisa chi legge i dati con getDocs (feed, commenti, like) quando
 * cambia la versione: quei dati non hanno un ascoltatore onSnapshot.
 */
export const onVersioneCambiata = (callback) => {
  if (typeof callback !== "function") return () => {};
  ascoltatoriVersione.add(callback);
  avviaControlloVersione();
  return () => {
    ascoltatoriVersione.delete(callback);
  };
};

function avviaAscolto(riferimento, onNext, onError) {
  let attivo = true;
  let inCorso = false;
  let rileggiDopo = false;
  let ultimaFirma = null;
  let timer = null;

  const leggi = async (forza = false) => {
    if (!attivo) return;
    if (
      !forza &&
      typeof document !== "undefined" &&
      document.hidden
    ) {
      return;
    }
    if (inCorso) {
      if (forza) rileggiDopo = true;
      return;
    }
    inCorso = true;
    try {
      const snapshot = await leggiSql(riferimento);
      const firma =
        riferimento.tipo === "doc"
          ? JSON.stringify(
              snapshot.exists() ? snapshot.data() : null
            )
          : JSON.stringify(
              snapshot.docs.map((documento) => ({
                id: documento.id,
                ...documento.data()
              }))
            );
      if (forza || firma !== ultimaFirma) {
        ultimaFirma = firma;
        if (attivo) onNext(snapshot);
      }
    } catch (errore) {
      if (attivo && onError) onError(errore);
    } finally {
      inCorso = false;
      if (rileggiDopo && attivo) {
        rileggiDopo = false;
        leggi(true);
      }
    }
  };

  const sveglia = () => {
    if (attivo) leggi(true);
  };
  const alRitorno = () => {
    if (
      attivo &&
      (typeof document === "undefined" || !document.hidden)
    ) {
      leggi(false);
    }
  };

  let insieme = ascoltatori.get(riferimento.tabella);
  if (!insieme) {
    insieme = new Set();
    ascoltatori.set(riferimento.tabella, insieme);
  }
  insieme.add(sveglia);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", alRitorno);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("focus", alRitorno);
  }
  timer = setInterval(() => leggi(false), INTERVALLO_ASCOLTO_MS);
  avviaControlloVersione();
  leggi(true);

  return () => {
    attivo = false;
    clearInterval(timer);
    if (typeof document !== "undefined") {
      document.removeEventListener(
        "visibilitychange",
        alRitorno
      );
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", alRitorno);
    }
    insieme.delete(sveglia);
  };
}

export const onSnapshot = (riferimento, ...resto) => {
  if (!riferimento || !riferimento.__sql) {
    return firestore.onSnapshot(riferimento, ...resto);
  }
  let onNext;
  let onError;
  if (typeof resto[0] === "function") {
    onNext = resto[0];
    onError = resto[1];
  } else {
    onNext = resto[1];
    onError = resto[2];
  }
  return avviaAscolto(riferimento, onNext, onError);
};

/* ------------------------------------------------------------------ *
 * Scritture
 * ------------------------------------------------------------------ */

export const serverTimestamp = () => ({
  __sentinella: "serverTimestamp"
});

export const arrayUnion = (...valori) => ({
  __sentinella: "arrayUnion",
  valori
});

export const arrayRemove = (...valori) => ({
  __sentinella: "arrayRemove",
  valori
});

export const increment = (valore) => ({
  __sentinella: "incremento",
  valore
});

/* Converte le sentinelle nel formato del Worker Supabase. */
function perWorker(valore) {
  if (Array.isArray(valore)) return valore.map(perWorker);
  if (valore && typeof valore === "object") {
    if (valore.__sentinella === "serverTimestamp") {
      return { __operazione: "serverTimestamp" };
    }
    if (valore.__sentinella === "arrayUnion") {
      return {
        __operazione: "arrayUnion",
        valori: valore.valori.map(perWorker)
      };
    }
    if (valore.__sentinella === "arrayRemove") {
      return {
        __operazione: "arrayRemove",
        valori: valore.valori.map(perWorker)
      };
    }
    if (valore.__sentinella === "incremento") {
      return {
        __operazione: "incremento",
        valore: valore.valore
      };
    }
    const risultato = {};
    for (const [chiave, contenuto] of Object.entries(valore)) {
      risultato[chiave] = perWorker(contenuto);
    }
    return risultato;
  }
  return valore;
}

/* Converte le sentinelle nelle funzioni vere di Firestore. */
function perFirestore(valore) {
  if (Array.isArray(valore)) return valore.map(perFirestore);
  if (valore && typeof valore === "object") {
    if (valore.__sentinella === "serverTimestamp") {
      return firestore.serverTimestamp();
    }
    if (valore.__sentinella === "arrayUnion") {
      return firestore.arrayUnion(...valore.valori);
    }
    if (valore.__sentinella === "arrayRemove") {
      return firestore.arrayRemove(...valore.valori);
    }
    if (valore.__sentinella === "incremento") {
      return firestore.increment(valore.valore);
    }
    const risultato = {};
    for (const [chiave, contenuto] of Object.entries(valore)) {
      risultato[chiave] = perFirestore(contenuto);
    }
    return risultato;
  }
  return valore;
}

async function scriviSql(payload) {
  const dati = await chiamaWorker("/data/write", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  svegliaAscoltatori(payload.tabella);
  return dati;
}

export const addDoc = (riferimento, dati) => {
  if (riferimento && riferimento.__sql) {
    return scriviSql({
      tabella: riferimento.tabella,
      operazione: "add",
      dati: perWorker(dati)
    }).then((risultato) => ({
      __sql: true,
      tipo: "doc",
      tabella: riferimento.tabella,
      id: risultato.id
    }));
  }
  return firestore.addDoc(
    riferimento,
    perFirestore(dati)
  );
};

export const setDoc = (riferimento, dati, opzioni) => {
  if (riferimento && riferimento.__sql) {
    return scriviSql({
      tabella: riferimento.tabella,
      operazione: "set",
      id: riferimento.id,
      merge: Boolean(opzioni?.merge),
      dati: perWorker(dati)
    });
  }
  return firestore.setDoc(
    riferimento,
    perFirestore(dati),
    opzioni
  );
};

export const updateDoc = (riferimento, dati) => {
  if (riferimento && riferimento.__sql) {
    return scriviSql({
      tabella: riferimento.tabella,
      operazione: "update",
      id: riferimento.id,
      dati: perWorker(dati)
    });
  }
  return firestore.updateDoc(
    riferimento,
    perFirestore(dati)
  );
};

export const deleteDoc = (riferimento) => {
  if (riferimento && riferimento.__sql) {
    return scriviSql({
      tabella: riferimento.tabella,
      operazione: "delete",
      id: riferimento.id
    });
  }
  return firestore.deleteDoc(riferimento);
};

/*
 * Transazioni: le scritture Supabase vengono messe in coda ed
 * eseguite appena la transazione Firestore (se serve) e' riuscita.
 */
export const runTransaction = (db, funzione) =>
  firestore.runTransaction(db, async (transazioneReale) => {
    const inSospeso = [];
    const transazione = {
      get: (riferimento) =>
        riferimento?.__sql
          ? getDoc(riferimento)
          : transazioneReale.get(riferimento),
      set: (riferimento, dati, opzioni) => {
        if (riferimento?.__sql) {
          inSospeso.push({
            tipo: "set",
            riferimento,
            dati,
            opzioni
          });
          return transazione;
        }
        transazioneReale.set(
          riferimento,
          perFirestore(dati),
          opzioni
        );
        return transazione;
      },
      update: (riferimento, dati) => {
        if (riferimento?.__sql) {
          inSospeso.push({
            tipo: "update",
            riferimento,
            dati
          });
          return transazione;
        }
        transazioneReale.update(
          riferimento,
          perFirestore(dati)
        );
        return transazione;
      },
      delete: (riferimento) => {
        if (riferimento?.__sql) {
          inSospeso.push({
            tipo: "delete",
            riferimento
          });
          return transazione;
        }
        transazioneReale.delete(riferimento);
        return transazione;
      }
    };

    const risultato = await funzione(transazione);

    for (const operazione of inSospeso) {
      if (operazione.tipo === "set") {
        await setDoc(
          operazione.riferimento,
          operazione.dati,
          operazione.opzioni
        );
      } else if (operazione.tipo === "update") {
        await updateDoc(
          operazione.riferimento,
          operazione.dati
        );
      } else {
        await deleteDoc(operazione.riferimento);
      }
    }

    return risultato;
  });

export { getFirestore } from "firebase/firestore";
