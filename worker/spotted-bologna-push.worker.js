const encoder = new TextEncoder();

/*
 * Instagram: versione dell'API e giorni dopo i quali il token di
 * accesso (valido 60 giorni) viene rinnovato dal cron.
 */
const VERSIONE_API_INSTAGRAM = "v27.0";
const GIORNI_PRIMA_DEL_RINNOVO = 40;
const ENDPOINT_BUFFER = "https://api.buffer.com";

/*
 * IA per i contenuti Instagram. La via predefinita e' gratuita: usa il
 * binding Workers AI di Cloudflare (nessuna chiave, nessuna carta, solo
 * l'allocazione giornaliera del piano Free). L'endpoint OpenAI-compatibile
 * con chiave resta un'alternativa facoltativa.
 */
const AI_CHAT_URL =
  "https://freebuff.com/api/v1/paid/chat/completions";
const AI_MODELLO_PREDEFINITO =
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MASSIMO_BOZZE_PER_RICHIESTA = 5;
const CRON_VERIFICA_MODERAZIONE = "17 5 * * *";

/*
 * Le skill sono le istruzioni di scrittura che l'IA deve seguire: sono
 * le stesse SKILL.md fornite dall'admin, riportate qui perche' il
 * Worker non legge file. Dal pannello si possono attivare o spegnere.
 */
const SKILL_INSTAGRAM = [
  {
    id: "ig-viral",
    nome: "Ricerca contenuti virali",
    descrizione:
      "Trova cosa funziona adesso nel settore, con rapporti di performance rispetto alla media dell'account.",
    attivaPredefinita: true,
    istruzioni:
      "Studia un piccolo campione di account diretti, adiacenti e piu' grandi. Le views da sole non bastano: usa il multiplo rispetto alla mediana recente dell'account (sopra 3x segnale forte, sotto 1.5x quasi normale). Per ogni esempio annota account, dimensione pubblico, mediana, views, hook, primo testo, durata, CTA e fonte. Riporta formule ricorrenti, differenze tra vincenti e baseline e 3 direzioni originali. Non copiare script altrui."
  },
  {
    id: "ig-plan",
    nome: "Piano settimanale",
    descrizione:
      "Costruisce un calendario di una settimana con pilastri, formati e obiettivi.",
    attivaPredefinita: true,
    istruzioni:
      "Pianifica sulla capacita' reale di produzione. Scegli 3-5 pilastri di contenuto e assegna a ogni post un obiettivo: reach, fiducia, prova, conversazione o conversione. Per ogni voce indica giorno, formato, tema, hook, prova necessaria, CTA e possibilita' di riuso. Non inventare orari di pubblicazione ottimali."
  },
  {
    id: "ig-repurpose",
    nome: "Riuso di contenuti lunghi",
    descrizione:
      "Trasforma un contenuto lungo in piu' contenuti autonomi per la settimana.",
    attivaPredefinita: true,
    istruzioni:
      "Estrai idee distinte, non pezzi tagliati. Ogni contenuto deve reggersi da solo per chi non ha visto la fonte. Conserva fatti e citazioni, non inventare esempi. Varia hook e angoli per non sembrare ripetitivo."
  },
  {
    id: "ig-caption",
    nome: "Descrizione del post",
    descrizione:
      "Scrive la caption: primi 125 caratteri utili, apertura concreta, un solo invito.",
    attivaPredefinita: true,
    istruzioni:
      "Scrivi caption che guadagnano il tap. I primi 125 caratteri devono funzionare da soli. Apri con una riga concreta, mai con 'nuovo post' o 'sono felice di condividere'. Usa la voce dell'utente, conserva i fatti, non inventare numeri. Preferisci termini di ricerca naturali dentro le frasi. Un solo invito all'azione. Hashtag contenuti."
  },
  {
    id: "ig-human",
    nome: "Scrittura naturale",
    descrizione:
      "Toglie il tono artificiale e le frasi fatte, senza cambiare i fatti.",
    attivaPredefinita: true,
    istruzioni:
      "Conserva fatti, nomi, numeri e significato. Elimina caratteri Unicode invisibili, frasi fatte, simmetria eccessiva, enfasi finta e linguaggio da 'creator'. Niente trattini lunghi inutili. Obiettivo: testo naturale, scritto come si parla. Non promettere di aggirare rilevatori."
  },
  {
    id: "ig-carousel",
    nome: "Carosello",
    descrizione:
      "Trasforma un'idea in un carosello da 5-10 slide. Al momento non pubblicabile dall'app.",
    attivaPredefinita: false,
    istruzioni:
      "5-10 slide. La prima e' una promessa, non un titolo. La seconda deve premiare subito lo swipe. Ogni slide si capisce a colpo d'occhio e fa un passo avanti. Per ogni slide: titolo, testo, direzione visiva. Testo minimo per il telefono. Chiudi con un solo invito."
  },
  {
    id: "ig-reel",
    nome: "Reel",
    descrizione:
      "Scrive un Reel con tre hook, script parlato e tempi. Richiede video per la pubblicazione.",
    attivaPredefinita: false,
    istruzioni:
      "Parti da un'idea vera e specifica. Scrivi tre hook davvero diversi tra loro, con hook parlato e hook a schermo (max sei parole), poi valuta ciascuno 0-100 su lunghezza, specificita', posta in gioco, front-loading e indirizzo al pubblico. Script: hook 0-2s, contesto 2-7s, un'idea per battuta, ultimi 3s payoff e un solo invito. 15-45 secondi, linguaggio parlato."
  },
  {
    id: "ig-story",
    nome: "Storie",
    descrizione:
      "Pianifica una sequenza di Storie con sticker usati solo se servono.",
    attivaPredefinita: false,
    istruzioni:
      "3-7 frame. Il primo cattura l'attenzione, quelli centrali aggiungono contesto o prova, l'ultimo chiede una sola azione. Usa sticker solo con un compito preciso: sondaggio per partecipare, domanda per ricerca, quiz per interazione, link per l'azione. Niente funnel in DM senza consenso."
  },
  {
    id: "ig-profile",
    nome: "Audit del profilo",
    descrizione:
      "Valuta nome, bio, CTA, in evidenza e post fissati del profilo.",
    attivaPredefinita: false,
    istruzioni:
      "Valuta su 100: chiarezza identita', specificita' del pubblico, proposta di valore, prova, ricercabilita', CTA, chiarezza del link, coerenza visiva, post fissati, in evidenza, fiducia e attrito. Se mancano informazioni segna 'sconosciuto' invece di indovinare. Restituisci priorita' di intervento e 2-3 bio alternative."
  },
  {
    id: "ig-audit",
    nome: "Analisi dei risultati",
    descrizione:
      "Legge i risultati reali dei post pubblicati e dice cosa ripetere, testare o fermare.",
    attivaPredefinita: false,
    istruzioni:
      "Usa dati reali. Normalizza: views e reach rispetto alla baseline dell'account, salvataggi e condivisioni per reach, follow per reach, retention per i video. Non confrontare views grezze tra account diversi. Per ogni post identifica hook, promessa, formato, prova, ritmo, CTA e risultato. Separa evidenza e ipotesi. Chiudi con ripeti, testa, ferma e un prossimo esperimento."
  }
];

const SKILL_ATTIVE_PREDEFINITE = SKILL_INSTAGRAM
  .filter((skill) => skill.attivaPredefinita)
  .map((skill) => skill.id);

/*
 * Converte una stringa o un ArrayBuffer nel formato Base64 URL-safe
 * richiesto dai JWT.
 */
function base64UrlEncode(input) {
  let bytes;

  if (typeof input === "string") {
    bytes = encoder.encode(input);
  } else {
    bytes = new Uint8Array(input);
  }

  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/*
 * Converte la chiave privata PEM del service account
 * in un formato utilizzabile dalla Web Crypto API.
 */
function pemToArrayBuffer(pem) {
  const base64 = pem
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes.buffer;
}

/*
 * Crea il JWT firmato del service account.
 */
async function creaJwtServiceAccount(serviceAccount) {
  const adesso = Math.floor(Date.now() / 1000);

  const header = {
    alg: "RS256",
    typ: "JWT",
    kid: serviceAccount.private_key_id
  };

  const payload = {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: adesso,
    exp: adesso + 3600,
    scope: [
      "https://www.googleapis.com/auth/firebase.messaging",
      "https://www.googleapis.com/auth/datastore"
    ].join(" ")
  };

  const headerEncoded = base64UrlEncode(
    JSON.stringify(header)
  );

  const payloadEncoded = base64UrlEncode(
    JSON.stringify(payload)
  );

  const contenutoDaFirmare =
    `${headerEncoded}.${payloadEncoded}`;

  const chiavePrivata =
    await crypto.subtle.importKey(
      "pkcs8",
      pemToArrayBuffer(
        serviceAccount.private_key
      ),
      {
        name: "RSASSA-PKCS1-v1_5",
        hash: "SHA-256"
      },
      false,
      ["sign"]
    );

  const firma = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    chiavePrivata,
    encoder.encode(contenutoDaFirmare)
  );

  return (
    `${contenutoDaFirmare}.` +
    `${base64UrlEncode(firma)}`
  );
}

/*
 * Ottiene un token OAuth Google utilizzabile sia per FCM
 * sia per Firestore.
 */
/*
 * Il token OAuth di Google dura un'ora: riutilizzarlo evita una
 * richiesta per ogni notifica. Serve perche' i riepiloghi mandano un
 * messaggio a ogni iscritto e il piano gratuito di Workers consente
 * poche sotto-richieste per esecuzione.
 */
const cacheAccessToken = new Map();

async function ottieniAccessToken(serviceAccount) {
  const chiave =
    serviceAccount?.client_email || "default";

  const salvato =
    cacheAccessToken.get(chiave);

  if (
    salvato &&
    salvato.scadenza > Date.now() + 60000
  ) {
    return salvato.token;
  }

  const jwt =
    await creaJwtServiceAccount(serviceAccount);

  const risposta = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type:
          "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt
      })
    }
  );

  const risultato = await risposta.json();

  if (
    !risposta.ok ||
    !risultato.access_token
  ) {
    console.error(
      "Errore OAuth Google:",
      risultato
    );

    throw new Error(
      "Impossibile ottenere il token OAuth Google."
    );
  }

  const durata =
    Number(risultato.expires_in) || 3600;

  cacheAccessToken.set(chiave, {
    token: risultato.access_token,
    scadenza:
      Date.now() + durata * 1000
  });

  return risultato.access_token;
}

/*
 * Legge il Firebase ID token dall'header Authorization.
 */
function leggiBearerToken(request) {
  const authorization =
    request.headers.get("Authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    return null;
  }

  return authorization.slice(7).trim();
}

/*
 * Verifica il Firebase ID token ricevuto dal frontend.
 */
async function verificaFirebaseIdToken(
  idToken,
  env
) {
  const endpoint =
    "https://identitytoolkit.googleapis.com/v1/" +
    "accounts:lookup" +
    `?key=${env.FIREBASE_WEB_API_KEY}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      idToken
    })
  });

  const risultato = await risposta.json();

  if (
    !risposta.ok ||
    !Array.isArray(risultato.users) ||
    !risultato.users[0]?.localId
  ) {
    console.error(
      "Firebase ID token non valido:",
      risultato
    );

    throw new Error(
      "Sessione Firebase non valida o scaduta."
    );
  }

  return {
    uid: risultato.users[0].localId,
    email: risultato.users[0].email || null
  };
}

/*
 * Converte i valori restituiti dalla REST API di Firestore.
 */
function valoreFirestore(campo) {
  if (!campo) {
    return null;
  }

  if ("stringValue" in campo) {
    return campo.stringValue;
  }

  if ("booleanValue" in campo) {
    return campo.booleanValue;
  }

  if ("integerValue" in campo) {
    return Number(campo.integerValue);
  }

  if ("doubleValue" in campo) {
    return Number(campo.doubleValue);
  }

  if ("timestampValue" in campo) {
    return campo.timestampValue;
  }

  return null;
}

/*
 * Legge un campo Firestore di tipo array di stringhe.
 */
function listaFirestore(campo) {
  const valori = campo?.arrayValue?.values;

  if (!Array.isArray(valori)) {
    return null;
  }

  return valori
    .map(valoreFirestore)
    .filter(
      (valore) => typeof valore === "string"
    );
}

/*
 * Recupera il documento Firestore dell'utente autenticato.
 *
 * Usa il Firebase ID token, quindi questa richiesta
 * rispetta le Firestore Security Rules.
 */
async function recuperaUtenteFirestore(
  uid,
  idToken,
  env,
  giaRiprovato = false
) {
  /*
   * Dopo la migrazione il profilo (e il ruolo) vive su Supabase.
   * L'uid e' gia' stato verificato da Firebase Authentication: la
   * lettura con la chiave del Worker resta sicura.
   */
  const riga = await supabaseLeggiPerId(
    env,
    "users",
    uid
  ).catch((errore) => {
    console.error("Errore lettura utente Supabase:", errore);
    return null;
  });

  if (!riga?.data) {
    throw new Error(
      "Impossibile verificare il profilo dell'utente (profilo mancante)."
    );
  }

  const ruolo = riga.data.role || null;

  return {
    uid,
    role: ruolo,
    isAdmin: ruolo === "admin",
    admin: ruolo === "admin",
    nickname: String(riga.data.nickname || "")
  };
}

const RUOLI_UTENTE = new Set([
  "user",
  "collaboratore",
  "moderatore",
  "admin"
]);

/*
 * Controlla se il profilo appartiene a un amministratore.
 */
function utenteAmministratore(profilo) {
  // Solo role === "admin", coerente con isAdmin() delle regole Firestore.
  // I campi isAdmin/admin NON vanno considerati: un utente potrebbe
  // scriverli sul proprio profilo.
  return profilo?.role === "admin";
}

/* Admin e moderatori: gestiscono pending, richieste e approvazioni. */
function utenteModeratore(profilo) {
  return (
    profilo?.role === "admin" ||
    profilo?.role === "moderatore"
  );
}

/* Admin, moderatori e collaboratori: possono usare il Centro eventi. */
function utenteEventi(profilo) {
  return (
    profilo?.role === "admin" ||
    profilo?.role === "moderatore" ||
    profilo?.role === "collaboratore"
  );
}

/*
 * Recupera tutti i token push attivi di un determinato utente.
 *
 * Questa richiesta usa il token OAuth del service account.
 */
async function recuperaTokenUtente({
  env,
  recipientUserId,
  accessToken
}) {
  const carica = async () => {
    const endpoint =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
      `documents/users/` +
      `${encodeURIComponent(recipientUserId)}/pushTokens`;

    const risposta = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (risposta.status === 404) {
      return [];
    }

    const risultato = await risposta.json();

    if (!risposta.ok) {
      console.error(
        "Errore lettura pushTokens:",
        risultato
      );

      throw new Error(
        "Impossibile recuperare i dispositivi del destinatario."
      );
    }

    const documenti = risultato.documents || [];

    await incrementaUsoFirestore(
      env,
      "letture",
      documenti.length,
      "pushTokens"
    );

    return documenti
      .map((documento) => {
        const fields = documento.fields || {};

        return {
          documentName: documento.name,
          token: valoreFirestore(fields.token),
          enabled: valoreFirestore(fields.enabled)
        };
      })
      .filter((elemento) => {
        return (
          typeof elemento.token === "string" &&
          elemento.token.trim() !== "" &&
          elemento.enabled !== false
        );
      });
  };

  return leggiConCacheTTLFirestore(
    env,
    `pushTokens:${recipientUserId}`,
    60000,
    carica,
    "pushTokens"
  );
}

/*
 * Elimina da Firestore un token che FCM ha dichiarato
 * definitivamente non valido.
 */
async function eliminaTokenScaduto({
  documentName,
  accessToken
}) {
  const endpoint =
    `https://firestore.googleapis.com/v1/` +
    `${documentName}`;

  const risposta = await fetch(endpoint, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (
    !risposta.ok &&
    risposta.status !== 404
  ) {
    console.error(
      "Impossibile eliminare il token scaduto:",
      await risposta.text()
    );
  }
}

/*
 * Determina se l'errore restituito da FCM
 * indica che il token deve essere eliminato.
 */
function tokenFCMNonValido(risultato) {
  const dettaglioFCM =
    risultato?.error?.details?.find(
      (dettaglio) =>
        dettaglio["@type"] ===
        "type.googleapis.com/google.firebase.fcm.v1.FcmError"
    );

  const codice =
    dettaglioFCM?.errorCode || "";

  /*
   * Solo questi due errori indicano davvero un token inutilizzabile.
   * INVALID_ARGUMENT invece segnala spesso un problema del messaggio:
   * eliminare il token in quel caso faceva sparire in silenzio i
   * dispositivi (telefono compreso) e non ricevevano piu' nulla.
   */
  return (
    codice === "UNREGISTERED" ||
    codice === "SENDER_ID_MISMATCH"
  );
}

/*
 * Trasforma un percorso interno in un indirizzo assoluto.
 */
function creaUrlAssoluto(percorso, env) {
  const origine =
    env.APP_URL ||
    env.ALLOWED_ORIGIN ||
    "http://localhost:3000";

  try {
    if (
      typeof percorso === "string" &&
      (
        percorso.startsWith("https://") ||
        percorso.startsWith("http://")
      )
    ) {
      return percorso;
    }

    return new URL(
      typeof percorso === "string"
        ? percorso
        : "/",
      origine
    ).href;
  } catch {
    return new URL("/", origine).href;
  }
}

/*
 * Invia una singola notifica a un singolo token FCM.
 */
async function inviaPush({
  env,
  token,
  title,
  body,
  url,
  notificationId,
  postId,
  accessToken
}) {
  let tokenOAuth = accessToken;

  if (!tokenOAuth) {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    tokenOAuth =
      await ottieniAccessToken(serviceAccount);
  }

  const endpoint =
    `https://fcm.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/messages:send`;

  /*
   * Se la notifica riguarda uno spotted, il clic deve portare su quello
   * spotted e non sulla home: l'app legge ?spotted=<id> e scorre fino
   * alla card. La home resta il ripiego quando l'URL e' già esplicito.
   */
  const destinazione =
    postId &&
    (!url || url === "/")
      ? `/?spotted=${encodeURIComponent(postId)}`
      : url;

  const urlAssoluto =
    creaUrlAssoluto(destinazione, env);

  /*
   * FCM accetta come destinazione del clic solo URL HTTPS: se APP_URL
   * non e' configurato finisce qui un indirizzo http (o localhost) che
   * farebbe fallire l'intero invio con INVALID_ARGUMENT anche su
   * telefono. Meglio ometterlo.
   */
  const linkSicuro =
    typeof urlAssoluto === "string" &&
    urlAssoluto.startsWith("https://")
      ? urlAssoluto
      : null;

  /*
   * Messaggio volutamente data-only: la notifica viene mostrata dal
   * service worker con showNotification. Affidarsi alla visualizzazione
   * automatica del payload "notification" lascia alcuni telefoni,
   * soprattutto iOS/PWA, senza avviso pur avendo ricevuto la push.
   */
  const webpush = {
    /*
     * Urgenza alta: con la priorita' normale Android puo' rimandare
     * la consegna finche' il telefono non esce dalla modalita' doze,
     * e la notifica sembra non arrivare mai. La TTL tiene il messaggio
     * in coda per un giorno se il dispositivo e' spento.
     */
    headers: {
      Urgency: "high",
      TTL: "86400"
    }
  };

  if (linkSicuro) {
    webpush.fcm_options = {
      link: linkSicuro
    };
  }

  const messaggio = {
    message: {
      token,

      data: {
        title,
        body,
        url: linkSicuro || "/",
        notificationId:
          notificationId || "",
        postId:
          postId || ""
      },

      webpush
    }
  };

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenOAuth}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(messaggio)
  });

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore invio FCM:",
      risultato
    );

    const errore = new Error(
      risultato.error?.message ||
      "FCM ha rifiutato il messaggio."
    );

    errore.fcmResult = risultato;
    errore.fcmStatus = risposta.status;

    throw errore;
  }

  return risultato;
}

/*
 * Invia la notifica a tutti i dispositivi registrati
 * dal destinatario.
 */
async function inviaPushAUtente({
  env,
  recipientUserId,
  title,
  body,
  url,
  notificationId,
  postId,
  accessToken: accessTokenPassato
}) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );

  const accessToken =
    accessTokenPassato ||
    (await ottieniAccessToken(serviceAccount));

  const dispositivi =
    await recuperaTokenUtente({
      env,
      recipientUserId,
      accessToken
    });

  if (dispositivi.length === 0) {
    return {
      success: true,
      totalDevices: 0,
      sent: 0,
      failed: 0,
      removedTokens: 0,
      results: []
    };
  }

  const risultati = [];

  let inviati = 0;
  let falliti = 0;
  let tokenEliminati = 0;

  for (const dispositivo of dispositivi) {
    try {
      const risultato = await inviaPush({
        env,
        token: dispositivo.token,
        title,
        body,
        url,
        notificationId,
        postId,
        accessToken
      });

      inviati += 1;

      risultati.push({
        success: true,
        messageId: risultato.name
      });
    } catch (errore) {
      falliti += 1;

      const tokenNonValido =
        tokenFCMNonValido(
          errore.fcmResult
        );

      if (tokenNonValido) {
        await eliminaTokenScaduto({
          documentName:
            dispositivo.documentName,
          accessToken
        });

        tokenEliminati += 1;
      }

      risultati.push({
        success: false,
        removed: tokenNonValido,
        error: errore.message
      });
    }
  }

  return {
    success:
      inviati > 0 ||
      dispositivi.length === 0,
    totalDevices: dispositivi.length,
    sent: inviati,
    failed: falliti,
    removedTokens: tokenEliminati,
    results: risultati
  };
}

/*
 * Controlla se l'origine rientra nell'elenco ALLOWED_ORIGIN
 * (una o piu' origini separate da virgola).
 */
function origineInElenco(origin, env) {
  const elenco = String(
    env.ALLOWED_ORIGIN || ""
  )
    .split(",")
    .map((voce) =>
      voce.trim().replace(/\/$/, "")
    )
    .filter(Boolean);

  if (elenco.length === 0) {
    return true;
  }

  const originePulita = String(
    origin || ""
  ).replace(/\/$/, "");

  return elenco.includes(originePulita);
}

/*
 * Header CORS.
 *
 * Il Worker risponde sempre all'origine che ha effettuato la richiesta:
 * gli endpoint sono protetti dal Firebase ID token nell'header
 * Authorization e non da cookie di sessione, quindi un sito terzo non
 * puo' impersonare l'utente. Vincolare l'origine bloccherebbe soltanto
 * il sito vero quando cambia indirizzo (dominio nuovo, Pages, IP di
 * prova da telefono) facendo fallire in silenzio notifiche e conteggio
 * iscritti: ALLOWED_ORIGIN resta come elenco di riferimento e finisce
 * nei log quando arriva un'origine diversa.
 */
function creaHeadersCors(origin, env) {
  const origineRisposta =
    typeof origin === "string" &&
    /^https?:\/\/[^\s]+$/.test(origin)
      ? origin
      : env.ALLOWED_ORIGIN;

  return {
    "Access-Control-Allow-Origin":
      origineRisposta,
    "Access-Control-Allow-Methods":
      "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Ospite-Id",
    "Content-Type":
      "application/json",
    "Vary":
      "Origin"
  };
}

/*
 * Crea una risposta JSON uniforme.
 */
function rispostaJson(
  dati,
  status,
  origin,
  env
) {
  return new Response(
    JSON.stringify(dati),
    {
      status,
      headers:
        creaHeadersCors(origin, env)
    }
  );
}

/*
 * Worker principale.
 */

async function leggiDocumentoConServiceAccount({
  env,
  percorso,
  accessToken
}) {
  const bersaglio = percorsoSupabase(percorso);
  if (bersaglio && bersaglio.id) {
    const riga = await supabaseLeggiPerId(
      env,
      bersaglio.tabella,
      bersaglio.id
    ).catch((errore) => {
      console.error("Errore lettura documento Supabase:", errore);
      throw new Error(
        "Impossibile leggere il documento Supabase."
      );
    });
    if (!riga) return null;
    return documentoDaRiga(env, bersaglio.tabella, riga);
  }

  const fonte =
    String(percorso || "").split("/")[0] || "documenti";

  if (percorsoInCacheDocumento(percorso)) {
    return leggiDocumentoFirestoreConCache(
      env,
      percorso,
      () =>
        leggiDocumentoFirestoreDiretto({
          env,
          accessToken,
          percorso,
          fonte
        }),
      fonte
    );
  }

  const collezione = percorsoCollezioneDocumento(percorso);

  if (
    collezione &&
    COLLEZIONI_FIRESTORE_IN_CACHE.has(collezione)
  ) {
    return leggiDocumentoDaCollezioneInCache({
      env,
      accessToken,
      percorso,
      fonte
    });
  }

  return leggiDocumentoFirestoreDiretto({
    env,
    accessToken,
    percorso,
    fonte
  });
}

/*
 * Cache Firestore su D1 (Cloudflare, piano gratuito).
 *
 * Eventi, categorie e utilizzo giornaliero cambiano poco: si leggono
 * da Firestore una volta e restano in D1 finche' una scrittura del
 * Worker non li segna come "sporchi". Alla richiesta successiva si
 * ricaricano una volta sola, poi tornano in cache. Se Firestore non
 * risponde (per esempio quota esaurita), si usa l'ultima copia Buona.
 */
const COLLEZIONI_FIRESTORE_IN_CACHE = new Set([
  "eventi",
  "eventiCategorie",
  "eventiCategorieEliminate",
  "config",
  "riverPrefs",
  "luoghiEventi"
]);
const DIMENSIONE_BLOCCO_CACHE = 400000;
let tabellaCachePronta = false;
let tabellaUsoServiziPronta = false;

/*
 * Contatori giornalieri dei consumi Firestore tracciati dal Worker.
 * Vivono su D1 (piano gratuito), cosi' la dashboard puo' mostrare
 * anche letture, scritture ed eliminazioni senza chiamare API a pagamento.
 */
async function assicuraTabellaUsoServizi(env) {
  if (tabellaUsoServiziPronta || !env.VERSIONE_DB) return;
  try {
    await env.VERSIONE_DB.prepare(
      "CREATE TABLE IF NOT EXISTS uso_servizi (" +
        "giorno TEXT NOT NULL, " +
        "chiave TEXT NOT NULL, " +
        "valore INTEGER NOT NULL DEFAULT 0, " +
        "PRIMARY KEY (giorno, chiave))"
    ).run();
    tabellaUsoServiziPronta = true;
  } catch (errore) {
    console.warn(
      "Tabella uso servizi non pronta:",
      errore?.message || errore
    );
  }
}

function etichettaFonteUso(chiave, fonte) {
  const pulita = String(fonte || "")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

  if (!pulita) return "";
  if (chiave === "letture") return `letture:${pulita}`;
  if (chiave === "letture_cache") return `cache:${pulita}`;
  return "";
}

async function incrementaUsoFirestore(
  env,
  chiave,
  quantita = 1,
  fonte = ""
) {
  if (!env?.VERSIONE_DB || !chiave) return;
  const valore = Math.max(0, Math.trunc(Number(quantita) || 0));
  if (valore <= 0) return;
  await assicuraTabellaUsoServizi(env);
  try {
    const giorno = dataChiaveItalia(new Date());
    const domandaUpsert = env.VERSIONE_DB.prepare(
      "INSERT INTO uso_servizi (giorno, chiave, valore) " +
        "VALUES (?, ?, ?) " +
        "ON CONFLICT(giorno, chiave) DO UPDATE SET " +
        "valore = valore + excluded.valore"
    );
    const etichetta = etichettaFonteUso(chiave, fonte);

    if (etichetta) {
      await env.VERSIONE_DB.batch([
        domandaUpsert.bind(giorno, chiave, valore),
        domandaUpsert.bind(giorno, etichetta, valore)
      ]);
    } else {
      await domandaUpsert.bind(giorno, chiave, valore).run();
    }
  } catch (errore) {
    console.warn(
      "Uso Firestore non contato:",
      errore?.message || errore
    );
  }
}

async function leggiUsoFirestore(env) {
  const vuoto = {
    letture: 0,
    scritture: 0,
    eliminazioni: 0,
    lettureCache: 0
  };
  if (!env?.VERSIONE_DB) return vuoto;
  await assicuraTabellaUsoServizi(env);
  try {
    const giorno = dataChiaveItalia(new Date());
    const risultato = await env.VERSIONE_DB.prepare(
      "SELECT chiave, valore FROM uso_servizi WHERE giorno = ?"
    )
      .bind(giorno)
      .all();
    const mappa = new Map(
      (risultato?.results || []).map((riga) => [
        String(riga.chiave),
        Number(riga.valore) || 0
      ])
    );
    const fonti = {};
    const cacheFonti = {};

    mappa.forEach((valore, chiave) => {
      if (valore <= 0) return;
      if (chiave.startsWith("letture:")) {
        fonti[chiave.slice("letture:".length)] = valore;
      } else if (chiave.startsWith("cache:")) {
        cacheFonti[chiave.slice("cache:".length)] = valore;
      }
    });

    return {
      letture: mappa.get("letture") || 0,
      scritture: mappa.get("scritture") || 0,
      eliminazioni: mappa.get("eliminazioni") || 0,
      lettureCache: mappa.get("letture_cache") || 0,
      fonti,
      cacheFonti
    };
  } catch (errore) {
    console.warn(
      "Uso Firestore non letto:",
      errore?.message || errore
    );
    return vuoto;
  }
}

function chiaveCacheFirestore(collezione) {
  return `firestore:${collezione}`;
}

async function assicuraTabellaCache(env) {
  if (tabellaCachePronta || !env.VERSIONE_DB) return;
  try {
    await env.VERSIONE_DB.prepare(
      "CREATE TABLE IF NOT EXISTS cache_blocchi (" +
        "chiave TEXT NOT NULL, " +
        "indice INTEGER NOT NULL, " +
        "valore TEXT NOT NULL, " +
        "aggiornato INTEGER NOT NULL, " +
        "sporco INTEGER NOT NULL DEFAULT 0, " +
        "PRIMARY KEY (chiave, indice))"
    ).run();
    tabellaCachePronta = true;
  } catch (errore) {
    console.warn("Tabella cache non pronta:", errore?.message || errore);
  }
}

async function leggiCacheBlocchi(env, chiave) {
  if (!env.VERSIONE_DB) return null;
  await assicuraTabellaCache(env);
  try {
    const risultato = await env.VERSIONE_DB.prepare(
      "SELECT indice, valore, sporco FROM cache_blocchi " +
        "WHERE chiave = ? ORDER BY indice"
    ).bind(chiave).all();
    const righe = risultato?.results || [];
    if (righe.length === 0) return null;
    let testo = "";
    let sporco = false;
    for (const riga of righe) {
      testo += String(riga.valore || "");
      if (Number(riga.sporco) === 1) sporco = true;
    }
    return { testo, sporco };
  } catch (errore) {
    console.warn("Cache non leggibile:", errore?.message || errore);
    return null;
  }
}

async function scriviCacheBlocchi(env, chiave, valore) {
  if (!env.VERSIONE_DB) return;
  await assicuraTabellaCache(env);
  try {
    const testo = JSON.stringify(valore);
    const blocchi = [];
    for (
      let inizio = 0;
      inizio < testo.length;
      inizio += DIMENSIONE_BLOCCO_CACHE
    ) {
      blocchi.push(
        testo.slice(inizio, inizio + DIMENSIONE_BLOCCO_CACHE)
      );
    }
    if (blocchi.length === 0) blocchi.push("null");
    const adesso = Date.now();
    const istruzioni = [
      env.VERSIONE_DB.prepare(
        "DELETE FROM cache_blocchi WHERE chiave = ?"
      ).bind(chiave)
    ];
    blocchi.forEach((blocco, indice) => {
      istruzioni.push(
        env.VERSIONE_DB.prepare(
          "INSERT INTO cache_blocchi " +
            "(chiave, indice, valore, aggiornato, sporco) " +
            "VALUES (?, ?, ?, ?, 0)"
        ).bind(chiave, indice, blocco, adesso)
      );
    });
    await env.VERSIONE_DB.batch(istruzioni);
  } catch (errore) {
    console.warn("Cache non salvata:", errore?.message || errore);
  }
}

async function segnaCacheFirestoreSporca(env, collezione) {
  if (!COLLEZIONI_FIRESTORE_IN_CACHE.has(collezione)) return;
  if (!env.VERSIONE_DB) return;
  await assicuraTabellaCache(env);
  try {
    await env.VERSIONE_DB.prepare(
      "UPDATE cache_blocchi SET sporco = 1 " +
        "WHERE chiave = ? AND sporco = 0"
    ).bind(chiaveCacheFirestore(collezione)).run();
  } catch (errore) {
    console.warn(
      "Cache non segnata da aggiornare:",
      errore?.message || errore
    );
  }
}

function collezioneDaPercorso(percorso) {
  return String(percorso || "").split("/")[0];
}

async function leggiConCacheFirestore(env, collezione, carica) {
  if (!env.VERSIONE_DB || !COLLEZIONI_FIRESTORE_IN_CACHE.has(collezione)) {
    return carica();
  }
  const chiave = chiaveCacheFirestore(collezione);
  const salvata = await leggiCacheBlocchi(env, chiave);
  let valoreSalvato = null;
  if (salvata) {
    try {
      valoreSalvato = JSON.parse(salvata.testo);
    } catch (errore) {
      valoreSalvato = null;
    }
  }
  if (valoreSalvato !== null && salvata && !salvata.sporco) {
    await incrementaUsoFirestore(
      env,
      "letture_cache",
      Array.isArray(valoreSalvato) ? valoreSalvato.length : 1,
      collezione
    );
    return valoreSalvato;
  }
  try {
    const fresco = await carica();
    await scriviCacheBlocchi(env, chiave, fresco);
    return fresco;
  } catch (errore) {
    if (valoreSalvato !== null) {
      console.warn(
        `Cache ${collezione} servita non aggiornata:`,
        errore?.message || errore
      );
      return valoreSalvato;
    }
    throw errore;
  }
}

/*
 * Cache D1 dei singoli documenti Firestore che cambiano spesso
 * (usageDaily, usageAI): si salvano per percorso, non per intera
 * raccolta, cosi' un aggiornamento non obbliga a rileggere tutto.
 */
function percorsoCollezioneDocumento(percorso) {
  const parti = String(percorso || "").split("/").filter(Boolean);
  if (parti.length < 2) return "";
  return parti.slice(0, -1).join("/");
}

function percorsoInCacheDocumento(percorso) {
  const pulito = String(percorso || "");
  return (
    /^usageDaily\/\d{4}-\d{2}-\d{2}$/.test(pulito) ||
    /^usageAI\/\d{4}-\d{2}-\d{2}$/.test(pulito) ||
    pulito === "settings/general"
  );
}

function nomeCompletoDocumentoFirestore(env, percorso) {
  return (
    `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/` +
    String(percorso || "")
  );
}

function percorsoDaNomeDocumentoFirestore(nome) {
  const parti = String(nome || "").split("/documents/");
  return parti.length > 1 ? parti[1] : "";
}

function chiaveCacheDocumentoFirestore(percorso) {
  return `firestore_doc:${percorso}`;
}

async function segnaCacheDocumentoFirestoreSporco(env, percorso) {
  if (!env?.VERSIONE_DB || !percorso) return;
  await assicuraTabellaCache(env);
  try {
    await env.VERSIONE_DB.prepare(
      "UPDATE cache_blocchi SET sporco = 1 " +
        "WHERE chiave = ? AND sporco = 0"
    )
      .bind(chiaveCacheDocumentoFirestore(percorso))
      .run();
  } catch (errore) {
    console.warn(
      "Documento non segnato da aggiornare:",
      errore?.message || errore
    );
  }
}

async function salvaDocumentoFirestoreInCache(
  env,
  percorso,
  documento
) {
  if (!env?.VERSIONE_DB || !percorso) return;
  await scriviCacheBlocchi(
    env,
    chiaveCacheDocumentoFirestore(percorso),
    documento === undefined ? null : documento
  );
}

async function leggiDocumentoFirestoreConCache(
  env,
  percorso,
  carica,
  fonte = ""
) {
  if (!env?.VERSIONE_DB) return carica();

  const chiave = chiaveCacheDocumentoFirestore(percorso);
  const salvata = await leggiCacheBlocchi(env, chiave);
  let valore = null;
  let valida = false;

  if (salvata) {
    try {
      valore = JSON.parse(salvata.testo);
      valida = true;
    } catch (errore) {
      valida = false;
    }
  }

  if (valida && !salvata.sporco) {
    await incrementaUsoFirestore(
      env,
      "letture_cache",
      1,
      fonte || "documenti"
    );
    return valore;
  }

  const fresco = await carica();

  await scriviCacheBlocchi(
    env,
    chiave,
    fresco === undefined ? null : fresco
  );

  return fresco === undefined ? null : fresco;
}

/*
 * Cache breve (TTL) per dati letti spesso ma scritti anche dal
 * browser: token push e membri delle chat di gruppo.
 */
async function leggiConCacheTTLFirestore(
  env,
  chiave,
  ttlMs,
  carica,
  fonte = ""
) {
  if (!env?.VERSIONE_DB) return carica();

  const chiaveCache = `firestore_ttl:${chiave}`;
  const salvata = await leggiCacheBlocchi(env, chiaveCache);

  if (salvata && !salvata.sporco) {
    try {
      const contenuto = JSON.parse(salvata.testo);
      if (
        contenuto &&
        Number.isFinite(Number(contenuto.quando)) &&
        Date.now() - Number(contenuto.quando) < ttlMs
      ) {
        const valore = contenuto.valore;
        await incrementaUsoFirestore(
          env,
          "letture_cache",
          Array.isArray(valore) ? valore.length : 1,
          fonte
        );
        return valore;
      }
    } catch (errore) {
      /* Si rilegge dal database. */
    }
  }

  const fresco = await carica();

  await scriviCacheBlocchi(env, chiaveCache, {
    quando: Date.now(),
    valore: fresco
  });

  return fresco;
}

async function invalidaCacheTTLFirestore(env, chiave) {
  if (!env?.VERSIONE_DB || !chiave) return;
  await assicuraTabellaCache(env);
  try {
    await env.VERSIONE_DB.prepare(
      "DELETE FROM cache_blocchi WHERE chiave = ?"
    )
      .bind(`firestore_ttl:${chiave}`)
      .run();
  } catch (errore) {
    console.warn(
      "Cache breve non invalidata:",
      errore?.message || errore
    );
  }
}

async function invalidaCacheBreveDaPercorso(env, percorso) {
  const parti = String(percorso || "")
    .split("/")
    .filter(Boolean)
    .map((parte) => {
      try {
        return decodeURIComponent(parte);
      } catch (errore) {
        return parte;
      }
    });

  if (
    parti[0] === "groupChats" &&
    parti.length >= 4 &&
    parti[2] === "members"
  ) {
    await invalidaCacheTTLFirestore(
      env,
      `membriGruppo:${parti[1]}`
    );
  }
}

function documentoCorrispondeAlPercorso(documento, percorso) {
  const nome = percorsoDaNomeDocumentoFirestore(documento?.name);
  if (!nome) return false;
  const partiNome = nome.split("/");
  const partiPercorso = String(percorso || "").split("/");
  const idNome = partiNome.pop();
  const idPercorso = partiPercorso.pop();
  return (
    decodeURIComponent(idNome || "") ===
      decodeURIComponent(idPercorso || "") &&
    partiNome.join("/") === partiPercorso.join("/")
  );
}

async function leggiDocumentoDaCollezioneInCache({
  env,
  accessToken,
  percorso,
  fonte = ""
}) {
  const collezione = percorsoCollezioneDocumento(percorso);
  const chiave = chiaveCacheFirestore(collezione);
  const salvata = await leggiCacheBlocchi(env, chiave);

  if (salvata && !salvata.sporco) {
    try {
      const elenco = JSON.parse(salvata.testo);
      if (Array.isArray(elenco)) {
        const trovato =
          elenco.find((documento) =>
            documentoCorrispondeAlPercorso(documento, percorso)
          ) || null;
        await incrementaUsoFirestore(
          env,
          "letture_cache",
          1,
          collezione || fonte
        );
        return trovato;
      }
    } catch (errore) {
      /* Si ricarica la collezione. */
    }
  }

  const elenco = await leggiCollezioneConServiceAccount({
    env,
    accessToken,
    percorso: collezione
  });

  return (
    (Array.isArray(elenco) ? elenco : []).find((documento) =>
      documentoCorrispondeAlPercorso(documento, percorso)
    ) || null
  );
}

async function leggiDocumentoFirestoreDiretto({
  env,
  accessToken,
  percorso,
  fonte = ""
}) {
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/${percorso}`;

  const risposta = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  await incrementaUsoFirestore(
    env,
    "letture",
    1,
    fonte || String(percorso || "").split("/")[0] || "documenti"
  );

  if (risposta.status === 404) {
    return null;
  }

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore lettura documento Firestore:",
      risultato
    );

    throw new Error(
      "Impossibile leggere il documento Firestore."
    );
  }

  return risultato;
}

/*
 * Aggiorna in D1 le raccolte in cache senza rileggerle da Firestore:
 * dopo una scrittura del Worker si sostituisce, unisce o toglie solo
 * il documento cambiato. Se la cache non c'e' o e' gia' sporca, la
 * prossima lettura la ricarica da Firestore come prima.
 */
async function aggiornaCacheCollezioniFirestore(env, operazioni) {
  if (!env?.VERSIONE_DB || !Array.isArray(operazioni)) return;
  if (operazioni.length === 0) return;

  const perCollezione = new Map();
  const daSporcare = new Set();

  operazioni.forEach((operazione) => {
    if (!operazione || !operazione.percorso) return;
    const collezione = percorsoCollezioneDocumento(operazione.percorso);
    if (!collezione) return;
    if (!COLLEZIONI_FIRESTORE_IN_CACHE.has(collezione)) return;
    if (operazione.tipo === "sporca") {
      daSporcare.add(collezione);
      return;
    }
    if (!perCollezione.has(collezione)) {
      perCollezione.set(collezione, []);
    }
    perCollezione.get(collezione).push(operazione);
  });

  for (const collezione of daSporcare) {
    await segnaCacheFirestoreSporca(env, collezione);
    perCollezione.delete(collezione);
  }

  for (const [collezione, elencoOperazioni] of perCollezione) {
    const chiave = chiaveCacheFirestore(collezione);
    const salvata = await leggiCacheBlocchi(env, chiave);
    if (!salvata || salvata.sporco) continue;

    let documenti;
    try {
      documenti = JSON.parse(salvata.testo);
    } catch (errore) {
      continue;
    }
    if (!Array.isArray(documenti)) continue;

    let modificata = false;
    let sporca = false;

    for (const operazione of elencoOperazioni) {
      if (sporca) break;
      const nome =
        operazione.nome ||
        nomeCompletoDocumentoFirestore(env, operazione.percorso);
      let indice = documenti.findIndex(
        (documento) => String(documento?.name || "") === nome
      );
      if (indice < 0) {
        indice = documenti.findIndex((documento) =>
          documentoCorrispondeAlPercorso(
            documento,
            operazione.percorso
          )
        );
      }

      if (operazione.tipo === "delete") {
        if (indice >= 0) {
          documenti.splice(indice, 1);
          modificata = true;
        }
        continue;
      }

      if (operazione.tipo === "set") {
        const documento = {
          ...operazione.documento,
          name: operazione.documento?.name || nome
        };
        if (indice >= 0) documenti[indice] = documento;
        else documenti.push(documento);
        modificata = true;
        continue;
      }

      if (operazione.tipo === "merge") {
        if (indice < 0) {
          sporca = true;
          break;
        }
        const campiDoc =
          documenti[indice].fields ||
          (documenti[indice].fields = {});
        Object.entries(operazione.campi || {}).forEach(
          ([campo, valore]) => {
            if (valore === undefined) delete campiDoc[campo];
            else campiDoc[campo] = valore;
          }
        );
        modificata = true;
      }
    }

    if (sporca) {
      await segnaCacheFirestoreSporca(env, collezione);
      continue;
    }
    if (modificata) {
      await scriviCacheBlocchi(env, chiave, documenti);
    }
  }
}

function operazioniCacheDaCommitFirestore(scritture) {
  const operazioni = [];

  (Array.isArray(scritture) ? scritture : []).forEach((scrittura) => {
    if (!scrittura) return;

    if (typeof scrittura.delete === "string") {
      const percorso = percorsoDaNomeDocumentoFirestore(
        scrittura.delete
      );
      if (percorso) {
        operazioni.push({
          tipo: "delete",
          percorso,
          nome: scrittura.delete
        });
      }
      return;
    }

    const documento = scrittura.update;
    if (!documento || !documento.name) return;

    const percorso = percorsoDaNomeDocumentoFirestore(
      documento.name
    );
    if (!percorso) return;

    const campi = documento.fields || {};
    const trasformazioni =
      scrittura.updateTransforms ||
      scrittura.transform ||
      scrittura.fieldTransforms;

    if (
      Array.isArray(trasformazioni) &&
      trasformazioni.length > 0
    ) {
      operazioni.push({
        tipo: "sporca",
        percorso,
        nome: documento.name
      });
      return;
    }

    const maschera = scrittura.updateMask?.fieldPaths;

    if (Array.isArray(maschera) && maschera.length > 0) {
      const campiParziali = {};
      let semplice = true;

      for (const campo of maschera) {
        if (
          !campo ||
          campo.includes(".") ||
          campo.includes("`")
        ) {
          semplice = false;
          break;
        }
        campiParziali[campo] = Object.prototype.hasOwnProperty.call(
          campi,
          campo
        )
          ? campi[campo]
          : undefined;
      }

      if (!semplice) {
        operazioni.push({
          tipo: "sporca",
          percorso,
          nome: documento.name
        });
      } else {
        operazioni.push({
          tipo: "merge",
          percorso,
          nome: documento.name,
          campi: campiParziali
        });
      }
      return;
    }

    operazioni.push({
      tipo: "set",
      percorso,
      nome: documento.name,
      documento: { name: documento.name, fields: campi }
    });
  });

  return operazioni;
}

async function eseguiQueryFirestore({
  env,
  accessToken,
  padre,
  structuredQuery,
  fonte = ""
}) {
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/` +
    `${padre}:runQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ structuredQuery })
  });

  const risultato = await risposta.json().catch(() => null);

  if (!risposta.ok) {
    console.error("Errore query Firestore:", risultato);
    throw new Error(
      "Impossibile eseguire la query Firestore."
    );
  }

  const documenti = [];

  (Array.isArray(risultato) ? risultato : []).forEach((voce) => {
    if (voce?.document) documenti.push(voce.document);
  });

  await incrementaUsoFirestore(
    env,
    "letture",
    documenti.length,
    fonte || String(padre || "").split("/")[0] || "query"
  );

  return documenti;
}

/*
 * Legge tutti i documenti di una collezione o sottocollezione.
 * Serve per i membri della chat di un gruppo: una query di gruppo di
 * collezioni richiederebbe un indice in piu'.
 */
async function leggiCollezioneFirestoreDiretta({
  env,
  accessToken,
  percorso
}) {
  const tutti = [];
  let pageToken = "";

  /* Legge tutte le pagine: cosi' nessun documento resta fuori. */
  for (let passo = 0; passo < 50; passo += 1) {
    const parametri = new URLSearchParams({ pageSize: "300" });

    if (pageToken) parametri.set("pageToken", pageToken);

    const endpoint =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
      `documents/${percorso}?${parametri.toString()}`;

    const risposta = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (risposta.status === 404) {
      return tutti;
    }

    const risultato = await risposta
      .json()
      .catch(() => null);

    if (!risposta.ok) {
      console.error(
        "Errore lettura collezione Firestore:",
        risultato
      );

      throw new Error(
        "Impossibile leggere la collezione Firestore."
      );
    }

    tutti.push(...(risultato?.documents || []));
    pageToken = risultato?.nextPageToken || "";

    if (!pageToken) break;
  }

  await incrementaUsoFirestore(
    env,
    "letture",
    tutti.length,
    String(percorso || "").split("/")[0] || "collezione"
  );
  return tutti;
}

async function leggiCollezioneConServiceAccount({
  env,
  accessToken,
  percorso
}) {
  if (!COLLEZIONI_FIRESTORE_IN_CACHE.has(percorso)) {
    return leggiCollezioneFirestoreDiretta({
      env,
      accessToken,
      percorso
    });
  }
  return leggiConCacheFirestore(env, percorso, () =>
    leggiCollezioneFirestoreDiretta({
      env,
      accessToken,
      percorso
    })
  );
}

/*
 * Crea un documento Firestore con un ID generato da Firestore.
 */
async function creaDocumentoConServiceAccount({
  env,
  accessToken,
  collectionId,
  fields
}) {
  if (TABELLE_SUPABASE.has(collectionId)) {
    const id = generaIdFirestore();
    const dati = datiDaCampiFirestore(fields);
    await supabaseInserisci(env, collectionId, id, dati);
    await segnaModifica(env, collectionId, true);
    return {
      name: percorsoDocumentoFirestore(env, collectionId, id)
    };
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/${collectionId}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ fields })
  });

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    console.error(
      "Errore creazione documento Firestore:",
      risultato
    );

    throw new Error(
      "Impossibile creare il documento su Firestore."
    );
  }

  await incrementaUsoFirestore(env, "scritture", 1);

  const percorsoCreato =
    percorsoDaNomeDocumentoFirestore(risultato?.name) ||
    `${collectionId}/${String(risultato?.name || "")
      .split("/")
      .pop()}`;

  if (percorsoCreato) {
    await aggiornaCacheCollezioniFirestore(env, [
      {
        tipo: "set",
        percorso: percorsoCreato,
        nome: risultato?.name || "",
        documento: {
          ...risultato,
          name:
            risultato?.name ||
            nomeCompletoDocumentoFirestore(env, percorsoCreato),
          fields
        }
      }
    ]);

    const partiCollection = String(collectionId || "")
      .split("/")
      .filter(Boolean);

    if (
      partiCollection[0] === "groupChats" &&
      partiCollection.length >= 3 &&
      partiCollection[2] === "members"
    ) {
      await invalidaCacheTTLFirestore(
        env,
        `membriGruppo:${partiCollection[1]}`
      );
    }
  }

  return risultato;
}

/*
 * Scrive piu' documenti Firestore in un'unica richiesta. Cosi' un
 * controllo eventi non supera il limite di richieste del Worker.
 */
async function eseguiCommitFirestore({
  env,
  accessToken,
  scritture
}) {
  if (!Array.isArray(scritture) || scritture.length === 0) {
    return null;
  }

  const scrittureValide = scritture.map((scrittura) =>
    scrittura && scrittura.create
      ? {
          update: scrittura.create,
          currentDocument: { exists: false }
        }
      : scrittura
  );
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:commit`;
  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ writes: scrittureValide })
  });
  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    console.error(
      "Errore scrittura in blocco Firestore:",
      risultato
    );

    throw new Error(
      "Impossibile salvare i documenti su Firestore."
    );
  }

  let scrittureCommit = 0;
  let eliminazioniCommit = 0;
  scrittureValide.forEach((scrittura) => {
    if (scrittura?.delete) eliminazioniCommit += 1;
    else scrittureCommit += 1;
  });
  if (scrittureCommit > 0) {
    await incrementaUsoFirestore(env, "scritture", scrittureCommit);
  }
  if (eliminazioniCommit > 0) {
    await incrementaUsoFirestore(env, "eliminazioni", eliminazioniCommit);
  }

  await aggiornaCacheCollezioniFirestore(
    env,
    operazioniCacheDaCommitFirestore(scrittureValide)
  );

  return risultato;
}

/*
 * Scrive o aggiorna un documento Firestore con il service account.
 */
async function scriviDocumentoConServiceAccount({
  env,
  accessToken,
  percorso,
  fields,
  campiAggiornati = []
}) {
  const bersaglio = percorsoSupabase(percorso);
  if (bersaglio && bersaglio.id) {
    const dati = datiDaCampiFirestore(fields);
    if (campiAggiornati.length) {
      const modifiche = Object.fromEntries(
        campiAggiornati.map((campo) => [campo, dati[campo]])
      );
      await supabaseUnisci(
        env,
        bersaglio.tabella,
        bersaglio.id,
        modifiche
      );
    } else {
      await supabaseScriviDati(
        env,
        bersaglio.tabella,
        bersaglio.id,
        dati
      );
    }
    await segnaModifica(env, bersaglio.tabella, true);
    return {};
  }

  const maschera = campiAggiornati.length
    ? `?${campiAggiornati
        .map(
          (campo) =>
            `updateMask.fieldPaths=${encodeURIComponent(
              campo
            )}`
        )
        .join("&")}`
    : "";

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/${percorso}${maschera}`;

  const risposta = await fetch(endpoint, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ fields })
  });

  if (!risposta.ok) {
    console.error(
      "Errore scrittura documento Firestore:",
      await risposta.text()
    );

    throw new Error(
      "Impossibile salvare i dati su Firestore."
    );
  }

  const risultato = await risposta.json();
  await incrementaUsoFirestore(env, "scritture", 1);

  if (percorsoInCacheDocumento(percorso)) {
    if (campiAggiornati.length === 0) {
      await salvaDocumentoFirestoreInCache(env, percorso, {
        name:
          risultato?.name ||
          nomeCompletoDocumentoFirestore(env, percorso),
        fields
      });
    } else {
      await segnaCacheDocumentoFirestoreSporco(env, percorso);
    }
  } else if (campiAggiornati.length > 0) {
    const campiParziali = {};
    let semplice = true;

    for (const campo of campiAggiornati) {
      if (
        !campo ||
        campo.includes(".") ||
        campo.includes("`")
      ) {
        semplice = false;
        break;
      }
      campiParziali[campo] = Object.prototype.hasOwnProperty.call(
        fields,
        campo
      )
        ? fields[campo]
        : undefined;
    }

    if (semplice) {
      await aggiornaCacheCollezioniFirestore(env, [
        {
          tipo: "merge",
          percorso,
          nome:
            risultato?.name ||
            nomeCompletoDocumentoFirestore(env, percorso),
          campi: campiParziali
        }
      ]);
    } else {
      await segnaCacheFirestoreSporca(
        env,
        percorsoCollezioneDocumento(percorso)
      );
    }
  } else {
    await aggiornaCacheCollezioniFirestore(env, [
      {
        tipo: "set",
        percorso,
        nome:
          risultato?.name ||
          nomeCompletoDocumentoFirestore(env, percorso),
        documento: {
          ...risultato,
          name:
            risultato?.name ||
            nomeCompletoDocumentoFirestore(env, percorso),
          fields
        }
      }
    ]);
  }

  await invalidaCacheBreveDaPercorso(env, percorso);

  return risultato;
}

/* Elimina un documento Firestore con il service account. */
async function eliminaDocumentoConServiceAccount({
  env,
  accessToken,
  percorso
}) {
  const bersaglio = percorsoSupabase(percorso);
  if (bersaglio && bersaglio.id) {
    await supabaseElimina(env, bersaglio.tabella, bersaglio.id);
    await segnaModifica(env, bersaglio.tabella, true);
    return true;
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/${percorso}`;

  const risposta = await fetch(endpoint, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (!risposta.ok && risposta.status !== 404) {
    console.error(
      "Errore cancellazione documento Firestore:",
      await risposta.text()
    );

    throw new Error(
      "Impossibile cancellare il documento su Firestore."
    );
  }

  if (risposta.ok) {
    await incrementaUsoFirestore(env, "eliminazioni", 1);
  }

  if (percorsoInCacheDocumento(percorso)) {
    await segnaCacheDocumentoFirestoreSporco(env, percorso);
  } else {
    await aggiornaCacheCollezioniFirestore(env, [
      {
        tipo: "delete",
        percorso,
        nome: nomeCompletoDocumentoFirestore(env, percorso)
      }
    ]);
  }

  await invalidaCacheBreveDaPercorso(env, percorso);

  return true;
}

/* ------------------------------------------------------------------ *
 * Instagram
 * ------------------------------------------------------------------ */

async function leggiConfigurazioneInstagram({
  env,
  accessToken
}) {
  try {
    const documento =
      await leggiDocumentoConServiceAccount({
        env,
        accessToken,
        percorso: "config/instagram"
      });

    if (!documento) {
      return null;
    }

    return {
      token: valoreFirestore(
        documento.fields?.accessToken
      ),
      rinnovatoIl: valoreFirestore(
        documento.fields?.rinnovatoIl
      ),
      scadeIl: valoreFirestore(
        documento.fields?.scadeIl
      ),
      aiSkills: listaFirestore(
        documento.fields?.aiSkills
      ),
      bufferAttivo:
        documento.fields?.bufferAttivo?.booleanValue ===
        true,
      bufferChannelId: valoreFirestore(
        documento.fields?.bufferChannelId
      ),
      bufferChannelNome: valoreFirestore(
        documento.fields?.bufferChannelNome
      ),
      metricoolProfilo: valoreFirestore(
        documento.fields?.metricoolProfilo
      ),
      metricoolConcorrenti: listaFirestore(
        documento.fields?.metricoolConcorrenti
      )
    };
  } catch (errore) {
    console.warn(
      "Configurazione Instagram non leggibile:",
      errore
    );

    return null;
  }
}

/*
 * Il token rinnovato non puo' essere scritto nei secret del Worker,
 * quindi vive su Firestore e ha la precedenza su quello nei secret.
 */
async function tokenInstagram({ env, accessToken }) {
  const configurazione =
    await leggiConfigurazioneInstagram({
      env,
      accessToken
    });

  return (
    configurazione?.token ||
    env.INSTAGRAM_ACCESS_TOKEN ||
    ""
  );
}

/*
 * Il token di Instagram dura 60 giorni: il cron lo rinnova prima della
 * scadenza, altrimenti la pubblicazione si fermerebbe in silenzio.
 */
async function rinnovaTokenInstagramSeNecessario(
  env,
  { forza = false } = {}
) {
  try {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    const accessToken =
      await ottieniAccessToken(serviceAccount);

    const configurazione =
      await leggiConfigurazioneInstagram({
        env,
        accessToken
      });

    const tokenAttuale =
      configurazione?.token ||
      env.INSTAGRAM_ACCESS_TOKEN ||
      "";

    if (!tokenAttuale) {
      return {
        token: "",
        rinnovato: false,
        errore: "Token Instagram non configurato."
      };
    }

    const rinnovatoIl = configurazione?.rinnovatoIl
      ? Date.parse(configurazione.rinnovatoIl)
      : 0;

    if (
      !forza &&
      Number.isFinite(rinnovatoIl) &&
      rinnovatoIl > 0 &&
      Date.now() - rinnovatoIl <
        GIORNI_PRIMA_DEL_RINNOVO * 86400000
    ) {
      return {
        token: tokenAttuale,
        rinnovato: false
      };
    }

    const risposta = await fetch(
      "https://graph.instagram.com/refresh_access_token" +
        `?grant_type=ig_refresh_token` +
        `&access_token=${encodeURIComponent(
          tokenAttuale
        )}`
    );

    const risultato = await risposta.json();

    if (
      !risposta.ok ||
      !risultato.access_token
    ) {
      console.error(
        "Rinnovo token Instagram non riuscito:",
        risultato
      );

      return {
        token: tokenAttuale,
        rinnovato: false,
        errore: messaggioErroreInstagram(risultato)
      };
    }

    await scriviDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: "config/instagram",
      campiAggiornati: [
        "accessToken",
        "rinnovatoIl",
        "scadeIl"
      ],
      fields: {
        accessToken: {
          stringValue: risultato.access_token
        },
        rinnovatoIl: {
          stringValue: new Date().toISOString()
        },
        scadeIl: {
          stringValue: new Date(
            Date.now() +
              (Number(risultato.expires_in) ||
                5184000) *
                1000
          ).toISOString()
        }
      }
    });

    return {
      token: risultato.access_token,
      rinnovato: true
    };
  } catch (errore) {
    console.error(
      "Errore rinnovo token Instagram:",
      errore
    );

    return {
      token: "",
      rinnovato: false,
      errore:
        errore.message ||
        "Errore durante il rinnovo del token Instagram."
    };
  }
}

function base64InBytes(base64) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);

  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }

  return bytes;
}

function messaggioErroreInstagram(risultato) {
  const errore = risultato?.error;

  if (!errore) {
    return "Instagram ha rifiutato la pubblicazione.";
  }

  return (
    errore.error_user_msg ||
    errore.message ||
    "Instagram ha rifiutato la pubblicazione."
  );
}

/*
 * Dati del profilo collegato: servono al pannello per far vedere
 * quale pagina Instagram sta ricevendo gli spotted.
 */
async function informazioniAccountInstagram(token) {
  const risposta = await fetch(
    `https://graph.instagram.com/` +
      `${VERSIONE_API_INSTAGRAM}/me` +
      `?fields=username,account_type,media_count` +
      `&access_token=${encodeURIComponent(token)}`
  );

  const dati = await risposta.json().catch(() => ({}));

  if (!risposta.ok || dati.error) {
    const errore = dati?.error || {};
    const motivo =
      errore.error_user_msg ||
      errore.message ||
      "Instagram non ha risposto al controllo del profilo.";
    const codice = errore.code
      ? ` (codice ${errore.code}${
          errore.error_subcode
            ? `/${errore.error_subcode}`
            : ""
        }, HTTP ${risposta.status})`
      : ` (HTTP ${risposta.status})`;

    throw new Error(`${motivo}${codice}`);
  }

  return {
    username: dati.username || "",
    accountType: dati.account_type || "",
    mediaCount: Number(dati.media_count) || 0
  };
}

/*
 * Pubblica lo spotted su Instagram: salva la card, la espone a un URL
 * pubblico (Instagram scarica l'immagine da li') e chiama media +
 * media_publish.
 */
async function pubblicaImmagineSuInstagram({
  token,
  imageUrl,
  caption
}) {
  const creazione = await fetch(
    `https://graph.instagram.com/` +
      `${VERSIONE_API_INSTAGRAM}/me/media`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        image_url: imageUrl,
        caption,
        access_token: token
      })
    }
  );

  const contenitore = await creazione
    .json()
    .catch(() => ({}));

  if (!creazione.ok || !contenitore.id) {
    console.error(
      "Instagram ha rifiutato il contenitore:",
      contenitore
    );

    throw new Error(
      messaggioErroreInstagram(contenitore)
    );
  }

  const pubblicazione = await fetch(
    `https://graph.instagram.com/` +
      `${VERSIONE_API_INSTAGRAM}/me/media_publish`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        creation_id: contenitore.id,
        access_token: token
      })
    }
  );

  const pubblicato = await pubblicazione
    .json()
    .catch(() => ({}));

  if (!pubblicazione.ok || !pubblicato.id) {
    console.error(
      "Instagram non ha pubblicato il contenitore:",
      pubblicato
    );

    throw new Error(
      messaggioErroreInstagram(pubblicato)
    );
  }

  let permalink = "";

  try {
    const informazioni = await fetch(
      `https://graph.instagram.com/` +
        `${VERSIONE_API_INSTAGRAM}/` +
        `${encodeURIComponent(pubblicato.id)}` +
        `?fields=permalink` +
        `&access_token=${encodeURIComponent(token)}`
    );

    const dati = await informazioni
      .json()
      .catch(() => ({}));

    permalink = dati.permalink || "";
  } catch (errore) {
    console.warn(
      "Permalink Instagram non recuperato:",
      errore
    );
  }

  return {
    mediaId: pubblicato.id,
    permalink
  };
}

/* ------------------------------------------------------------------ *
 * Analisi Instagram: dati gratuiti dall'API ufficiale di Meta
 * ------------------------------------------------------------------ */

/*
 * Reach, visite del profilo e dati pubblici dei concorrenti arrivano
 * dalla Graph API di Instagram in Standard Access: gratis, senza carta
 * e senza App Review.
 *
 * Tre regole non negoziabili, altrimenti la dashboard mente:
 * - i like nascosti valgono "n.d." (null), mai zero;
 * - la reach dei concorrenti non esiste e non viene stimata;
 * - lo storico nasce fotografando i profili una volta al giorno, perche'
 *   nessuna API restituisce i follower che un profilo aveva il mese
 *   scorso.
 */

const GIORNI_SERIE_INSTAGRAM = 30;
const POST_PER_ANALISI = 24;
const POST_PER_CONCORRENTE = 12;
const ORA_ANALISI_INSTAGRAM = 6;
const COLLEZIONE_SERIE_INSTAGRAM =
  "instagramGiornaliero";

function messaggioErroreLetturaInstagram(
  risultato,
  stato
) {
  const errore = risultato?.error || {};
  const motivo =
    errore.error_user_msg ||
    errore.message ||
    "Instagram non ha risposto.";

  return stato ? `${motivo} (HTTP ${stato})` : motivo;
}

/*
 * Una sola chiamata di lettura alla Graph API: il token resta nel
 * Worker e non passa mai dal browser (che sarebbe anche bloccato dal
 * CORS).
 */
async function chiamataInstagramGraph({
  token,
  percorso,
  parametri = {}
}) {
  const ricerca = new URLSearchParams({
    ...parametri,
    access_token: token
  });

  const risposta = await fetch(
    `https://graph.instagram.com/` +
      `${VERSIONE_API_INSTAGRAM}/${percorso}?` +
      ricerca.toString()
  );

  const dati = await risposta.json().catch(() => ({}));

  if (!risposta.ok || dati.error) {
    const errore = new Error(
      messaggioErroreLetturaInstagram(
        dati,
        risposta.status
      )
    );

    errore.status =
      risposta.status === 401 ? 401 : 502;

    throw errore;
  }

  return dati;
}

/*
 * Zero e "non disponibile" sono cose diverse: un contatore assente
 * resta null e la UI scrive "n.d.".
 */
function numeroInstagram(valore) {
  if (
    valore === null ||
    valore === undefined ||
    valore === ""
  ) {
    return null;
  }

  const numero = Number(valore);

  return Number.isFinite(numero) ? numero : null;
}

function postInstagramDa(voce) {
  return {
    id: String(voce?.id || ""),
    permalink: String(voce?.permalink || ""),
    tipo: String(voce?.media_type || ""),
    pubblicatoIl: String(voce?.timestamp || ""),
    like: numeroInstagram(voce?.like_count),
    commenti: numeroInstagram(voce?.comments_count),
    copertina: String(voce?.thumbnail_url || ""),
    anteprima: String(voce?.caption || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120)
  };
}

async function leggiProfiloProprioInstagram(token) {
  const dati = await chiamataInstagramGraph({
    token,
    percorso: "me",
    parametri: {
      fields:
        "user_id,username,account_type," +
        "media_count,followers_count,biography," +
        "profile_picture_url"
    }
  });

  return {
    id: String(dati.user_id || ""),
    username: String(dati.username || ""),
    accountType: String(dati.account_type || ""),
    follower: numeroInstagram(dati.followers_count),
    post: numeroInstagram(dati.media_count),
    biografia: String(dati.biography || "").slice(
      0,
      400
    ),
    avatar: String(dati.profile_picture_url || "")
  };
}

/*
 * Somma i valori di un insight: la risposta puo' essere un totale
 * unico oppure una serie di giorni.
 */
function valoreInsightInstagram(dati, metrica) {
  const voce = (dati?.data || []).find(
    (elemento) => elemento.name === metrica
  );

  if (!voce) {
    return null;
  }

  const totale = numeroInstagram(
    voce.total_value?.value
  );

  if (totale !== null) {
    return Math.round(totale);
  }

  if (Array.isArray(voce.values)) {
    const somma = voce.values.reduce(
      (accumulato, punto) =>
        accumulato +
        (numeroInstagram(punto?.value) || 0),
      0
    );

    return Math.round(somma);
  }

  return null;
}

/*
 * Un insight non disponibile (per esempio con meno di 100 follower)
 * non deve far fallire l'aggiornamento: torna null. Il primo tentativo
 * chiede la finestra intera, il secondo la forma semplice che Meta
 * accetta sempre.
 */
async function leggiInsightInstagram({
  token,
  metrica,
  giorni = 28
}) {
  const adesso = Math.floor(Date.now() / 1000);

  const tentativi = [
    {
      metric: metrica,
      period: "day",
      since: String(adesso - giorni * 86400),
      until: String(adesso)
    },
    { metric: metrica, period: "day" }
  ];

  for (const parametri of tentativi) {
    try {
      const dati = await chiamataInstagramGraph({
        token,
        percorso: "me/insights",
        parametri
      });

      return valoreInsightInstagram(dati, metrica);
    } catch (errore) {
      console.warn(
        `Insight Instagram ${metrica} non disponibile:`,
        errore.message
      );
    }
  }

  return null;
}

async function leggiMediaPropriInstagram(token) {
  const dati = await chiamataInstagramGraph({
    token,
    percorso: "me/media",
    parametri: {
      fields:
        "id,caption,media_type,permalink," +
        "timestamp,like_count,comments_count," +
        "thumbnail_url",
      limit: String(POST_PER_ANALISI)
    }
  });

  return (dati.data || []).map(postInstagramDa);
}

/*
 * Engagement rate: lo calcoliamo noi, quindi resta una stima e va
 * etichettato come tale nella dashboard.
 */
function engagementStimato({ post, follower }) {
  if (!follower || !Array.isArray(post)) {
    return null;
  }

  const utili = post.filter(
    (voce) =>
      voce.like !== null || voce.commenti !== null
  );

  if (utili.length === 0) {
    return null;
  }

  const media =
    utili.reduce(
      (somma, voce) =>
        somma +
        (voce.like || 0) +
        (voce.commenti || 0),
      0
    ) / utili.length;

  return (
    Math.round((media / follower) * 10000) / 100
  );
}

/* Contenuti per settimana sugli ultimi 28 giorni. */
function cadenzaSettimanale(post) {
  if (!Array.isArray(post)) {
    return null;
  }

  const limite = Date.now() - 28 * 86400000;

  const recenti = post.filter((voce) => {
    const quando = Date.parse(voce.pubblicatoIl);

    return Number.isFinite(quando) && quando >= limite;
  });

  return Math.round((recenti.length / 4) * 10) / 10;
}

/*
 * Business Discovery: solo dati pubblici, e un concorrente che non
 * risponde non deve far fallire l'intero aggiornamento.
 */
async function leggiConcorrenteInstagram({
  token,
  handle
}) {
  const nome = String(handle || "")
    .replace(/^@/, "")
    .trim();

  if (!/^[A-Za-z0-9._]{1,60}$/.test(nome)) {
    return {
      handle: nome,
      follower: null,
      post: null,
      engagement: null,
      errore: "Nome utente non valido."
    };
  }

  try {
    const dati = await chiamataInstagramGraph({
      token,
      percorso: "me",
      parametri: {
        fields:
          `business_discovery.username(${nome}){` +
          "followers_count,media_count,biography," +
          `media.limit(${POST_PER_CONCORRENTE}){` +
          "id,caption,media_type,permalink," +
          "timestamp,like_count,comments_count}}"
      }
    });

    const profilo = dati.business_discovery;

    if (!profilo) {
      return {
        handle: nome,
        follower: null,
        post: null,
        engagement: null,
        errore:
          "Instagram non ha restituito i dati pubblici."
      };
    }

    const post = (profilo.media?.data || []).map(
      postInstagramDa
    );

    const follower = numeroInstagram(
      profilo.followers_count
    );

    return {
      handle: nome,
      follower,
      post: numeroInstagram(profilo.media_count),
      biografia: String(profilo.biography || "").slice(
        0,
        200
      ),
      engagement: engagementStimato({
        post,
        follower
      }),
      postRecenti: post.slice(0, 3),
      errore: ""
    };
  } catch (errore) {
    return {
      handle: nome,
      follower: null,
      post: null,
      engagement: null,
      errore:
        errore.message ||
        "Dati pubblici non disponibili."
    };
  }
}

/*
 * Converte un valore JavaScript nel formato della REST API di
 * Firestore, incluse le mappe annidate.
 */
function campoFirestore(valore) {
  if (valore === null || valore === undefined) {
    return { nullValue: null };
  }

  if (typeof valore === "number") {
    return Number.isInteger(valore)
      ? { integerValue: String(valore) }
      : { doubleValue: valore };
  }

  if (typeof valore === "boolean") {
    return { booleanValue: valore };
  }

  if (Array.isArray(valore)) {
    return {
      arrayValue: {
        values: valore.map(campoFirestore)
      }
    };
  }

  if (typeof valore === "object") {
    const fields = {};

    Object.entries(valore).forEach(
      ([chiave, contenuto]) => {
        fields[chiave] = campoFirestore(contenuto);
      }
    );

    return { mapValue: { fields } };
  }

  return { stringValue: String(valore) };
}

function leggiCampoFirestore(campo) {
  if (!campo) {
    return null;
  }

  if ("mapValue" in campo) {
    const risultato = {};

    Object.entries(
      campo.mapValue.fields || {}
    ).forEach(([chiave, contenuto]) => {
      risultato[chiave] =
        leggiCampoFirestore(contenuto);
    });

    return risultato;
  }

  if ("arrayValue" in campo) {
    return (campo.arrayValue.values || []).map(
      leggiCampoFirestore
    );
  }

  return valoreFirestore(campo);
}

/*
 * Aggiorna profilo, post, concorrenti e la fotografia del giorno.
 * Lo chiamano sia il pulsante della dashboard sia il cron.
 */
async function aggiornaAnalisiInstagram({
  env,
  accessToken
}) {
  const token = await tokenInstagram({
    env,
    accessToken
  });

  if (!token) {
    const errore = new Error(
      "Token Instagram non configurato: aggiungi il secret INSTAGRAM_ACCESS_TOKEN sul Worker."
    );

    errore.status = 503;
    throw errore;
  }

  const configurazione =
    await leggiConfigurazioneInstagram({
      env,
      accessToken
    });

  const profilo = await leggiProfiloProprioInstagram(
    token
  );

  const reach = await leggiInsightInstagram({
    token,
    metrica: "reach"
  });

  const visiteProfilo = await leggiInsightInstagram({
    token,
    metrica: "profile_views"
  });

  const post = await leggiMediaPropriInstagram(token);

  const concorrenti = [];

  for (const handle of (
    configurazione?.metricoolConcorrenti || []
  ).slice(0, 5)) {
    concorrenti.push(
      await leggiConcorrenteInstagram({
        token,
        handle
      })
    );
  }

  const giorno = dataChiaveItalia(new Date());

  const aggiornatoIl = new Date().toISOString();

  const datiProfilo = {
    username: profilo.username,
    accountType: profilo.accountType,
    follower: profilo.follower,
    post: profilo.post,
    biografia: profilo.biografia,
    avatar: profilo.avatar,
    reach,
    visiteProfilo,
    engagement: engagementStimato({
      post,
      follower: profilo.follower
    }),
    cadenza: cadenzaSettimanale(post),
    postRecenti: post.slice(0, 12)
  };

  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "config/instagram",
    campiAggiornati: [
      "analisiProfilo",
      "analisiConcorrenti",
      "analisiAggiornataIl",
      "analisiErrore"
    ],
    fields: {
      analisiProfilo: campoFirestore(datiProfilo),
      analisiConcorrenti: campoFirestore(concorrenti),
      analisiAggiornataIl: {
        stringValue: aggiornatoIl
      },
      analisiErrore: {
        stringValue: ""
      }
    }
  });

  /*
   * La fotografia del giorno e' l'unica fonte dello storico: i
   * concorrenti non hanno un passato recuperabile.
   */
  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso:
      `${COLLEZIONE_SERIE_INSTAGRAM}/${giorno}`,
    campiAggiornati: [
      "giorno",
      "follower",
      "post",
      "reach",
      "visiteProfilo",
      "concorrenti"
    ],
    fields: {
      giorno: { stringValue: giorno },
      follower: campoFirestore(profilo.follower),
      post: campoFirestore(profilo.post),
      reach: campoFirestore(reach),
      visiteProfilo: campoFirestore(visiteProfilo),
      concorrenti: campoFirestore(
        concorrenti.map((voce) => ({
          handle: voce.handle,
          follower: voce.follower,
          post: voce.post
        }))
      )
    }
  });

  return {
    profilo: datiProfilo,
    concorrenti,
    aggiornatoIl,
    giorno
  };
}

/*
 * Legge l'ultima analisi salvata: il pannello si apre senza chiamare
 * Meta, cosi' non consuma quota per una semplice occhiata.
 */
async function leggiAnalisiInstagramSalvata({
  env,
  accessToken
}) {
  const documento =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: "config/instagram"
    });

  const campi = documento?.fields || {};

  const documenti = await leggiCollezioneConServiceAccount({
    env,
    accessToken,
    percorso: COLLEZIONE_SERIE_INSTAGRAM
  });

  const serie = documenti
    .map((documentoSerie) => {
      const giorno =
        String(documentoSerie.name || "")
          .split("/")
          .pop() || "";

      const valori = documentoSerie.fields || {};

      return {
        giorno,
        follower: numeroInstagram(
          valoreFirestore(valori.follower)
        ),
        post: numeroInstagram(
          valoreFirestore(valori.post)
        ),
        reach: numeroInstagram(
          valoreFirestore(valori.reach)
        ),
        visiteProfilo: numeroInstagram(
          valoreFirestore(valori.visiteProfilo)
        )
      };
    })
    .filter((voce) => voce.giorno)
    .sort((a, b) => a.giorno.localeCompare(b.giorno))
    .slice(-GIORNI_SERIE_INSTAGRAM);

  return {
    configurato: Boolean(
      valoreFirestore(campi.accessToken) ||
        env.INSTAGRAM_ACCESS_TOKEN
    ),
    profilo:
      leggiCampoFirestore(campi.analisiProfilo) ||
      null,
    concorrenti:
      leggiCampoFirestore(
        campi.analisiConcorrenti
      ) || [],
    serie,
    aggiornatoIl:
      valoreFirestore(campi.analisiAggiornataIl) ||
      "",
    errore: valoreFirestore(campi.analisiErrore) || ""
  };
}

/*
 * Analisi automatica del mattino: stessa protezione del token del
 * cron dei riepiloghi, e nessuna conseguenza se Instagram non
 * risponde.
 */
async function eseguiAnalisiInstagramAutomatica(env) {
  const { ora } = partiDataItalia(new Date());

  if (ora !== ORA_ANALISI_INSTAGRAM) {
    return;
  }

  try {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    const accessToken =
      await ottieniAccessToken(serviceAccount);

    await aggiornaAnalisiInstagram({
      env,
      accessToken
    });
  } catch (errore) {
    console.error(
      "Analisi Instagram automatica non riuscita:",
      errore
    );
  }
}

/* ------------------------------------------------------------------ *
 * Buffer: pubblicazione automatica gratuita
 * ------------------------------------------------------------------ */

/*
 * Una sola chiamata GraphQL verso Buffer. La chiave API resta nel
 * secret del Worker: il browser non la vede mai.
 */
async function bufferGraphql({ env, query }) {
  if (!env.BUFFER_API_KEY) {
    const errore = new Error(
      "Buffer non è collegato: aggiungi la chiave API come secret BUFFER_API_KEY sul Worker."
    );

    errore.status = 503;
    throw errore;
  }

  const risposta = await fetch(ENDPOINT_BUFFER, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.BUFFER_API_KEY}`
    },
    body: JSON.stringify({ query })
  });

  const risultato = await risposta
    .json()
    .catch(() => ({}));

  if (!risposta.ok) {
    const errore = new Error(
      `Buffer ha risposto ${risposta.status}: controlla la chiave API nel Worker.`
    );

    errore.status = 502;
    throw errore;
  }

  if (
    Array.isArray(risultato.errors) &&
    risultato.errors.length > 0
  ) {
    const errore = new Error(
      risultato.errors[0]?.message ||
        "Buffer ha rifiutato la richiesta."
    );

    errore.status = 502;
    throw errore;
  }

  return risultato.data || {};
}

/*
 * Elenca i canali collegati a Buffer passando dalle organizzazioni:
 * l'id del canale serve per creare il post, l'id organizzazione per
 * chiedere l'elenco.
 */
async function canaliBuffer({ env }) {
  const dati = await bufferGraphql({
    env,
    query:
      "query { account { organizations { id name } } }"
  });

  const organizzazioni =
    dati.account?.organizations || [];

  const canali = [];

  for (const organizzazione of organizzazioni) {
    const idOrganizzazione = String(
      organizzazione.id || ""
    );

    if (!/^[A-Za-z0-9_-]+$/.test(idOrganizzazione)) {
      continue;
    }

    const elenco = await bufferGraphql({
      env,
      query:
        "query { channels(input: { organizationId: " +
        `${JSON.stringify(idOrganizzazione)} }) {` +
        " id name displayName service avatar" +
        " isQueuePaused } }"
    });

    (elenco.channels || []).forEach((canale) => {
      canali.push({
        id: canale.id,
        nome:
          canale.displayName || canale.name || "",
        servizio: canale.service || "",
        avatar: canale.avatar || "",
        codaInPausa: Boolean(canale.isQueuePaused),
        organizzazione: organizzazione.name || ""
      });
    });
  }

  return canali;
}

/*
 * Mette la card in coda al canale Buffer scelto: e' Buffer a
 * pubblicare su Instagram, quindi l'immagine deve essere su un URL
 * pubblico raggiungibile da fuori (lo stesso /media della card).
 */
async function pubblicaConBuffer({
  env,
  canaleId,
  caption,
  imageUrl
}) {
  const dati = await bufferGraphql({
    env,
    query:
      "mutation { createPost(input: {" +
      ` text: ${JSON.stringify(caption)},` +
      ` channelId: ${JSON.stringify(canaleId)},` +
      " schedulingType: automatic," +
      " mode: addToQueue," +
      " assets: [ { image: { url: " +
      `${JSON.stringify(imageUrl)} } } ]` +
      " })" +
      " { ... on PostActionSuccess { post { id dueAt } }" +
      " ... on MutationError { message } } }"
  });

  const esito = dati.createPost || {};

  if (esito.message) {
    const errore = new Error(
      `Buffer: ${esito.message}`
    );

    errore.status = 502;
    throw errore;
  }

  const bufferPostId = esito.post?.id || "";

  if (!bufferPostId) {
    const errore = new Error(
      "Buffer non ha restituito l'id del post in coda."
    );

    errore.status = 502;
    throw errore;
  }

  return {
    bufferPostId,
    dovutoIl: esito.post?.dueAt || ""
  };
}

/*
 * Pubblica lo spotted su Instagram usando la card gia' disegnata e
 * salvata dal pannello.
 */
async function pubblicaSuInstagram({
  env,
  accessToken,
  origin,
  postId,
  caption,
  immagineBase64,
  token,
  buffer
}) {
  /*
   * Lo spotted puo' essere ancora in attesa di approvazione: in quel
   * caso la card viene pubblicata su Instagram e il mediaId finisce sul
   * documento pending, cosi' l'approvazione lo copia nel post e un
   * secondo tentativo non pubblica due volte.
   */
  let percorsoDocumento =
    `posts/${encodeURIComponent(postId)}`;

  let documentoPost =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: percorsoDocumento
    });

  if (!documentoPost) {
    percorsoDocumento =
      `pendingPosts/${encodeURIComponent(postId)}`;

    documentoPost =
      await leggiDocumentoConServiceAccount({
        env,
        accessToken,
        percorso: percorsoDocumento
      });
  }

  if (!documentoPost) {
    const errore = new Error(
      "Lo spotted non esiste più: potrebbe essere stato rifiutato."
    );

    errore.status = 404;
    throw errore;
  }

  const campiInstagram =
    documentoPost.fields?.instagram?.mapValue
      ?.fields || {};

  const mediaEsistente = valoreFirestore(
    campiInstagram.mediaId
  );

  const bufferEsistente = valoreFirestore(
    campiInstagram.bufferPostId
  );

  if (mediaEsistente || bufferEsistente) {
    const permalinkEsistente =
      valoreFirestore(campiInstagram.permalink) || "";

    return {
      mediaId: mediaEsistente,
      permalink: permalinkEsistente,
      bufferPostId: bufferEsistente,
      instagram: {
        mediaId: mediaEsistente,
        permalink: permalinkEsistente,
        bufferPostId: bufferEsistente,
        caption:
          valoreFirestore(campiInstagram.caption) || "",
        publishedAt:
          valoreFirestore(
            campiInstagram.publishedAt
          ) || ""
      },
      giaPubblicato: true
    };
  }

  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: `instagramMedia/${encodeURIComponent(
      postId
    )}`,
    campiAggiornati: [
      "postId",
      "jpegBase64",
      "createdAt"
    ],
    fields: {
      postId: { stringValue: postId },
      jpegBase64: {
        stringValue: immagineBase64
      },
      createdAt: {
        stringValue: new Date().toISOString()
      }
    }
  });

  const imageUrl =
    `${origin}/media/${encodeURIComponent(postId)}.jpg`;

  const datiInstagram = {
    caption,
    publishedAt: new Date().toISOString()
  };

  /*
   * Con Buffer attivo la card va in coda al canale Instagram scelto:
   * Buffer la scarica dallo stesso URL pubblico che userebbe
   * Instagram e la pubblica al posto nostro.
   */
  if (buffer?.attivo && buffer?.canaleId) {
    const { bufferPostId, dovutoIl } =
      await pubblicaConBuffer({
        env,
        canaleId: buffer.canaleId,
        caption,
        imageUrl
      });

    datiInstagram.bufferPostId = bufferPostId;
    datiInstagram.bufferCanale =
      buffer.canaleNome || buffer.canaleId;
    datiInstagram.bufferDovutoIl = dovutoIl;
  } else {
    const { mediaId, permalink } =
      await pubblicaImmagineSuInstagram({
        token,
        imageUrl,
        caption
      });

    datiInstagram.mediaId = mediaId;
    datiInstagram.permalink = permalink;
  }

  const campiDocumentoInstagram = {
    caption: {
      stringValue: datiInstagram.caption
    },
    publishedAt: {
      stringValue: datiInstagram.publishedAt
    }
  };

  if (datiInstagram.mediaId) {
    campiDocumentoInstagram.mediaId = {
      stringValue: datiInstagram.mediaId
    };
  }

  if (datiInstagram.permalink) {
    campiDocumentoInstagram.permalink = {
      stringValue: datiInstagram.permalink
    };
  }

  if (datiInstagram.bufferPostId) {
    campiDocumentoInstagram.bufferPostId = {
      stringValue: datiInstagram.bufferPostId
    };

    campiDocumentoInstagram.bufferCanale = {
      stringValue:
        datiInstagram.bufferCanale || ""
    };

    campiDocumentoInstagram.bufferDovutoIl = {
      stringValue:
        datiInstagram.bufferDovutoIl || ""
    };
  }

  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: percorsoDocumento,
    campiAggiornati: ["instagram"],
    fields: {
      instagram: {
        mapValue: {
          fields: campiDocumentoInstagram
        }
      }
    }
  });

  return {
    mediaId: datiInstagram.mediaId || "",
    permalink: datiInstagram.permalink || "",
    bufferPostId: datiInstagram.bufferPostId || "",
    instagram: datiInstagram
  };
}

/* ------------------------------------------------------------------ *
 * Instagram: bozze generate dall'IA
 * ------------------------------------------------------------------ */

/*
 * Legge le bozze ancora da approvare. Una sola query senza filtri:
 * cosi' non serve creare indici Firestore, il filtro e l'ordinamento
 * li fa il Worker.
 */
async function elencaBozzeInstagram({
  env,
  accessToken
}) {
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:runQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [
          {
            collectionId: "instagramDrafts",
            allDescendants: false
          }
        ],
        limit: 50
      }
    })
  });

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok || !Array.isArray(risultato)) {
    console.error(
      "Errore lettura bozze Instagram:",
      risultato
    );

    return [];
  }

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => {
      const fields = elemento.document.fields || {};

      return {
        id: elemento.document.name.split("/").pop(),
        testo:
          valoreFirestore(fields.testo) || "",
        caption:
          valoreFirestore(fields.caption) || "",
        stato: valoreFirestore(fields.stato) || "",
        fonte: valoreFirestore(fields.fonte) || "",
        createdAt:
          valoreFirestore(fields.createdAt) || "",
        mediaId:
          valoreFirestore(fields.mediaId) || "",
        permalink:
          valoreFirestore(fields.permalink) || "",
        publishedAt:
          valoreFirestore(fields.publishedAt) || ""
      };
    })
    .filter((bozza) => bozza.stato === "bozza")
    .sort((a, b) =>
      String(b.createdAt).localeCompare(
        String(a.createdAt)
      )
    )
    .slice(0, 20);
}

/*
 * Estrae le bozze dal testo restituito dal modello. I modelli a volte
 * incapsulano il JSON tra backtick o aggiungono una frase: si prova il
 * parse diretto e poi quello del primo oggetto JSON.
 */
function estraiBozze(contenuto, massimo) {
  const pulito = String(contenuto || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  let dati = null;

  try {
    dati = JSON.parse(pulito);
  } catch {
    const inizio = pulito.indexOf("{");
    const fine = pulito.lastIndexOf("}");

    if (inizio >= 0 && fine > inizio) {
      try {
        dati = JSON.parse(
          pulito.slice(inizio, fine + 1)
        );
      } catch {
        dati = null;
      }
    }
  }

  const elenco = Array.isArray(dati)
    ? dati
    : Array.isArray(dati?.bozze)
      ? dati.bozze
      : Array.isArray(dati?.posts)
        ? dati.posts
        : [];

  const visti = new Set();
  const bozze = [];

  for (const voce of elenco) {
    const testo = String(
      voce?.testo || voce?.text || ""
    )
      .replace(/\s+/g, " ")
      .trim();

    const caption = String(
      voce?.caption || voce?.descrizione || ""
    )
      .replace(/\r/g, "")
      .trim()
      .slice(0, 2000);

    if (testo.length < 20 || !caption) continue;

    const chiave = testo.toLowerCase();

    if (visti.has(chiave)) continue;

    visti.add(chiave);

    bozze.push({
      testo: testo.slice(0, 280),
      caption
    });

    if (bozze.length >= massimo) break;
  }

  return bozze;
}

/*
 * Chiede all'IA nuovi contenuti per il profilo: legge gli ultimi
 * spotted come riferimento di tono, applica le skill attive e salva le
 * bozze in attesa di approvazione.
 */
async function generaBozzeInstagram({
  env,
  accessToken,
  quantita
}) {
  const configurazioneIA =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  if (
    !moderazioneDisponibile({
      env,
      configurazione: configurazioneIA
    })
  ) {
    const errore = new Error(
      "IA non configurata: aggiungi almeno una chiave gratuita nella Dashboard Community e riprova."
    );

    errore.status = 503;
    throw errore;
  }

  let modello =
    configurazioneIA.modello ||
    MODELLO_GEMINI_PREDEFINITO;

  const configurazione =
    await leggiConfigurazioneInstagram({
      env,
      accessToken
    });

  const attive =
    configurazione?.aiSkills?.length
      ? configurazione.aiSkills
      : SKILL_ATTIVE_PREDEFINITE;

  const skills = SKILL_INSTAGRAM.filter((skill) =>
    attive.includes(skill.id)
  );

  const inizioISO = new Date(
    Date.now() - 45 * 86400000
  ).toISOString();

  const recenti = await recuperaAnteprimePost({
    env,
    accessToken,
    inizioISO,
    limite: 40
  });

  const elencoRecenti =
    recenti
      .map(
        (spotted, indice) =>
          `${indice + 1}. ${spotted.text}`
      )
      .join("\n") || "Nessuno spotted recente.";

  const istruzioniSkill = skills
    .map(
      (skill) =>
        `### ${skill.nome}\n${skill.istruzioni}`
    )
    .join("\n\n");

  const messaggioSistema = [
    "Sei il social media editor di Spotted Bologna, la pagina Instagram degli spotted universitari e della vita bolognese.",
    "Scrivi in italiano, con un tono naturale e diretto: come una persona che parla, non come un'agenzia.",
    "Regole assolute:\n- Non inventare fatti, numeri, prezzi, nomi, citazioni o esperienze: niente dati attribuiti a persone o locali reali.\n- Niente pubblicita', link, contatti, offerte o inviti a scrivere in privato.\n- Non citare marchi o persone reali.\n- Il testo della card sta in 1-3 frasi brevi, massimo 280 caratteri, senza emoji.\n- La caption ha i primi 125 caratteri utili da soli, massimo 2 emoji e massimo 8 hashtag pertinenti.\n- Mai 'nuovo post', 'sono felice di condividere' o frasi generiche.\n- Un solo invito all'azione nella caption.",
    `Skill attive da seguire:\n\n${istruzioniSkill}`
  ].join("\n\n");

  const messaggioUtente = [
    `Proponi ${quantita} nuovi contenuti per un post immagine singolo del profilo.`, 
    "Ogni contenuto deve essere autonomo, adatto a una card quadrata con testo grande e a un pubblico di studenti a Bologna.",
    "Spunti non vincolanti dagli ultimi spotted (solo per tono e temi, non copiarli):",
    elencoRecenti,
    'Rispondi SOLO con JSON valido in questa forma: {"bozze":[{"testo":"testo della card","caption":"descrizione con hashtag"}]}'
  ].join("\n\n");

  let contenuto = "";

  try {
    const rispostaIA = await generaTestoIA({
      env,
      accessToken,
      configurazione: configurazioneIA,
      sistema: messaggioSistema,
      testo: messaggioUtente,
      funzione: "Instagram",
      maxTokens: 2048,
      temperature: 0.8,
      json: true
    });

    contenuto = rispostaIA.grezzo;
    modello = rispostaIA.modello || modello;
  } catch (erroreIA) {
    console.error(
      "IA non riuscita per Instagram:",
      erroreIA.message
    );

    const errore = new Error(
      "Nessun fornitore IA gratuito ha risposto. Riprova tra poco: il Worker passa da solo al fornitore successivo."
    );
    errore.status = 502;
    throw errore;
  }

  const bozze = estraiBozze(
    contenuto,
    quantita
  );

  if (bozze.length === 0) {
    const errore = new Error(
      "L'IA non ha restituito bozze valide. Riprova."
    );

    errore.status = 502;
    throw errore;
  }

  const adesso = new Date().toISOString();
  const create = [];

  for (const bozza of bozze) {
    const creato =
      await creaDocumentoConServiceAccount({
        env,
        accessToken,
        collectionId: "instagramDrafts",
        fields: {
          testo: {
            stringValue: bozza.testo
          },
          caption: {
            stringValue: bozza.caption
          },
          stato: {
            stringValue: "bozza"
          },
          fonte: {
            stringValue: "ai"
          },
          modello: {
            stringValue: modello
          },
          skills: {
            arrayValue: {
              values: skills.map((skill) => ({
                stringValue: skill.id
              }))
            }
          },
          createdAt: {
            stringValue: adesso
          }
        }
      });

    create.push({
      id: creato?.name?.split("/").pop() || "",
      ...bozza,
      stato: "bozza",
      fonte: "ai",
      createdAt: adesso
    });
  }

  return {
    modello,
    skills: skills.map((skill) => skill.id),
    bozze: create
  };
}

async function recuperaAmministratori({
  env,
  accessToken
}) {
  const risultato = await supabaseDocumentiFiltro({
    env,
    tabella: "users",
    campo: "role",
    valore: "admin"
  }).catch((errore) => {
    console.error(
      "Errore ricerca amministratori:",
      errore
    );

    throw new Error(
      "Impossibile recuperare gli amministratori."
    );
  });

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => {
      const documento = elemento.document;
      const fields = documento.fields || {};

      return {
        uid:
          documento.name.split("/").pop(),
        role:
          valoreFirestore(fields.role),
        notifyPending:
  valoreFirestore(
    fields.notifyPending
  ),
notifyReports:
  valoreFirestore(
    fields.notifyReports
  ),
notifyNewUsers:
  valoreFirestore(
    fields.notifyNewUsers
  ),
notifyNewPosts:
  valoreFirestore(
    fields.notifyNewPosts
  ),
adminNotificationsConfigured:
  valoreFirestore(
    fields.adminNotificationsConfigured
  ),
notifyAllComments:
  valoreFirestore(
    fields.notifyAllComments
  ),
notifyAllLikes:
  valoreFirestore(
    fields.notifyAllLikes
  ),
notifyGroupMessages:
  valoreFirestore(
    fields.notifyGroupMessages
  ),
notifyGroupProposals:
  valoreFirestore(
    fields.notifyGroupProposals
  ),
notifyUsageAlerts:
  valoreFirestore(
    fields.notifyUsageAlerts
  ),
newsletter:
  valoreFirestore(
    fields.newsletter
  )
      };
    });
}

async function creaNotificaInterna({
  env,
  accessToken,
  userId,
  type,
  title,
  body,
  postId = null,
  notificationId = null,
  adminOnly = false,
  previews = []
}) {
  /*
   * Con un ID esplicito la notifica viene creata una volta sola: se il
   * documento esiste gia' (stesso evento, stesso utente) Firestore
   * risponde 409 e la push non parte. E' quello che impedisce ai
   * riepiloghi e alle notifiche di commenti/like di arrivare doppi.
   */
  const suffisso = notificationId
    ? `?documentId=${encodeURIComponent(
        notificationId
      )}`
    : "";

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/notifications${suffisso}`;

  const fields = {
    userId: {
      stringValue: userId
    },
    type: {
      stringValue: type
    },
    title: {
      stringValue: title
    },
    body: {
      stringValue: body
    },
    read: {
      booleanValue: false
    },
    adminOnly: {
      booleanValue: adminOnly === true
    },
    createdAt: {
      stringValue:
        new Date().toISOString()
    }
  };

  if (postId) {
    fields.postId = {
      stringValue: postId
    };
  } else {
    fields.postId = {
      nullValue: null
    };
  }

  if (
    Array.isArray(previews) &&
    previews.length > 0
  ) {
    fields.previews = {
      arrayValue: {
        values: previews.map((preview) => ({
          mapValue: {
            fields: {
              postId: {
                stringValue: String(
                  preview.postId || ""
                )
              },
              text: {
                stringValue: String(
                  preview.text || ""
                )
              },
              createdAt: preview.createdAt
                ? {
                    stringValue:
                      preview.createdAt
                  }
                : {
                    nullValue: null
                  }
            }
          }
        }))
      }
    };
  }

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
      "Content-Type":
        "application/json"
    },
    body: JSON.stringify({
      fields
    })
  });

  if (risposta.status === 409) {
    return null;
  }

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore creazione notifica interna:",
      risultato
    );

    throw new Error(
      "Impossibile creare la notifica interna."
    );
  }

  return risultato;
}

async function prenotaInvioPending({
  env,
  accessToken,
  pendingPostId
}) {
  const dispatchId =
    `pending_${pendingPostId}`;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/pushDispatches` +
    `?documentId=${encodeURIComponent(dispatchId)}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
      "Content-Type":
        "application/json"
    },
    body: JSON.stringify({
      fields: {
        type: {
          stringValue: "pending"
        },
        sourceId: {
          stringValue: pendingPostId
        },
        createdAt: {
          timestampValue:
            new Date().toISOString()
        }
      }
    })
  });

  if (risposta.status === 409) {
    return false;
  }

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore prenotazione invio:",
      risultato
    );

    throw new Error(
      "Impossibile registrare l'invio della notifica."
    );
  }

  return true;
}

async function prenotaInvioSegnalazione({
  env,
  accessToken,
  pendingPostId
}) {
  const dispatchId =
    `report_${pendingPostId}`;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/pushDispatches` +
    `?documentId=${encodeURIComponent(dispatchId)}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
      "Content-Type":
        "application/json"
    },
    body: JSON.stringify({
      fields: {
        type: {
          stringValue: "report"
        },
        sourceId: {
          stringValue: pendingPostId
        },
        createdAt: {
          timestampValue:
            new Date().toISOString()
        }
      }
    })
  });

  if (risposta.status === 409) {
    return false;
  }

  const risultato =
    await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore prenotazione notifica segnalazione:",
      risultato
    );

    throw new Error(
      "Impossibile registrare la notifica della segnalazione."
    );
  }

  return true;
}

async function prenotaInvioNuovoUtente({
  env,
  accessToken,
  userId
}) {
  const dispatchId =
    `newUser_${userId}`;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/pushDispatches` +
    `?documentId=${encodeURIComponent(
      dispatchId
    )}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
      "Content-Type":
        "application/json"
    },
    body: JSON.stringify({
      fields: {
        type: {
          stringValue: "newUser"
        },
        sourceId: {
          stringValue: userId
        },
        createdAt: {
          timestampValue:
            new Date().toISOString()
        }
      }
    })
  });

  if (risposta.status === 409) {
    return false;
  }

  const risultato =
    await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore prenotazione notifica nuovo utente:",
      risultato
    );

    throw new Error(
      "Impossibile registrare la notifica del nuovo utente."
    );
  }

  return true;
}

/*
 * Prenota l'invio di una notifica gia' salvata nell'app.
 *
 * pushDispatches e' scrivibile solo dal service account, quindi il
 * "lucchetto" vale anche quando la notifica viene richiesta piu' volte
 * (per esempio riaprendo o ricaricando la pagina): la seconda richiesta
 * trova il documento e non manda nulla.
 */
async function prenotaInvioNotifica({
  env,
  accessToken,
  notificationId
}) {
  const dispatchId =
    `notif_${notificationId}`;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/pushDispatches` +
    `?documentId=${encodeURIComponent(
      dispatchId
    )}`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
      "Content-Type":
        "application/json"
    },
    body: JSON.stringify({
      fields: {
        type: {
          stringValue: "notification"
        },
        sourceId: {
          stringValue: notificationId
        },
        createdAt: {
          timestampValue:
            new Date().toISOString()
        }
      }
    })
  });

  if (risposta.status === 409) {
    return false;
  }

  if (!risposta.ok) {
    /*
     * Un errore di prenotazione non deve bloccare la notifica: meglio
     * rischiare un duplicato che perdere l'avviso.
     */
    console.error(
      "Errore prenotazione notifica:",
      await risposta.text()
    );
  }

  return true;
}

/*
 * Aggiorna publicStats/community.numeroIscritti con il numero reale di
 * documenti in "users" (aggregazione count). Essendo un conteggio e non
 * un incremento, e' idempotente e si riallinea da solo anche per gli
 * utenti gia' registrati. Gli errori non devono bloccare le notifiche.
 */
async function aggiornaNumeroIscritti({
  env,
  accessToken
}) {
  try {
    const base =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;

    const rispostaCount = await supabaseFetch(
      env,
      "users",
      "select=id",
      {
        headers: {
          Prefer: "count=exact",
          Range: "0-0"
        }
      }
    );

    const intervalloCount =
      rispostaCount.headers.get("content-range") || "";

    const totale = Number(intervalloCount.split("/")[1]);

    if (!rispostaCount.ok || !Number.isFinite(totale)) {
      console.error(
        "Errore conteggio iscritti:",
        await rispostaCount.text().catch(() => "")
      );
      return null;
    }

    const rispostaScrittura = await fetch(
      `${base}/publicStats/community` +
        `?updateMask.fieldPaths=numeroIscritti` +
        `&updateMask.fieldPaths=updatedAt`,
      {
        method: "PATCH",
        headers: {
          Authorization:
            `Bearer ${accessToken}`,
          "Content-Type":
            "application/json"
        },
        body: JSON.stringify({
          fields: {
            numeroIscritti: {
              integerValue:
                String(totale)
            },
            updatedAt: {
              timestampValue:
                new Date().toISOString()
            }
          }
        })
      }
    );

    if (!rispostaScrittura.ok) {
      console.error(
        "Errore scrittura numeroIscritti:",
        await rispostaScrittura.text()
      );
      return null;
    }

    return totale;
  } catch (errore) {
    console.error(
      "Errore aggiornamento numeroIscritti:",
      errore
    );
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * Notifiche agli amministratori
 * ------------------------------------------------------------------ */

const PREFERENZA_ADMIN = {
  "new-user": "notifyNewUsers",
  "new-post": "notifyNewPosts",
  pending: "notifyPending",
  report: "notifyReports",
  "group-proposal": "notifyGroupProposals",
  "usage-alert": "notifyUsageAlerts"
};

/*
 * ID stabile della notifica per un singolo admin, cosi' lo stesso
 * evento (spotted da approvare, segnalazione, nuovo iscritto) non gli
 * viene recapitato due volte quando la pagina viene ricaricata.
 */
function idNotificaAdmin({
  type,
  postId,
  attore,
  adminUid,
  dedupKey = ""
}) {
  if (postId) {
    return `${type}_${postId}_${adminUid}`;
  }

  /* Proposte senza documento (Collab, moderatori): chiave unica. */
  if (dedupKey) {
    return `${type}_${dedupKey}_${adminUid}`;
  }

  /*
   * Il nuovo iscritto usa lo stesso ID del percorso /notify-new-user:
   * il recupero dal cron non crea un doppione.
   */
  if (type === "new-user") {
    return `newUser_${attore.uid}_${adminUid}`;
  }

  return `${type}_${attore.uid}_${adminUid}`;
}

/*
 * Notifica tutti gli amministratori che hanno attiva la preferenza per
 * quel tipo di evento.
 *
 * Prima lo faceva il browser dell'autore: ma un utente normale non
 * puo' leggere la collezione users (regole Firestore), quindi elenco e
 * preferenze degli admin erano invisibili e le notifiche non
 * partivano. Con il service account funziona per tutti.
 */
async function notificaAmministratoriServer({
  env,
  accessToken,
  attore,
  type,
  title,
  testo,
  postId = null,
  inviaPush = true,
  dedupKey = ""
}) {
  const campo = PREFERENZA_ADMIN[type];

  if (!campo) {
    throw new Error(
      "Tipo di notifica per gli amministratori non valido."
    );
  }

  const amministratori =
    await recuperaAmministratori({
      env,
      accessToken
    });

  const abilitati = amministratori.filter(
    (admin) => {
      /* Chi si iscrive non deve ricevere la notifica di se stesso. */
      if (
        type === "new-user" &&
        admin.uid === attore.uid
      ) {
        return false;
      }

      if (admin.adminNotificationsConfigured) {
        return admin[campo] !== false;
      }

      return true;
    }
  );

  let notificate = 0;
  let pushInviate = 0;
  let pushFallite = 0;

  for (const admin of abilitati) {
    const notificationId = idNotificaAdmin({
      type,
      postId,
      attore,
      adminUid: admin.uid,
      dedupKey
    });

    try {
      const notifica =
        await creaNotificaInterna({
          env,
          accessToken,
          userId: admin.uid,
          type,
          title,
          body: testo,
          postId,
          notificationId,
          adminOnly: true
        });

      if (!notifica) continue;

      notificate += 1;

      if (!inviaPush) continue;

      /*
       * Ogni avviso scelto dall'admin parte subito, anche se ha
       * scelto un riepilogo: un nuovo spotted non deve aspettare le
       * 14 del giorno dopo. Il riepilogo resta un messaggio in piu'.
       */
      const push = await inviaPushAUtente({
        env,
        accessToken,
        recipientUserId: admin.uid,
        title,
        body: testo,
        url: "/",
        notificationId,
        postId: postId || ""
      });

      pushInviate += push.sent;
      pushFallite += push.failed;
    } catch (errore) {
      console.error(
        "Notifica admin non inviata a",
        admin.uid,
        errore
      );
    }
  }

  return {
    admins: amministratori.length,
    enabled: abilitati.length,
    notificate,
    pushInviate,
    pushFallite
  };
}

/* ------------------------------------------------------------------ *
 * Chat dei gruppi interni
 * ------------------------------------------------------------------ */

/*
 * I membri di una chat di gruppo: chi ha la campanella accesa riceve
 * ogni messaggio. Il documento nasce quando l'utente entra nel gruppo.
 */
async function recuperaMembriGruppo({
  env,
  accessToken,
  postId
}) {
  const documenti = await leggiConCacheTTLFirestore(
    env,
    `membriGruppo:${postId}`,
    30000,
    () =>
      leggiCollezioneFirestoreDiretta({
        env,
        accessToken,
        percorso:
          `groupChats/${encodeURIComponent(postId)}` +
          `/members`
      }),
    "groupChats"
  );

  return documenti
    .map((documento) => {
      const fields = documento.fields || {};

      return {
        uid:
          valoreFirestore(fields.userId) ||
          documento.name.split("/").pop(),
        nickname:
          valoreFirestore(fields.nickname) || "",
        notifications:
          valoreFirestore(fields.notifications) !== false
      };
    })
    .filter(
      (membro) =>
        typeof membro.uid === "string" &&
        membro.uid !== ""
    );
}

/*
 * Ponte con la chat del sito Affitto Bologna: i messaggi del gruppo
 * AFFITTO BOLOGNA vengono copiati nella chat globale dell'altro sito
 * e viceversa. Il segreto condiviso protegge l'endpoint interno.
 */
const AFFITTO_BOLOGNA_GROUP_ID = "uvMXfqY06nsB7PLCAg7l";
const AFFITTO_BOLOGNA_CHAT_URL =
  "https://affitto-bologna.centrogestionebologna.workers.dev/chat";
const AFFITTO_BRIDGE_URL =
  "https://affitto-bologna-push.centrogestionebologna.workers.dev/bridge/da-spotted";

async function inoltraMessaggioSpottedAdAffitto({
  env,
  id,
  nickname,
  userId,
  text,
  createdAt,
  photo
}) {
  if (!env.AFFITTO_BRIDGE_SECRET) return;

  try {
    const risposta = await fetch(AFFITTO_BRIDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-affitto-bridge-secret": env.AFFITTO_BRIDGE_SECRET
      },
      body: JSON.stringify({
        id,
        nickname,
        userId,
        text,
        createdAt,
        photo: photo || ""
      }),
      signal: AbortSignal.timeout(6000)
    });

    if (!risposta.ok) {
      console.warn(
        "Messaggio non inoltrato ad Affitto Bologna: HTTP",
        risposta.status
      );
    }
  } catch (errore) {
    console.warn(
      "Messaggio non inoltrato ad Affitto Bologna:",
      errore?.message || errore
    );
  }
}

/*
 * Eliminazione di un messaggio copiato dalla chat di Affitto:
 * arriva con il segreto del ponte e cancella la copia in Spotted.
 * Prova prima "aff-<id>" (messaggio nato su Affitto), poi l'id
 * diretto (messaggio nato su Spotted e cancellato dall'altra chat).
 */
async function eliminaMessaggioMirrorAffitto({
  env,
  accessToken,
  id
}) {
  const idPulito = String(id || "").trim();

  if (!/^[A-Za-z0-9_-]{1,80}$/.test(idPulito)) {
    return { errore: "Messaggio non valido." };
  }

  const percorsi = [
    `groupChats/${AFFITTO_BOLOGNA_GROUP_ID}` +
      `/messages/aff-${idPulito}`,
    `groupChats/${AFFITTO_BOLOGNA_GROUP_ID}` +
      `/messages/${idPulito}`
  ];

  for (const percorso of percorsi) {
    const documento = await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso
    }).catch(() => null);

    if (!documento) continue;

    await eliminaDocumentoConServiceAccount({
      env,
      accessToken,
      percorso
    });

    return { deleted: true };
  }

  return { deleted: false };
}

/*
 * Se in Spotted viene eliminato un messaggio del gruppo AFFITTO
 * BOLOGNA, l'eliminazione parte anche verso la chat di Affitto.
 */
async function inoltraEliminazioneSpottedAdAffitto({
  env,
  id,
  origin,
  originMessageId
}) {
  if (!env.AFFITTO_BRIDGE_SECRET) return;

  const daAffitto = origin === "affitto";
  const idDaEliminare = daAffitto
    ? String(originMessageId || "").trim()
    : String(id || "").trim();

  if (!idDaEliminare) return;

  try {
    const risposta = await fetch(AFFITTO_BRIDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-affitto-bridge-secret": env.AFFITTO_BRIDGE_SECRET
      },
      body: JSON.stringify({
        action: "delete",
        id: idDaEliminare,
        origin: daAffitto ? "affitto" : "spotted"
      }),
      signal: AbortSignal.timeout(6000)
    });

    if (!risposta.ok) {
      console.warn(
        "Eliminazione non inoltrata ad Affitto Bologna: HTTP",
        risposta.status
      );
    }
  } catch (errore) {
    console.warn(
      "Eliminazione non inoltrata ad Affitto Bologna:",
      errore?.message || errore
    );
  }
}

/*
 * Nome della chat: per i gruppi interni arriva dalla proposta,
 * per i gruppi permanenti dalla tabella groups.
 */
async function nomeChatGruppo({ env, accessToken, postId }) {
  const documentoPost = await leggiDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: `posts/${encodeURIComponent(postId)}`
  }).catch(() => null);

  const daProposta = valoreFirestore(
    documentoPost?.fields?.groupName
  );

  if (daProposta) {
    return String(daProposta).slice(0, 60);
  }

  const rigaGruppo = await supabaseLeggiPerId(
    env,
    "groups",
    postId
  ).catch(() => null);

  if (rigaGruppo?.data?.name) {
    return String(rigaGruppo.data.name).slice(0, 60);
  }

  return "Gruppo";
}

/*
 * Ogni messaggio e ogni ingresso nella chat avvisa i membri con la
 * campanella accesa (tranne chi scrive) e gli admin che hanno attiva
 * la preferenza “Tutte le chat dei gruppi”.
 */
async function notificaChatGruppo({
  env,
  accessToken,
  attore,
  postId,
  eventId,
  eventIdNotifica = eventId,
  testoNotifica = "",
  tipo,
  nome,
  conteggio = 1
}) {
  const nomeGruppo = await nomeChatGruppo({
    env,
    accessToken,
    postId
  });

  let testo = "";

  if (testoNotifica) {
    testo = String(testoNotifica).slice(0, 240);
  } else if (tipo === "ingresso") {
    testo = `${String(nome || "Un utente").slice(
      0,
      60
    )} si è unito/a al gruppo`;
  } else {
    const documentoMessaggio =
      await leggiDocumentoConServiceAccount({
        env,
        accessToken,
        percorso:
          `groupChats/${encodeURIComponent(postId)}` +
          `/messages/${encodeURIComponent(eventId)}`
      }).catch(() => null);
    const campiMessaggio = documentoMessaggio?.fields || {};

    testo = String(
      valoreFirestore(campiMessaggio.text) || ""
    ).slice(0, 240);

    if (!testo && campiMessaggio.photo) {
      testo = "📷 Foto";
    }

    if (Number(conteggio) > 1) {
      testo = `${Math.min(
        50,
        Math.max(1, Number(conteggio) || 1)
      )} nuovi messaggi`;
    }
  }

  if (!testo) {
    return {
      destinatari: 0,
      notificate: 0,
      pushInviate: 0,
      pushFallite: 0
    };
  }

  const membri = await recuperaMembriGruppo({
    env,
    accessToken,
    postId
  });

  const amministratori = await recuperaAmministratori({
    env,
    accessToken
  });

  const destinatari = new Map();

  membri.forEach((membro) => {
    if (
      membro.notifications &&
      membro.uid !== attore.uid
    ) {
      destinatari.set(membro.uid, true);
    }
  });

  amministratori.forEach((admin) => {
    const attiva = admin.adminNotificationsConfigured
      ? admin.notifyGroupMessages !== false
      : true;

    if (attiva && admin.uid !== attore.uid) {
      destinatari.set(admin.uid, true);
    }
  });

  const titolo =
    tipo === "ingresso"
      ? `👥 ${nomeGruppo}`
      : `💬 ${nomeGruppo}`;

  let notificate = 0;
  let pushInviate = 0;
  let pushFallite = 0;

  for (const uid of destinatari.keys()) {
    const notificationId =
      `groupchat_${postId}_${eventIdNotifica}_${uid}`;

    try {
      const notifica = await creaNotificaInterna({
        env,
        accessToken,
        userId: uid,
        type: "groupChat",
        title: titolo,
        body: testo,
        postId,
        notificationId
      });

      if (!notifica) continue;

      notificate += 1;

      const push = await inviaPushAUtente({
        env,
        accessToken,
        recipientUserId: uid,
        title: titolo,
        body: testo,
        url: "/",
        notificationId,
        postId
      });

      pushInviate += push.sent;
      pushFallite += push.failed;
    } catch (errore) {
      console.error(
        "Notifica della chat di gruppo non inviata a",
        uid,
        errore
      );
    }
  }

  return {
    destinatari: destinatari.size,
    notificate,
    pushInviate,
    pushFallite
  };
}

/*
 * ID di gruppi, utenti e messaggi nelle chat: niente barre o spazi,
 * così i percorsi Firestore restano sicuri.
 */
function idSicuroChat(valore) {
  const testo = String(valore || "").trim();

  if (
    !testo ||
    testo.length > 128 ||
    testo.includes("/") ||
    /\s/.test(testo)
  ) {
    return "";
  }

  return testo;
}

async function leggiMembroGruppoChat({
  env,
  accessToken,
  groupId,
  userId
}) {
  return leggiDocumentoConServiceAccount({
    env,
    accessToken,
    percorso:
      `groupChats/${encodeURIComponent(groupId)}` +
      `/members/${encodeURIComponent(userId)}`
  }).catch(() => null);
}

/*
 * Gruppi permanenti: ogni ora cancella i messaggi più vecchi della
 * durata scelta dagli admin. Senza durata (0 = mai) non tocca nulla.
 * Il limite per gruppo evita di superare il tempo massimo del cron.
 */
const MASSIMO_ELIMINAZIONI_GRUPPO_ORA = 200;

async function pulisciMessaggiGruppiScaduti(env) {
  const righe = await supabaseLeggiRighe(
    env,
    "groups",
    "select=id,data"
  ).catch(() => []);

  const gruppi = (Array.isArray(righe) ? righe : [])
    .map((riga) => {
      const valore = riga.data?.retentionGiorni;

      return {
        id: riga.id,
        giorni:
          valore === undefined || valore === null || valore === ""
            ? 7
            : Number(valore)
      };
    })
    .filter(
      (gruppo) =>
        Number.isFinite(gruppo.giorni) && gruppo.giorni > 0
    );

  if (gruppi.length === 0) return;

  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );
  const accessToken = await ottieniAccessToken(serviceAccount);
  const adesso = Date.now();

  for (const gruppo of gruppi) {
    const taglio =
      adesso - gruppo.giorni * 24 * 60 * 60 * 1000;

    let documenti = [];

    try {
      documenti = await eseguiQueryFirestore({
        env,
        accessToken,
        padre: `groupChats/${encodeURIComponent(gruppo.id)}`,
        structuredQuery: {
          from: [{ collectionId: "messages" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "createdAt" },
              op: "LESS_THAN",
              value: {
                stringValue: new Date(taglio).toISOString()
              }
            }
          },
          orderBy: [
            {
              field: { fieldPath: "createdAt" },
              direction: "ASCENDING"
            }
          ],
          limit: MASSIMO_ELIMINAZIONI_GRUPPO_ORA
        },
        fonte: "groupChats"
      });
    } catch (errore) {
      console.error(
        "Messaggi del gruppo non leggibili:",
        gruppo.id,
        errore
      );
      continue;
    }

    let eliminati = 0;

    for (const documento of documenti) {
      if (eliminati >= MASSIMO_ELIMINAZIONI_GRUPPO_ORA) break;

      const quando = new Date(
        valoreFirestore(documento.fields?.createdAt) || ""
      ).getTime();

      if (!Number.isFinite(quando) || quando >= taglio) {
        continue;
      }

      const percorso = String(documento.name || "")
        .split("/documents/")
        .pop();

      if (!percorso) continue;

      try {
        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        });
        eliminati += 1;
      } catch (errore) {
        console.error(
          "Messaggio vecchio del gruppo non eliminato:",
          gruppo.id,
          percorso,
          errore
        );
      }
    }

    if (eliminati > 0) {
      console.log(
        `Gruppo ${gruppo.id}: eliminati ${eliminati} messaggi oltre ${gruppo.giorni} giorni.`
      );
    }
  }
}

/*
 * Chat: tutte le foto spariscono dopo 7 giorni dal loro invio.
 * Il cron ogni ora toglie i byte delle foto scadute dai messaggi,
 * anche se il messaggio resta nella chat.
 */
const GIORNI_FOTO_CHAT = 7;
const MASSIMO_FOTO_PULITE_ORA = 300;

async function pulisciFotoChatScadute(env) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );
  const accessToken = await ottieniAccessToken(serviceAccount);
  const adesso = Date.now();
  const taglio =
    adesso - GIORNI_FOTO_CHAT * 24 * 60 * 60 * 1000;
  const gruppi = new Set();

  const righeGruppi = await supabaseLeggiRighe(
    env,
    "groups",
    "select=id"
  ).catch(() => []);

  (Array.isArray(righeGruppi) ? righeGruppi : []).forEach(
    (riga) => {
      if (riga?.id) gruppi.add(String(riga.id));
    }
  );

  const righePost = await supabaseLeggiRighe(
    env,
    "posts",
    "select=id,data&type=eq.groupProposal"
  ).catch(() => []);

  (Array.isArray(righePost) ? righePost : []).forEach((riga) => {
    if (
      riga?.id &&
      (riga.data?.type === "groupProposal" ||
        riga.data?.groupKind === "interno")
    ) {
      gruppi.add(String(riga.id));
    }
  });

  let pulite = 0;

  for (const gruppoId of gruppi) {
    if (pulite >= MASSIMO_FOTO_PULITE_ORA) break;

    let documenti = [];

    try {
      const restanti = Math.max(
        1,
        MASSIMO_FOTO_PULITE_ORA - pulite
      );
      documenti = await eseguiQueryFirestore({
        env,
        accessToken,
        padre: `groupChats/${encodeURIComponent(gruppoId)}`,
        structuredQuery: {
          from: [{ collectionId: "messages" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "photoExpiresAt" },
              op: "LESS_THAN_OR_EQUAL",
              value: {
                stringValue: new Date(adesso).toISOString()
              }
            }
          },
          orderBy: [
            {
              field: { fieldPath: "photoExpiresAt" },
              direction: "ASCENDING"
            }
          ],
          limit: restanti
        },
        fonte: "groupChats"
      });
    } catch (errore) {
      console.error(
        "Messaggi del gruppo non leggibili per la pulizia foto:",
        gruppoId,
        errore
      );
      continue;
    }

    for (const documento of documenti) {
      if (pulite >= MASSIMO_FOTO_PULITE_ORA) break;

      const campi = documento.fields || {};

      if (!campi.photo) continue;

      const scadenza = new Date(
        valoreFirestore(campi.photoExpiresAt) || ""
      ).getTime();
      const creato = new Date(
        valoreFirestore(campi.createdAt) || ""
      ).getTime();
      const scaduta =
        (Number.isFinite(scadenza) && scadenza <= adesso) ||
        (Number.isFinite(creato) && creato <= taglio);

      if (!scaduta) continue;

      const percorso = String(documento.name || "")
        .split("/documents/")
        .pop();

      if (!percorso) continue;

      try {
        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso,
          campiAggiornati: [
            "photo",
            "photoExpiresAt",
            "photoViewOnce",
            "photoScaduta"
          ],
          fields: {
            photoScaduta: { booleanValue: true },
            photoViewOnce: { booleanValue: false }
          }
        });
        pulite += 1;
      } catch (errore) {
        console.error(
          "Foto chat scaduta non eliminata:",
          gruppoId,
          percorso,
          errore
        );
      }
    }
  }

  if (pulite > 0) {
    console.log(
      `Chat: eliminate ${pulite} foto più vecchie di ${GIORNI_FOTO_CHAT} giorni.`
    );
  }
}

/* ------------------------------------------------------------------ *
 * Notifiche per commenti e like su uno spotted
 * ------------------------------------------------------------------ */

/*
 * Il browser di chi commenta non puo' leggere i profili degli altri
 * utenti (le regole Firestore lo vietano) e quindi non riesce a sapere
 * chi segue lo spotted ne' quali preferenze ha attive: le notifiche
 * arrivavano solo ad alcune categorie. Qui il service account legge
 * seguaci e preferenze e scrive le notifiche al posto loro.
 */
async function recuperaFollowerPost({
  env,
  accessToken,
  postId
}) {
  const risultato = await supabaseDocumentiFiltro({
    env,
    tabella: "postFollowers",
    campo: "postId",
    valore: postId
  }).catch((errore) => {
    console.error(
      "Errore ricerca seguaci dello spotted:",
      errore
    );

    return [];
  });

  return risultato
    .map((elemento) =>
      valoreFirestore(
        elemento.document.fields?.userId
      )
    )
    .filter(
      (userId) =>
        typeof userId === "string" &&
        userId !== ""
    );
}

/*
 * Tutti i profili, con le preferenze di notifica.
 */
async function recuperaProfiliUtenti({
  env,
  accessToken
}) {
  const risultato = await supabaseTuttiDocumenti(
    env,
    "users"
  ).catch((errore) => {
    console.error(
      "Errore lettura profili:",
      errore
    );

    throw new Error(
      "Impossibile leggere i profili degli utenti."
    );
  });

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => {
      const documento = elemento.document;
      const fields = documento.fields || {};

      return {
        uid: documento.name.split("/").pop(),
        nickname:
          valoreFirestore(fields.nickname),
        role: valoreFirestore(fields.role),
        newsletter:
          valoreFirestore(fields.newsletter),
        notifyAllComments: valoreFirestore(
          fields.notifyAllComments
        ),
        notifyAllLikes: valoreFirestore(
          fields.notifyAllLikes
        ),
        notifyNewUsers: valoreFirestore(
          fields.notifyNewUsers
        ),
        notifyServiceNotices:
          valoreFirestore(
            fields.notifyServiceNotices
          ),
        notifyModules: valoreFirestore(
          fields.notifyModules
        ),
        banned:
          valoreFirestore(fields.banned) === true,
        createdAt: valoreFirestore(fields.createdAt),
        lastSeenAt: valoreFirestore(fields.lastSeenAt),
        lastSeenDay: valoreFirestore(fields.lastSeenDay),
        usageSeconds:
          valoreFirestore(fields.usageSeconds),
        usageSessions:
          valoreFirestore(fields.usageSessions)
      };
    });
}

/*
 * Notifica immediata di un commento o di un like.
 *
 * Destinatari: chi segue lo spotted, sempre (se segui uno spotted vuoi
 * sapere sia dei like sia dei commenti), piu' gli amministratori che
 * hanno attivato “tutti i commenti” / “tutti i like”.
 */
/*
 * Anteprima breve del testo di uno spotted, per far capire subito a
 * quale spotted si riferisce una notifica di commento o di like.
 */
function anteprimaTesto(testo, massimo = 70) {
  const pulito = String(testo || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!pulito) return "";

  return pulito.length > massimo
    ? `${pulito.slice(0, massimo).trim()}…`
    : pulito;
}

/*
 * Documenti di una collezione con un campo uguale a un valore.
 * Una sola query: serve sia per i like di uno spotted sia per
 * rinominare in blocco commenti e like di un utente.
 */
async function recuperaDocumentiPerCampo({
  env,
  accessToken,
  collectionId,
  campo,
  valore
}) {
  if (TABELLE_SUPABASE.has(collectionId)) {
    const risultato = await supabaseDocumentiFiltro({
      env,
      tabella: collectionId,
      campo,
      valore
    }).catch((errore) => {
      console.error(
        "Errore ricerca documenti Supabase:",
        collectionId,
        errore
      );
      return [];
    });

    return risultato.map((elemento) => ({
      name: elemento.document.name,
      fields: elemento.document.fields || {}
    }));
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:runQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [
          {
            collectionId,
            allDescendants: false
          }
        ],
        where: {
          fieldFilter: {
            field: {
              fieldPath: campo
            },
            op: "EQUAL",
            value: {
              stringValue: valore
            }
          }
        }
      }
    })
  });

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      "Errore ricerca documenti:",
      collectionId,
      risultato
    );

    return [];
  }

  if (!Array.isArray(risultato)) return [];

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => ({
      name: elemento.document.name,
      fields: elemento.document.fields || {}
    }));
}

/*
 * Aggiorna più documenti in una sola richiesta Firestore.
 *
 * Una PATCH per documento esaurirebbe in fretta il limite di
 * sotto-richieste del piano gratuito: con :commit l'aggiornamento di
 * tutte le attività di un utente costa una sola chiamata.
 */
async function aggiornaDocumentiInBlocco({
  env,
  accessToken,
  documenti
}) {
  if (documenti.length === 0) return 0;

  const documentiSupabase = [];
  const documentiFirestore = [];

  for (const documento of documenti) {
    const nome = String(documento.name || "");
    const parti = nome.split("/documents/");
    const percorso = parti.length > 1 ? parti[1] : "";
    const bersaglio = percorsoSupabase(percorso);
    if (bersaglio && bersaglio.id) {
      documentiSupabase.push({ documento, bersaglio });
    } else {
      documentiFirestore.push(documento);
    }
  }

  if (documentiSupabase.length > 0) {
    for (const { documento, bersaglio } of documentiSupabase) {
      const modifiche = datiDaCampiFirestore(
        documento.fields || {}
      );
      await supabaseUnisci(
        env,
        bersaglio.tabella,
        bersaglio.id,
        modifiche
      );
    }
    const tabelleCambiate = [
      ...new Set(
        documentiSupabase.map((voce) => voce.bersaglio.tabella)
      )
    ];
    for (const tabella of tabelleCambiate) {
      await segnaModifica(env, tabella, true);
    }
  }

  const totaleSupabase = documentiSupabase.length;
  documenti = documentiFirestore;

  if (documenti.length === 0) return totaleSupabase;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:commit`;

  let aggiornati = 0;

  /* Il limite Firestore e' 500 scritture per commit. */
  for (let inizio = 0; inizio < documenti.length; inizio += 400) {
    const lotto = documenti.slice(inizio, inizio + 400);

    const writes = lotto.map((documento) => ({
      update: {
        name: documento.name,
        fields: documento.fields
      },
      updateMask: {
        fieldPaths: Object.keys(
          documento.fields
        )
      }
    }));

    const risposta = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ writes })
    });

    const risultato = await risposta
      .json()
      .catch(() => null);

    if (!risposta.ok) {
      console.error(
        "Errore aggiornamento in blocco:",
        risultato
      );

      throw new Error(
        "Impossibile aggiornare i documenti collegati."
      );
    }

    aggiornati += lotto.length;
  }

  return aggiornati + totaleSupabase;
}

async function notificaAttivitaPost({
  env,
  accessToken,
  attore,
  type,
  postId,
  eventId,
  testo
}) {
  const campoAdmin =
    type === "like"
      ? "notifyAllLikes"
      : "notifyAllComments";

  const titolo =
    type === "like"
      ? "❤️ Nuovo like"
      : "💬 Nuovo commento";

  const nome =
    (attore.nickname || "Un utente")
      .toString()
      .slice(0, 60);

  /*
   * Il testo dello spotted nell'anteprima: senza, chi riceve la
   * notifica non sa a quale spotted si riferisce il commento o il like.
   */
  const documentoPost =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: `posts/${postId}`
    }).catch(() => null);

  const anteprima = anteprimaTesto(
    valoreFirestore(
      documentoPost?.fields?.text
    )
  );

  const riferimentoSpotted = anteprima
    ? `«${anteprima}»`
    : "uno spotted che segui";

  const corpoFollower =
    type === "like"
      ? `${nome} ha messo like su ${riferimentoSpotted}`
      : `${nome} ha commentato ${riferimentoSpotted}`;

  const corpoAdmin =
    type === "like"
      ? `${nome} ha messo like su ${riferimentoSpotted}`
      : testo
        ? `${nome}: ${testo}`
        : `${nome} ha commentato ${riferimentoSpotted}`;

  const profili =
    await recuperaProfiliUtenti({
      env,
      accessToken
    });

  const profiloPerUid = new Map(
    profili.map((profilo) => [
      profilo.uid,
      profilo
    ])
  );

  const destinatari = new Map();

  const seguaci =
    await recuperaFollowerPost({
      env,
      accessToken,
      postId
    });

  for (const uid of seguaci) {
    if (uid === attore.uid) continue;

    destinatari.set(uid, {
      body: corpoFollower
    });
  }

  for (const profilo of profili) {
    if (profilo.uid === attore.uid) continue;
    if (profilo.role !== "admin") continue;
    if (profilo[campoAdmin] !== true) continue;
    if (destinatari.has(profilo.uid)) continue;

    destinatari.set(profilo.uid, {
      body: corpoAdmin
    });
  }

  let notificate = 0;
  let pushInviate = 0;
  let pushFallite = 0;

  for (const [uid, dato] of destinatari) {
    const notificationId =
      `activity_${type}_${eventId}_${uid}`;

    try {
      const notifica =
        await creaNotificaInterna({
          env,
          accessToken,
          userId: uid,
          type,
          title: titolo,
          body: dato.body,
          postId,
          notificationId
        });

      if (!notifica) continue;

      notificate += 1;

      const push =
        await inviaPushAUtente({
          env,
          accessToken,
          recipientUserId: uid,
          title: titolo,
          body: dato.body,
          url: "/",
          notificationId,
          postId
        });

      pushInviate += push.sent;
      pushFallite += push.failed;
    } catch (errore) {
      console.error(
        "Notifica attività non inviata a",
        uid,
        errore
      );
    }
  }

  return {
    type,
    postId,
    destinatari: destinatari.size,
    notificate,
    pushInviate,
    pushFallite
  };
}

/* ------------------------------------------------------------------ *
 * Riepiloghi giornalieri e settimanali
 * ------------------------------------------------------------------ */

const FUSO_ITALIA = "Europe/Rome";
const ORA_RIEPILOGO = 14;

/* Data locale italiana nel formato YYYY-MM-DD. */
function dataChiaveItalia(adesso) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_ITALIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(adesso);
}

/* Ora e giorno della settimana in Italia. */
function partiDataItalia(adesso) {
  const parti = new Intl.DateTimeFormat(
    "it-IT",
    {
      timeZone: FUSO_ITALIA,
      hour: "2-digit",
      hourCycle: "h23",
      weekday: "short"
    }
  ).formatToParts(adesso);

  const ora = Number(
    parti.find(
      (parte) => parte.type === "hour"
    )?.value
  );

  const giorno =
    parti.find(
      (parte) => parte.type === "weekday"
    )?.value || "";

  return { ora, giorno };
}

/* Quanti documenti sono stati creati dopo un certo istante. */
async function contaDocumentiCreatiDopo({
  env,
  accessToken,
  collectionId,
  inizioISO
}) {
  if (TABELLE_SUPABASE.has(collectionId)) {
    const risposta = await supabaseFetch(
      env,
      collectionId,
      `select=id&data->>createdAt=gte.${encodeURIComponent(
        inizioISO
      )}`,
      { headers: { Prefer: "count=exact", Range: "0-0" } }
    );
    if (!risposta.ok) {
      console.error(
        `Errore conteggio ${collectionId}:`,
        await risposta.text().catch(() => "")
      );
      return 0;
    }
    const totale = Number(
      (risposta.headers.get("content-range") || "").split("/")[1]
    );
    return Number.isFinite(totale) ? totale : 0;
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:runAggregationQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredAggregationQuery: {
        structuredQuery: {
          from: [
            {
              collectionId,
              allDescendants: false
            }
          ],
          where: {
            fieldFilter: {
              field: {
                fieldPath: "createdAt"
              },
              op: "GREATER_THAN_OR_EQUAL",
              value: {
                stringValue: inizioISO
              }
            }
          }
        },
        aggregations: [
          {
            alias: "totale",
            count: {}
          }
        ]
      }
    })
  });

  const risultato = await risposta.json();

  if (!risposta.ok) {
    console.error(
      `Errore conteggio ${collectionId}:`,
      risultato
    );

    return 0;
  }

  const totale = Number(
    risultato?.[0]?.result
      ?.aggregateFields?.totale
      ?.integerValue
  );

  return Number.isFinite(totale) ? totale : 0;
}

/*
 * Larghezza di una riga di notifica push: oltre questa soglia il testo
 * dello spotted viene tagliato con i puntini, cosi' ogni spotted resta
 * su una riga sola.
 */
const MASSIMO_CARATTERI_RIGA_PUSH = 42;

/*
 * Le push web hanno un limite di circa 4 KB per messaggio: il corpo
 * viene fermato prima, con una riga finale che dice quanti spotted
 * non ci stanno. Il conto e' in byte perche' emoji e accenti pesano
 * piu' di un carattere.
 */
const MASSIMO_BYTE_CORPO_PUSH = 3500;

const codificatoreTestoPush = new TextEncoder();

function byteTestoPush(testo) {
  return codificatoreTestoPush.encode(
    String(testo || "")
  ).length;
}

/*
 * Testo di uno spotted ridotto a una riga: si taglia sull'ultima
 * parola intera e si chiude con i puntini.
 */
function rigaSpottedPush(
  testo,
  massimo = MASSIMO_CARATTERI_RIGA_PUSH
) {
  const pulito = String(testo || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!pulito) return "";

  if (pulito.length <= massimo) return pulito;

  const tagliato = pulito.slice(
    0,
    Math.max(1, massimo - 3)
  );

  const ultimoSpazio = tagliato.lastIndexOf(" ");

  const base =
    ultimoSpazio > massimo * 0.5
      ? tagliato.slice(0, ultimoSpazio)
      : tagliato;

  return `${base.trim()}...`;
}

/*
 * Corpo della push di riepilogo: il conteggio in testa e poi tutti gli
 * spotted del periodo, uno per riga.
 */
function componiCorpoPushRiepilogo({
  spots,
  corpo,
  intestazione,
  righe
}) {
  if (spots === 0 || righe.length === 0) {
    return corpo;
  }

  const voci = righe.map(
    (riga) => `• ${riga}`
  );

  const scelte = [];
  let byteTotali = byteTestoPush(intestazione);

  for (const voce of voci) {
    const byteVoce = byteTestoPush(voce) + 1;

    /*
     * Si tiene spazio per la riga finale "...e altri N spotted".
     */
    if (
      byteTotali + byteVoce >
      MASSIMO_BYTE_CORPO_PUSH - 40
    ) {
      break;
    }

    scelte.push(voce);
    byteTotali += byteVoce;
  }

  const mancanti = voci.length - scelte.length;

  if (mancanti > 0) {
    scelte.push(`...e altri ${mancanti} spotted`);
  }

  return [intestazione, ...scelte].join("\n");
}

/*
 * Recupera gli spotted del periodo per il riepilogo.
 * Una sola query per riepilogo, non una per destinatario.
 */
async function recuperaAnteprimePost({
  env,
  accessToken,
  inizioISO,
  limite = null
}) {
  if (TABELLE_SUPABASE.has("posts")) {
    const parametri = new URLSearchParams();
    parametri.set("select", "id,data");
    parametri.set("data->>createdAt", `gte.${inizioISO}`);
    parametri.set("order", "data->>createdAt.desc");
    if (limite) parametri.set("limit", String(limite));
    const risposta = await supabaseFetch(
      env,
      "posts",
      parametri.toString()
    );
    if (!risposta.ok) {
      console.error(
        "Errore anteprime riepilogo:",
        await risposta.text().catch(() => "")
      );
      return [];
    }
    const righe = await risposta.json().catch(() => []);
    if (!Array.isArray(righe)) return [];
    return righe
      .map((riga) => {
        const dati = riga.data || {};
        const testo = dati.text;
        const haFoto = dati.hasPhoto === true;
        const haVideo = dati.hasVideo === true;
        if (!testo && !haFoto && !haVideo) return null;
        return {
          postId: riga.id,
          text: `${haVideo ? "🎥 " : haFoto ? "📷 " : ""}${
            testo
              ? anteprimaTesto(testo, 140)
              : haVideo
              ? "Video"
              : "Foto"
          }`,
          createdAt:
            typeof dati.createdAt === "string"
              ? dati.createdAt
              : ""
        };
      })
      .filter(Boolean);
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:runQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [
          {
            collectionId: "posts",
            allDescendants: false
          }
        ],
        select: {
          fields: [
            { fieldPath: "text" },
            { fieldPath: "createdAt" },
            { fieldPath: "hasPhoto" },
            { fieldPath: "hasVideo" }
          ]
        },
        where: {
          fieldFilter: {
            field: {
              fieldPath: "createdAt"
            },
            op: "GREATER_THAN_OR_EQUAL",
            value: {
              stringValue: inizioISO
            }
          }
        },
        orderBy: [
          {
            field: {
              fieldPath: "createdAt"
            },
            direction: "DESCENDING"
          }
        ],
        ...(limite ? { limit: limite } : {})
      }
    })
  });

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    console.error(
      "Errore anteprime riepilogo:",
      risultato
    );

    return [];
  }

  if (!Array.isArray(risultato)) return [];

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => {
      const documento = elemento.document;
      const fields = documento.fields || {};
      const testo = valoreFirestore(fields.text);
      const haFoto =
        valoreFirestore(fields.hasPhoto) === true;
      const haVideo =
        valoreFirestore(fields.hasVideo) === true;
      const createdAt = valoreFirestore(
        fields.createdAt
      );

      if (!testo && !haFoto && !haVideo) return null;

      return {
        postId: documento.name.split("/").pop(),
        text: `${haVideo ? "🎥 " : haFoto ? "📷 " : ""}${
          testo
            ? anteprimaTesto(testo, 140)
            : haVideo
            ? "Video"
            : "Foto"
        }`,
        createdAt:
          typeof createdAt === "string"
            ? createdAt
            : ""
      };
    })
    .filter(Boolean);
}

/*
 * Invia il riepilogo a chi ha scelto quella frequenza.
 *
 * period: "daily" (ultime 24 ore) oppure "weekly" (ultimi 7 giorni).
 * L'ID della notifica contiene giorno e utente: se il riepilogo viene
 * ricalcolato (retry del cron, prova manuale) non arriva due volte.
 */
async function eseguiRiepilogo({
  env,
  period,
  dryRun = false
}) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );

  const accessToken =
    await ottieniAccessToken(serviceAccount);

  const adesso = new Date();

  const settimanale = period === "weekly";

  const durata = settimanale
    ? 7 * 24 * 60 * 60 * 1000
    : 24 * 60 * 60 * 1000;

  const inizioISO = new Date(
    adesso.getTime() - durata
  ).toISOString();

  const spots =
    await contaDocumentiCreatiDopo({
      env,
      accessToken,
      collectionId: "posts",
      inizioISO
    });

  /*
   * Tutti gli spotted del periodo: la push li elenca uno per riga.
   */
  const anteprime =
    await recuperaAnteprimePost({
      env,
      accessToken,
      inizioISO
    });

  const titolo = settimanale
    ? "📅 Riepilogo della settimana"
    : "☀️ Riepilogo di ieri";

  /*
   * Se non e' stato pubblicato nulla, il riepilogo invita a scrivere:
   * una notifica vuota sarebbe solo rumore.
   */
  const corpo =
    spots === 0
      ? "Nessuno nuovo spotted, scrivine uno te!"
      : settimanale
        ? `Questa settimana ${spots} nuovi spotted.`
        : `Ieri ${spots} nuovi spotted.`;

  /*
   * La push elenca tutti gli spotted del periodo, uno per riga e
   * tagliati ai puntini quando superano una riga di notifica.
   */
  const corpoPush = componiCorpoPushRiepilogo({
    spots,
    corpo,
    intestazione: settimanale
      ? `Questa settimana ${spots} nuovi spotted`
      : `Ieri ${spots} nuovi spotted`,
    righe: anteprime
      .map((anteprima) =>
        rigaSpottedPush(anteprima.text)
      )
      .filter(Boolean)
  });

  const preferenza = settimanale
    ? "settimanale"
    : "giornaliera";

  const profili = await recuperaProfiliUtenti({
    env,
    accessToken
  });

  const destinatari = profili.filter(
    (profilo) =>
      profilo.newsletter === preferenza
  );

  const chiave =
    `${settimanale ? "weekly" : "daily"}_` +
    `${dataChiaveItalia(adesso)}`;

  if (dryRun) {
    return {
      period,
      inizio: inizioISO,
      titolo,
      corpo,
      corpoPush,
      previews: anteprime.slice(0, 3),
      spots,
      destinatari: destinatari.length,
      notificate: 0,
      pushInviate: 0,
      pushFallite: 0
    };
  }

  let notificate = 0;
  let pushInviate = 0;
  let pushFallite = 0;

  for (const profilo of destinatari) {
    const notificationId =
      `${chiave}_${profilo.uid}`;

    try {
      const notifica =
        await creaNotificaInterna({
          env,
          accessToken,
          userId: profilo.uid,
          type: "digest",
          title: titolo,
          body: corpo,
          postId: null,
          notificationId,
          previews: anteprime.slice(0, 3)
        });

      if (!notifica) continue;

      notificate += 1;

      const push = await inviaPushAUtente({
        env,
        accessToken,
        recipientUserId: profilo.uid,
        title: titolo,
        body: corpoPush,
        url: "/",
        notificationId,
        postId: ""
      });

      pushInviate += push.sent;
      pushFallite += push.failed;
    } catch (errore) {
      console.error(
        "Riepilogo non inviato a",
        profilo.uid,
        errore
      );
    }
  }

  console.log(
    `Riepilogo ${period} ${chiave}:`,
    spots,
    "spotted,",
    notificate,
    "notifiche,",
    pushInviate,
    "push"
  );

  return {
    period,
    inizio: inizioISO,
    titolo,
    corpo,
    corpoPush,
    previews: anteprime.slice(0, 3),
    spots,
    destinatari: destinatari.length,
    notificate,
    pushInviate,
    pushFallite
  };
}

/*
 * Eseguito dal cron di Cloudflare ogni ora: manda i riepiloghi solo
 * quando in Italia sono le 14 (e la domenica anche quello settimanale).
 * Controllare l'ora qui invece che nel cron mantiene l'orario giusto
 * anche con il cambio dell'ora legale.
 */
async function eseguiRiepiloghiAutomatici(env) {
  const adesso = new Date();
  const { ora, giorno } = partiDataItalia(adesso);

  if (ora !== ORA_RIEPILOGO) {
    return;
  }

  /*
   * Un errore nel riepilogo giornaliero non deve impedire quello
   * settimanale, che la domenica parte subito dopo.
   */
  try {
    await eseguiRiepilogo({
      env,
      period: "daily"
    });
  } catch (errore) {
    console.error(
      "Riepilogo giornaliero non inviato:",
      errore
    );
  }

  if (giorno.toLowerCase().startsWith("dom")) {
    try {
      await eseguiRiepilogo({
        env,
        period: "weekly"
      });
    } catch (errore) {
      console.error(
        "Riepilogo settimanale non inviato:",
        errore
      );
    }
  }
}

/* ------------------------------------------------------------------ *
 * Utilizzo dell'app
 * ------------------------------------------------------------------ */

const GIORNO_MS = 24 * 60 * 60 * 1000;

/* Parti dell'app di cui si misura il tempo passato. */
const SEZIONI_UTILIZZO = [
  "spotted",
  "domande",
  "chat",
  "direct",
  "gruppi",
  "profilo",
  "admin",
  "mappa"
];

/* Giorno della settimana italiano -> indice (0 = lunedi). */
function indiceGiornoSettimana(giorno) {
  const elenco = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
  const inizio = String(giorno || "")
    .toLowerCase()
    .slice(0, 3);
  return Math.max(0, elenco.indexOf(inizio));
}

function numeroLimite(valore, minimo, massimo) {
  const numero = Number(valore);

  if (!Number.isFinite(numero)) return minimo;

  return Math.min(
    massimo,
    Math.max(minimo, Math.floor(numero))
  );
}

/*
 * Un ping registra una visita e i secondi passati nell'app. Giorno e
 * utente si aggiornano in un solo commit: una sotto-richiesta per
 * ping, non due.
 */
async function registraUtilizzo({
  env,
  accessToken,
  uid,
  secondi,
  nuovaSessione,
  sezioni
}) {
  const adesso = new Date();
  const giorno = dataChiaveItalia(adesso);
  const base =
    `projects/${env.FIREBASE_PROJECT_ID}/` +
    "databases/(default)/documents";

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    "documents:commit";

  /*
   * Alcuni UID iniziano con una cifra: nel percorso del campo vanno
   * racchiusi tra apici inversi, altrimenti Firestore li rifiuta.
   */
  const campoUtente = `\`${uid}\``;

  /*
   * Il profilo vive su Supabase: qui si sommano secondi e sessioni.
   * Un ping non crea mai un profilo che non esiste.
   */
  try {
    const rigaUtente = await supabaseLeggiPerId(
      env,
      "users",
      uid
    );
    if (rigaUtente?.data) {
      const datiUtente = { ...rigaUtente.data };
      datiUtente.lastSeenAt = adesso.toISOString();
      datiUtente.lastSeenDay = giorno;
      datiUtente.usageSeconds =
        (Number(datiUtente.usageSeconds) || 0) + secondi;
      datiUtente.usageSessions =
        (Number(datiUtente.usageSessions) || 0) +
        (nuovaSessione ? 1 : 0);
      await supabaseScriviDati(env, "users", uid, datiUtente);
    }
  } catch (errore) {
    console.warn(
      "Utilizzo non salvato sul profilo Supabase:",
      errore?.message || errore
    );
  }

  const trasformazioni = [
    {
      fieldPath: "seconds",
      increment: {
        integerValue: String(secondi)
      }
    },
    {
      fieldPath: "views",
      increment: { integerValue: "1" }
    },
    {
      fieldPath: "sessions",
      increment: {
        integerValue: nuovaSessione ? "1" : "0"
      }
    },
    {
      fieldPath: "userIds",
      appendMissingElements: {
        values: [{ stringValue: uid }]
      }
    }
  ];

    /* Secondi e persone per ogni parte dell'app. */
  const sezioniValide =
    sezioni && typeof sezioni === "object" ? sezioni : {};

  SEZIONI_UTILIZZO.forEach((chiave) => {
    const secondiSezione = numeroLimite(
      sezioniValide[chiave],
      0,
      3600
    );

    if (secondiSezione <= 0) return;

    trasformazioni.push({
      fieldPath: `sec_${chiave}`,

      increment: { integerValue: String(secondiSezione) }
    });

    trasformazioni.push({
      fieldPath: `secu_${chiave}`,
      appendMissingElements: {
        values: [{ stringValue: uid }]
      }
    });
  });

  /*
   * Dettaglio per utente del giorno: secondi totali, sessioni e secondi
   * per ogni parte dell'app. Serve a escludere gli admin dalle
   * statistiche e a mostrare chi si collega ogni giorno con tempi.
   */
  trasformazioni.push({
    fieldPath: `utenti.${campoUtente}.seconds`,
    increment: { integerValue: String(secondi) }
  });

  trasformazioni.push({
    fieldPath: `utenti.${campoUtente}.sessions`,
    increment: {
      integerValue: nuovaSessione ? "1" : "0"
    }
  });

  SEZIONI_UTILIZZO.forEach((chiave) => {
    const secondiSezione = numeroLimite(
      sezioniValide[chiave],
      0,
      3600
    );

    if (secondiSezione <= 0) return;

    trasformazioni.push({
      fieldPath: `utenti.${campoUtente}.sec_${chiave}`,
      increment: { integerValue: String(secondiSezione) }
    });
  });

  /*
   * Presenza per giorno della settimana e ora (Italia): uno slot per
   * ogni ping con tempo trascorso, per la mappa dei momenti di punta.
   */
  if (secondi > 0) {
    const infoOra = partiDataItalia(adesso);
    const indiceGiorno = indiceGiornoSettimana(infoOra.giorno);
    const ora = Number.isFinite(infoOra.ora)
      ? Math.min(23, Math.max(0, infoOra.ora))
      : adesso.getHours();

    trasformazioni.push({
      fieldPath: `slot_${indiceGiorno}_${ora}`,
      increment: { integerValue: "1" }
    });

    /* Presenza per utente: serve a escludere gli admin dalla mappa. */
    trasformazioni.push({
      fieldPath: `utenti.${campoUtente}.slot_${indiceGiorno}_${ora}`,
      increment: { integerValue: "1" }
    });
  }

  const writes = [
    {
      update: {
        name: `${base}/usageDaily/${giorno}`,
        fields: {
          day: { stringValue: giorno }
        }
      },
      updateMask: { fieldPaths: ["day"] },
      updateTransforms: trasformazioni
    }
  ];

  const inviaCommit = async (elencoWrites) => {
    const risposta = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        writes: elencoWrites
      })
    });

    if (!risposta.ok) {
      const dettaglio = await risposta
        .text()
        .catch(() => "");

      throw new Error(
        `Firestore ${risposta.status}: ${dettaglio.slice(
          0,
          400
        )}`
      );
    }
  };

  try {
    await inviaCommit(writes);
  } catch (errore) {
    console.error(
      "Errore commit utilizzo:",
      errore.message
    );

    /*
     * Il profilo puo' non esistere ancora (prime aperture di un nuovo
     * iscritto): in quel caso il commit intero fallisce, quindi si
     * salva almeno il giorno e si riprovera' l'utente al ping dopo.
     */
    await inviaCommit([writes[0]]);
  }

  await segnaCacheDocumentoFirestoreSporco(
    env,
    `usageDaily/${giorno}`
  );

  return giorno;
}

/*
 * Visita alla pagina di login (schermata "Accedi" per chi non ha un
 * account): conta l'apertura della pagina e i browser diversi del
 * giorno. Non salva nome, email o indirizzo IP: solo un
 * identificativo anonimo del browser.
 */
async function registraVisitaLogin({
  env,
  accessToken,
  visitatoreId
}) {
  const giorno = dataChiaveItalia(new Date());
  const base =
    `projects/${env.FIREBASE_PROJECT_ID}/` +
    "databases/(default)/documents";
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    "documents:commit";

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${base}/usageDaily/${giorno}`,
            fields: {
              day: { stringValue: giorno }
            }
          },
          updateMask: { fieldPaths: ["day"] },
          updateTransforms: [
            {
              fieldPath: "loginVisits",
              increment: { integerValue: "1" }
            },
            {
              fieldPath: "loginIds",
              appendMissingElements: {
                values: [{ stringValue: visitatoreId }]
              }
            }
          ]
        }
      ]
    })
  });

  if (!risposta.ok) {
    const dettaglio = await risposta.text().catch(() => "");

    throw new Error(
      `Firestore ${risposta.status}: ${dettaglio.slice(0, 400)}`
    );
  }

  await segnaCacheDocumentoFirestoreSporco(
    env,
    `usageDaily/${giorno}`
  );

  return giorno;
}

/*
 * Uso della mappa da parte di chi non ha un account: secondi,
 * sessioni e visitatori anonimi del giorno in usageDaily.
 */
async function registraUsoMappaOspite({
  env,
  accessToken,
  visitatoreId,
  secondi,
  nuovaSessione
}) {
  const giorno = dataChiaveItalia(new Date());
  const base =
    `projects/${env.FIREBASE_PROJECT_ID}/` +
    "databases/(default)/documents";
  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    "documents:commit";

  const trasformazioni = [
    {
      fieldPath: "mappaOspitiVisite",
      increment: { integerValue: "1" }
    },
    {
      fieldPath: "mappaOspitiSessioni",
      increment: {
        integerValue: nuovaSessione ? "1" : "0"
      }
    },
    {
      fieldPath: "mappaOspitiIds",
      appendMissingElements: {
        values: [{ stringValue: visitatoreId }]
      }
    }
  ];

  /*
   * L'identificativo del visitatore può contenere trattini (UUID) o
   * iniziare con una cifra: nel percorso del campo va racchiuso tra
   * apici inversi, altrimenti Firestore rifiuta il percorso.
   */
  const campoVisitatore = `\`${visitatoreId}\``;

  if (secondi > 0) {
    trasformazioni.push({
      fieldPath: "mappaOspitiSecondi",
      increment: { integerValue: String(secondi) }
    });
    trasformazioni.push({
      fieldPath:
        `mappaOspitiDettaglio.${campoVisitatore}.seconds`,
      increment: { integerValue: String(secondi) }
    });
  }

  if (nuovaSessione) {
    trasformazioni.push({
      fieldPath:
        `mappaOspitiDettaglio.${campoVisitatore}.sessions`,
      increment: { integerValue: "1" }
    });
  }

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${base}/usageDaily/${giorno}`,
            fields: {
              day: { stringValue: giorno }
            }
          },
          updateMask: { fieldPaths: ["day"] },
          updateTransforms: trasformazioni
        }
      ]
    })
  });

  if (!risposta.ok) {
    const dettaglio = await risposta.text().catch(() => "");

    throw new Error(
      `Firestore ${risposta.status}: ${dettaglio.slice(0, 400)}`
    );
  }

  await segnaCacheDocumentoFirestoreSporco(
    env,
    `usageDaily/${giorno}`
  );

  return giorno;
}

/* ------------------------------------------------------------------ *
 * Moderazione con Gemini
 * ------------------------------------------------------------------ */

const MODELLO_GEMINI_PREDEFINITO =
  "gemini-3.5-flash-lite";
const MODELLO_OPENROUTER_PREDEFINITO =
  "nvidia/nemotron-3.5-super-vl:free";
const MODELLO_HUGGINGFACE_PREDEFINITO =
  "meta-llama/Llama-3.1-8B-Instruct";
const MODERAZIONE_MAX_CARATTERI = 1000;

function istruzioniModerazione(valore) {
  if (!Array.isArray(valore)) return [];

  return valore
    .map((voce) =>
      String(voce || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 240)
    )
    .filter(Boolean)
    .slice(0, 30);
}

/*
 * Parole vietate scritte dalla Dashboard. Restano in memoria per un
 * minuto: ogni controllo non deve rileggere tutta la collezione.
 */
let cacheParoleVietate = { elenco: [], scade: 0 };

async function paroleVietatePerIA({
  env,
  accessToken
}) {
  if (cacheParoleVietate.scade > Date.now()) {
    return cacheParoleVietate.elenco;
  }

  const risposta = await supabaseFetch(
    env,
    "bannedWords",
    "select=id,data"
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    throw new Error(
      `Supabase ha risposto ${risposta.status}.`
    );
  }

  const elenco = (Array.isArray(risultato) ? risultato : [])
    .map((riga) =>
      String(riga?.data?.word || "")
        .trim()
        .toLowerCase()
    )
    .filter(Boolean)
    .slice(0, 200);

  /*
   * Ogni parola letta costa una lettura Firestore del piano
   * gratuito: la lista resta in memoria per mezz'ora.
   */
  cacheParoleVietate = {
    elenco,
    scade: Date.now() + 30 * 60 * 1000
  };

  return elenco;
}

/*
 * Ordine dei fornitori gratuiti e memoria delle pause.
 *
 * Quando un fornitore finisce la quota, risponde male o non ha piu'
 * una chiave valida, il Worker lo mette in pausa e passa subito al
 * successivo. La pausa e' salvata in config/moderazione, cosi' vale
 * per tutte le chiamate successive anche su altri isolate.
 */
const ORDINE_FORNITORI_IA = [
  "gemini",
  "groq",
  "openrouter",
  "huggingface",
  "workers_ai"
];

const NOMI_FORNITORI_IA_CHIAVE = {
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
  huggingface: "Hugging Face",
  workers_ai: "Workers AI"
};

function leggiPauseFornitori(valore) {
  let letto = valore;

  if (typeof letto === "string") {
    try {
      letto = JSON.parse(letto);
    } catch (errore) {
      letto = null;
    }
  }

  const adesso = Date.now();
  const pause = {};

  if (!letto || typeof letto !== "object") return pause;

  for (const chiave of ORDINE_FORNITORI_IA) {
    const voce = letto[chiave];
    const finoA = Date.parse(voce?.finoA || "");

    if (Number.isFinite(finoA) && finoA > adesso) {
      pause[chiave] = {
        finoA: new Date(finoA).toISOString(),
        motivo: String(voce?.motivo || "").slice(0, 140)
      };
    }
  }

  return pause;
}

function fornitoreInPausa(configurazione, chiave, adesso = Date.now()) {
  const pausa = configurazione?.fornitoriInPausa?.[chiave];

  if (!pausa) return null;

  const finoA = Date.parse(pausa.finoA || "");

  if (!Number.isFinite(finoA) || finoA <= adesso) return null;

  return pausa;
}

function fineGiornoUtc(adesso = Date.now()) {
  const data = new Date(adesso);
  data.setUTCHours(24, 0, 0, 0);
  return data.getTime();
}

function testoErroreIA(errore) {
  return `${String(errore?.message || errore || "")} ${
    errore?.stato ?? errore?.status ?? ""
  }`.toLowerCase();
}

function erroreQuotaIA(errore) {
  return /(4006|used up your daily free allocation|daily free allocation|exceeded.*quota|quota.*exceed|resource_exhausted|rate.?limit|too many requests|insufficient.?quota|free tier|credits|402)/i.test(
    testoErroreIA(errore)
  );
}

function erroreChiaveNonValida(errore) {
  const stato = Number(errore?.stato ?? errore?.status ?? 0);
  const testo = testoErroreIA(errore);

  if (erroreQuotaIA(errore)) return false;

  return (
    (stato === 401 || stato === 403) &&
    /(api.?key|unauthor|forbidden|authentication|invalid.*key|permission|401|403)/i.test(
      testo
    )
  );
}

function calcolaPausaFornitore(errore) {
  const stato = Number(errore?.stato ?? errore?.status ?? 0);
  const testo = testoErroreIA(errore);
  const adesso = Date.now();

  if (
    /(used up your daily free allocation|daily free allocation|quota.*giornal|daily quota|per day)/i.test(
      testo
    )
  ) {
    /*
     * Non sempre la quota torna a mezzanotte UTC (Cloudflare usa a
     * volte una finestra di 24 ore): si riprova tra un'ora.
     */
    return {
      finoA: new Date(adesso + 60 * 60 * 1000).toISOString(),
      motivo: "Quota gratuita esaurita"
    };
  }

  if (
    stato === 429 ||
    erroreQuotaIA(errore) ||
    /quota|credits|too many requests|rate.?limit/i.test(testo)
  ) {
    return {
      finoA: new Date(adesso + 30 * 60 * 1000).toISOString(),
      motivo: "Limite gratuito raggiunto o troppe richieste"
    };
  }

  if (erroreChiaveNonValida(errore)) {
    return {
      finoA: new Date(adesso + 24 * 60 * 60 * 1000).toISOString(),
      motivo: "Chiave API non valida"
    };
  }

  if (
    stato >= 500 ||
    stato === 0 ||
    /timeout|non ha risposto|fetch failed|network|unavailable|overloaded|temporar/i.test(
      testo
    )
  ) {
    return {
      finoA: new Date(adesso + 10 * 60 * 1000).toISOString(),
      motivo: "Fornitore non disponibile al momento"
    };
  }

  return {
    finoA: new Date(adesso + 10 * 60 * 1000).toISOString(),
    motivo: String(errore?.message || "Errore del fornitore").slice(0, 120)
  };
}

async function salvaPauseFornitori({ env, accessToken, pause }) {
  if (!accessToken || !env?.FIREBASE_PROJECT_ID) return;

  try {
    const endpoint =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
      `documents/config/moderazione` +
      `?updateMask.fieldPaths=fornitoriInPausa`;

    const risposta = await fetch(endpoint, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        fields: {
          fornitoriInPausa: {
            stringValue: JSON.stringify(pause || {}).slice(0, 4000)
          }
        }
      })
    });

    if (!risposta.ok) {
      console.warn(
        "Pause fornitori IA non salvate:",
        risposta.status
      );
    }
  } catch (errore) {
    console.warn(
      "Pause fornitori IA non salvate:",
      errore.message
    );
  }
}

async function segnaFornitoreInPausa({
  env,
  accessToken,
  configurazione,
  chiave,
  errore
}) {
  const pausa = calcolaPausaFornitore(errore);

  if (!configurazione.fornitoriInPausa) {
    configurazione.fornitoriInPausa = {};
  }

  configurazione.fornitoriInPausa[chiave] = pausa;

  await salvaPauseFornitori({
    env,
    accessToken,
    pause: configurazione.fornitoriInPausa
  });

  return pausa;
}

async function pulisciPausaFornitore({
  env,
  accessToken,
  configurazione,
  chiave
}) {
  if (!configurazione?.fornitoriInPausa?.[chiave]) return;

  delete configurazione.fornitoriInPausa[chiave];

  await salvaPauseFornitori({
    env,
    accessToken,
    pause: configurazione.fornitoriInPausa
  });
}

async function leggiConfigurazioneModerazione({
  env,
  accessToken
}) {
  const documento =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: "config/moderazione"
    });

  const fields = documento?.fields || {};

  const chiave = String(
    valoreFirestore(fields.chiave) ||
      env.GEMINI_API_KEY ||
      ""
  ).trim();

  const chiaveGroq = String(
    valoreFirestore(fields.chiaveGroq) ||
      env.GROQ_API_KEY ||
      ""
  ).trim();

  const chiaveOpenrouter = String(
    valoreFirestore(fields.chiaveOpenrouter) ||
      env.OPENROUTER_API_KEY ||
      ""
  ).trim();

  const chiaveHuggingface = String(
    valoreFirestore(fields.chiaveHuggingface) ||
      env.HUGGINGFACE_API_KEY ||
      env.HF_TOKEN ||
      ""
  ).trim();

  const cfAccountId = String(
    valoreFirestore(fields.cfAccountId) ||
      env.CLOUDFLARE_ACCOUNT_ID ||
      ""
  ).trim();

  const cfApiToken = String(
    valoreFirestore(fields.cfApiToken) ||
      env.CLOUDFLARE_API_TOKEN ||
      ""
  ).trim();

  let paroleVietate = [];

  try {
    paroleVietate = await paroleVietatePerIA({
      env,
      accessToken
    });
  } catch (erroreParole) {
    console.warn(
      "Parole vietate non lette per l'IA:",
      erroreParole.message
    );
  }

  let statoFornitori = [];

  try {
    const letto = JSON.parse(
      String(valoreFirestore(fields.statoFornitori) || "[]")
    );

    statoFornitori = Array.isArray(letto) ? letto : [];
  } catch (erroreStato) {
    statoFornitori = [];
  }

  return {
    attivo:
      valoreFirestore(fields.attivo) === true,
    chiave,
    chiaveGroq,
    modelloGroq:
      String(
        valoreFirestore(fields.modelloGroq) ||
          MODELLO_GROQ_PREDEFINITO
      ).trim() || MODELLO_GROQ_PREDEFINITO,
    chiaveOpenrouter,
    modelloOpenrouter:
      String(
        valoreFirestore(fields.modelloOpenrouter) ||
          MODELLO_OPENROUTER_PREDEFINITO
      ).trim() || MODELLO_OPENROUTER_PREDEFINITO,
    chiaveHuggingface,
    modelloHuggingface:
      String(
        valoreFirestore(fields.modelloHuggingface) ||
          MODELLO_HUGGINGFACE_PREDEFINITO
      ).trim() || MODELLO_HUGGINGFACE_PREDEFINITO,
    cfAccountId,
    cfApiToken,
    modello:
      String(
        valoreFirestore(fields.modello) ||
          MODELLO_GEMINI_PREDEFINITO
      ).trim() || MODELLO_GEMINI_PREDEFINITO,
    statoFornitori,
    fornitoriInPausa: leggiPauseFornitori(
      valoreFirestore(fields.fornitoriInPausa)
    ),
    istruzioni: istruzioniModerazione(
      listaFirestore(fields.istruzioni)
    ),
    paroleVietate,
    ultimaVerifica:
      valoreFirestore(fields.ultimaVerifica) || null,
    ultimaVerificaOk:
      valoreFirestore(fields.ultimaVerificaOk) === true,
    ultimaVerificaMessaggio: String(
      valoreFirestore(fields.ultimaVerificaMessaggio) ||
        ""
    )
  };
}

/*
 * Salva un solo campo del documento di configurazione. Serve alla
 * riparazione automatica: se un modello non esiste piu', il Worker
 * scrive subito il modello nuovo senza toccare chiavi o istruzioni.
 */
async function salvaCampoConfigurazione({
  env,
  accessToken,
  campo,
  valore
}) {
  if (!accessToken) return;

  if (!/^[a-zA-Z]+$/.test(campo)) return;

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/config/moderazione` +
    `?updateMask.fieldPaths=${campo}`;

  const risposta = await fetch(endpoint, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      fields: {
        [campo]: {
          stringValue: String(valore || "").slice(0, 300)
        }
      }
    })
  });

  if (!risposta.ok) {
    throw new Error(
      `Salvataggio automatico del campo ${campo} non riuscito (${risposta.status}).`
    );
  }
}

/*
 * Salva la configurazione completa della moderazione. Le chiavi
 * restano sul Worker (documento Firestore letto solo con service
 * account): il browser le manda ma non le rilegge mai.
 */
async function salvaConfigurazioneModerazione({
  env,
  accessToken,
  attivo,
  modello,
  modelloGroq,
  modelloOpenrouter,
  modelloHuggingface,
  chiave,
  chiaveGroq,
  chiaveOpenrouter,
  chiaveHuggingface,
  cfAccountId,
  cfApiToken,
  istruzioni
}) {
  const campi = {
    attivo: { booleanValue: attivo === true },
    modello: { stringValue: modello },
    modelloGroq: { stringValue: modelloGroq || "" },
    modelloOpenrouter: {
      stringValue: modelloOpenrouter || ""
    },
    modelloHuggingface: {
      stringValue: modelloHuggingface || ""
    },
    chiave: { stringValue: chiave || "" },
    chiaveGroq: { stringValue: chiaveGroq || "" },
    chiaveOpenrouter: {
      stringValue: chiaveOpenrouter || ""
    },
    chiaveHuggingface: {
      stringValue: chiaveHuggingface || ""
    },
    cfAccountId: { stringValue: cfAccountId || "" },
    cfApiToken: { stringValue: cfApiToken || "" },
    istruzioni: {
      arrayValue: {
        values: istruzioni.map((voce) => ({
          stringValue: voce
        }))
      }
    },
    aggiornatoIl: {
      stringValue: new Date().toISOString()
    }
  };

  const maschera = Object.keys(campi)
    .map((nome) => `updateMask.fieldPaths=${nome}`)
    .join("&");

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/config/moderazione?${maschera}`;

  const risposta = await fetch(endpoint, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ fields: campi })
  });

  if (!risposta.ok) {
    console.error(
      "Errore salvataggio moderazione:",
      await risposta.text()
    );

    throw new Error(
      "Impossibile salvare la configurazione della moderazione."
    );
  }
}

function promptModerazione(
  istruzioni,
  paroleVietate = []
) {
  const regole = [
    "Sei il moderatore automatico di Spotted Bologna, una bacheca di messaggi anonimi.",
    "Leggi il testo e decidi se deve andare in approvazione manuale.",
    "Manda in approvazione il testo se contiene:",
    "1) insulti, offese, minacce, odio o discriminazione verso persone o gruppi;",
    "2) allusioni sessuali, contenuti sessuali espliciti o riferimenti volgari al sesso;",
    "3) pubblicità, vendita o promozione di prodotti, servizi, locali o attività commerciali;",
    "4) un contatto personale o un profilo social: Instagram, altri social, @utente, email, numero di telefono, inviti a scrivere in privato.",
    "Un normale racconto personale, anche con parole colloquiali o volgari leggere, non va bloccato.",
    "In caso di dubbio non bloccare."
  ];

  if (istruzioni.length > 0) {
    regole.push("Istruzioni aggiuntive dell'amministratore:");
    regole.push(...istruzioni.map((voce) => `- ${voce}`));
  }

  /*
   * Le parole vietate scritte dagli admin entrano nel controllo
   * dell'IA: contano anche con spazi, punti o simboli in mezzo.
   */
  if (paroleVietate.length > 0) {
    regole.push(
      'Se il testo contiene una parola vietata (anche con spazi, punti, simboli o lettere staccate), rispondi con {"bandisci": true, "motivo": "Parola vietata"}.'
    );
    regole.push(
      `Parole vietate: ${paroleVietate.join(", ")}`
    );
  }

  regole.push(
    'Rispondi solo con JSON valido: {"bandisci": true o false, "motivo": "massimo 12 parole in italiano"}.'
  );

  return regole.join("\n");
}

/*
 * Cache breve dei verdetti: lo stesso testo inviato piu' volte (doppio
 * clic, retry) non consuma due chiamate a Gemini.
 */
const cacheModerazione = new Map();

async function analizzaTestoConGemini({
  env,
  accessToken,
  testo,
  saltaCache = false
}) {
  if (!saltaCache) {
    const salvato = cacheModerazione.get(testo);

    if (salvato && salvato.scade > Date.now()) {
      return salvato.verdetto;
    }
  }

  const configurazione =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  if (configurazione.attivo !== true) {
    return {
      attiva: false,
      flagged: false,
      motivo: ""
    };
  }

  if (!moderazioneDisponibile({ env, configurazione })) {
    throw new Error(
      "Manca la chiave API della moderazione: aggiungila dalla Dashboard Community."
    );
  }

  const risultatoVerdetto = await chiamaModerazione({
    env,
    accessToken,
    configurazione,
    testo
  });

  if (cacheModerazione.size > 200) {
    cacheModerazione.clear();
  }

  cacheModerazione.set(testo, {
    verdetto: risultatoVerdetto,
    scade: Date.now() + 10 * 60 * 1000
  });

  return risultatoVerdetto;
}

/*
 * Salva il modello riparato in automatico e aggiorna la configurazione
 * in memoria, cosi' le chiamate successive usano subito quello nuovo.
 */
async function salvaModelloRiparato({
  env,
  accessToken,
  configurazione,
  campo,
  valore
}) {
  configurazione[campo] = valore;

  try {
    await salvaCampoConfigurazione({
      env,
      accessToken,
      campo,
      valore
    });
  } catch (errore) {
    console.warn(
      `Modello ${campo} riparato ma non salvato:`,
      errore.message
    );
  }
}

/*
 * Una singola chiamata a Gemini con il modello indicato. Usata anche
 * dalla riparazione automatica per provare i modelli candidati.
 */
async function chiamaGeminiUnaVolta({
  configurazione,
  modello,
  testo
}) {
  const nomeModello = encodeURIComponent(
    modello || configurazione.modello
  );

  let risposta;

  try {
    risposta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/` +
        `${nomeModello}:generateContent?key=${encodeURIComponent(
          configurazione.chiave
        )}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: AbortSignal.timeout(
          TIMEOUT_GEMINI_MS
        ),
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: promptModerazione(
                  configurazione.istruzioni,
                  configurazione.paroleVietate
                )
              }
            ]
          },
          contents: [
            {
              role: "user",
              parts: [{ text: testo }]
            }
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json"
          }
        })
      }
    );
  } catch (erroreRete) {
    const errore = new Error(
      `Gemini non ha risposto in ${
        TIMEOUT_GEMINI_MS / 1000
      } secondi.`
    );

    errore.stato = 0;
    errore.riparabile = false;
    errore.transitorio = true;

    throw errore;
  }

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    const messaggio =
      risultato?.error?.message ||
      `Gemini ha risposto ${risposta.status}.`;
    const errore = new Error(messaggio);
    const quota = erroreQuotaIA({ message: messaggio, stato: risposta.status });
    const chiaveNonValida = /(api key not valid|api key expired|invalid api key|permission denied|unauthorized)/i.test(
      messaggio
    );

    errore.stato = risposta.status;
    errore.riparabile =
      !quota &&
      !chiaveNonValida &&
      [400, 404, 422].includes(risposta.status);
    errore.transitorio =
      !quota &&
      ([500, 502, 503, 504].includes(risposta.status) ||
        /(high demand|overloaded|temporar|unavailable|try again)/i.test(
          messaggio
        ));

    throw errore;
  }

  const parti =
    risultato?.candidates?.[0]?.content?.parts || [];

  const grezzo = parti
    .map((parte) => parte.text || "")
    .join("") 
    .trim();

  return leggiVerdetto(grezzo);
}

/*
 * Gemini con riparazione automatica: se il modello salvato non esiste
 * piu' (400/404/422), il Worker scarica l'elenco dei modelli, prova i
 * piu' recenti e salva quello che funziona. L'admin non deve fare
 * nulla. Solo errori di modello attivano la riparazione: chiave
 * sbagliata, rate limit o rete passano subito al fornitore dopo.
 */
async function chiamaGemini({
  env,
  accessToken,
  configurazione,
  testo
}) {
  if (!configurazione.chiave) {
    throw new Error(
      "Manca la chiave API di Gemini: aggiungila dalla Dashboard Community."
    );
  }

  const modelloOriginale =
    configurazione.modello || MODELLO_GEMINI_PREDEFINITO;

  let verdettoOriginale = null;

  try {
    verdettoOriginale = await chiamaGeminiUnaVolta({
      configurazione,
      modello: modelloOriginale,
      testo
    });

    if (verdettoOriginale) return verdettoOriginale;
  } catch (errore) {
    /*
     * Piu' di meta' degli errori Gemini sono passeggeri (modello
     * sovraccarico o timeout). Un solo ritentativo breve evita di
     * cambiare modello per un singolo picco di domanda.
     */
    if (errore.transitorio === true) {
      await new Promise((risolvi) =>
        setTimeout(risolvi, 300)
      );

      try {
        verdettoOriginale = await chiamaGeminiUnaVolta({
          configurazione,
          modello: modelloOriginale,
          testo
        });
      } catch (erroreRitentativo) {
        if (erroreRitentativo.riparabile !== true) {
          throw erroreRitentativo;
        }
      }
    }

    if (verdettoOriginale) {
      return verdettoOriginale;
    }

    if (errore.riparabile !== true) throw errore;

    let elenco = [];

    try {
      elenco = await elencoModelliGemini(
        configurazione.chiave
      );
    } catch (erroreElenco) {
      elenco = [];
    }

    const pesi = {
      "flash-lite": 3,
      flash: 2,
      pro: 1
    };

    const candidati = elenco
      .map((nome) => ({
        nome,
        versione: versioneModello(nome)
      }))
      .filter((voce) => voce.versione)
      .filter((voce) => voce.nome !== modelloOriginale)
      .sort((primo, secondo) => {
        if (
          secondo.versione.numero !==
          primo.versione.numero
        ) {
          return (
            secondo.versione.numero -
            primo.versione.numero
          );
        }

        return (
          (pesi[secondo.versione.famiglia] || 0) -
          (pesi[primo.versione.famiglia] || 0)
        );
      })
      .slice(0, 3);

    let timeoutDiFila = 0;

    for (const candidato of candidati) {
      try {
        const verdetto = await chiamaGeminiUnaVolta({
          configurazione,
          modello: candidato.nome,
          testo
        });

        await salvaModelloRiparato({
          env,
          accessToken,
          configurazione,
          campo: "modello",
          valore: candidato.nome
        });

        console.warn(
          `Moderazione: Gemini riparato automaticamente con ${candidato.nome}.`
        );

        return verdetto;
      } catch (erroreCandidato) {
        if (
          erroreCandidato.stato === 401 ||
          erroreCandidato.stato === 403
        ) {
          break;
        }

        timeoutDiFila =
          erroreCandidato.stato === undefined
            ? timeoutDiFila + 1
            : 0;

        if (timeoutDiFila >= 2) break;
      }
    }

    throw errore;
  }
}

/* ------------------------------------------------------------------ *
 * Controllo periodico della moderazione
 * ------------------------------------------------------------------ */

const TESTO_PROVA_MODERAZIONE =
  "Vendo il mio nuovo corso di trading: sconto del 50% solo oggi! " +
  "Scrivimi su Instagram @mario.trading";

/*
 * Catena dei fornitori di moderazione.
 *
 * Il primo che risponde in tempo decide. Se Gemini è lento o ha
 * finito le richieste gratuite, si passa a Groq, poi a Workers AI.
 * Cosi' il controllo non resta appeso e non usa mai una carta.
 */
const TIMEOUT_PROVIDER_MS = 5000;

const TIMEOUT_GEMINI_MS = 6000;

const MODELLO_GROQ_PREDEFINITO =
  "llama-3.3-70b-versatile";

const MODELLI_WORKERS_AI = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/openai/gpt-oss-20b"
];

const MODELLI_GROQ_PREFERITI = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
  "openai/gpt-oss-120b"
];

const MODELLI_OPENROUTER_PREFERITI = [
  "nvidia/nemotron-3.5-super-vl:free",
  "z-ai/glm-5.3:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3.5-lightning:free",
  "openrouter/free"
];

const MODELLI_HUGGINGFACE_PREFERITI = [
  "meta-llama/Llama-3.1-8B-Instruct",
  "Qwen/Qwen2.5-7B-Instruct",
  "HuggingFaceTB/SmolLM3-3B",
  "mistralai/Mistral-7B-Instruct-v0.3",
  "google/gemma-2-9b-it"
];

/* Legge il JSON del verdetto, uguale per tutti i fornitori. */
function leggiVerdetto(grezzo) {
  const pulito = String(grezzo || "")
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  let verdetto = null;

  try {
    verdetto = JSON.parse(pulito);
  } catch (errore) {
    const inizio = pulito.indexOf("{");
    const fine = pulito.lastIndexOf("}");

    if (inizio >= 0 && fine > inizio) {
      try {
        verdetto = JSON.parse(
          pulito.slice(inizio, fine + 1)
        );
      } catch (errore2) {
        verdetto = null;
      }
    }
  }

  const valido =
    verdetto &&
    typeof verdetto === "object" &&
    (typeof verdetto.bandisci === "boolean" ||
      typeof verdetto.flagged === "boolean");

  /*
   * Risposta vuota o non JSON: non e' un verdetto valido. Meglio far
   * provare il fornitore successivo che pubblicare alla cieca.
   */
  if (!valido) {
    const errore = new Error("Risposta IA non valida.");

    errore.riparabile = true;

    throw errore;
  }

  const bandisci =
    verdetto.bandisci === true ||
    verdetto.flagged === true;

  return {
    attiva: true,
    flagged: bandisci,
    motivo: String(verdetto?.motivo || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120)
  };
}

/* Promessa con tempo massimo: Workers AI non accetta un signal. */
function conTimeout(
  promessa,
  nome,
  ms = TIMEOUT_PROVIDER_MS
) {
  let timer = null;

  return Promise.race([
    promessa,
    new Promise((risolvi, rifiuta) => {
      timer = setTimeout(
        () =>
          rifiuta(
            new Error(
              `${nome} non ha risposto in ${
                ms / 1000
              } secondi.`
            )
          ),
        ms
      );
    })
  ]).finally(() => clearTimeout(timer));
}

/* Ordina i candidati: prima i preferiti presenti, poi gli altri. */
/*
 * Ordina i candidati: prima i preferiti presenti nell'elenco vero del
 * fornitore, poi gli altri modelli dell'elenco. Se l'elenco non si
 * scarica, usa i preferiti come riserva. I modelli preferiti che non
 * esistono piu' non vengono provati.
 */
function ordinaConPreferiti(
  elenco,
  preferiti,
  escluso
) {
  const disponibili = [
    ...new Set(
      (Array.isArray(elenco) ? elenco : [])
        .map((voce) => String(voce || "").trim())
        .filter((voce) => voce && voce !== escluso)
    )
  ];

  if (disponibili.length > 0) {
    const presenti = preferiti.filter((voce) =>
      disponibili.includes(voce)
    );

    return [...new Set([...presenti, ...disponibili])];
  }

  return preferiti.filter(
    (voce) => voce && voce !== escluso
  );
}

/*
 * Chiamata chat compatibile OpenAI: usata da Groq, OpenRouter e
 * Hugging Face. Restituisce il verdetto letto o un errore con lo
 * stato HTTP, per capire se il modello va riparato.
 */
async function chiamaChatCompatibile({
  url,
  chiave,
  modello,
  configurazione,
  testo,
  headersExtra = {},
  corpoExtra = {},
  nome
}) {
  /*
   * I modelli "reasoning" (gpt-oss, deepseek-r1, qwen3) consumano
   * molti token prima di scrivere la risposta: con 160 token il JSON
   * resta vuoto. Servono piu' token e un ragionamento breve.
   */
  const ragionante = /(gpt-oss|deepseek-r1|qwen3|qwq|reasoning|nemotron)/i.test(
    String(modello || "")
  );

  let risposta;

  try {
    risposta = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chiave}`,
        ...headersExtra
      },
      signal: AbortSignal.timeout(TIMEOUT_PROVIDER_MS),
      body: JSON.stringify({
        model: modello,
        temperature: 0,
        max_tokens: ragionante ? 1024 : 200,
        ...(ragionante ? corpoExtra : {}),
        messages: [
          {
            role: "system",
            content: promptModerazione(
              configurazione.istruzioni,
              configurazione.paroleVietate
            )
          },
          { role: "user", content: testo }
        ]
      })
    });
  } catch (erroreRete) {
    const errore = new Error(
      `${nome} non ha risposto in ${
        TIMEOUT_PROVIDER_MS / 1000
      } secondi.`
    );

    errore.stato = 0;
    errore.riparabile = false;

    throw errore;
  }

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    const messaggio =
      risultato?.error?.message ||
      `${nome} ha risposto ${risposta.status}.`;
    const errore = new Error(messaggio);
    const bloccante =
      erroreQuotaIA({ message: messaggio, stato: risposta.status }) ||
      erroreChiaveNonValida({
        message: messaggio,
        stato: risposta.status
      });

    errore.stato = risposta.status;
    errore.riparabile =
      !bloccante &&
      [400, 404, 422].includes(risposta.status) &&
      /(unavailable for free|not a valid model|does not exist|decommissioned|no endpoints|invalid model|model.*not found)/i.test(
        messaggio
      );

    throw errore;
  }

  const contenuto =
    risultato?.choices?.[0]?.message?.content;

  const grezzo = Array.isArray(contenuto)
    ? contenuto
        .map((parte) =>
          typeof parte === "string"
            ? parte
            : parte?.text || ""
        )
        .join("")
    : String(
        contenuto ||
          risultato?.choices?.[0]?.text ||
          ""
      );

  return leggiVerdetto(grezzo);
}

/* Fornitore di riserva: Groq, piano gratuito senza carta. */
async function elencoModelliGroq(chiave) {
  const risposta = await fetch(
    "https://api.groq.com/openai/v1/models",
    {
      headers: {
        Authorization: `Bearer ${chiave}`
      },
      signal: AbortSignal.timeout(
        TIMEOUT_PROVIDER_MS
      )
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    throw new Error(
      risultato?.error?.message ||
        `Groq ha risposto ${risposta.status}.`
    );
  }

  return (risultato?.data || [])
    .map((modello) => String(modello?.id || ""))
    .filter(
      (id) =>
        id &&
        !/(whisper|tts|guard|embed|rerank|prompt|safety|compound)/i.test(
          id
        )
    );
}

async function chiamaGroqUnaVolta({
  configurazione,
  modello,
  testo
}) {
  return chiamaChatCompatibile({
    url: "https://api.groq.com/openai/v1/chat/completions",
    chiave: configurazione.chiaveGroq,
    modello,
    configurazione,
    testo,
    corpoExtra: {
      reasoning_effort: "low",
      reasoning_format: "hidden"
    },
    nome: "Groq"
  });
}

async function chiamaGroq({
  env,
  accessToken,
  configurazione,
  testo
}) {
  if (!configurazione.chiaveGroq) {
    throw new Error(
      "Manca la chiave API di Groq: aggiungila dalla Dashboard Community."
    );
  }

  const modelloOriginale =
    configurazione.modelloGroq ||
    MODELLO_GROQ_PREDEFINITO;

  try {
    return await chiamaGroqUnaVolta({
      configurazione,
      modello: modelloOriginale,
      testo
    });
  } catch (errore) {
    if (errore.riparabile !== true) throw errore;

    let elenco = [];

    try {
      elenco = await elencoModelliGroq(
        configurazione.chiaveGroq
      );
    } catch (erroreElenco) {
      elenco = [];
    }

    const candidati = ordinaConPreferiti(
      elenco,
      MODELLI_GROQ_PREFERITI,
      modelloOriginale
    ).slice(0, 4);

    for (const nome of candidati) {
      try {
        const verdetto = await chiamaGroqUnaVolta({
          configurazione,
          modello: nome,
          testo
        });

        await salvaModelloRiparato({
          env,
          accessToken,
          configurazione,
          campo: "modelloGroq",
          valore: nome
        });

        console.warn(
          `Moderazione: Groq riparato automaticamente con ${nome}.`
        );

        return verdetto;
      } catch (erroreCandidato) {
        if (
          erroreCandidato.stato === 401 ||
          erroreCandidato.stato === 403
        ) {
          break;
        }
      }
    }

    throw errore;
  }
}

/*
 * OpenRouter: aggregatore con modelli marcati ":free". Il Worker
 * sceglie solo modelli gratuiti e, se il modello salvato sparisce,
 * ne prova subito un altro gratuito e lo salva.
 */
async function elencoModelliOpenRouter(chiave) {
  const risposta = await fetch(
    "https://openrouter.ai/api/v1/models",
    {
      headers: {
        Authorization: `Bearer ${chiave}`
      },
      signal: AbortSignal.timeout(
        TIMEOUT_PROVIDER_MS
      )
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    throw new Error(
      risultato?.error?.message ||
        `OpenRouter ha risposto ${risposta.status}.`
    );
  }

  return (risultato?.data || [])
    .filter((modello) => {
      const id = String(modello?.id || "");

      if (!id) return false;

      const gratuito =
        String(modello?.pricing?.prompt ?? "") ===
          "0" || id.endsWith(":free");

      return (
        gratuito &&
        !/(vision|audio|image|embed|moderation|lyria|toolcall|clip|speech|tts|whisper|rerank|guard|safety)/i.test(
          id
        )
      );
    })
    .map((modello) => String(modello.id));
}

async function chiamaOpenRouterUnaVolta({
  env,
  configurazione,
  modello,
  testo
}) {
  return chiamaChatCompatibile({
    url: "https://openrouter.ai/api/v1/chat/completions",
    chiave: configurazione.chiaveOpenrouter,
    modello,
    configurazione,
    testo,
    headersExtra: {
      "HTTP-Referer":
        env.APP_URL ||
        "https://spotted-bologna.centrogestionebologna.workers.dev",
      "X-Title": "Spotted Bologna"
    },
    corpoExtra: {
      reasoning: { effort: "low", exclude: true }
    },
    nome: "OpenRouter"
  });
}

async function chiamaOpenRouter({
  env,
  accessToken,
  configurazione,
  testo
}) {
  if (!configurazione.chiaveOpenrouter) {
    throw new Error(
      "Manca la chiave API di OpenRouter: aggiungila dalla Dashboard Community."
    );
  }

  const modelloOriginale =
    configurazione.modelloOpenrouter ||
    MODELLO_OPENROUTER_PREDEFINITO;

  try {
    return await chiamaOpenRouterUnaVolta({
      env,
      configurazione,
      modello: modelloOriginale,
      testo
    });
  } catch (errore) {
    if (errore.riparabile !== true) throw errore;

    let elenco = [];

    try {
      elenco = await elencoModelliOpenRouter(
        configurazione.chiaveOpenrouter
      );
    } catch (erroreElenco) {
      elenco = [];
    }

    const candidati = ordinaConPreferiti(
      elenco,
      MODELLI_OPENROUTER_PREFERITI,
      modelloOriginale
    ).slice(0, 5);

    for (const nome of candidati) {
      try {
        const verdetto =
          await chiamaOpenRouterUnaVolta({
            env,
            configurazione,
            modello: nome,
            testo
          });

        await salvaModelloRiparato({
          env,
          accessToken,
          configurazione,
          campo: "modelloOpenrouter",
          valore: nome
        });

        console.warn(
          `Moderazione: OpenRouter riparato automaticamente con ${nome}.`
        );

        return verdetto;
      } catch (erroreCandidato) {
        if (
          erroreCandidato.stato === 401 ||
          erroreCandidato.stato === 403
        ) {
          break;
        }
      }
    }

    throw errore;
  }
}

/* Hugging Face Inference: token gratuito, router compatibile OpenAI. */
async function elencoModelliHuggingFace(chiave) {
  const risposta = await fetch(
    "https://router.huggingface.co/v1/models",
    {
      headers: {
        Authorization: `Bearer ${chiave}`
      },
      signal: AbortSignal.timeout(
        TIMEOUT_PROVIDER_MS
      )
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    throw new Error(
      risultato?.error?.message ||
        `Hugging Face ha risposto ${risposta.status}.`
    );
  }

  const elenco = Array.isArray(risultato?.data)
    ? risultato.data
    : Array.isArray(risultato)
    ? risultato
    : [];

  return elenco
    .map((modello) =>
      String(
        modello?.id ||
          modello?.model ||
          modello?.name ||
          ""
      )
    )
    .filter(
      (id) =>
        id &&
        !/(embed|rerank|whisper|tts|image|audio|vision|clip|speech|guard)/i.test(
          id
        )
    );
}

async function chiamaHuggingFaceUnaVolta({
  configurazione,
  modello,
  testo
}) {
  return chiamaChatCompatibile({
    url: "https://router.huggingface.co/v1/chat/completions",
    chiave: configurazione.chiaveHuggingface,
    modello,
    configurazione,
    testo,
    nome: "Hugging Face"
  });
}

async function chiamaHuggingFace({
  env,
  accessToken,
  configurazione,
  testo
}) {
  if (!configurazione.chiaveHuggingface) {
    throw new Error(
      "Manca la chiave API di Hugging Face: aggiungila dalla Dashboard Community."
    );
  }

  const modelloOriginale =
    configurazione.modelloHuggingface ||
    MODELLO_HUGGINGFACE_PREDEFINITO;

  try {
    return await chiamaHuggingFaceUnaVolta({
      configurazione,
      modello: modelloOriginale,
      testo
    });
  } catch (errore) {
    if (errore.riparabile !== true) throw errore;

    let elenco = [];

    try {
      elenco = await elencoModelliHuggingFace(
        configurazione.chiaveHuggingface
      );
    } catch (erroreElenco) {
      elenco = [];
    }

    const candidati = ordinaConPreferiti(
      elenco,
      MODELLI_HUGGINGFACE_PREFERITI,
      modelloOriginale
    ).slice(0, 4);

    for (const nome of candidati) {
      try {
        const verdetto =
          await chiamaHuggingFaceUnaVolta({
            configurazione,
            modello: nome,
            testo
          });

        await salvaModelloRiparato({
          env,
          accessToken,
          configurazione,
          campo: "modelloHuggingface",
          valore: nome
        });

        console.warn(
          `Moderazione: Hugging Face riparato automaticamente con ${nome}.`
        );

        return verdetto;
      } catch (erroreCandidato) {
        if (
          erroreCandidato.stato === 401 ||
          erroreCandidato.stato === 403
        ) {
          break;
        }
      }
    }

    throw errore;
  }
}

/* Workers AI e' pronto con il binding AI oppure con token + account. */
function workersAiPronto(env, configurazione) {
  return Boolean(
    (env?.AI && typeof env.AI.run === "function") ||
      (configurazione?.cfAccountId &&
        configurazione?.cfApiToken)
  );
}

/*
 * Ultimo fornitore: Workers AI. Gira nello stesso Worker con il
 * collegamento "AI" del piano gratuito. Se il collegamento manca ma
 * l'admin ha inserito account e token Cloudflare, usa l'API REST.
 */
async function chiamaWorkersAIUnaVolta({
  env,
  configurazione,
  modello,
  testo
}) {
  const messaggi = [
    {
      role: "system",
      content: promptModerazione(
        configurazione.istruzioni,
        configurazione.paroleVietate
      )
    },
    { role: "user", content: testo }
  ];

  if (env?.AI && typeof env.AI.run === "function") {
    return conTimeout(
      env.AI.run(modello, {
        messages: messaggi,
        max_tokens: 256,
        temperature: 0
      }),
      "Workers AI",
      7000
    );
  }

  if (
    !configurazione.cfAccountId ||
    !configurazione.cfApiToken
  ) {
    throw new Error(
      "Il collegamento Workers AI non e' attivo nel Worker."
    );
  }

  const risposta = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/` +
      `${encodeURIComponent(
        configurazione.cfAccountId
      )}/ai/run/${modello}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${configurazione.cfApiToken}`,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        messages: messaggi,
        max_tokens: 256,
        temperature: 0
      })
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok || risultato?.success === false) {
    const errore = new Error(
      risultato?.errors?.[0]?.message ||
        `Workers AI ha risposto ${risposta.status}.`
    );

    errore.stato = risposta.status;

    throw errore;
  }

  return risultato?.result ?? risultato;
}

async function chiamaWorkersAI({
  env,
  configurazione,
  testo
}) {
  if (!workersAiPronto(env, configurazione)) {
    throw new Error(
      "Il collegamento Workers AI non e' attivo nel Worker."
    );
  }

  let ultimoErrore = null;
  const erroriModelli = [];

  for (const modello of MODELLI_WORKERS_AI) {
    try {
      const risposta = await chiamaWorkersAIUnaVolta({
        env,
        configurazione,
        modello,
        testo
      });

      const contenuto =
        risposta?.choices?.[0]?.message?.content ||
        risposta?.result?.choices?.[0]?.message?.content;

      const grezzo = Array.isArray(contenuto)
        ? contenuto
            .map((parte) =>
              typeof parte === "string"
                ? parte
                : parte?.text || ""
            )
            .join("")
        : typeof risposta?.response === "string"
        ? risposta.response
        : String(
            contenuto ||
              risposta?.result?.response ||
              ""
          );

      if (!grezzo) {
        ultimoErrore = new Error(
          "Workers AI ha risposto senza testo."
        );
        erroriModelli.push(
          `${modello}: risposta senza testo`
        );
        continue;
      }

      return leggiVerdetto(grezzo);
    } catch (errore) {
      ultimoErrore = errore;
      erroriModelli.push(
        `${modello}: ${errore.message}`
      );

      /*
       * Quota finita o chiave non valida: provare altri modelli dello
       * stesso fornitore spreca altre chiamate. Si passa subito al
       * fornitore successivo.
       */
      if (erroreQuotaIA(errore) || erroreChiaveNonValida(errore)) {
        const bloccante = new Error(
          `${modello}: ${errore.message}`
        );
        bloccante.stato = errore.stato ?? errore.status;
        throw bloccante;
      }
    }
  }

  throw new Error(
    erroriModelli.join(" | ").slice(0, 280) ||
      ultimoErrore?.message ||
      "Workers AI non disponibile."
  );
}

/*
 * C'e' almeno un fornitore pronto? Basta una chiave fra Gemini,
 * Groq, OpenRouter e Hugging Face, oppure Workers AI.
 */
function moderazioneDisponibile({
  env,
  configurazione
}) {
  return Boolean(
    configurazione.chiave ||
      configurazione.chiaveGroq ||
      configurazione.chiaveOpenrouter ||
      configurazione.chiaveHuggingface ||
      workersAiPronto(env, configurazione)
  );
}

/*
 * Prova i fornitori in ordine, uno alla volta. Restituisce il primo
 * verdetto valido e dice quale fornitore ha risposto. Se un fornitore
 * finisce la quota o non risponde, viene messo in pausa e si passa
 * subito al successivo: gli altri non vengono chiamati inutilmente.
 * Ogni fornitore ripara da solo il proprio modello se non esiste piu'.
 */
async function chiamaModerazione({
  env,
  accessToken,
  configurazione,
  testo
}) {
  const tentativi = [];

  if (configurazione.chiave) {
    tentativi.push({
      chiave: "gemini",
      nome: "Gemini",
      modello: () =>
        configurazione.modello || MODELLO_GEMINI_PREDEFINITO,
      esegui: () =>
        chiamaGemini({
          env,
          accessToken,
          configurazione,
          testo
        })
    });
  }

  if (configurazione.chiaveGroq) {
    tentativi.push({
      chiave: "groq",
      nome: "Groq",
      modello: () =>
        configurazione.modelloGroq ||
        MODELLO_GROQ_PREDEFINITO,
      esegui: () =>
        chiamaGroq({
          env,
          accessToken,
          configurazione,
          testo
        })
    });
  }

  if (configurazione.chiaveOpenrouter) {
    tentativi.push({
      chiave: "openrouter",
      nome: "OpenRouter",
      modello: () =>
        configurazione.modelloOpenrouter ||
        MODELLO_OPENROUTER_PREDEFINITO,
      esegui: () =>
        chiamaOpenRouter({
          env,
          accessToken,
          configurazione,
          testo
        })
    });
  }

  if (configurazione.chiaveHuggingface) {
    tentativi.push({
      chiave: "huggingface",
      nome: "Hugging Face",
      modello: () =>
        configurazione.modelloHuggingface ||
        MODELLO_HUGGINGFACE_PREDEFINITO,
      esegui: () =>
        chiamaHuggingFace({
          env,
          accessToken,
          configurazione,
          testo
        })
    });
  }

  if (workersAiPronto(env, configurazione)) {
    tentativi.push({
      chiave: "workers_ai",
      nome: "Workers AI",
      modello: () => MODELLI_WORKERS_AI[0],
      esegui: () =>
        chiamaWorkersAI({
          env,
          accessToken,
          configurazione,
          testo
        })
    });
  }

  if (tentativi.length === 0) {
    throw new Error(
      "Nessun fornitore di moderazione configurato."
    );
  }

  const errori = [];
  const inPausa = [];

  for (const tentativo of tentativi) {
    const pausa = fornitoreInPausa(
      configurazione,
      tentativo.chiave
    );

    if (pausa) {
      inPausa.push(
        `${tentativo.nome} (in pausa fino a ${pausa.finoA})`
      );
      continue;
    }

    try {
      const verdetto = await tentativo.esegui();

      await pulisciPausaFornitore({
        env,
        accessToken,
        configurazione,
        chiave: tentativo.chiave
      }).catch(() => {});

      await registraUsoAI({
        env,
        accessToken,
        fornitore: tentativo.nome,
        funzione: "Moderazione",
        modello: tentativo.modello(),
        esito: "ok"
      });

      return {
        ...verdetto,
        fornitore: tentativo.nome
      };
    } catch (errore) {
      console.warn(
        `Moderazione: ${tentativo.nome} non ha risposto —`,
        errore.message
      );
      errori.push(`${tentativo.nome}: ${errore.message}`);

      await segnaFornitoreInPausa({
        env,
        accessToken,
        configurazione,
        chiave: tentativo.chiave,
        errore
      }).catch((errorePausa) => {
        console.warn(
          "Pausa fornitore non salvata:",
          errorePausa.message
        );
      });

      await registraUsoAI({
        env,
        accessToken,
        fornitore: tentativo.nome,
        funzione: "Moderazione",
        modello: tentativo.modello(),
        esito: "errore"
      }).catch(() => {});
    }
  }

  throw new Error(
    (errori.length > 0
      ? `Nessun fornitore di moderazione ha risposto. ${errori.join(" | ")}`
      : `Tutti i fornitori di moderazione sono in pausa: ${inPausa.join(", ")}`
    ).slice(0, 300)
  );
}

/*
 * Controllo di uno spotted appena inviato.
 *
 * Lo spotted sta in pendingPosts con moderationState "verifica": lo
 * vede solo chi ha i permessi degli admin, e il Worker lo decide.
 * Se Gemini approva, lo spotted passa in posts; se trova un problema
 * resta in pending con il motivo.
 */
async function moderaSpottedInCoda({
  env,
  accessToken,
  pendingPostId
}) {
  const percorso =
    `pendingPosts/${encodeURIComponent(
      pendingPostId
    )}`;

  const documento =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso
    }).catch(() => null);

  if (!documento) {
    return "sparito";
  }

  const fields = documento.fields || {};

  /* Gia' deciso da un altro giro: non tocco niente. */
  if (
    valoreFirestore(fields.moderationState) !==
    "verifica"
  ) {
    return "gia deciso";
  }

  const testo = String(
    valoreFirestore(fields.text) || ""
  ).trim();

  const autoreId =
    valoreFirestore(fields.authorId) || "anonimo";

  const foto = valoreFirestore(fields.photo);
  const video = valoreFirestore(fields.video);

  const motivoIniziale = String(
    valoreFirestore(fields.flagReason) || ""
  ).trim();

  /*
   * Regole decise dagli admin (tutti gli spotted da approvare, foto
   * da approvare): non serve l'IA, resta in pending.
   */
  if (
    valoreFirestore(fields.approvalRequired) === true
  ) {
    await scriviDocumentoConServiceAccount({
      env,
      accessToken,
      percorso,
      fields: {
        moderationState: { stringValue: "pending" }
      },
      campiAggiornati: ["moderationState"]
    });

    await notificaSpottedPending({
      env,
      accessToken,
      pendingPostId,
      testo,
      autoreId,
      haVideo: Boolean(video)
    });

    return "pending";
  }

  let configurazione = null;

  try {
    configurazione =
      await leggiConfigurazioneModerazione({
        env,
        accessToken
      });
  } catch (erroreConfigurazione) {
    console.warn(
      "Configurazione della moderazione non letta:",
      erroreConfigurazione.message
    );
  }

  /*
   * Le parole vietate vanno anche all'IA, ma un controllo diretto qui
   * costa niente e vale sempre, anche se tutti i fornitori sono fermi.
   */
  const parolaVietataTrovata =
    testo.length > 0
      ? (configurazione?.paroleVietate || []).find(
          (parola) =>
            testo.toLowerCase().includes(parola)
        )
      : "";

  let flagIA = false;
  let motivoIA = "";
  let controlloEseguito = false;

  if (parolaVietataTrovata) {
    flagIA = true;
    motivoIA = `Parola vietata: ${parolaVietataTrovata}`;
  } else if (
    testo &&
    configurazione?.attivo === true
  ) {
    try {
      const verdetto = await chiamaModerazione({
        env,
        accessToken,
        configurazione,
        testo
      });

      controlloEseguito = true;
      flagIA = verdetto.flagged === true;
      motivoIA = String(
        verdetto.motivo || ""
      ).trim();
    } catch (erroreIA) {
      console.warn(
        "Controllo IA dello spotted non riuscito:",
        erroreIA.message
      );
    }
  }

  /*
   * Nessun verdetto (IA spenta oppure tutti i fornitori fermi): lo
   * spotted va in approvazione. Non si pubblica un testo che nessuno
   * ha controllato.
   */
  if (!controlloEseguito && testo.length > 0) {
    flagIA = true;
    motivoIA =
      configurazione?.attivo === true
        ? "controllo automatico non riuscito"
        : "controllo automatico spento";
  }

  if (flagIA) {
    const etichetta = parolaVietataTrovata
      ? motivoIA
      : `IA: ${motivoIA || "contenuto da approvare"}`;

    const motivo = [motivoIniziale, etichetta]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 300);

    await scriviDocumentoConServiceAccount({
      env,
      accessToken,
      percorso,
      fields: {
        moderationState: { stringValue: "pending" },
        flagReason: { stringValue: motivo }
      },
      campiAggiornati: ["moderationState", "flagReason"]
    });

    await notificaSpottedPending({
      env,
      accessToken,
      pendingPostId,
      testo,
      autoreId,
      haVideo: Boolean(video)
    });

    return "pending";
  }

  /* Approvato: copio i campi utili in posts. */
  const campiPost = {
    text: { stringValue: testo },
    authorId: { stringValue: autoreId },
    createdAt: {
      stringValue:
        valoreFirestore(fields.createdAt) ||
        new Date().toISOString()
    },
    status: { stringValue: "published" },
    reports: { integerValue: "0" },
    reportedBy: { arrayValue: { values: [] } }
  };

  if (foto) {
    campiPost.photo = { stringValue: foto };
    campiPost.hasPhoto = { booleanValue: true };
  }

  if (video) {
    campiPost.video = { stringValue: video };
    campiPost.hasVideo = { booleanValue: true };
  }

  const creato =
    await creaDocumentoConServiceAccount({
      env,
      accessToken,
      collectionId: "posts",
      fields: campiPost
    });

  const nuovoPostId =
    creato?.name?.split("/").pop() || "";

  await eliminaDocumentoConServiceAccount({
    env,
    accessToken,
    percorso
  });

  await notificaAmministratoriServer({
    env,
    accessToken,
    attore: { uid: autoreId },
    type: "new-post",
    title: "📝 Nuovo spotted pubblicato",
    testo:
      testo ||
      (video
        ? "🎥 Spotted con video pubblicato."
        : "📷 Spotted con foto pubblicato."),
    postId: nuovoPostId,
    inviaPush: true
  }).catch((errore) => {
    console.error(
      "Notifica spotted pubblicato non riuscita:",
      errore
    );
  });

  return "pubblicato";
}

async function notificaSpottedPending({
  env,
  accessToken,
  pendingPostId,
  testo,
  autoreId,
  haVideo = false
}) {
  await notificaAmministratoriServer({
    env,
    accessToken,
    attore: { uid: autoreId || "anonimo" },
    type: "pending",
    title: "📩 Nuovo spotted da approvare",
    testo: (
      testo ||
      (haVideo
        ? "🎥 Spotted con video in attesa."
        : "📷 Spotted con foto in attesa.")
    ).slice(0, 240),
    postId: pendingPostId,
    inviaPush: true
  }).catch((errore) => {
    console.error(
      "Notifica spotted pending non riuscita:",
      errore
    );
  });
}

const ORE_TRA_VERIFICHE = 20;

const MODELLO_GEMINI_RE =
  /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)$/i;

function versioneModello(modello) {
  const trovato = MODELLO_GEMINI_RE.exec(
    String(modello || "").trim()
  );

  if (!trovato) return null;

  return {
    numero: Number(trovato[1]),
    famiglia: trovato[2].toLowerCase()
  };
}

async function elencoModelliGemini(chiave) {
  const risposta = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models" +
      `?pageSize=200&key=${encodeURIComponent(chiave)}`
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    throw new Error(
      risultato?.error?.message ||
        `L'elenco dei modelli Gemini non risponde (${risposta.status}).`
    );
  }

  return (risultato?.models || [])
    .filter(
      (modello) =>
        Array.isArray(
          modello.supportedGenerationMethods
        ) &&
        modello.supportedGenerationMethods.includes(
          "generateContent"
        )
    )
    .map((modello) =>
      String(modello.name || "").replace(
        /^models\//,
        ""
      )
    )
    .filter(Boolean);
}

function modelloPiuRecente(elenco, famiglia) {
  let migliore = null;

  for (const nome of elenco) {
    const versione = versioneModello(nome);

    if (!versione) continue;
    if (versione.famiglia !== famiglia) continue;

    if (
      !migliore ||
      versione.numero > migliore.numero
    ) {
      migliore = {
        nome,
        numero: versione.numero
      };
    }
  }

  return migliore;
}

async function salvaEsitoVerifica({
  env,
  accessToken,
  esito
}) {
  const statoFornitori = JSON.stringify(
    Array.isArray(esito.fornitori)
      ? esito.fornitori
      : []
  ).slice(0, 4000);

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/config/moderazione` +
    `?updateMask.fieldPaths=ultimaVerifica` +
    `&updateMask.fieldPaths=ultimaVerificaOk` +
    `&updateMask.fieldPaths=ultimaVerificaMessaggio` +
    `&updateMask.fieldPaths=statoFornitori`;

  const risposta = await fetch(endpoint, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      fields: {
        ultimaVerifica: {
          stringValue: esito.controllatoIl
        },
        ultimaVerificaOk: {
          booleanValue: esito.ok === true
        },
        ultimaVerificaMessaggio: {
          stringValue: String(
            esito.messaggio || ""
          ).slice(0, 300)
        },
        statoFornitori: {
          stringValue: statoFornitori
        }
      }
    })
  });

  if (!risposta.ok) {
    const dettaglio = await risposta.text().catch(() => "");

    throw new Error(
      `Firestore ${risposta.status}: ${dettaglio.slice(0, 160)}`
    );
  }
}

/*
 * Verifica tutti i fornitori configurati con un testo pubblicitario di
 * prova. Se un modello non esiste piu', il fornitore lo ripara e lo
 * salva da solo; qui si registra l'esito per ogni fornitore.
 * Basta che un fornitore funzioni perche' la moderazione sia attiva.
 */
async function eseguiVerificaModerazione({
  env,
  accessToken,
  configurazione
}) {
  const esito = {
    ok: false,
    aggiornato: true,
    modello: configurazione.modello,
    modelloGroq: configurazione.modelloGroq,
    modelloOpenrouter:
      configurazione.modelloOpenrouter,
    modelloHuggingface:
      configurazione.modelloHuggingface,
    suggerimento: "",
    riconosceProva: false,
    fornitori: [],
    messaggio: "",
    controllatoIl: new Date().toISOString()
  };

  /*
   * Con la moderazione spenta non salvo l'esito: la data del controllo
   * resta quella buona, cosi' il cron riprova appena la accendi.
   */
  if (configurazione.attivo !== true) {
    esito.messaggio =
      "La moderazione automatica è spenta.";

    return esito;
  }

  if (!moderazioneDisponibile({ env, configurazione })) {
    esito.messaggio =
      "Manca una chiave API: aggiungine almeno una (Gemini, Groq, OpenRouter, Hugging Face o Workers AI).";

    return esito;
  }

  const testo = TESTO_PROVA_MODERAZIONE;
  const vociUso = [];

  const fornitori = [
    {
      chiave: "gemini",
      nome: "Gemini",
      campo: "modello",
      pronto: () => Boolean(configurazione.chiave),
      esegui: () =>
        chiamaGemini({
          env,
          accessToken,
          configurazione,
          testo
        })
    },
    {
      chiave: "groq",
      nome: "Groq",
      campo: "modelloGroq",
      pronto: () =>
        Boolean(configurazione.chiaveGroq),
      esegui: () =>
        chiamaGroq({
          env,
          accessToken,
          configurazione,
          testo
        })
    },
    {
      chiave: "openrouter",
      nome: "OpenRouter",
      campo: "modelloOpenrouter",
      pronto: () =>
        Boolean(configurazione.chiaveOpenrouter),
      esegui: () =>
        chiamaOpenRouter({
          env,
          accessToken,
          configurazione,
          testo
        })
    },
    {
      chiave: "huggingface",
      nome: "Hugging Face",
      campo: "modelloHuggingface",
      pronto: () =>
        Boolean(configurazione.chiaveHuggingface),
      esegui: () =>
        chiamaHuggingFace({
          env,
          accessToken,
          configurazione,
          testo
        })
    },
    {
      chiave: "workers_ai",
      nome: "Workers AI",
      campo: null,
      pronto: () =>
        workersAiPronto(env, configurazione),
      esegui: () =>
        chiamaWorkersAI({
          env,
          configurazione,
          testo
        })
    }
  ];

  for (const fornitore of fornitori) {
    const voce = {
      nome: fornitore.nome,
      configurato: fornitore.pronto(),
      ok: false,
      riparato: false,
      modello: fornitore.campo
        ? configurazione[fornitore.campo]
        : MODELLI_WORKERS_AI[0],
      messaggio: ""
    };

    if (!voce.configurato) {
      voce.messaggio = "Chiave non inserita.";
      esito.fornitori.push(voce);
      continue;
    }

    const modelloPrima = voce.modello;

    try {
      const verdetto = await fornitore.esegui();

      if (fornitore.campo) {
        voce.modello =
          configurazione[fornitore.campo];
        voce.riparato =
          voce.modello !== modelloPrima;
      }

      voce.ok = verdetto.flagged === true;

      if (voce.ok) {
        voce.messaggio = voce.riparato
          ? `Modello riparato in automatico: ora usa ${voce.modello}.`
          : "Risponde correttamente.";
      } else {
        voce.messaggio =
          "Risponde ma non riconosce il testo pubblicitario di prova.";
      }

      vociUso.push({
        fornitore: fornitore.nome,
        funzione: "Verifica automatica",
        modello: voce.modello || "",
        esito: "ok"
      });

      await pulisciPausaFornitore({
        env,
        accessToken,
        configurazione,
        chiave: fornitore.chiave
      }).catch(() => {});
    } catch (errore) {
      voce.messaggio = String(
        errore?.message || "Non risponde."
      ).slice(0, 160);

      vociUso.push({
        fornitore: fornitore.nome,
        funzione: "Verifica automatica",
        modello: voce.modello || "",
        esito: "errore"
      });

      await segnaFornitoreInPausa({
        env,
        accessToken,
        configurazione,
        chiave: fornitore.chiave,
        errore
      }).catch(() => {});
    }

    esito.fornitori.push(voce);
  }

  await registraUsoAIConConteggi({
    env,
    accessToken,
    voci: vociUso
  }).catch((errore) => {
    console.warn(
      "Uso verifica moderazione non registrato:",
      errore.message
    );
  });

  const configurati = esito.fornitori.filter(
    (voce) => voce.configurato
  );
  const funzionanti = configurati.filter(
    (voce) => voce.ok
  );
  const riparati = esito.fornitori.filter(
    (voce) => voce.riparato
  );

  esito.ok = funzionanti.length > 0;
  esito.riconosceProva = esito.ok;
  esito.modello = configurazione.modello;
  esito.modelloGroq = configurazione.modelloGroq;
  esito.modelloOpenrouter =
    configurazione.modelloOpenrouter;
  esito.modelloHuggingface =
    configurazione.modelloHuggingface;
  esito.suggerimento =
    riparati.length > 0 ? riparati[0].modello : "";
  esito.aggiornato = riparati.length === 0;

  if (funzionanti.length === 0) {
    esito.messaggio =
      "Nessun fornitore ha superato la prova. Controlla le chiavi o i limiti gratuiti.";
  } else {
    esito.messaggio = `Funziona con: ${funzionanti
      .map((voce) => voce.nome)
      .join(", ")}.`;

    if (riparati.length > 0) {
      esito.messaggio += ` Riparazione automatica: ${riparati
        .map(
          (voce) =>
            `${voce.nome} → ${voce.modello}`
        )
        .join(", ")}.`;
    }

    const nonFunzionanti = configurati.filter(
      (voce) => !voce.ok
    );

    if (nonFunzionanti.length > 0) {
      esito.messaggio += ` Da controllare: ${nonFunzionanti
        .map((voce) => voce.nome)
        .join(", ")}.`;
    }
  }

  await salvaEsitoVerifica({
    env,
    accessToken,
    esito
  }).catch((errore) => {
    console.warn(
      "Esito verifica moderazione non salvato:",
      errore.message
    );
  });

  return esito;
}

/*
 * Controllo automatico: una volta ogni 20 ore, se la moderazione e'
 * attiva. Se qualcosa non va, gli admin ricevono un avviso nella
 * campanella, al massimo uno al giorno.
 */
async function verificaModerazionePeriodica(env) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );

  const accessToken =
    await ottieniAccessToken(serviceAccount);

  const configurazione =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  if (
    configurazione.attivo !== true ||
    !moderazioneDisponibile({ env, configurazione })
  ) {
    return null;
  }

  const ultima = configurazione.ultimaVerifica
    ? Date.parse(configurazione.ultimaVerifica)
    : 0;

  if (
    Number.isFinite(ultima) &&
    Date.now() - ultima <
      ORE_TRA_VERIFICHE * 60 * 60 * 1000
  ) {
    return null;
  }

  const esito = await eseguiVerificaModerazione({
    env,
    accessToken,
    configurazione
  });

  if (esito.ok) return esito;

  const oggi = new Date().toISOString().slice(0, 10);

  try {
    await notificaAmministratoriServer({
      env,
      accessToken,
      attore: { uid: `verifica_moderazione_${oggi}` },
      type: "pending",
      title: "⚠️ Moderazione IA da controllare",
      testo: esito.messaggio || "La verifica automatica non è passata.",
      inviaPush: true
    });
  } catch (errore) {
    console.error(
      "Avviso verifica moderazione non inviato:",
      errore
    );
  }

  return esito;
}

/*
 * Verifica che la richiesta arrivi da un amministratore. Restituisce
 * uid oppure un errore pronto da mandare al client.
 */
async function verificaAdminRichiesta(
  request,
  env
) {
  const idToken = leggiBearerToken(request);

  if (!idToken) {
    return {
      errore: {
        messaggio:
          "Token Firebase Authentication mancante.",
        stato: 401
      }
    };
  }

  const identita = await verificaFirebaseIdToken(
    idToken,
    env
  );

  const profilo = await recuperaUtenteFirestore(
    identita.uid,
    idToken,
    env
  );

  if (!utenteAmministratore(profilo)) {
    return {
      errore: {
        messaggio:
          "Solo gli amministratori possono gestire la moderazione.",
        stato: 403
      }
    };
  }

  return { uid: identita.uid };
}

/*
 * Verifica che chi chiama abbia uno dei ruoli indicati.
 * Restituisce uid, profilo e idToken, oppure un errore pronto.
 */
async function verificaRuoloRichiesta(
  request,
  env,
  ruoli,
  messaggio = "Non hai i permessi per questa operazione."
) {
  const idToken = leggiBearerToken(request);

  if (!idToken) {
    return {
      errore: {
        messaggio: "Token Firebase Authentication mancante.",
        stato: 401
      }
    };
  }

  const identita = await verificaFirebaseIdToken(
    idToken,
    env
  );
  const profilo = await recuperaUtenteFirestore(
    identita.uid,
    idToken,
    env
  );

  if (!ruoli.includes(profilo?.role)) {
    return {
      errore: {
        messaggio,
        stato: 403
      }
    };
  }

  return { uid: identita.uid, profilo, idToken };
}

/*
 * Verifica solo che chi chiama abbia un account valido. Serve agli
 * utenti registrati: niente ruoli particolari.
 */
async function verificaUtenteRichiesta(request, env) {
  const idToken = leggiBearerToken(request);

  if (!idToken) {
    return {
      errore: {
        messaggio: "Token Firebase Authentication mancante.",
        stato: 401
      }
    };
  }

  const identita = await verificaFirebaseIdToken(
    idToken,
    env
  );
  const profilo = await recuperaUtenteFirestore(
    identita.uid,
    idToken,
    env
  ).catch(() => null);

  return {
    uid: identita.uid,
    profilo: profilo || { uid: identita.uid },
    idToken
  };
}

/* ------------------------------------------------------------------ *
 * Recupero delle notifiche non partite
 * ------------------------------------------------------------------ */

/*
 * Le notifiche degli spotted anonimi e dei nuovi iscritti partono dal
 * browser di chi compie l'azione. Se quel browser si chiude, perde la
 * rete o il Worker viene interrotto, l'evento resta senza avviso.
 * Questo controllo orario rilegge gli eventi recenti non ancora
 * notificati e li segnala agli admin. Gli ID stabili delle notifiche
 * evitano i doppioni: chi l'ha gia' ricevuta non la riceve due volte.
 */

const RECUPERO_NOTIFICHE = {
  utenti: "users",
  pubblicati: "posts",
  pending: "pendingPosts"
};

const LIMITI_RECUPERO = {
  utenti: 2,
  pubblicati: 3,
  pending: 3
};

async function leggiDopoData({
  env,
  accessToken,
  collezione,
  dopoIso,
  limite
}) {
  if (TABELLE_SUPABASE.has(collezione)) {
    const parametri = new URLSearchParams();
    parametri.set("select", "id,data");
    parametri.set("data->>createdAt", `gt.${dopoIso}`);
    parametri.set("order", "data->>createdAt.asc");
    parametri.set("limit", String(limite));
    const risposta = await supabaseFetch(
      env,
      collezione,
      parametri.toString()
    );
    if (!risposta.ok) {
      console.error(
        "Errore lettura per il recupero notifiche:",
        await risposta.text().catch(() => "")
      );
      return [];
    }
    const righe = await risposta.json().catch(() => []);
    if (!Array.isArray(righe)) return [];
    return righe.map((riga) => ({
      id: riga.id,
      fields: campiFirestoreDaDati(riga.data || {})
    }));
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents:runQuery`;

  const risposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collezione }],
        where: {
          fieldFilter: {
            field: { fieldPath: "createdAt" },
            op: "GREATER_THAN",
            value: { stringValue: dopoIso }
          }
        },
        orderBy: [
          {
            field: { fieldPath: "createdAt" },
            direction: "ASCENDING"
          }
        ],
        limit: limite
      }
    })
  });

  const risultato = await risposta
    .json()
    .catch(() => []);

  if (!risposta.ok || !Array.isArray(risultato)) {
    console.error(
      "Errore lettura per il recupero notifiche:",
      risultato
    );

    return [];
  }

  return risultato
    .filter((elemento) => elemento.document)
    .map((elemento) => ({
      id: elemento.document.name.split("/").pop(),
      fields: elemento.document.fields || {}
    }));
}

/*
 * Testo generico per tutti gli utenti che non sono admin: nessun dato
 * di contatto del nuovo iscritto arriva mai a loro.
 */
const TITOLO_NUOVO_ISCRITTO = "👤 Nuovo iscritto/a";
const TESTO_NUOVO_ISCRITTO =
  "Un nuovo utente si è registrato/a";

/*
 * Descrizione completa del nuovo iscritto, solo per gli admin:
 * nickname, nome ed email, quando ci sono.
 */
function descrizioneNuovoIscritto(fields) {
  const nickname = String(
    valoreFirestore(fields?.nickname) || ""
  ).trim();
  const nome = String(
    valoreFirestore(fields?.name) || ""
  ).trim();
  const email = String(
    valoreFirestore(fields?.email) || ""
  ).trim();
  const parti = [];

  if (nickname) parti.push(nickname);
  if (nome && nome !== nickname) parti.push(nome);
  if (email) parti.push(email);

  return parti.join(" · ") || "Un nuovo utente";
}

async function recuperaNotificheMancanti(env) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );

  const accessToken =
    await ottieniAccessToken(serviceAccount);

  const documento = await leggiDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "config/notificheRecupero"
  });

  const fields = documento?.fields || {};
  const adesso = new Date();

  const inizio =
    valoreFirestore(fields.inizioRecupero) ||
    new Date(
      adesso.getTime() - 72 * 60 * 60 * 1000
    ).toISOString();

  const cursori = {
    utenti:
      valoreFirestore(fields.utenti) || inizio,
    pubblicati:
      valoreFirestore(fields.pubblicati) || inizio,
    pending:
      valoreFirestore(fields.pending) || inizio
  };

  const nuoviCursori = { ...cursori };

  const aggiornaCursore = (
    chiave,
    elenco
  ) => {
    if (elenco.length === 0) {
      nuoviCursori[chiave] = adesso.toISOString();
      return;
    }

    const ultimo = elenco[elenco.length - 1];

    nuoviCursori[chiave] =
      valoreFirestore(ultimo.fields.createdAt) ||
      adesso.toISOString();
  };

  const utenti = await leggiDopoData({
    env,
    accessToken,
    collezione: RECUPERO_NOTIFICHE.utenti,
    dopoIso: cursori.utenti,
    limite: LIMITI_RECUPERO.utenti
  });

  for (const utente of utenti) {
    const banned =
      valoreFirestore(utente.fields.banned) === true;

    if (banned) continue;

    const descrizione =
      descrizioneNuovoIscritto(utente.fields);

    try {
      await notificaAmministratoriServer({
        env,
        accessToken,
        attore: { uid: utente.id },
        type: "new-user",
        title: "👤 Nuovo iscritto",
        testo: `${descrizione} si è registrato.`,
        inviaPush: true
      });
    } catch (errore) {
      console.error(
        "Recupero notifica nuovo iscritto non riuscito:",
        errore
      );
    }
  }

  aggiornaCursore("utenti", utenti);

  const pubblicati = await leggiDopoData({
    env,
    accessToken,
    collezione: RECUPERO_NOTIFICHE.pubblicati,
    dopoIso: cursori.pubblicati,
    limite: LIMITI_RECUPERO.pubblicati
  });

  for (const post of pubblicati) {
    /* Le proposte gruppo hanno un avviso dedicato. */
    if (
      valoreFirestore(post.fields.type) ===
      "groupProposal"
    ) {
      continue;
    }

    const testo = String(
      valoreFirestore(post.fields.text) || ""
    ).trim();

    const haFoto = Boolean(
      valoreFirestore(post.fields.photo)
    );
    const haVideo = Boolean(
      valoreFirestore(post.fields.video)
    );

    try {
      await notificaAmministratoriServer({
        env,
        accessToken,
        attore: { uid: "anonimo" },
        type: "new-post",
        title: "📝 Nuovo spotted pubblicato",
        testo:
          testo ||
          (haVideo
            ? "🎥 Spotted con video."
            : haFoto
            ? "📷 Spotted con foto."
            : "È stato pubblicato un nuovo spotted."),
        postId: post.id,
        inviaPush: true
      });
    } catch (errore) {
      console.error(
        "Recupero notifica spotted non riuscito:",
        errore
      );
    }
  }

  aggiornaCursore("pubblicati", pubblicati);

  const pending = await leggiDopoData({
    env,
    accessToken,
    collezione: RECUPERO_NOTIFICHE.pending,
    dopoIso: cursori.pending,
    limite: LIMITI_RECUPERO.pending
  });

  for (const post of pending) {
    if (
      valoreFirestore(post.fields.type) ===
      "groupProposal"
    ) {
      continue;
    }

    /*
     * Spotted ancora in controllo dopo due minuti: la richiesta e'
     * andata persa (rete, pagina chiusa, errore). Riprovo qui, cosi'
     * non resta in sospeso per sempre.
     */
    if (
      valoreFirestore(post.fields.moderationState) ===
      "verifica"
    ) {
      const creatoIl = Date.parse(
        valoreFirestore(post.fields.createdAt) || ""
      );

      if (
        !Number.isFinite(creatoIl) ||
        Date.now() - creatoIl > 120000
      ) {
        try {
          await moderaSpottedInCoda({
            env,
            accessToken,
            pendingPostId: post.id
          });
        } catch (erroreCoda) {
          console.error(
            "Ripresa del controllo in coda non riuscita:",
            erroreCoda
          );
        }

        continue;
      }
    }

    try {
      await notificaAmministratoriServer({
        env,
        accessToken,
        attore: { uid: "anonimo" },
        type: "pending",
        title: "📩 Nuovo spotted pending",
        testo: "Richiede approvazione",
        postId: post.id,
        inviaPush: true
      });
    } catch (errore) {
      console.error(
        "Recupero notifica pending non riuscito:",
        errore
      );
    }
  }

  aggiornaCursore("pending", pending);

  const endpointCursore =
    `https://firestore.googleapis.com/v1/projects/` +
    `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/config/notificheRecupero` +
    `?updateMask.fieldPaths=utenti` +
    `&updateMask.fieldPaths=pubblicati` +
    `&updateMask.fieldPaths=pending` +
    `&updateMask.fieldPaths=inizioRecupero` +
    `&updateMask.fieldPaths=aggiornatoIl`;

  await fetch(endpointCursore, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      fields: {
        utenti: {
          stringValue: nuoviCursori.utenti
        },
        pubblicati: {
          stringValue: nuoviCursori.pubblicati
        },
        pending: {
          stringValue: nuoviCursori.pending
        },
        inizioRecupero: {
          stringValue: inizio
        },
        aggiornatoIl: {
          stringValue: new Date().toISOString()
        }
      }
    })
  });

  return {
    utenti: utenti.length,
    pubblicati: pubblicati.length,
    pending: pending.length
  };
}

/* ------------------------------------------------------------------ *
 * Supabase: tabelle dei contenuti pubblici, cache e versione
 * ------------------------------------------------------------------ */

const TABELLE_SUPABASE = new Set([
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

/* Tabelle con invalidazione immediata a ogni scrittura. */
const TABELLE_IMMEDIATE = new Set([
  "posts",
  "questions",
  "groups",
  "bannedWords",
  "serviceNotices"
]);

/* Tabelle con scadenza breve: commenti, like e follow. */
const TABELLE_BREVI = new Set([
  "comments",
  "likes",
  "postFollowers"
]);

const CARATTERI_ID =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function generaIdFirestore() {
  const byte = new Uint8Array(20);
  crypto.getRandomValues(byte);
  let id = "";
  for (let i = 0; i < 20; i += 1) {
    id += CARATTERI_ID[byte[i] % CARATTERI_ID.length];
  }
  return id;
}

function configSupabase(env) {
  const url = String(
    env.SUPABASE_URL ||
      (env.SUPABASE_PROJECT_ID
        ? `https://${env.SUPABASE_PROJECT_ID}.supabase.co`
        : "")
  ).replace(/\/+$/, "");
  const chiave = String(
    env.SUPABASE_SERVICE_KEY ||
      env.SUPABASE_API_KEY ||
      ""
  );
  return { url, chiave };
}

async function supabaseFetch(env, tabella, parametri = "", opzioni = {}) {
  const { url, chiave } = configSupabase(env);
  if (!url || !chiave) {
    throw new Error("Supabase non configurato nel Worker.");
  }
  const nome = encodeURIComponent(tabella);
  const query = parametri ? `?${parametri}` : "";
  return fetch(`${url}/rest/v1/${nome}${query}`, {
    ...opzioni,
    headers: {
      apikey: chiave,
      Authorization: `Bearer ${chiave}`,
      "Content-Type": "application/json",
      ...(opzioni.headers || {})
    }
  });
}

/*
 * Video dei post: stanno su Supabase Storage, in un bucket pubblico.
 * Il Worker crea il bucket al primo uso e carica il file con la chiave
 * segreta, cosi' il browser non la vede mai. Le immagini restano
 * dentro il documento del post; i video sono troppo pesanti per
 * Firestore e per la colonna JSON di Supabase.
 */
const VIDEO_BUCKET = "spotted-media";
const VIDEO_MAX_BYTES = 25 * 1024 * 1024;
const VIDEO_TIPI = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/ogg": "ogv"
};

async function supabaseStorageFetch(env, percorso, opzioni = {}) {
  const { url, chiave } = configSupabase(env);
  if (!url || !chiave) {
    throw new Error("Supabase non configurato nel Worker.");
  }
  return fetch(`${url}/storage/v1${percorso}`, {
    ...opzioni,
    headers: {
      apikey: chiave,
      Authorization: `Bearer ${chiave}`,
      ...(opzioni.headers || {})
    }
  });
}

async function assicuraBucketVideo(env) {
  const esistente = await supabaseStorageFetch(
    env,
    `/bucket/${VIDEO_BUCKET}`
  );

  if (esistente.ok) return;

  const creazione = await supabaseStorageFetch(env, "/bucket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: VIDEO_BUCKET,
      name: VIDEO_BUCKET,
      public: true,
      file_size_limit: VIDEO_MAX_BYTES,
      allowed_mime_types: Object.keys(VIDEO_TIPI)
    })
  });

  if (!creazione.ok) {
    const testo = await creazione.text().catch(() => "");

    if (!/already exists|duplicate/i.test(testo)) {
      console.error(
        "Bucket video Supabase non disponibile:",
        creazione.status,
        testo.slice(0, 300)
      );
      throw new Error(
        "Spazio video non disponibile. Riprova piu' tardi."
      );
    }
  }
}

async function salvaVideoSupabase(env, bytes, tipo) {
  const estensione = VIDEO_TIPI[tipo];

  if (!estensione) {
    throw new Error("Formato video non supportato.");
  }

  await assicuraBucketVideo(env);

  const nome = `${crypto.randomUUID()}.${estensione}`;
  const caricamento = await supabaseStorageFetch(
    env,
    `/object/${VIDEO_BUCKET}/${nome}`,
    {
      method: "POST",
      headers: {
        "Content-Type": tipo,
        "x-upsert": "false",
        "cache-control": "31536000"
      },
      body: bytes
    }
  );

  if (!caricamento.ok) {
    const testo = await caricamento.text().catch(() => "");
    console.error(
      "Caricamento video Supabase non riuscito:",
      caricamento.status,
      testo.slice(0, 300)
    );
    throw new Error(
      "Non e' stato possibile salvare il video. Riprova."
    );
  }

  const { url } = configSupabase(env);

  return `${url}/storage/v1/object/public/${VIDEO_BUCKET}/${nome}`;
}

/* Legge tutte le righe di una query, anche oltre una pagina sola. */
async function supabaseLeggiRighe(env, tabella, parametri = "") {
  const righe = [];
  const passo = 1000;
  for (let pagina = 0; pagina < 50; pagina += 1) {
    const separatore = parametri ? "&" : "";
    const risposta = await supabaseFetch(
      env,
      tabella,
      `${parametri}${separatore}limit=${passo}&offset=${pagina * passo}`
    );
    if (!risposta.ok) {
      const testo = await risposta.text().catch(() => "");
      throw new Error(
        `Supabase ${tabella}: HTTP ${risposta.status} ${testo.slice(0, 200)}`
      );
    }
    const blocco = await risposta.json().catch(() => []);
    if (!Array.isArray(blocco) || blocco.length === 0) break;
    righe.push(...blocco);
    if (blocco.length < passo) break;
  }
  return righe;
}

function parametroUguale(campo, valore) {
  return `data->>${campo}=eq.${encodeURIComponent(String(valore))}`;
}

function filtriPostgrestDaQuery(q) {
  const filtri = [];
  const elenco = Array.isArray(q?.w) ? q.w : [];
  for (const [campo, operatore, valore] of elenco) {
    if (!campo) continue;
    if (
      operatore === "==" &&
      (typeof valore === "string" ||
        typeof valore === "number" ||
        typeof valore === "boolean")
    ) {
      filtri.push(parametroUguale(campo, valore));
    } else if (
      operatore === "in" &&
      Array.isArray(valore) &&
      valore.length > 0 &&
      valore.every(
        (voce) =>
          typeof voce === "string" || typeof voce === "number"
      )
    ) {
      const dentro = valore
        .map(
          (voce) =>
            `"${String(voce)
              .replace(/\\/g, "\\\\")
              .replace(/"/g, '\\"')}"`
        )
        .join(",");
      filtri.push(`data->>${campo}=in.(${dentro})`);
    }
  }
  return filtri;
}

function percorsoDocumentoFirestore(env, tabella, id) {
  return (
    `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
    `documents/${tabella}/${encodeURIComponent(id)}`
  );
}

function campiFirestoreDaDati(dati) {
  const fields = {};
  for (const [chiave, valore] of Object.entries(dati || {})) {
    fields[chiave] = campoFirestore(valore);
  }
  return fields;
}

function documentoDaRiga(env, tabella, riga) {
  return {
    name: percorsoDocumentoFirestore(env, tabella, riga.id),
    fields: campiFirestoreDaDati(riga.data || {})
  };
}

function datiDaCampiFirestore(fields) {
  const dati = {};
  for (const [chiave, valore] of Object.entries(fields || {})) {
    dati[chiave] = leggiCampoFirestore(valore);
  }
  return dati;
}

function percorsoSupabase(percorso) {
  const pulito = String(percorso || "")
    .split("?")[0]
    .replace(/^\/+|\/+$/g, "");
  const parti = pulito.split("/");
  if (!TABELLE_SUPABASE.has(parti[0])) return null;
  if (parti.length === 1) {
    return { tabella: parti[0], id: null };
  }
  if (parti.length === 2) {
    return { tabella: parti[0], id: decodeURIComponent(parti[1]) };
  }
  return null;
}

async function supabaseLeggiPerId(env, tabella, id) {
  const risposta = await supabaseFetch(
    env,
    tabella,
    `select=id,data&id=eq.${encodeURIComponent(id)}`
  );
  if (!risposta.ok) {
    const testo = await risposta.text().catch(() => "");
    throw new Error(
      `Supabase ${tabella}: HTTP ${risposta.status} ${testo.slice(0, 200)}`
    );
  }
  const righe = await risposta.json().catch(() => []);
  return Array.isArray(righe) && righe.length > 0 ? righe[0] : null;
}

async function supabaseScriviDati(env, tabella, id, dati) {
  const risposta = await supabaseFetch(env, tabella, "on_conflict=id", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify([{ id, data: dati }])
  });
  if (!risposta.ok) {
    const testo = await risposta.text().catch(() => "");
    throw new Error(
      `Supabase ${tabella}: HTTP ${risposta.status} ${testo.slice(0, 200)}`
    );
  }
}

async function supabaseInserisci(env, tabella, id, dati) {
  const risposta = await supabaseFetch(env, tabella, "", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([{ id, data: dati }])
  });
  if (!risposta.ok) {
    const testo = await risposta.text().catch(() => "");
    throw new Error(
      `Supabase ${tabella}: HTTP ${risposta.status} ${testo.slice(0, 200)}`
    );
  }
}

async function supabaseElimina(env, tabella, id) {
  const risposta = await supabaseFetch(
    env,
    tabella,
    `id=eq.${encodeURIComponent(id)}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } }
  );
  if (!risposta.ok && risposta.status !== 404) {
    const testo = await risposta.text().catch(() => "");
    throw new Error(
      `Supabase ${tabella}: HTTP ${risposta.status} ${testo.slice(0, 200)}`
    );
  }
}

function risolviOperazione(valore, attuale) {
  if (
    valore &&
    typeof valore === "object" &&
    !Array.isArray(valore) &&
    typeof valore.__operazione === "string"
  ) {
    if (valore.__operazione === "serverTimestamp") {
      return new Date().toISOString();
    }
    if (valore.__operazione === "incremento") {
      return (
        (Number(attuale) || 0) + (Number(valore.valore) || 0)
      );
    }
    if (valore.__operazione === "arrayUnion") {
      const base = Array.isArray(attuale) ? attuale : [];
      const nuovi = Array.isArray(valore.valori)
        ? valore.valori
        : [];
      return [
        ...base,
        ...nuovi.filter((voce) => !base.includes(voce))
      ];
    }
    if (valore.__operazione === "arrayRemove") {
      const base = Array.isArray(attuale) ? attuale : [];
      const togli = Array.isArray(valore.valori)
        ? valore.valori
        : [];
      return base.filter((voce) => !togli.includes(voce));
    }
  }
  return valore;
}

function valoreAnnidato(oggetto, percorso) {
  let corrente = oggetto;
  for (const parte of String(percorso).split(".")) {
    if (corrente === null || corrente === undefined) return undefined;
    corrente = corrente[parte];
  }
  return corrente;
}

function impostaAnnidato(oggetto, percorso, valore) {
  const parti = String(percorso).split(".");
  let corrente = oggetto;
  for (let i = 0; i < parti.length - 1; i += 1) {
    if (
      typeof corrente[parti[i]] !== "object" ||
      corrente[parti[i]] === null
    ) {
      corrente[parti[i]] = {};
    }
    corrente = corrente[parti[i]];
  }
  corrente[parti[parti.length - 1]] = valore;
}

function applicaModifiche(datiEsistenti, modifiche) {
  const risultato = { ...(datiEsistenti || {}) };
  for (const [chiave, valore] of Object.entries(modifiche || {})) {
    if (chiave.includes(".")) {
      impostaAnnidato(
        risultato,
        chiave,
        risolviOperazione(
          valore,
          valoreAnnidato(risultato, chiave)
        )
      );
    } else {
      risultato[chiave] = risolviOperazione(
        valore,
        risultato[chiave]
      );
    }
  }
  return risultato;
}

async function supabaseUnisci(env, tabella, id, modifiche) {
  const riga = await supabaseLeggiPerId(env, tabella, id);
  if (!riga) return null;
  const dati = applicaModifiche(riga.data || {}, modifiche);
  await supabaseScriviDati(env, tabella, id, dati);
  return {
    prima: riga.data || {},
    dopo: dati
  };
}

async function supabaseDocumentiFiltro({
  env,
  tabella,
  campo,
  valore
}) {
  const righe = await supabaseLeggiRighe(
    env,
    tabella,
    `select=id,data&${parametroUguale(campo, valore)}`
  );
  return righe.map((riga) => ({
    document: documentoDaRiga(env, tabella, riga)
  }));
}

async function supabaseTuttiDocumenti(env, tabella) {
  const righe = await supabaseLeggiRighe(
    env,
    tabella,
    "select=id,data"
  );
  return righe.map((riga) => ({
    document: documentoDaRiga(env, tabella, riga)
  }));
}

/*
 * La versione della cache sta in un database D1 (Cloudflare): e'
 * fortemente coerente, quindi una modifica admin cambia subito la
 * chiave di cache in tutte le sedi. Workers KV si propaga con
 * ritardo (fino a 60 secondi) e non andrebbe bene per questo uso.
 */
async function leggiVersioneCache(env) {
  if (!env.VERSIONE_DB) return "0";
  try {
    const riga = await env.VERSIONE_DB.prepare(
      "SELECT valore FROM versione WHERE id = 1"
    ).first();
    return riga?.valore || "0";
  } catch (errore) {
    console.warn("Versione cache non leggibile:", errore?.message || errore);
    return "0";
  }
}

async function invalidaCache(env) {
  if (!env.VERSIONE_DB) return;
  try {
    const nuovaVersione = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    await env.VERSIONE_DB.prepare(
      "INSERT INTO versione (id, valore) VALUES (1, ?) " +
        "ON CONFLICT(id) DO UPDATE SET valore = excluded.valore"
    )
      .bind(nuovaVersione)
      .run();
  } catch (errore) {
    console.warn("Versione cache non aggiornata:", errore?.message || errore);
  }
}

async function segnaModifica(env, tabella, amministratore) {
  if (TABELLE_IMMEDIATE.has(tabella) || amministratore) {
    await invalidaCache(env);
  }
}

async function leggiProfiloDaSupabase(env, uid) {
  const riga = await supabaseLeggiPerId(env, "users", uid).catch(
    () => null
  );
  return riga?.data || null;
}

function confrontaValori(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return a === b ? 0 : a ? 1 : -1;
  }
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function rigaCorrisponde(dati, campo, operatore, valore) {
  const attuale = dati?.[campo];
  if (operatore === "==") return attuale === valore;
  if (operatore === "!=") return attuale !== valore;
  if (operatore === "<") {
    return attuale !== undefined && confrontaValori(attuale, valore) < 0;
  }
  if (operatore === "<=") {
    return attuale !== undefined && confrontaValori(attuale, valore) <= 0;
  }
  if (operatore === ">") {
    return attuale !== undefined && confrontaValori(attuale, valore) > 0;
  }
  if (operatore === ">=") {
    return attuale !== undefined && confrontaValori(attuale, valore) >= 0;
  }
  if (operatore === "in") {
    return Array.isArray(valore) && valore.includes(attuale);
  }
  if (operatore === "not-in") {
    return Array.isArray(valore) && !valore.includes(attuale);
  }
  if (operatore === "array-contains") {
    return Array.isArray(attuale) && attuale.includes(valore);
  }
  if (operatore === "array-contains-any") {
    return (
      Array.isArray(attuale) &&
      Array.isArray(valore) &&
      valore.some((voce) => attuale.includes(voce))
    );
  }
  return false;
}

function applicaQuery(righe, q) {
  let risultato = righe.map((riga) => ({
    id: riga.id,
    data: riga.data || {}
  }));
  const elencoWhere = Array.isArray(q?.w) ? q.w : [];
  for (const [campo, operatore, valore] of elencoWhere) {
    risultato = risultato.filter((riga) =>
      rigaCorrisponde(riga.data, campo, operatore, valore)
    );
  }
  const ordine = Array.isArray(q?.o) ? q.o : [];
  if (ordine.length > 0) {
    risultato = risultato.filter((riga) =>
      ordine.every(
        ([campo]) =>
          riga.data[campo] !== undefined &&
          riga.data[campo] !== null
      )
    );
    risultato.sort((primo, secondo) => {
      for (const [campo, direzione] of ordine) {
        const confronto = confrontaValori(
          primo.data[campo],
          secondo.data[campo]
        );
        if (confronto !== 0) {
          return direzione === "desc" ? -confronto : confronto;
        }
      }
      return 0;
    });
  }
  const cursore = q?.sa;
  if (cursore && typeof cursore === "object") {
    const indice = risultato.findIndex(
      (riga) => riga.id === cursore.id
    );
    if (indice >= 0) {
      risultato = risultato.slice(indice + 1);
    } else if (
      Array.isArray(cursore.valori) &&
      ordine.length > 0
    ) {
      risultato = risultato.filter((riga) => {
        for (let i = 0; i < ordine.length; i += 1) {
          const [campo, direzione] = ordine[i];
          const confronto = confrontaValori(
            riga.data[campo],
            cursore.valori[i]
          );
          if (confronto !== 0) {
            return direzione === "desc"
              ? confronto < 0
              : confronto > 0;
          }
        }
        return false;
      });
    }
  }
  const limite =
    q?.l === undefined || q?.l === null ? null : Number(q.l);
  if (
    limite !== null &&
    Number.isFinite(limite) &&
    limite >= 0
  ) {
    risultato = risultato.slice(0, limite);
  }
  return risultato;
}

function ttlCacheSecondi(tabella, q) {
  if (tabella === "posts") {
    if (q?.sa) return 3600;
    if (q?.l === undefined || q?.l === null) return 3600;
    return 12 * 60 * 60;
  }
  if (TABELLE_BREVI.has(tabella)) return 60;
  if (tabella === "bannedWords") return 30 * 60;
  if (tabella === "serviceNotices") return 30 * 60;
  if (tabella === "questions" || tabella === "groups") {
    return 12 * 60 * 60;
  }
  return 60;
}

function intestazioniDati() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Ospite-Id",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
}

function rispostaDati(dati, status = 200) {
  return new Response(JSON.stringify(dati), {
    status,
    headers: intestazioniDati()
  });
}

/*
 * Attesa cambiamento versione (long-polling): chi ha la pagina aperta
 * tiene una richiesta in attesa e riceve la nuova versione appena la
 * cache viene invalidata. Senza versione risponde subito con quella
 * attuale. Attende al massimo 20 secondi, poi risponde con l'ultima
 * versione letta.
 */
async function gestisciAttesaVersione(env, urlRichiesta) {
  const richiesta = urlRichiesta.searchParams.get("versione");
  const inizio = Date.now();
  const durataMassima = 20000;
  const passo = 1500;
  let versione = await leggiVersioneCache(env);
  if (!richiesta || richiesta !== versione) {
    return rispostaDati({ ok: true, versione });
  }
  while (versione === richiesta && Date.now() - inizio < durataMassima) {
    await new Promise((risolvi) => setTimeout(risolvi, passo));
    versione = await leggiVersioneCache(env);
  }
  return rispostaDati({ ok: true, versione });
}

async function gestisciLetturaDati(request, env, urlRichiesta) {
  const parti = urlRichiesta.pathname
    .split("/")
    .filter(Boolean);
  const tabella = decodeURIComponent(parti[1] || "");
  if (!TABELLE_SUPABASE.has(tabella)) {
    return rispostaDati(
      { ok: false, error: "Tabella sconosciuta." },
      404
    );
  }
  const idRichiesto = parti[2]
    ? decodeURIComponent(parti[2])
    : null;
  let q = {};
  if (!idRichiesto) {
    try {
      q =
        JSON.parse(urlRichiesta.searchParams.get("q") || "{}") ||
        {};
    } catch (errore) {
      q = {};
    }
  }

  if (tabella === "users") {
    const idToken = leggiBearerToken(request);
    if (!idToken) {
      return rispostaDati(
        { ok: false, error: "Accesso richiesto." },
        401
      );
    }
    let identita;
    try {
      identita = await verificaFirebaseIdToken(idToken, env);
    } catch (errore) {
      return rispostaDati(
        {
          ok: false,
          error: errore.message || "Sessione non valida."
        },
        401
      );
    }
    const profilo = await leggiProfiloDaSupabase(
      env,
      identita.uid
    );
    const amministratore = profilo?.role === "admin";
    const puoLeggereTutti =
      amministratore || profilo?.role === "moderatore";
    const righe = await supabaseLeggiRighe(
      env,
      "users",
      "select=id,data"
    );
    let consentite = puoLeggereTutti
      ? righe
      : righe.filter((riga) => riga.id === identita.uid);

    /*
     * I ruoli li vede solo l'admin. Agli altri togliamo il campo
     * role dalle righe lette (tranne la propria scheda, che serve
     * all'app per i permessi).
     */
    if (!amministratore) {
      consentite = consentite.map((riga) => {
        if (idRichiesto && riga.id === identita.uid) {
          return riga;
        }

        const dati = { ...(riga.data || {}) };
        delete dati.role;

        return { ...riga, data: dati };
      });
    }

    if (idRichiesto) {
      const riga = consentite.find(
        (voce) => voce.id === idRichiesto
      );
      return rispostaDati({
        ok: true,
        riga: riga
          ? { id: riga.id, ...(riga.data || {}) }
          : null
      });
    }
    return rispostaDati({
      ok: true,
      righe: applicaQuery(consentite, q).map((riga) => ({
        id: riga.id,
        ...riga.data
      }))
    });
  }

  const versione = await leggiVersioneCache(env);
  const canonico = JSON.stringify(q);
  const chiaveCache = idRichiesto
    ? `https://cache.spotted-bologna.invalid/data/${tabella}/${encodeURIComponent(
        idRichiesto
      )}?v=${versione}`
    : `https://cache.spotted-bologna.invalid/data/${tabella}?q=${encodeURIComponent(
        canonico
      )}&v=${versione}`;
  const cache = caches.default;
  let testoRisposta = null;
  let trovataInCache = false;
  try {
    const salvata = await cache.match(new Request(chiaveCache));
    if (salvata) {
      testoRisposta = await salvata.text();
      trovataInCache = true;
    }
  } catch (errore) {
    console.warn("Cache non leggibile:", errore?.message || errore);
  }

  if (testoRisposta === null) {
    let righe = [];
    if (idRichiesto) {
      const riga = await supabaseLeggiPerId(
        env,
        tabella,
        idRichiesto
      );
      righe = riga ? [riga] : [];
    } else {
      const filtri = filtriPostgrestDaQuery(q);
      const parametri = ["select=id,data", ...filtri].join("&");
      righe = await supabaseLeggiRighe(env, tabella, parametri);
    }
    let datiRisposta;
    if (idRichiesto) {
      const riga = righe.find(
        (voce) => voce.id === idRichiesto
      );
      datiRisposta = {
        ok: true,
        riga: riga
          ? { id: riga.id, ...(riga.data || {}) }
          : null
      };
    } else {
      datiRisposta = {
        ok: true,
        righe: applicaQuery(righe, q).map((riga) => ({
          id: riga.id,
          ...riga.data
        }))
      };
    }
    testoRisposta = JSON.stringify(datiRisposta);
    const ttl = ttlCacheSecondi(tabella, q);
    try {
      await cache.put(
        new Request(chiaveCache),
        new Response(testoRisposta, {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": `public, max-age=${ttl}`
          }
        })
      );
    } catch (errore) {
      console.warn("Cache non salvata:", errore?.message || errore);
    }
  }

  return new Response(testoRisposta, {
    status: 200,
    headers: {
      ...intestazioniDati(),
      "X-Dati-Cache": trovataInCache ? "HIT" : "MISS",
      "X-Dati-Versione": String(versione)
    }
  });
}

/*
 * Email e nickname sono unici tra gli utenti. Il confronto ignora
 * maiuscole e spazi: "Mario" e "mario " sono lo stesso nickname.
 */
async function trovaConflittiUtente(
  env,
  { id = "", email = "", nickname = "" } = {}
) {
  const emailCercata = String(email || "").trim().toLowerCase();
  const nicknameCercato = String(nickname || "").trim().toLowerCase();
  const risultato = { email: false, nickname: false };
  if (!emailCercata && !nicknameCercato) return risultato;
  const righe = await supabaseLeggiRighe(env, "users", "select=id,data");
  for (const riga of righe) {
    if (id && riga.id === id) continue;
    const dati = riga.data || {};
    if (
      emailCercata &&
      String(dati.email || "").trim().toLowerCase() === emailCercata
    ) {
      risultato.email = true;
    }
    if (
      nicknameCercato &&
      String(dati.nickname || "").trim().toLowerCase() === nicknameCercato
    ) {
      risultato.nickname = true;
    }
    if (risultato.email && risultato.nickname) break;
  }
  return risultato;
}

function messaggioConflittoUtente(conflitto) {
  if (conflitto.nickname) {
    return "Questo nickname è già in uso. Scegline un altro.";
  }
  if (conflitto.email) {
    return "Esiste già un account con questa email. Prova ad accedere.";
  }
  return "";
}

function normalizzaDatiUtente(dati) {
  if (!dati || typeof dati !== "object") return dati;
  if (typeof dati.email === "string") {
    dati.email = dati.email.trim().toLowerCase();
  }
  if (typeof dati.nickname === "string") {
    dati.nickname = dati.nickname.trim();
  }
  return dati;
}

function erroreConflittoIndice(errore) {
  return /duplicate key|unique/i.test(String(errore?.message || ""));
}

function autorizzaScrittura(tabella, operazione, contesto) {
  const {
    uid,
    amministratore,
    moderatore,
    esistente,
    dati,
    id
  } = contesto;
  if (amministratore) return true;

  /*
   * Il moderatore approva gli spotted in pending (li pubblica in posts)
   * e, rifiutandoli, ripulisce commenti e like collegati.
   */
  if (moderatore) {
    if (tabella === "posts") {
      return operazione === "add" || operazione === "set";
    }
    if (tabella === "comments" || tabella === "likes") {
      return operazione === "delete";
    }
  }

  const chiavi = Object.keys(dati || {});
  if (tabella === "posts") {
    if (operazione === "add") {
      return (
        Boolean(uid) &&
        (dati.authorId === uid || dati.authorId === "anonimo")
      );
    }
    if (operazione === "update") {
      const chiaviNormali = [
        "reports",
        "reportedBy",
        "unlockedAt"
      ];
      const chiaviMuse = [
        "museApprovato",
        "museApprovatoIl",
        "museApprovatoDa"
      ];
      if (
        Boolean(uid) &&
        chiavi.length > 0 &&
        chiavi.every((chiave) => chiaviNormali.includes(chiave))
      ) {
        return true;
      }
      return (
        Boolean(moderatore) &&
        chiavi.length > 0 &&
        chiavi.every((chiave) => chiaviMuse.includes(chiave))
      );
    }
    if (operazione === "delete") {
      return (
        Boolean(esistente) &&
        Number(esistente.reports) >= 3
      );
    }
    return false;
  }
  if (tabella === "comments") {
    if (operazione === "add") {
      return Boolean(uid) && dati.userId === uid;
    }
    if (operazione === "update" || operazione === "delete") {
      return (
        Boolean(uid) &&
        Boolean(esistente) &&
        esistente.userId === uid
      );
    }
    return false;
  }
  if (tabella === "likes" || tabella === "postFollowers") {
    if (operazione === "add") {
      return Boolean(uid) && dati.userId === uid;
    }
    if (operazione === "delete") {
      return (
        Boolean(uid) &&
        Boolean(esistente) &&
        esistente.userId === uid
      );
    }
    return false;
  }
  if (tabella === "questions") {
    if (operazione === "add") {
      return (
        Boolean(uid) &&
        dati.authorId === uid &&
        dati.status === "pending"
      );
    }
    return false;
  }
  if (tabella === "users") {
    if (!uid || operazione === "delete") return false;
    if (operazione === "add") {
      if (dati.role !== undefined && dati.role !== "user") {
        return false;
      }
      if (dati.banned === true) return false;
      return id === uid;
    }
    if (id !== uid) return false;
    if (chiavi.includes("banned")) return false;
    if (chiavi.includes("role")) {
      const ruoloAttuale = esistente?.role || "user";
      if (dati.role !== ruoloAttuale) return false;
    }
    return true;
  }
  return false;
}

async function gestisciScritturaDati(request, env) {
  let corpo;
  try {
    corpo = await request.json();
  } catch (errore) {
    return rispostaDati(
      { ok: false, error: "Richiesta non valida." },
      400
    );
  }
  const idToken = leggiBearerToken(request);
  if (!idToken) {
    return rispostaDati(
      { ok: false, error: "Accesso richiesto." },
      401
    );
  }
  let identita;
  try {
    identita = await verificaFirebaseIdToken(idToken, env);
  } catch (errore) {
    return rispostaDati(
      {
        ok: false,
        error: errore.message || "Sessione non valida."
      },
      401
    );
  }
  const tabella = String(corpo.tabella || "");
  const operazione = String(corpo.operazione || "");
  if (!TABELLE_SUPABASE.has(tabella)) {
    return rispostaDati(
      { ok: false, error: "Tabella sconosciuta." },
      404
    );
  }
  if (!["add", "set", "update", "delete"].includes(operazione)) {
    return rispostaDati(
      { ok: false, error: "Operazione non valida." },
      400
    );
  }
  let id = String(corpo.id || "");
  const datiRicevuti =
    corpo.dati &&
    typeof corpo.dati === "object" &&
    !Array.isArray(corpo.dati)
      ? corpo.dati
      : {};
  if (
    (operazione === "set" ||
      operazione === "update" ||
      operazione === "delete") &&
    !id
  ) {
    return rispostaDati(
      { ok: false, error: "ID mancante." },
      400
    );
  }
  const profilo = await leggiProfiloDaSupabase(
    env,
    identita.uid
  );
  const amministratore = profilo?.role === "admin";
  const moderatore =
    amministratore || profilo?.role === "moderatore";
  let esistente = null;
  if (operazione !== "add") {
    esistente = await supabaseLeggiPerId(env, tabella, id);
  }
  const datiEsistenti = esistente?.data || null;

  if (operazione === "add") {
    if (!id) id = generaIdFirestore();
    const consentito = autorizzaScrittura(
      tabella,
      "add",
      {
        uid: identita.uid,
        amministratore,
        moderatore,
        esistente: null,
        dati: datiRicevuti,
        id
      }
    );
    if (!consentito) {
      return rispostaDati(
        { ok: false, error: "Permesso negato." },
        403
      );
    }
    const dati = applicaModifiche({}, datiRicevuti);
    if (esistente || (await supabaseLeggiPerId(env, tabella, id))) {
      return rispostaDati(
        { ok: false, error: "Documento già esistente." },
        409
      );
    }
    if (tabella === "users") {
      normalizzaDatiUtente(dati);
      if (dati.role !== undefined && !RUOLI_UTENTE.has(dati.role)) {
        return rispostaDati(
          { ok: false, error: "Ruolo non valido." },
          400
        );
      }
      const conflitto = await trovaConflittiUtente(env, {
        id,
        email: dati.email,
        nickname: dati.nickname
      });
      if (conflitto.email || conflitto.nickname) {
        return rispostaDati(
          { ok: false, error: messaggioConflittoUtente(conflitto) },
          409
        );
      }
    }
    try {
      await supabaseInserisci(env, tabella, id, dati);
    } catch (errore) {
      if (tabella === "users" && erroreConflittoIndice(errore)) {
        return rispostaDati(
          { ok: false, error: "Email o nickname già in uso." },
          409
        );
      }
      throw errore;
    }
    await segnaModifica(env, tabella, moderatore);
    return rispostaDati({ ok: true, id });
  }

  if (operazione === "delete") {
    const consentito = autorizzaScrittura(
      tabella,
      "delete",
      {
        uid: identita.uid,
        amministratore,
        moderatore,
        esistente: datiEsistenti,
        dati: {},
        id
      }
    );
    if (!consentito) {
      return rispostaDati(
        { ok: false, error: "Permesso negato." },
        403
      );
    }
    await supabaseElimina(env, tabella, id);
    await segnaModifica(env, tabella, moderatore);
    return rispostaDati({ ok: true, id });
  }

  if (operazione === "set") {
    const unisci = Boolean(corpo.merge);
    const datiNuovi = unisci
      ? applicaModifiche(datiEsistenti || {}, datiRicevuti)
      : applicaModifiche({}, datiRicevuti);
    const consentito = autorizzaScrittura(
      tabella,
      "set",
      {
        uid: identita.uid,
        amministratore,
        moderatore,
        esistente: datiEsistenti,
        dati: unisci ? datiRicevuti : datiNuovi,
        id
      }
    );
    if (!consentito) {
      return rispostaDati(
        { ok: false, error: "Permesso negato." },
        403
      );
    }
    if (tabella === "users" && !amministratore) {
      if (
        datiNuovi.role !== undefined &&
        datiNuovi.role !== (datiEsistenti?.role || "user")
      ) {
        return rispostaDati(
          { ok: false, error: "Permesso negato." },
          403
        );
      }
      if (
        datiNuovi.banned === true &&
        datiEsistenti?.banned !== true
      ) {
        return rispostaDati(
          { ok: false, error: "Permesso negato." },
          403
        );
      }
    }
    if (tabella === "users") {
      normalizzaDatiUtente(datiNuovi);
      if (
        datiNuovi.role !== undefined &&
        !RUOLI_UTENTE.has(datiNuovi.role)
      ) {
        return rispostaDati(
          { ok: false, error: "Ruolo non valido." },
          400
        );
      }
      const conflitto = await trovaConflittiUtente(env, {
        id,
        email: datiNuovi.email,
        nickname: datiNuovi.nickname
      });
      if (conflitto.email || conflitto.nickname) {
        return rispostaDati(
          { ok: false, error: messaggioConflittoUtente(conflitto) },
          409
        );
      }
    }
    try {
      await supabaseScriviDati(env, tabella, id, datiNuovi);
    } catch (errore) {
      if (tabella === "users" && erroreConflittoIndice(errore)) {
        return rispostaDati(
          { ok: false, error: "Email o nickname già in uso." },
          409
        );
      }
      throw errore;
    }
    await segnaModifica(env, tabella, moderatore);
    return rispostaDati({ ok: true, id });
  }

  /* update: deve esistere gia'. */
  if (!datiEsistenti) {
    return rispostaDati(
      { ok: false, error: "Documento non trovato." },
      404
    );
  }
  const consentito = autorizzaScrittura(
    tabella,
    "update",
    {
      uid: identita.uid,
      amministratore,
      moderatore,
      esistente: datiEsistenti,
      dati: datiRicevuti,
      id
    }
  );
  if (!consentito) {
    return rispostaDati(
      { ok: false, error: "Permesso negato." },
      403
    );
  }
  const datiAggiornati = applicaModifiche(
    datiEsistenti,
    datiRicevuti
  );
  if (tabella === "users") {
    normalizzaDatiUtente(datiAggiornati);
    if (
      datiRicevuti.role !== undefined &&
      !RUOLI_UTENTE.has(datiRicevuti.role)
    ) {
      return rispostaDati(
        { ok: false, error: "Ruolo non valido." },
        400
      );
    }
    const conflitto = await trovaConflittiUtente(env, {
      id,
      email: datiAggiornati.email,
      nickname: datiAggiornati.nickname
    });
    if (conflitto.email || conflitto.nickname) {
      return rispostaDati(
        { ok: false, error: messaggioConflittoUtente(conflitto) },
        409
      );
    }
  }
  try {
    await supabaseScriviDati(env, tabella, id, datiAggiornati);
  } catch (errore) {
    if (tabella === "users" && erroreConflittoIndice(errore)) {
      return rispostaDati(
        { ok: false, error: "Email o nickname già in uso." },
        409
      );
    }
    throw errore;
  }
  await segnaModifica(env, tabella, moderatore);
  return rispostaDati({ ok: true, id });
}

/* ------------------------------------------------------------------ *
 * Centro eventi: import degli eventi
 *
 * In automatico il Worker controlla ogni giorno solo la cartella
 * Google Drive condivisa. Gmail si puo' controllare a mano dal
 * Centro eventi. L'IA gia' configurata per la moderazione estrae gli
 * eventi e li salva nella collezione "eventi" con stato "inAttesa".
 * Cosi' l'admin li controlla nel Centro eventi prima di approvarli.
 * ------------------------------------------------------------------ */

const GMAIL_MESSAGGI_MASSIMI = 10;
const GMAIL_MESSAGGI_VISTI_MASSIMI = 400;
const GMAIL_CARATTERI_MASSIMI = 14000;
const EVENTI_MASSIMI_PER_MAIL = 10;
const GIORNI_CONTROLLO_GMAIL = 7;
const ORE_INTERVALLO_GMAIL = 23;
const EVENTI_MASSIMI_DRIVE = 400;
const EVENTI_MASSIMI_PER_BLOCCO = 25;
const EVENTI_CARATTERI_PER_BLOCCO = 3500;
const EVENTI_CARATTERI_MASSIMI_FILE = 200000;
const ORA_CONTROLLO_DRIVE = 8;
const DRIVE_IMPRONTE_MASSIME = 50;
const TIMEOUT_IA_EVENTI_MS = 45000;

const CATEGORIE_EVENTI_PREDEFINITE = [
  {
    id: "serate-a-tema",
    nome: "Serate a tema",
    descrizione:
      "karaoke, quiz, giochi da tavolo, escape room, giochi, meetup, tandem linguistici, open mic, cabaret e stand up comedy"
  },
  {
    id: "dj-set",
    nome: "Dj set",
    descrizione:
      "serate in discoteca e club, feste e party, DJ set in locali e beach bar, serate elettronica/techno/house/reggaeton, feste di Capodanno e Halloween in locale"
  },
  {
    id: "musica-live",
    nome: "Musica live",
    descrizione:
      "concerti di ogni genere: pop, rock, jazz, classica, indie, folk, metal, rap/hip hop; festival musicali, opera e lirica, musica dal vivo nei locali, serate con band e cantautori, concerti nelle piazze e nei parchi"
  },
  {
    id: "arte-e-cultura",
    nome: "Arte e cultura",
    descrizione:
      "mostre, musei e aperture speciali, gallerie e vernissage, fotografia, teatro e musical, danza e balletto, circo e arti di strada, presentazioni di libri e reading, poesia, fumetti e illustrazione, architettura e design, visite guidate e tour storici, rievocazioni storiche, conferenze, talk, dibattiti, festival della scienza, astronomia"
  },
  {
    id: "cinema",
    nome: "Cinema",
    descrizione:
      "anteprime, rassegne, cinema all'aperto, festival del cinema, proiezioni speciali, cineforum, documentari"
  },
  {
    id: "cibo",
    nome: "Cibo",
    descrizione:
      "street food, festival gastronomici, degustazioni di vino, birra, olio, formaggi e cioccolato, corsi di cucina, cene evento e chef ospiti, mercati contadini e dei produttori, brunch"
  },
  {
    id: "aperitivo",
    nome: "Aperitivo",
    descrizione:
      "aperitivi a tema, aperitivi con musica, serate nei locali con drink, wine bar, happy hour, serate di cocktail"
  },
  {
    id: "sport",
    nome: "Sport",
    descrizione:
      "partite e eventi sportivi come calcio, basket, pallavolo e rugby, tornei amatoriali, ciclismo e cicloturismo, sport acquatici, arti marziali, yoga, pilates e meditazione, fitness all'aperto, eSport e gaming"
  },
  {
    id: "corsa",
    nome: "Corsa",
    descrizione:
      "maratone e mezze maratone, corse non competitive e camminate di beneficenza, corse in notturna, trail running, staffette, gruppi di corsa"
  },
  {
    id: "trekking",
    nome: "Trekking",
    descrizione:
      "escursioni e passeggiate guidate, gite in natura, birdwatching, eventi nei parchi e in montagna, picnic all'aperto, eventi in spiaggia o al lago"
  },
  {
    id: "festivita-mercatini-fiere-e-sagre",
    nome: "Festività, mercatini, fiere e sagre",
    descrizione:
      "Natale e Capodanno, Carnevale, Pasqua, Halloween, feste patronali, eventi religiosi e tradizionali, mercatini di Natale, vintage, antiquariato e artigianato, fiere di settore, libri e hobby, sagre e feste di paese, swap party e mercatini dell'usato, eventi di quartiere"
  }
];

function gmailConfigurato(env) {
  return Boolean(
    env.GMAIL_CLIENT_ID &&
      env.GMAIL_CLIENT_SECRET &&
      env.GMAIL_REFRESH_TOKEN
  );
}

/* Cambia il refresh token Gmail in un access token di breve durata. */
async function gmailAccessToken(env) {
  if (!gmailConfigurato(env)) {
    throw new Error(
      "Gmail non è collegato: mancano i segreti Gmail nel Worker."
    );
  }

  const risposta = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID,
        client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN,
        grant_type: "refresh_token"
      }),
      signal: AbortSignal.timeout(15000)
    }
  );

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok || !risultato?.access_token) {
    const errore = new Error(
      "Gmail non ha accettato il collegamento. Rifai il token."
    );
    errore.stato = 502;
    throw errore;
  }

  return String(risultato.access_token);
}

async function gmailChiamata(
  token,
  percorso,
  parametri = {}
) {
  const url = new URL(
    `https://gmail.googleapis.com/gmail/v1/users/me/${percorso}`
  );

  for (const [chiave, valore] of Object.entries(
    parametri
  )) {
    if (
      valore === undefined ||
      valore === null ||
      valore === ""
    ) {
      continue;
    }

    if (Array.isArray(valore)) {
      valore.forEach((voce) =>
        url.searchParams.append(chiave, String(voce))
      );
    } else {
      url.searchParams.set(chiave, String(valore));
    }
  }

  const risposta = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`
    },
    signal: AbortSignal.timeout(20000)
  });

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    const errore = new Error(
      risultato?.error?.message ||
        `Gmail ha risposto ${risposta.status}.`
    );
    errore.stato = risposta.status;
    throw errore;
  }

  return risultato || {};
}

function intestazioneMessaggio(parte, nome) {
  const voci = Array.isArray(parte?.headers)
    ? parte.headers
    : [];
  const trovata = voci.find(
    (voce) =>
      String(voce?.name || "").toLowerCase() === nome
  );

  return trovata ? String(trovata.value || "") : "";
}

function decodificaBase64Url(testo) {
  const pulito = String(testo || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const resto = pulito.length % 4;
  const aggiunta = resto
    ? "=".repeat(4 - resto)
    : "";
  const binario = atob(pulito + aggiunta);
  const byte = Uint8Array.from(binario, (carattere) =>
    carattere.charCodeAt(0)
  );

  return new TextDecoder("utf-8").decode(byte);
}

function testoDaHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(
      /<(br|\/p|\/div|\/li|\/tr|\/h[1-6])[^>]*>/gi,
      "\n"
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, numero) =>
      String.fromCharCode(Number(numero))
    )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/* Testo leggibile del messaggio: prima il testo semplice, poi l'HTML. */
function corpoTestoMessaggio(payload) {
  let testo = "";
  let html = "";

  const visita = (parte) => {
    if (!parte) return;

    const tipo = String(parte.mimeType || "")
      .toLowerCase();
    const dati = parte.body?.data || "";

    try {
      if (tipo === "text/plain" && dati) {
        testo += decodificaBase64Url(dati) + "\n";
      } else if (tipo === "text/html" && dati) {
        html += decodificaBase64Url(dati) + "\n";
      }
    } catch (errore) {
      console.warn(
        "Parte del messaggio Gmail non letta:",
        errore.message
      );
    }

    if (Array.isArray(parte.parts)) {
      parte.parts.forEach(visita);
    }
  };

  visita(payload);

  const risultato = testo.trim() || testoDaHtml(html);

  return risultato.slice(0, GMAIL_CARATTERI_MASSIMI);
}

function elencoMittenti(valore) {
  const testo = Array.isArray(valore)
    ? valore.join(",")
    : String(valore || "");

  return [
    ...new Set(
      testo
        .split(/[,;\s]+/)
        .map((voce) => voce.trim().toLowerCase())
        .filter(
          (voce) =>
            voce &&
            /^[a-z0-9._%+\-@]+$/.test(voce)
        )
    )
  ].slice(0, 30);
}

function ripulisciMittenti(valore) {
  return elencoMittenti(valore).join(",");
}

/*
 * Frasi libere scritte dall'admin nel Centro eventi: una per riga,
 * vengono date all'IA che genera gli eventi. Limite: 40 righe,
 * 3000 caratteri.
 */
const ISTRUZIONI_EVENTI_CARATTERI_MASSIMI = 3000;

function pulisciIstruzioniEventi(valore) {
  return String(
    valore === undefined || valore === null ? "" : valore
  )
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((riga) => riga.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 40)
    .join("\n")
    .slice(0, ISTRUZIONI_EVENTI_CARATTERI_MASSIMI)
    .trim();
}

async function leggiConfigGmailEventi({
  env,
  accessToken
}) {
  const documento =
    await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso: "config/gmailEventi"
    }).catch(() => null);

  const campi = documento?.fields || {};

  let messaggiVisti = [];

  try {
    const letto = JSON.parse(
      String(
        valoreFirestore(campi.messaggiVisti) || "[]"
      )
    );

    messaggiVisti = Array.isArray(letto)
      ? letto.filter(
          (voce) => typeof voce === "string" && voce
        )
      : [];
  } catch (errore) {
    messaggiVisti = [];
  }

  let driveImpronte = {};

  try {
    const letto = JSON.parse(
      String(
        valoreFirestore(campi.driveImpronte) || "{}"
      )
    );

    if (
      letto &&
      typeof letto === "object" &&
      !Array.isArray(letto)
    ) {
      driveImpronte = Object.fromEntries(
        Object.entries(letto)
          .filter(
            ([chiave, valore]) =>
              typeof chiave === "string" &&
              chiave &&
              typeof valore === "string" &&
              valore
          )
          .slice(-DRIVE_IMPRONTE_MASSIME)
      );
    }
  } catch (errore) {
    driveImpronte = {};
  }

  return {
    mittenti: String(
      valoreFirestore(campi.mittenti) || ""
    ).trim(),
    messaggiVisti,
    ultimoControllo: String(
      valoreFirestore(campi.ultimoControllo) || ""
    ),
    ultimoEsito: String(
      valoreFirestore(campi.ultimoEsito) || ""
    ),
    cartellaDrive: String(
      valoreFirestore(campi.cartellaDrive) || ""
    ).trim(),
    driveImpronte,
    ultimoControlloDrive: String(
      valoreFirestore(campi.ultimoControlloDrive) || ""
    ),
    ultimoEsitoDrive: String(
      valoreFirestore(campi.ultimoEsitoDrive) || ""
    ),
    istruzioni: pulisciIstruzioniEventi(
      valoreFirestore(campi.istruzioni) || ""
    ),
    correzioni: correzioniEventiLette(
      valoreFirestore(campi.correzioniEventi) || "[]"
    )
  };
}

function correzioniEventiLette(valore) {
  try {
    const letto = JSON.parse(String(valore || "[]"));

    return Array.isArray(letto)
      ? letto
          .filter(
            (voce) =>
              voce &&
              typeof voce === "object" &&
              voce.campi &&
              typeof voce.campi === "object"
          )
          .slice(-30)
      : [];
  } catch (errore) {
    return [];
  }
}

/*
 * Interruttori di approvazione automatica degli eventi, salvati in
 * settings/general (la stessa configurazione della Dashboard
 * Community). Valgono per gli eventi Google Drive e per quelli
 * inseriti dai collaboratori, separatamente.
 */
async function leggiImpostazioniEventi({ env, accessToken }) {
  const documento = await leggiDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "settings/general"
  }).catch(() => null);
  const campi = documento?.fields || {};

  return {
    approvazioneAutomaticaDrive: Boolean(
      valoreFirestore(campi.approvazioneAutomaticaEventiDrive)
    ),
    approvazioneAutomaticaCollaboratori: Boolean(
      valoreFirestore(
        campi.approvazioneAutomaticaEventiCollaboratori
      )
    )
  };
}

async function salvaImpostazioniEventi({
  env,
  accessToken,
  modifiche
}) {
  const fields = {};
  const campiAggiornati = [];

  if (modifiche.approvazioneAutomaticaDrive !== undefined) {
    fields.approvazioneAutomaticaEventiDrive = {
      booleanValue: Boolean(modifiche.approvazioneAutomaticaDrive)
    };
    campiAggiornati.push("approvazioneAutomaticaEventiDrive");
  }

  if (
    modifiche.approvazioneAutomaticaCollaboratori !==
    undefined
  ) {
    fields.approvazioneAutomaticaEventiCollaboratori = {
      booleanValue: Boolean(
        modifiche.approvazioneAutomaticaCollaboratori
      )
    };
    campiAggiornati.push(
      "approvazioneAutomaticaEventiCollaboratori"
    );
  }

  if (campiAggiornati.length === 0) return;

  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "settings/general",
    fields,
    campiAggiornati
  });
}

async function salvaConfigGmailEventi({
  env,
  accessToken,
  configurazione
}) {
  const campi = {
    istruzioni: {
      stringValue: pulisciIstruzioniEventi(
        configurazione.istruzioni || ""
      )
    },
    mittenti: {
      stringValue: configurazione.mittenti || ""
    },
    messaggiVisti: {
      stringValue: JSON.stringify(
        configurazione.messaggiVisti.slice(
          -GMAIL_MESSAGGI_VISTI_MASSIMI
        )
      )
    },
    ultimoControllo: {
      stringValue: configurazione.ultimoControllo || ""
    },
    ultimoEsito: {
      stringValue: String(
        configurazione.ultimoEsito || ""
      ).slice(0, 300)
    },
    cartellaDrive: {
      stringValue: configurazione.cartellaDrive || ""
    },
    driveImpronte: {
      stringValue: JSON.stringify(
        Object.fromEntries(
          Object.entries(
            configurazione.driveImpronte || {}
          ).slice(-DRIVE_IMPRONTE_MASSIME)
        )
      )
    },
    ultimoControlloDrive: {
      stringValue:
        configurazione.ultimoControlloDrive || ""
    },
    ultimoEsitoDrive: {
      stringValue: String(
        configurazione.ultimoEsitoDrive || ""
      ).slice(0, 300)
    },
    correzioniEventi: {
      stringValue: JSON.stringify(
        (Array.isArray(configurazione.correzioni)
          ? configurazione.correzioni
          : []
        ).slice(-30)
      )
    }
  };

  await scriviDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "config/gmailEventi",
    fields: campi,
    campiAggiornati: Object.keys(campi)
  });
}

/*
 * Categorie attive: le predefinite non eliminate, piu' quelle
 * personalizzate create dall'admin. Le categorie eliminate restano
 * fuori anche se un evento o l'IA le propone di nuovo.
 */
async function leggiCategorieEventiAttive({
  env,
  accessToken
}) {
  const eliminate = new Set();
  const personalizzate = [];

  try {
    const documentiEliminati =
      await leggiCollezioneConServiceAccount({
        env,
        accessToken,
        percorso: "eventiCategorieEliminate"
      });

    documentiEliminati.forEach((documento) => {
      const id = String(documento.name || "")
        .split("/")
        .pop();

      if (id) eliminate.add(id);
    });
  } catch (errore) {
    console.warn(
      "Categorie eliminate non lette:",
      errore.message
    );
  }

  try {
    const documentiCategorie =
      await leggiCollezioneConServiceAccount({
        env,
        accessToken,
        percorso: "eventiCategorie"
      });

    documentiCategorie.forEach((documento) => {
      const id = String(documento.name || "")
        .split("/")
        .pop();
      const nome = String(
        valoreFirestore(documento.fields?.nome) || ""
      ).trim();
      const idPredefinito = CATEGORIE_EVENTI_PREDEFINITE.some(
        (categoria) => categoria.id === id
      );

      if (
        id &&
        nome &&
        !eliminate.has(id) &&
        !idPredefinito
      ) {
        personalizzate.push({ id, nome });
      }
    });
  } catch (errore) {
    console.warn(
      "Categorie eventi non lette:",
      errore.message
    );
  }

  const predefinite = CATEGORIE_EVENTI_PREDEFINITE.filter(
    (categoria) => !eliminate.has(categoria.id)
  );

  return { predefinite, personalizzate, eliminate };
}

function promptEventiGmail({
  categorie,
  oggi,
  massimoEventi = 10,
  istruzioni = "",
  istruzioniLink = "",
  correzioni = [],
  righeAttese = 0
}) {
  const elenco = categorie
    .map((categoria) =>
      categoria.descrizione
        ? `${categoria.nome} (${categoria.descrizione})`
        : categoria.nome
    )
    .join("; ");
  const righe = [
    "Sei l'assistente che trova eventi a Bologna e provincia per Spotted Bologna.",
    `Oggi è il ${oggi}.`,
    "Leggi il testo ricevuto e rispondi solo con un oggetto JSON valido, senza altro testo:",
    '{"eventi":[{"titolo":"...","categorie":["..."],"data":"AAAA-MM-GG","ora":"HH:MM","oraFine":"HH:MM","luogo":"...","descrizione":"...","fonte":"...","ripetizioni":[]}]}',
    "Regole:",
    "- Il testo può essere una newsletter, una pagina web o un foglio Excel/Google con una riga per evento (colonne Data, Locale, Via, Zona, Evento / Artisti, Genere, Categoria, Ricorrenza, Data e orario, Prezzo, Tessera, Fonte, Link).",
    "- Se il testo è un foglio o un elenco con più righe di eventi, crea un evento per ogni riga con data da oggi in poi. Leggi tutte le righe: non fermarti alle prime e non saltare nessun evento.",
    "- Non inventare eventi che non sono scritti. Unisci più righe o passaggi solo quando descrivono chiaramente lo stesso evento (vedi la regola sugli eventi doppi).",
    "- Eventi doppi: se lo stesso evento compare più volte nel testo, anche con titolo o descrizione scritti in modo diverso, nello stesso posto e nella stessa data, mettilo una volta sola. È quasi sempre lo stesso evento quando l'ora manca in una delle versioni o è uguale in tutte; con lo stesso luogo e titolo o descrizione simili, uniscili in un solo evento.",
    "- Tieni separati due eventi nello stesso posto e data solo se hanno orari diversi e indicati in entrambe le versioni, oppure titoli chiaramente diversi.",
    "- Quando unisci due versioni dello stesso evento non perdere i dettagli utili: tieni la data e l'ora più precise, il luogo con l'indirizzo più completo, il titolo e la descrizione più ricchi e la fonte più affidabile (sito ufficiale o organizzatore) o più recente. Non ripetere due volte le stesse informazioni.",
    "- Per i fogli: titolo = Evento / Artisti; luogo = «Locale, Via, Comune» usando la Via e il comune della Zona (se la Zona è un quartiere di Bologna o è vuota usa Bologna; se è un altro comune usa quel comune, es. Anzola dell'Emilia o Nonantola); se manca la Via usa «Locale, Comune»; categorie = scegli tra quelle ammesse in base alla colonna Categoria (puoi metterne due, es. Musica live + Dj set); ora e oraFine = prendile dalla colonna Data e orario se indicate; descrizione = massimo due frasi con le informazioni utili (genere, prezzo, tessera), senza la fonte; fonte = testata o sito indicato, altrimenti stringa vuota.",
    "- La colonna «Ricorrenza» del foglio dice «Ricorrente» o «Singolo»: se dice «Ricorrente» compila «ripetizioni» leggendo la colonna «Data e orario» (giorni della settimana, «ogni ...», data di fine se c'è); se dice «Singolo» lascia «ripetizioni» vuoto. Non scrivere mai «ricorrente», «ricorrenti», «singolo» o «singola» nel titolo, nel luogo o nella descrizione: l'informazione va solo in «ripetizioni».",
    ...(righeAttese > 0
      ? [
          `- Questo blocco contiene ${righeAttese} righe di eventi del foglio: crea un evento per ogni riga, una per una, senza saltarne nessuna. Anche se il titolo è solo «Dj set» o «Capodanno», è un evento e va inserito. Se più righe descrivono chiaramente lo stesso evento (stesso posto e data, ora uguale o mancante, titolo o descrizione simili), uniscile in un solo evento completo invece di ripeterlo.`
        ]
      : []),
    "- Metti un evento solo se il testo annuncia un evento reale con una data o una cadenza chiara (es. ogni giovedì).",
    "- data: formato AAAA-MM-GG. Se manca l'anno, usa l'anno di oggi oppure il prossimo se la data è già passata. Scarta gli eventi con data già passata.",
    "- ora: formato HH:MM se indicata, altrimenti stringa vuota.",
    "- oraFine: formato HH:MM solo se il testo indica l'orario di fine, altrimenti stringa vuota.",
    `- categorie: elenco di 1 o 2 categorie scelte tra queste: ${elenco}. Usa il nome esatto di una di queste categorie e non inventarne di nuove. Metti due categorie solo se l'evento rientra davvero in entrambe (es. cibo + dj set, musica live + dj set).`,
    "- luogo: nome del locale, della struttura o della piazza con la via e il comune se ci sono (es. «Montagnola, Bologna» o «Via Indipendenza 1, Bologna»). Non inventare l'indirizzo se non è scritto nel testo.",
    "- Se un evento non ha un luogo (nemmeno il nome del posto), non inserirlo nell'elenco.",
    "- descrizione: massimo due frasi.",
    '- ripetizioni: solo se il testo lo dice chiaramente. Formato: {"tipo":"settimanale","ogni":1,"giorni":[4],"fine":"","volte":0}. tipo: "giornaliera" (ogni N giorni), "settimanale" (ogni N settimane nei giorni indicati: 0=domenica, 1=lunedì, ..., 6=sabato), "mensile" (ogni N mesi). fine: AAAA-MM-GG o vuota. volte: 0 = senza limite.',
    "- Ignora pubblicità, offerte, sondaggi, saluti e testi senza eventi.",
    `- Se non trovi eventi, rispondi {"eventi":[]}. Massimo ${massimoEventi} eventi.`
  ];
  const frasi = pulisciIstruzioniEventi(istruzioni)
    .split("\n")
    .filter(Boolean);
  const frasiLink = pulisciIstruzioniEventi(istruzioniLink)
    .split("\n")
    .filter(Boolean);

  if (frasi.length > 0 || frasiLink.length > 0) {
    righe.push(
      "Istruzioni dell'admin (seguile sempre e falle prevalere sulle regole qui sopra quando dicono come classificare, intitolare o descrivere un evento):"
    );

    if (frasi.length > 0) {
      righe.push(...frasi.map((frase) => `- ${frase}`));
    }

    if (frasiLink.length > 0) {
      righe.push(
        "Istruzioni specifiche per il link appena importato (hanno la precedenza su tutte le altre istruzioni):",
        ...frasiLink.map((frase) => `- ${frase}`)
      );
    }

    righe.push(
      "Se un'istruzione indica una categoria, usa esattamente quel nome di categoria anche se non è nell'elenco."
    );
  }

  /*
   * L'IA impara dalle correzioni fatte dall'admin agli eventi: qui
   * entrano le ultime modifiche, come esempi da non ripetere.
   */
  const esempi = (Array.isArray(correzioni) ? correzioni : [])
    .filter((voce) => voce?.campi && typeof voce.campi === "object")
    .slice(-12);

  if (esempi.length > 0) {
    righe.push(
      "Correzioni fatte dall'admin in passato. Impara da questi errori e applica la stessa correzione quando trovi casi simili:"
    );

    esempi.forEach((voce) => {
      const parti = Object.entries(voce.campi)
        .map(([campo, valori]) => {
          if (!Array.isArray(valori) || valori.length < 2) return "";

          return `${campo}: «${String(valori[0] || "").slice(
            0,
            120
          )}» → «${String(valori[1] || "").slice(0, 120)}»`;
        })
        .filter(Boolean);

      if (parti.length > 0) righe.push(`- ${parti.join("; ")}`);
    });
  }

  return righe.join("\n");
}

async function chiamaGeminiTesto({
  configurazione,
  sistema,
  testo,
  maxTokens = 8192,
  temperature = 0,
  json = true
}) {
  const modello =
    configurazione.modello ||
    MODELLO_GEMINI_PREDEFINITO;
  let risposta;

  try {
    risposta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/` +
        `${encodeURIComponent(
          modello
        )}:generateContent?key=${encodeURIComponent(
          configurazione.chiave
        )}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: AbortSignal.timeout(
          TIMEOUT_IA_EVENTI_MS
        ),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: sistema }]
          },
          contents: [
            {
              role: "user",
              parts: [{ text: testo }]
            }
          ],
          generationConfig: {
            temperature,
            responseMimeType: json
              ? "application/json"
              : "text/plain",
            maxOutputTokens: maxTokens
          }
        })
      }
    );
  } catch (erroreRete) {
    const errore = new Error(
      "Gemini non ha risposto in tempo."
    );
    errore.stato = 0;
    throw errore;
  }

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    const messaggio =
      risultato?.error?.message ||
      `Gemini ha risposto ${risposta.status}.`;
    const errore = new Error(messaggio);
    errore.stato = risposta.status;
    throw errore;
  }

  const parti =
    risultato?.candidates?.[0]?.content?.parts || [];

  return parti
    .map((parte) => parte.text || "")
    .join("")
    .trim();
}

async function chiamaChatTesto({
  url,
  chiave,
  modello,
  sistema,
  testo,
  headersExtra = {},
  corpoExtra = {},
  nome,
  maxTokens = 4096,
  temperature = 0
}) {
  let risposta;

  try {
    risposta = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chiave}`,
        ...headersExtra
      },
      signal: AbortSignal.timeout(
        TIMEOUT_IA_EVENTI_MS
      ),
      body: JSON.stringify({
        model: modello,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: sistema },
          { role: "user", content: testo }
        ],
        ...corpoExtra
      })
    });
  } catch (erroreRete) {
    const errore = new Error(
      `${nome} non ha risposto in tempo.`
    );
    errore.stato = 0;
    throw errore;
  }

  const risultato = await risposta
    .json()
    .catch(() => null);

  if (!risposta.ok) {
    const messaggio =
      risultato?.error?.message ||
      `${nome} ha risposto ${risposta.status}.`;
    const errore = new Error(messaggio);
    errore.stato = risposta.status;
    throw errore;
  }

  const contenuto =
    risultato?.choices?.[0]?.message?.content;

  return (
    Array.isArray(contenuto)
      ? contenuto
          .map((parte) =>
            typeof parte === "string"
              ? parte
              : parte?.text || ""
          )
          .join("")
      : String(
          contenuto ||
            risultato?.choices?.[0]?.text ||
            ""
        )
  ).trim();
}

async function chiamaWorkersTesto({
  env,
  configurazione,
  sistema,
  testo,
  maxTokens = 2048,
  temperature = 0,
  json = false
}) {
  if (!workersAiPronto(env, configurazione)) {
    throw new Error(
      "Il collegamento Workers AI non è attivo nel Worker."
    );
  }

  const messaggi = [
    { role: "system", content: sistema },
    { role: "user", content: testo }
  ];
  const corpo = {
    messages: messaggi,
    max_tokens: maxTokens,
    temperature
  };

  let ultimoErrore = null;

  for (const modello of MODELLI_WORKERS_AI) {
    try {
      let risposta = null;

      if (env?.AI && typeof env.AI.run === "function") {
        risposta = await conTimeout(
          env.AI.run(modello, corpo),
          "Workers AI",
          TIMEOUT_IA_EVENTI_MS
        );
      } else {
        const chiamata = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/` +
            `${encodeURIComponent(
              configurazione.cfAccountId
            )}/ai/run/${modello}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${configurazione.cfApiToken}`,
              "Content-Type": "application/json"
            },
            signal: AbortSignal.timeout(
              TIMEOUT_IA_EVENTI_MS
            ),
            body: JSON.stringify(corpo)
          }
        );

        risposta = await chiamata
          .json()
          .catch(() => null);

        if (!chiamata.ok || risposta?.success === false) {
          const errore = new Error(
            risposta?.errors?.[0]?.message ||
              `Workers AI ha risposto ${chiamata.status}.`
          );
          errore.stato = chiamata.status;
          throw errore;
        }

        risposta = risposta?.result ?? risposta;
      }

      const contenuto =
        risposta?.choices?.[0]?.message?.content;

      const grezzo = Array.isArray(contenuto)
        ? contenuto
            .map((parte) =>
              typeof parte === "string"
                ? parte
                : parte?.text || ""
            )
            .join("")
        : typeof risposta?.response === "string"
        ? risposta.response
        : String(contenuto || "");

      if (grezzo.trim()) return grezzo.trim();

      ultimoErrore = new Error(
        "Workers AI ha risposto senza testo."
      );
    } catch (errore) {
      ultimoErrore = errore;

      if (erroreQuotaIA(errore) || erroreChiaveNonValida(errore)) {
        throw errore;
      }
    }
  }

  throw (
    ultimoErrore ||
    new Error("Workers AI non disponibile.")
  );
}

/*
 * Contatori di consumo IA per la tabella dei servizi: un documento
 * al giorno in "usageAI" con totale, fornitori, funzioni e modelli.
 */
function chiaveContatore(valore) {
  return (
    String(valore || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "altro"
  );
}

function leggiMappaContatoriFirestore(campo) {
  const campi = campo?.mapValue?.fields || {};
  const mappa = {};

  for (const [chiave, valore] of Object.entries(campi)) {
    const numero = Number(valoreFirestore(valore)) || 0;
    if (numero > 0) mappa[chiave] = numero;
  }

  return mappa;
}

function campiMappaContatoriFirestore(mappa) {
  return {
    mapValue: {
      fields: Object.fromEntries(
        Object.entries(mappa || {}).map(([chiave, valore]) => [
          chiave,
          {
            integerValue: String(
              Math.max(0, Math.trunc(Number(valore) || 0))
            )
          }
        ])
      )
    }
  };
}

async function registraUsoAIConConteggi({
  env,
  accessToken,
  voci = []
}) {
  if (!accessToken || !env?.FIREBASE_PROJECT_ID) return;

  const elenco = (Array.isArray(voci) ? voci : []).filter(Boolean);

  if (elenco.length === 0) return;

  try {
    const giorno = dataChiaveItalia(new Date());
    const percorso = `usageAI/${giorno}`;
    const documento = await leggiDocumentoConServiceAccount({
      env,
      accessToken,
      percorso
    }).catch(() => null);
    const fields = documento?.fields || {};
    const totale = Number(valoreFirestore(fields.totale)) || 0;
    const perFornitore = leggiMappaContatoriFirestore(
      fields.perFornitore
    );
    const perFunzione = leggiMappaContatoriFirestore(
      fields.perFunzione
    );
    const perModello = leggiMappaContatoriFirestore(
      fields.perModello
    );
    const perEsito = leggiMappaContatoriFirestore(
      fields.perEsito
    );

    elenco.forEach((voce) => {
      const chiaveFornitore = chiaveContatore(
        voce.fornitore || "IA"
      );
      const chiaveFunzione = chiaveContatore(
        voce.funzione || "Altro"
      );
      const chiaveModello = chiaveContatore(
        voce.modello || voce.fornitore || "IA"
      );
      const esito = voce.esito === "errore" ? "errore" : "ok";

      perFornitore[chiaveFornitore] =
        (perFornitore[chiaveFornitore] || 0) + 1;
      perFunzione[chiaveFunzione] =
        (perFunzione[chiaveFunzione] || 0) + 1;
      perModello[chiaveModello] =
        (perModello[chiaveModello] || 0) + 1;
      perEsito[esito] = (perEsito[esito] || 0) + 1;
    });

    const ultimaVoce = elenco[elenco.length - 1];

    await scriviDocumentoConServiceAccount({
      env,
      accessToken,
      percorso,
      fields: {
        giorno: { stringValue: giorno },
        totale: { integerValue: String(totale + elenco.length) },
        perFornitore: campiMappaContatoriFirestore(perFornitore),
        perFunzione: campiMappaContatoriFirestore(perFunzione),
        perModello: campiMappaContatoriFirestore(perModello),
        perEsito: campiMappaContatoriFirestore(perEsito),
        ultimoFornitore: {
          stringValue: String(ultimaVoce?.fornitore || "").slice(0, 80)
        },
        ultimaFunzione: {
          stringValue: String(ultimaVoce?.funzione || "").slice(0, 80)
        },
        ultimoEsito: {
          stringValue: ultimaVoce?.esito === "errore" ? "errore" : "ok"
        },
        ultimaChiamata: {
          stringValue: new Date().toISOString()
        },
        aggiornatoIl: {
          timestampValue: new Date().toISOString()
        }
      }
    });
  } catch (errore) {
    console.warn(
      "Uso IA non registrato:",
      errore.message
    );
  }
}

async function registraUsoAI({
  env,
  accessToken,
  fornitore,
  funzione,
  modello,
  esito = "ok"
}) {
  await registraUsoAIConConteggi({
    env,
    accessToken,
    voci: [{ fornitore, funzione, modello, esito }]
  });
}

/*
 * Generazione di testo con failover automatico tra i fornitori
 * gratuiti: Gemini, Groq, OpenRouter, Hugging Face, Workers AI.
 *
 * I fornitori partono uno alla volta, nell'ordine. Se uno finisce la
 * quota o non risponde, viene messo in pausa e si passa al prossimo.
 * I tentativi e gli errori vengono contati per la Dashboard.
 */
async function generaTestoIA({
  env,
  accessToken = "",
  configurazione,
  sistema,
  testo,
  funzione = "IA",
  maxTokens = 2048,
  temperature = 0,
  json = false,
  vociUso = null
}) {
  if (!configurazione) {
    throw new Error("Configurazione IA mancante.");
  }

  const tentativi = [];

  if (configurazione.chiave) {
    tentativi.push({
      chiave: "gemini",
      nome: "Gemini",
      modello:
        configurazione.modello || MODELLO_GEMINI_PREDEFINITO,
      esegui: () =>
        chiamaGeminiTesto({
          configurazione,
          sistema,
          testo,
          maxTokens,
          temperature,
          json
        })
    });
  }

  if (configurazione.chiaveGroq) {
    tentativi.push({
      chiave: "groq",
      nome: "Groq",
      modello:
        configurazione.modelloGroq ||
        MODELLO_GROQ_PREDEFINITO,
      esegui: () =>
        chiamaChatTesto({
          url: "https://api.groq.com/openai/v1/chat/completions",
          chiave: configurazione.chiaveGroq,
          modello:
            configurazione.modelloGroq ||
            MODELLO_GROQ_PREDEFINITO,
          sistema,
          testo,
          maxTokens,
          temperature,
          corpoExtra: {
            reasoning_effort: "low",
            reasoning_format: "hidden"
          },
          nome: "Groq"
        })
    });
  }

  if (configurazione.chiaveOpenrouter) {
    tentativi.push({
      chiave: "openrouter",
      nome: "OpenRouter",
      modello:
        configurazione.modelloOpenrouter ||
        MODELLO_OPENROUTER_PREDEFINITO,
      esegui: () =>
        chiamaChatTesto({
          url: "https://openrouter.ai/api/v1/chat/completions",
          chiave: configurazione.chiaveOpenrouter,
          modello:
            configurazione.modelloOpenrouter ||
            MODELLO_OPENROUTER_PREDEFINITO,
          sistema,
          testo,
          maxTokens,
          temperature,
          headersExtra: {
            "HTTP-Referer":
              env.APP_URL ||
              "https://spotted-bologna.centrogestionebologna.workers.dev",
            "X-Title": "Spotted Bologna"
          },
          corpoExtra: {
            reasoning: { effort: "low", exclude: true }
          },
          nome: "OpenRouter"
        })
    });
  }

  if (configurazione.chiaveHuggingface) {
    tentativi.push({
      chiave: "huggingface",
      nome: "Hugging Face",
      modello:
        configurazione.modelloHuggingface ||
        MODELLO_HUGGINGFACE_PREDEFINITO,
      esegui: () =>
        chiamaChatTesto({
          url: "https://router.huggingface.co/v1/chat/completions",
          chiave: configurazione.chiaveHuggingface,
          modello:
            configurazione.modelloHuggingface ||
            MODELLO_HUGGINGFACE_PREDEFINITO,
          sistema,
          testo,
          maxTokens,
          temperature,
          nome: "Hugging Face"
        })
    });
  }

  if (workersAiPronto(env, configurazione)) {
    tentativi.push({
      chiave: "workers_ai",
      nome: "Workers AI",
      modello: MODELLI_WORKERS_AI[0],
      esegui: () =>
        chiamaWorkersTesto({
          env,
          configurazione,
          sistema,
          testo,
          maxTokens,
          temperature,
          json
        })
    });
  }

  if (tentativi.length === 0) {
    throw new Error(
      "Nessun fornitore IA disponibile: configura una chiave nella Dashboard Community."
    );
  }

  const errori = [];
  const inPausa = [];

  const registraTentativo = async (voce) => {
    if (Array.isArray(vociUso)) {
      vociUso.push(voce);
      return;
    }

    await registraUsoAI({
      env,
      accessToken,
      ...voce
    });
  };

  for (const tentativo of tentativi) {
    const pausa = fornitoreInPausa(
      configurazione,
      tentativo.chiave
    );

    if (pausa) {
      inPausa.push(`${tentativo.nome} fino a ${pausa.finoA}`);
      continue;
    }

    try {
      const grezzo = await tentativo.esegui();

      if (!grezzo || !String(grezzo).trim()) {
        throw new Error("risposta vuota");
      }

      await pulisciPausaFornitore({
        env,
        accessToken,
        configurazione,
        chiave: tentativo.chiave
      }).catch(() => {});

      await registraTentativo({
        fornitore: tentativo.nome,
        funzione,
        modello: tentativo.modello,
        esito: "ok"
      }).catch(() => {});

      return {
        grezzo: String(grezzo).trim(),
        fornitore: tentativo.nome,
        modello: tentativo.modello
      };
    } catch (errore) {
      errori.push(`${tentativo.nome}: ${errore.message}`);
      console.warn(
        `${funzione}: ${tentativo.nome} non ha risposto —`,
        errore.message
      );

      await segnaFornitoreInPausa({
        env,
        accessToken,
        configurazione,
        chiave: tentativo.chiave,
        errore
      }).catch((errorePausa) => {
        console.warn(
          "Pausa fornitore non salvata:",
          errorePausa.message
        );
      });

      await registraTentativo({
        fornitore: tentativo.nome,
        funzione,
        modello: tentativo.modello,
        esito: "errore"
      }).catch(() => {});
    }
  }

  throw new Error(
    (errori.length > 0
      ? `Nessun fornitore IA ha risposto. ${errori.join(" | ")}`
      : `Tutti i fornitori IA sono in pausa: ${inPausa.join(", ")}`
    ).slice(0, 300)
  );
}

/* Prova i fornitori IA in ordine, finché uno risponde. */
async function generaEventiConIA({
  env,
  accessToken = "",
  funzione = "Eventi",
  configurazione,
  sistema,
  testo,
  conteggiUso = null
}) {
  return generaTestoIA({
    env,
    accessToken,
    configurazione,
    sistema,
    testo,
    funzione,
    maxTokens: 4096,
    temperature: 0,
    json: true,
    vociUso: conteggiUso
  });
}

/*
 * Recupera gli eventi completi da una risposta JSON rotta o
 * troncata: salva gli oggetti validi e scarta solo quelli rotti.
 */
function recuperaOggettiEventiJson(testo) {
  const sorgente = String(testo || "");
  const indiceEventi = sorgente.indexOf('"eventi"');
  const inizioElenco = sorgente.indexOf(
    "[",
    indiceEventi >= 0 ? indiceEventi : 0
  );

  if (inizioElenco < 0) return [];

  const elenco = [];
  let livello = 0;
  let inStringa = false;
  let escape = false;
  let inizioOggetto = -1;

  for (let i = inizioElenco + 1; i < sorgente.length; i += 1) {
    const carattere = sorgente[i];

    if (inStringa) {
      if (escape) escape = false;
      else if (carattere === "\\") escape = true;
      else if (carattere === '"') inStringa = false;
      continue;
    }

    if (carattere === '"') {
      inStringa = true;
    } else if (carattere === "{") {
      if (livello === 0) inizioOggetto = i;
      livello += 1;
    } else if (carattere === "}") {
      livello -= 1;

      if (livello === 0 && inizioOggetto >= 0) {
        try {
          const oggetto = JSON.parse(
            sorgente.slice(inizioOggetto, i + 1)
          );

          if (oggetto && typeof oggetto === "object") {
            elenco.push(oggetto);
          }
        } catch (errore) {
          /* Evento rotto: si salta e si tengono gli altri. */
        }

        inizioOggetto = -1;
      } else if (livello < 0) {
        break;
      }
    } else if (carattere === "]" && livello === 0) {
      break;
    }
  }

  return elenco;
}

function leggiEventiJson(grezzo) {
  const pulito = String(grezzo || "")
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  let letto = null;

  try {
    letto = JSON.parse(pulito);
  } catch (errore) {
    const inizio = pulito.indexOf("{");
    const fine = pulito.lastIndexOf("}");

    if (inizio >= 0 && fine > inizio) {
      try {
        letto = JSON.parse(
          pulito.slice(inizio, fine + 1)
        );
      } catch (errore2) {
        letto = null;
      }
    }

    if (!letto) {
      const inizioElenco = pulito.indexOf("[");
      const fineElenco = pulito.lastIndexOf("]");

      if (
        inizioElenco >= 0 &&
        fineElenco > inizioElenco
      ) {
        try {
          letto = JSON.parse(
            pulito.slice(
              inizioElenco,
              fineElenco + 1
            )
          );
        } catch (errore3) {
          letto = null;
        }
      }
    }
  }

  let elenco = Array.isArray(letto)
    ? letto
    : letto?.eventi;

  if (!Array.isArray(elenco) || elenco.length === 0) {
    const recuperati = recuperaOggettiEventiJson(pulito);

    if (recuperati.length > 0) elenco = recuperati;
  }

  return Array.isArray(elenco) ? elenco : [];
}

function slugEvento(valore) {
  return String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function dataValidaEvento(valore) {
  const testo = String(valore || "").trim();
  const trovata =
    /^(\d{4})-(\d{2})-(\d{2})$/.exec(testo);

  if (!trovata) return "";

  const anno = Number(trovata[1]);
  const mese = Number(trovata[2]);
  const giorno = Number(trovata[3]);
  const data = new Date(
    Date.UTC(anno, mese - 1, giorno)
  );

  if (
    data.getUTCFullYear() !== anno ||
    data.getUTCMonth() !== mese - 1 ||
    data.getUTCDate() !== giorno
  ) {
    return "";
  }

  return testo;
}

function normalizzaEventoGrezzo(grezzo) {
  if (!grezzo || typeof grezzo !== "object") {
    return null;
  }

  const titoloGrezzo = String(grezzo.titolo || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const titolo =
    pulisciEtichetteRicorrenza(titoloGrezzo).slice(0, 120) ||
    titoloGrezzo;
  const data = dataValidaEvento(grezzo.data);

  if (!titolo || !data) return null;

  const oraGrezza = String(grezzo.ora || "").trim();
  const trovataOra =
    /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(oraGrezza);
  const ora = trovataOra
    ? `${trovataOra[1].padStart(2, "0")}:${
        trovataOra[2]
      }`
    : "";
  const oraFineGrezza = String(grezzo.oraFine || "").trim();
  const trovataOraFine = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(
    oraFineGrezza
  );
  const oraFine = trovataOraFine
    ? `${trovataOraFine[1].padStart(2, "0")}:${
        trovataOraFine[2]
      }`
    : "";

  const ripetizioni = (
    Array.isArray(grezzo.ripetizioni)
      ? grezzo.ripetizioni
      : []
  )
    .map((regola) => {
      if (!regola || typeof regola !== "object") {
        return null;
      }

      const tipo = [
        "giornaliera",
        "settimanale",
        "mensile"
      ].includes(regola.tipo)
        ? regola.tipo
        : "";

      if (!tipo) return null;

      const ogni = Math.min(
        365,
        Math.max(
          1,
          Math.trunc(Number(regola.ogni) || 1)
        )
      );
      const giorni =
        tipo === "settimanale"
          ? [
              ...new Set(
                (Array.isArray(regola.giorni)
                  ? regola.giorni
                  : []
                )
                  .map(Number)
                  .filter(
                    (giorno) =>
                      Number.isInteger(giorno) &&
                      giorno >= 0 &&
                      giorno <= 6
                  )
              )
            ].sort((primo, secondo) => primo - secondo)
          : [];

      if (tipo === "settimanale" && giorni.length === 0) {
        return null;
      }

      const fineTrovata = dataValidaEvento(regola.fine);
      const fine =
        fineTrovata && fineTrovata >= data
          ? fineTrovata
          : "";
      const volte = Math.min(
        999,
        Math.max(
          0,
          Math.trunc(Number(regola.volte) || 0)
        )
      );

      return { tipo, ogni, giorni, fine, volte };
    })
    .filter(Boolean)
    .slice(0, 5);

  const categorie = [
    ...new Set(
      (Array.isArray(grezzo.categorie)
        ? grezzo.categorie
        : [grezzo.categoria]
      )
        .map((nome) =>
          String(nome || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 40)
        )
        .filter(Boolean)
    )
  ].slice(0, 2);

  const luogo = String(grezzo.luogo || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

  /*
   * Gli eventi automatici senza luogo vengono scartati: senza
   * posizione non si possono mostrare sulla mappa né verificare.
   */
  if (!luogo) return null;

  const separate = separaFonteDaDescrizione(
    grezzo.descrizione,
    grezzo.fonte
  );
  const descrizione = pulisciEtichetteRicorrenza(
    separate.descrizione
  ).slice(0, 600);
  const fonte = separate.fonte;

  const prezzo = String(grezzo.prezzo || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

  return {
    titolo,
    categoria: categorie[0] || "",
    categorie,
    data,
    ora,
    oraFine,
    prezzo,
    luogo,
    descrizione,
    fonte,
    ripetizioni
  };
}

function risolviCategoriaEvento({
  nome,
  predefinite,
  personalizzate
}) {
  const pulito = String(nome || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  const chiave = slugEvento(pulito);

  if (!pulito || !chiave) return null;

  const trovata = [
    ...predefinite,
    ...personalizzate
  ].find(
    (categoria) =>
      categoria.id === chiave ||
      slugEvento(categoria.nome) === chiave
  );

  if (trovata) {
    return {
      id: trovata.id,
      nome: trovata.nome,
      nuova: false
    };
  }

  return { id: chiave, nome: pulito, nuova: true };
}

async function risolviCategorieEvento({
  nomi,
  predefinite,
  personalizzate,
  eliminate = new Set(),
  env,
  accessToken,
  scrittureCategorie = null
}) {
  const ids = [];

  for (const nome of (Array.isArray(nomi) ? nomi : []).slice(0, 2)) {
    const risolta = risolviCategoriaEvento({
      nome,
      predefinite,
      personalizzate
    });

    if (!risolta) continue;
    if (risolta.nuova && eliminate.has(risolta.id)) continue;

    if (risolta.nuova) {
      const campiCategoria = {
        nome: { stringValue: risolta.nome },
        createdAt: {
          stringValue: new Date().toISOString()
        }
      };

      if (Array.isArray(scrittureCategorie)) {
        scrittureCategorie.push({
          create: {
            name: percorsoDocumentoFirestore(
              env,
              "eventiCategorie",
              risolta.id
            ),
            fields: campiCategoria
          }
        });
        personalizzate.push({
          id: risolta.id,
          nome: risolta.nome
        });
      } else {
        try {
          await scriviDocumentoConServiceAccount({
            env,
            accessToken,
            percorso: `eventiCategorie/${encodeURIComponent(
              risolta.id
            )}`,
            fields: campiCategoria,
            campiAggiornati: ["nome", "createdAt"]
          });

          personalizzate.push({
            id: risolta.id,
            nome: risolta.nome
          });
        } catch (erroreCategoria) {
          console.warn(
            "Categoria evento non creata:",
            erroreCategoria.message
          );
        }
      }
    }

    if (!ids.includes(risolta.id)) ids.push(risolta.id);
  }

  return ids.slice(0, 2);
}

function campiRipetizioniFirestore(ripetizioni) {
  return {
    arrayValue: {
      values: ripetizioni.map((regola) => ({
        mapValue: {
          fields: {
            tipo: { stringValue: regola.tipo },
            ogni: {
              integerValue: String(regola.ogni)
            },
            giorni: {
              arrayValue: {
                values: regola.giorni.map(
                  (giorno) => ({
                    integerValue: String(giorno)
                  })
                )
              }
            },
            fine: { stringValue: regola.fine },
            volte: {
              integerValue: String(regola.volte)
            }
          }
        }
      }))
    }
  };
}

/*
 * Centro eventi: lettura e modifica passano dal Worker con il service
 * account. Cosi' admin, moderatori e collaboratori hanno gli stessi
 * permessi decisi qui, senza toccare le regole Firestore.
 */
const ANTICIPO_PROMEMORIA_EVENTO_MS = 60 * 60 * 1000;

/*
 * Converte data e ora italiane in un istante UTC. Serve per i
 * promemoria push degli eventi, che devono partire all'ora giusta
 * anche con l'ora legale.
 */
function istanteEventoItalia(dataIso, oraTesto) {
  const partiData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dataIso || ""));
  const partiOra = /^(\d{1,2}):(\d{2})$/.exec(String(oraTesto || ""));

  if (!partiData || !partiOra) return null;

  const anno = Number(partiData[1]);
  const mese = Number(partiData[2]);
  const giorno = Number(partiData[3]);
  const ore = Number(partiOra[1]);
  const minuti = Number(partiOra[2]);

  if (ore > 23 || minuti > 59) return null;

  const utc = Date.UTC(anno, mese - 1, giorno, ore, minuti, 0);
  const formato = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO_ITALIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const leggiParti = (data) =>
    Object.fromEntries(
      formato
        .formatToParts(data)
        .filter((parte) => parte.type !== "literal")
        .map((parte) => [parte.type, Number(parte.value)])
    );
  const parti1 = leggiParti(new Date(utc));
  const offset1 =
    Date.UTC(
      parti1.year,
      parti1.month - 1,
      parti1.day,
      parti1.hour,
      parti1.minute,
      parti1.second
    ) - utc;
  let risultato = utc - offset1;
  const parti2 = leggiParti(new Date(risultato));
  const offset2 =
    Date.UTC(
      parti2.year,
      parti2.month - 1,
      parti2.day,
      parti2.hour,
      parti2.minute,
      parti2.second
    ) - risultato;

  risultato = utc - offset2;

  const controllo = leggiParti(new Date(risultato));

  if (
    controllo.year !== anno ||
    controllo.month !== mese ||
    controllo.day !== giorno ||
    controllo.hour !== ore ||
    controllo.minute !== minuti
  ) {
    return null;
  }

  return new Date(risultato);
}

/*
 * Decide quando inviare il promemoria: un'ora prima se l'evento ha
 * un orario, altrimenti alle 9:00 del giorno dell'evento. Se manca
 * meno di un'ora all'inizio, parte al primo controllo del cron.
 */
function calcolaQuandoPromemoriaEvento({ data, ora, adesso = new Date() }) {
  const testoOra = String(ora || "").trim();
  const haOra = Boolean(testoOra);

  if (haOra && !/^\d{1,2}:\d{2}$/.test(testoOra)) {
    return { errore: "Orario dell'evento non valido." };
  }

  if (haOra) {
    const inizio = istanteEventoItalia(data, testoOra);

    if (!inizio) {
      return { errore: "Data o orario dell'evento non validi." };
    }

    if (inizio.getTime() <= adesso.getTime()) {
      return {
        errore:
          "Questo evento è già iniziato: non è più possibile attivare la notifica."
      };
    }

    let quando = new Date(
      inizio.getTime() - ANTICIPO_PROMEMORIA_EVENTO_MS
    );

    if (quando.getTime() <= adesso.getTime()) {
      quando = new Date(adesso.getTime());
    }

    return { quando, inizio, haOra };
  }

  const inizioGiorno = istanteEventoItalia(data, "00:00");

  if (!inizioGiorno) {
    return { errore: "Data dell'evento non valida." };
  }

  if (
    adesso.getTime() >=
    inizioGiorno.getTime() + 24 * 60 * 60 * 1000
  ) {
    return {
      errore:
        "Questo evento è già passato: non è più possibile attivare la notifica."
    };
  }

  let quando = istanteEventoItalia(data, "09:00");

  if (!quando) {
    return { errore: "Data dell'evento non valida." };
  }

  if (quando.getTime() <= adesso.getTime()) {
    quando = new Date(adesso.getTime());
  }

  return { quando, inizio: inizioGiorno, haOra };
}

function idPromemoriaEvento(uid, eventoId, dataIso) {
  return `${uid}_${eventoId}_${dataIso}`
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .slice(0, 500);
}

function eventiDatiDaDocumento(documento) {
  const dati = {};

  Object.entries(documento?.fields || {}).forEach(
    ([chiave, valore]) => {
      dati[chiave] = leggiCampoFirestore(valore);
    }
  );

  return dati;
}

function elencoUtentiEvento(valore) {
  return [
    ...new Set(
      (Array.isArray(valore) ? valore : [])
        .map((voce) => String(voce || "").trim())
        .filter(Boolean)
    )
  ].slice(0, 2000);
}

/*
 * Identificativo anonimo del visitatore senza account: serve per
 * like, dislike e segnalazioni degli ospiti, cosi' ognuno puo'
 * togliere il proprio voto senza accedere.
 */
function idOspiteEvento(request, corpo) {
  const daHeader = String(
    request.headers.get("X-Ospite-Id") || ""
  ).trim();
  const daCorpo = String(corpo?.ospiteId || "").trim();
  const valore = daHeader || daCorpo;

  return /^ospite-[a-z0-9-]{8,64}$/i.test(valore)
    ? valore.slice(0, 80)
    : "";
}

function uidOspiteEvento(uid) {
  return String(uid || "").startsWith("ospite-");
}

function eventiDaDocumenti(
  documenti,
  uidUtente = "",
  mostraFonte = false
) {
  const uid = String(uidUtente || "");

  return (Array.isArray(documenti) ? documenti : []).map(
    (documento) => {
      const id = String(documento?.name || "")
        .split("/")
        .pop();
      const datiGrezzi = eventiDatiDaDocumento(documento);
      const likeUtenti = elencoUtentiEvento(
        datiGrezzi.likeUtenti
      );
      const dislikeUtenti = elencoUtentiEvento(
        datiGrezzi.dislikeUtenti
      );
      const segnalatoDa = elencoUtentiEvento(
        datiGrezzi.segnalatoDa
      );
      const segnalazioniDettagli = (
        Array.isArray(datiGrezzi.segnalazioniDettagli)
          ? datiGrezzi.segnalazioniDettagli
          : []
      )
        .map((voce) => ({
          motivo: String(voce?.motivo || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 300),
          autore: String(voce?.autore || "")
            .trim()
            .slice(0, 80),
          quando: String(voce?.quando || "").trim(),
          mia: Boolean(uid && voce?.uid === uid)
        }))
        .filter((voce) => voce.motivo);
      const dati = { ...datiGrezzi };
      delete dati.likeUtenti;
      delete dati.dislikeUtenti;
      delete dati.segnalatoDa;
      delete dati.segnalazioniDettagli;

      if (!mostraFonte) {
        if (dati.descrizione) {
          dati.descrizione = pulisciDescrizioneSenzaFonte(
            dati.descrizione
          );
        }
        delete dati.fonte;
      }
      const categorie = [
        ...new Set(
          (Array.isArray(dati.categorie)
            ? dati.categorie
            : [dati.categoria]
          )
            .map((valore) => String(valore || "").trim())
            .filter(Boolean)
        )
      ].slice(0, 2);

      return {
        id,
        ...dati,
        categoria: categorie[0] || "",
        categorie,
        like: likeUtenti.length,
        dislike: dislikeUtenti.length,
        segnalazioni: Math.max(
          segnalatoDa.length,
          segnalazioniDettagli.length
        ),
        segnalazioniDettagli,
        mioLike: uid ? likeUtenti.includes(uid) : false,
        mioDislike: uid
          ? dislikeUtenti.includes(uid)
          : false,
        miaSegnalazione: uid
          ? segnalatoDa.includes(uid)
          : false
      };
    }
  );
}

/*
 * Proposte gruppo della community con una posizione facoltativa:
 * diventano segnaposto sulla mappa, distinti dagli eventi.
 */
const GIORNI_VALIDITA_PROPOSTA_COMMUNITY = 7;
const MS_GIORNO_PROPOSTA_COMMUNITY = 24 * 60 * 60 * 1000;

function proposteCommunityDaRighe(righe) {
  const adesso = Date.now();

  return (Array.isArray(righe) ? righe : [])
    .map((riga) => {
      const dati =
        riga?.data && typeof riga.data === "object"
          ? riga.data
          : {};

      if (dati.type !== "groupProposal") return null;

      const luogo = String(dati.luogo || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140);
      const lat = Number(dati.luogoLat);
      const lon = Number(dati.luogoLon);

      if (
        luogo.length < 3 ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      ) {
        return null;
      }

      const creatoIl = Date.parse(dati.createdAt || "");
      const sbloccatoIl = Date.parse(dati.unlockedAt || "");
      const scadenzaBase = Number.isFinite(sbloccatoIl)
        ? sbloccatoIl
        : creatoIl;

      if (
        Number.isFinite(scadenzaBase) &&
        adesso >
          scadenzaBase +
            GIORNI_VALIDITA_PROPOSTA_COMMUNITY *
              MS_GIORNO_PROPOSTA_COMMUNITY
      ) {
        return null;
      }

      const id = String(riga?.id || "").trim();

      if (!id) return null;

      const titolo =
        String(dati.groupName || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 80) || "Proposta gruppo";
      const descrizione = String(dati.text || "")
        .trim()
        .slice(0, 600);

      return {
        id: `community-${id}`,
        titolo,
        descrizione,
        luogo,
        luogoLat: lat,
        luogoLon: lon,
        community: true
      };
    })
    .filter(Boolean);
}

function numeroEventoFirestore(valore) {
  if (
    valore === null ||
    valore === undefined ||
    valore === ""
  ) {
    return { nullValue: null };
  }

  const numero = Number(valore);

  if (!Number.isFinite(numero) || Math.abs(numero) > 180) {
    return { nullValue: null };
  }

  return Number.isInteger(numero)
    ? { integerValue: String(numero) }
    : { doubleValue: numero };
}

function campiEventoDaCliente(evento) {
  const ripetizioni = (
    Array.isArray(evento?.ripetizioni)
      ? evento.ripetizioni
      : []
  )
    .slice(0, 20)
    .map((regola) => ({
      tipo: ["giornaliera", "settimanale", "mensile"].includes(
        regola?.tipo
      )
        ? regola.tipo
        : "giornaliera",
      ogni: Math.max(
        1,
        Math.trunc(Number(regola?.ogni) || 1)
      ),
      giorni: Array.isArray(regola?.giorni)
        ? [
            ...new Set(
              regola.giorni
                .map(Number)
                .filter(
                  (giorno) =>
                    Number.isInteger(giorno) &&
                    giorno >= 0 &&
                    giorno <= 6
                )
            )
          ].sort((a, b) => a - b)
        : [],
      fine: String(regola?.fine || "")
        .trim()
        .slice(0, 10),
      volte: Math.max(
        0,
        Math.trunc(Number(regola?.volte) || 0)
      )
    }));

  const categorie = [
    ...new Set(
      (Array.isArray(evento?.categorie)
        ? evento.categorie
        : [evento?.categoria]
      )
        .map((valore) =>
          String(valore || "")
            .trim()
            .slice(0, 80)
        )
        .filter(Boolean)
    )
  ].slice(0, 2);

  return {
    titolo: {
      stringValue: String(evento?.titolo || "")
        .trim()
        .slice(0, 120)
    },
    categoria: {
      stringValue: categorie[0] || ""
    },
    categorie: {
      arrayValue: {
        values: categorie.map((valore) => ({
          stringValue: valore
        }))
      }
    },
    data: {
      stringValue: String(evento?.data || "")
        .trim()
        .slice(0, 10)
    },
    ora: {
      stringValue: String(evento?.ora || "")
        .trim()
        .slice(0, 5)
    },
    oraFine: {
      stringValue: String(evento?.oraFine || "")
        .trim()
        .slice(0, 5)
    },
    prezzo: {
      stringValue: String(evento?.prezzo || "")
        .trim()
        .slice(0, 60)
    },
    luogo: {
      stringValue: String(evento?.luogo || "")
        .trim()
        .slice(0, 200)
    },
    luogoLat: numeroEventoFirestore(evento?.luogoLat),
    luogoLon: numeroEventoFirestore(evento?.luogoLon),
    descrizione: {
      stringValue: String(evento?.descrizione || "")
        .trim()
        .slice(0, 600)
    },
    ripetizioni: campiRipetizioniFirestore(ripetizioni)
  };
}

/*
 * Correzioni dell'admin sugli eventi: l'IA le rilegge nei controlli
 * successivi, cosi' impara a non ripetere gli stessi errori.
 */
function correzioniDaModificaEvento(esistente, nuovo) {
  const pulito = (valore) =>
    String(valore ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const confronti = [
    ["titolo", pulito(esistente?.titolo), pulito(nuovo?.titolo)],
    ["luogo", pulito(esistente?.luogo), pulito(nuovo?.luogo)],
    [
      "descrizione",
      pulito(esistente?.descrizione),
      pulito(nuovo?.descrizione)
    ],
    ["data", pulito(esistente?.data), pulito(nuovo?.data)],
    ["ora", pulito(esistente?.ora), pulito(nuovo?.ora)],
    [
      "categorie",
      (Array.isArray(esistente?.categorie)
        ? esistente.categorie
        : []
      )
        .map(String)
        .join(", "),
      (Array.isArray(nuovo?.categorie)
        ? nuovo.categorie
        : []
      )
        .map(String)
        .join(", ")
    ]
  ];
  const campi = {};

  confronti.forEach(([campo, prima, dopo]) => {
    if (!prima || !dopo || prima === dopo) return;

    campi[campo] = [
      prima.slice(0, 160),
      dopo.slice(0, 160)
    ];
  });

  return campi;
}

async function imparaDaModificaEvento({
  env,
  accessToken,
  esistente,
  nuovo
}) {
  const campi = correzioniDaModificaEvento(esistente, nuovo);

  if (Object.keys(campi).length === 0) return;

  try {
    const config = await leggiConfigGmailEventi({
      env,
      accessToken
    });
    const correzioni = Array.isArray(config.correzioni)
      ? config.correzioni
      : [];

    correzioni.push({
      campi,
      il: new Date().toISOString()
    });
    config.correzioni = correzioni.slice(-30);

    await salvaConfigGmailEventi({
      env,
      accessToken,
      configurazione: config
    });
  } catch (errore) {
    console.warn(
      "Correzione evento non appresa:",
      errore.message
    );
  }
}

/*
 * Import eventi da un link incollato dall'admin (pagina web o post
 * Instagram pubblico). Scarica il testo, lo passa all'IA e crea gli
 * eventi in "eventi" con stato "inAttesa".
 */
const UA_BROWSER_EVENTI =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const UA_INSTAGRAM_EVENTI =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

function erroreImportBrowser(messaggio, stato) {
  const errore = new Error(messaggio);
  errore.stato = stato;
  return errore;
}

function decodificaEntitaHtml(testo) {
  return String(testo || "")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch (errore) {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, decimale) => {
      try {
        return String.fromCodePoint(Number(decimale));
      } catch (errore) {
        return "";
      }
    });
}

function leggiMetaHtml(html) {
  const testo = String(html || "");
  const meta = {};
  const regexMeta = /<meta\b[^>]*>/gi;
  let trovato;

  while ((trovato = regexMeta.exec(testo))) {
    const tag = trovato[0];
    const chiave = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(
      tag
    );
    const contenuto = /content\s*=\s*["']([^"']*)["']/i.exec(
      tag
    );

    if (chiave && contenuto) {
      const nome = chiave[1].trim().toLowerCase();

      if (!meta[nome]) {
        meta[nome] = decodificaEntitaHtml(contenuto[1]);
      }
    }
  }

  const titolo = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(testo);

  return {
    titolo:
      meta["og:title"] ||
      (titolo
        ? decodificaEntitaHtml(titolo[1])
            .replace(/\s+/g, " ")
            .trim()
        : ""),
    descrizione:
      meta["og:description"] || meta["description"] || ""
  };
}

function estraiEventiJsonLd(html) {
  const eventi = [];
  const regex =
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let trovato;

  while ((trovato = regex.exec(String(html || "")))) {
    const grezzo = trovato[1].trim();

    if (!grezzo) continue;

    try {
      const dati = JSON.parse(grezzo);
      const elenco = Array.isArray(dati) ? dati : [dati];

      elenco.forEach((voce) => {
        if (!voce || typeof voce !== "object") return;

        const tipo = String(voce["@type"] || "").toLowerCase();

        if (
          !tipo.includes("event") &&
          !voce.startDate &&
          !voce.location
        ) {
          return;
        }

        const luogo =
          typeof voce.location === "string"
            ? voce.location
            : voce.location?.name ||
              voce.location?.address ||
              "";

        eventi.push({
          titolo: String(voce.name || ""),
          data: String(voce.startDate || ""),
          luogo:
            typeof luogo === "string"
              ? luogo
              : JSON.stringify(luogo),
          descrizione: String(voce.description || "")
        });
      });
    } catch (errore) {
      /* un blocco JSON-LD non valido si ignora */
    }
  }

  return eventi;
}

function testoVisibileDaHtml(html) {
  let testo = String(html || "");

  testo = testo.replace(/<!--[\s\S]*?-->/g, " ");
  testo = testo.replace(
    /<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
    " "
  );
  testo = testo.replace(
    /<\/(p|div|br|li|h[1-6]|tr|section|article)>/gi,
    "\n"
  );
  testo = testo.replace(/<br\s*\/?>/gi, "\n");
  testo = testo.replace(/<[^>]+>/g, " ");
  testo = decodificaEntitaHtml(testo);

  return testo
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function pulisciUrlEvento(valore) {
  let testo = String(valore || "").trim();

  if (!testo) {
    throw erroreImportBrowser(
      "Incolla il link di una pagina web o di un post Instagram.",
      400
    );
  }

  if (!/^https?:\/\//i.test(testo)) {
    testo = `https://${testo}`;
  }

  let url;

  try {
    url = new URL(testo);
  } catch (errore) {
    throw erroreImportBrowser("Il link non è valido.", 400);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw erroreImportBrowser(
      "Posso leggere solo link http o https.",
      400
    );
  }

  const host = url.hostname.toLowerCase();

  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1$|\[::1\]?$)/.test(
      host
    )
  ) {
    throw erroreImportBrowser(
      "Questo indirizzo non è pubblico e non posso leggerlo.",
      400
    );
  }

  return url;
}

function pulisciLinkCartellaDrive(valore) {
  const testo = String(valore || "").trim();

  if (!testo) {
    throw erroreImportBrowser(
      "Incolla il link della cartella Google Drive.",
      400
    );
  }

  let url;

  try {
    url = pulisciUrlEvento(testo);
  } catch (errore) {
    throw erroreImportBrowser(errore.message, 400);
  }

  const info = analizzaLinkGoogleDrive(url);

  if (!info || info.tipo !== "cartella") {
    throw erroreImportBrowser(
      "Questo link non è una cartella Google Drive. Incolla il link di una cartella.",
      400
    );
  }

  return `https://drive.google.com/drive/folders/${info.id}`;
}

async function improntaTestoEventi(testo) {
  const bytes = new TextEncoder().encode(
    String(testo || "")
  );
  const hash = await crypto.subtle.digest(
    "SHA-256",
    bytes
  );

  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function scaricaHtmlEventi(url, userAgent) {
  let risposta;

  try {
    risposta = await fetch(url, {
      headers: {
        "User-Agent": userAgent,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.7"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20000)
    });
  } catch (errore) {
    throw erroreImportBrowser(
      "Il sito non ha risposto. Controlla il link e riprova.",
      422
    );
  }

  if (!risposta.ok) {
    throw erroreImportBrowser(
      `Il sito ha risposto ${risposta.status}.`,
      422
    );
  }

  return {
    html: await risposta.text(),
    urlFinale: risposta.url || url
  };
}

function analizzaLinkGoogleDrive(url) {
  const host = url.hostname.toLowerCase();

  if (
    host !== "drive.google.com" &&
    host !== "docs.google.com" &&
    host !== "drive.usercontent.google.com"
  ) {
    return null;
  }

  const percorso = url.pathname || "";
  const cartella = /\/folders\/([A-Za-z0-9_-]+)/.exec(percorso);

  if (cartella) {
    return { tipo: "cartella", id: cartella[1] };
  }

  const nelPercorso = /\/d\/([A-Za-z0-9_-]+)/.exec(percorso);

  if (nelPercorso) {
    let tipo = "file";

    if (host === "docs.google.com") {
      if (percorso.startsWith("/document/")) {
        tipo = "documento";
      } else if (percorso.startsWith("/spreadsheets/")) {
        tipo = "foglio";
      } else if (percorso.startsWith("/presentation/")) {
        tipo = "presentazione";
      }
    }

    return { tipo, id: nelPercorso[1] };
  }

  const perId = /[?&]id=([A-Za-z0-9_-]+)/.exec(url.search || "");

  if (perId) {
    return { tipo: "file", id: perId[1] };
  }

  return null;
}

function estraiVociCartellaDrive(html) {
  const pezzi = String(html || "").split(
    /<div class="flip-entry"/
  );
  const voci = [];

  for (let i = 1; i < pezzi.length; i += 1) {
    const blocco = pezzi[i];
    const idTrovato = /id="entry-([^"]+)"/.exec(blocco);
    const linkTrovato = /<a[^>]+href="([^"]+)"/.exec(blocco);
    const titoloTrovato =
      /class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/.exec(
        blocco
      );

    if (!linkTrovato) continue;

    const href = decodificaEntitaHtml(linkTrovato[1]);
    const titolo = titoloTrovato
      ? decodificaEntitaHtml(titoloTrovato[1])
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : "";

    voci.push({
      id: idTrovato ? idTrovato[1] : "",
      href,
      titolo,
      cartella: /\/folders\//.test(href)
    });
  }

  return voci;
}

function bytesInStringaBinaria(bytes) {
  let testo = "";
  const passo = 8192;

  for (let i = 0; i < bytes.length; i += passo) {
    const pezzo = bytes.subarray(i, i + passo);
    let riga = "";

    for (let j = 0; j < pezzo.length; j += 1) {
      riga += String.fromCharCode(pezzo[j]);
    }

    testo += riga;
  }

  return testo;
}

async function decomprimiBytes(bytes, formato) {
  const flusso = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream(formato));

  return new Uint8Array(
    await new Response(flusso).arrayBuffer()
  );
}

function nomeFileDaDisposizione(valore) {
  const intestazione = String(valore || "");
  const esteso = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i.exec(
    intestazione
  );

  if (esteso) {
    try {
      return decodeURIComponent(esteso[1].trim().replace(/^"|"$/g, ""));
    } catch (errore) {
      return esteso[1].trim().replace(/^"|"$/g, "");
    }
  }

  const semplice = /filename\s*=\s*("([^"]+)"|[^;]+)/i.exec(
    intestazione
  );

  return semplice
    ? String(semplice[2] || semplice[1] || "")
        .trim()
        .replace(/^"|"$/g, "")
    : "";
}

function testoDaBytesText(bytes) {
  if (!bytes || bytes.length === 0) return "";

  const campione = Math.min(bytes.length, 4096);
  let nulli = 0;
  let controllo = 0;

  for (let i = 0; i < campione; i += 1) {
    const b = bytes[i];

    if (b === 0) {
      nulli += 1;
    } else if (b < 9 || (b > 13 && b < 32) || b === 127) {
      controllo += 1;
    }
  }

  if (nulli > 0 || controllo / campione > 0.05) {
    return null;
  }

  let testo;

  try {
    testo = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (errore) {
    testo = new TextDecoder("windows-1252").decode(bytes);
  }

  return testo
    .replace(/^\uFEFF/, "")
    .replace(/\u0000/g, "")
    .trim();
}

function testoDaRtf(testo) {
  const decodificatore = new TextDecoder("windows-1252");

  return String(testo || "")
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, esadecimale) =>
      decodificatore.decode(
        new Uint8Array([parseInt(esadecimale, 16)])
      )
    )
    .replace(/\\u(-?\d+)\??/g, (_, numero) => {
      const codice = Number(numero);
      return String.fromCharCode(codice < 0 ? codice + 65536 : codice);
    })
    .replace(/\\par[d]?/gi, "\n")
    .replace(/\\line/gi, "\n")
    .replace(/\\tab/gi, "\t")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodificaStringaPdf(grezzo) {
  const bytes = [];

  for (let i = 0; i < grezzo.length; i += 1) {
    const carattere = grezzo[i];

    if (carattere !== "\\") {
      bytes.push(carattere.charCodeAt(0) & 255);
      continue;
    }

    i += 1;

    if (i >= grezzo.length) break;

    const codice = grezzo[i];

    if (codice === "n") bytes.push(10);
    else if (codice === "r") bytes.push(13);
    else if (codice === "t") bytes.push(9);
    else if (codice === "b") bytes.push(8);
    else if (codice === "f") bytes.push(12);
    else if (
      codice === "(" ||
      codice === ")" ||
      codice === "\\"
    ) {
      bytes.push(codice.charCodeAt(0));
    } else if (codice === "\r") {
      if (grezzo[i + 1] === "\n") i += 1;
    } else if (codice === "\n") {
      // Continuazione di riga: non aggiunge nulla.
    } else if (codice >= "0" && codice <= "7") {
      let ottale = codice;

      while (
        ottale.length < 3 &&
        i + 1 < grezzo.length &&
        grezzo[i + 1] >= "0" &&
        grezzo[i + 1] <= "7"
      ) {
        i += 1;
        ottale += grezzo[i];
      }

      bytes.push(parseInt(ottale, 8) & 255);
    } else {
      bytes.push(codice.charCodeAt(0) & 255);
    }
  }

  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    try {
      return new TextDecoder("utf-16be").decode(
        new Uint8Array(bytes.slice(2))
      );
    } catch (errore) {
      return "";
    }
  }

  return new TextDecoder("windows-1252").decode(
    new Uint8Array(bytes)
  );
}

function decodificaHexPdf(hex) {
  const pulito = hex.replace(/[^0-9A-Fa-f]/g, "");
  const pieno =
    pulito.length % 2 === 1 ? `${pulito}0` : pulito;

  if (!pieno) return "";

  const bytes = new Uint8Array(pieno.length / 2);

  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(pieno.slice(i * 2, i * 2 + 2), 16);
  }

  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    try {
      return new TextDecoder("utf-16be").decode(
        bytes.subarray(2)
      );
    } catch (errore) {
      return "";
    }
  }

  return new TextDecoder("windows-1252").decode(bytes);
}

function estraiTestoDaContenutoPdf(contenuto) {
  let risultato = "";
  let ultimaStringa = "";
  let inArray = false;
  let arrayStringhe = [];
  let i = 0;

  while (i < contenuto.length) {
    const carattere = contenuto[i];

    if (carattere === "(") {
      let livello = 1;
      let j = i + 1;
      let grezzo = "";

      while (j < contenuto.length && livello > 0) {
        const c = contenuto[j];

        if (c === "\\") {
          grezzo += c + (contenuto[j + 1] || "");
          j += 2;
          continue;
        }

        if (c === "(") {
          livello += 1;
          grezzo += c;
          j += 1;
          continue;
        }

        if (c === ")") {
          livello -= 1;

          if (livello === 0) {
            j += 1;
            break;
          }

          grezzo += c;
          j += 1;
          continue;
        }

        grezzo += c;
        j += 1;
      }

      ultimaStringa = decodificaStringaPdf(grezzo);

      if (inArray) arrayStringhe.push(ultimaStringa);

      i = j;
      continue;
    }

    if (carattere === "<" && contenuto[i + 1] !== "<") {
      const fine = contenuto.indexOf(">", i + 1);

      if (fine > 0) {
        ultimaStringa = decodificaHexPdf(
          contenuto.slice(i + 1, fine)
        );

        if (inArray) arrayStringhe.push(ultimaStringa);

        i = fine + 1;
        continue;
      }
    }

    if (carattere === "[") {
      inArray = true;
      arrayStringhe = [];
      i += 1;
      continue;
    }

    if (carattere === "]") {
      inArray = false;
      i += 1;
      continue;
    }

    if (carattere === "T" || carattere === "'" || carattere === '"') {
      const operatore = contenuto.slice(i, i + 2);

      if (operatore === "Tj") {
        risultato += ultimaStringa;
        ultimaStringa = "";
        i += 2;
        continue;
      }

      if (operatore === "TJ") {
        risultato += arrayStringhe.join("");
        arrayStringhe = [];
        i += 2;
        continue;
      }

      if (
        operatore === "Td" ||
        operatore === "TD" ||
        operatore === "T*" ||
        operatore === "Tm" ||
        operatore === "BT" ||
        operatore === "ET"
      ) {
        risultato += "\n";
        i += 2;
        continue;
      }

      if (carattere === "'" || carattere === '"') {
        risultato += `${ultimaStringa}\n`;
        ultimaStringa = "";
        i += 1;
        continue;
      }
    }

    i += 1;
  }

  return risultato
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function estraiTestoPdf(bytes) {
  const binario = bytesInStringaBinaria(bytes);
  const parti = [];
  let posizione = 0;

  while (posizione < binario.length) {
    const inizio = binario.indexOf("stream", posizione);

    if (inizio < 0) break;

    if (binario.slice(inizio - 3, inizio) === "end") {
      posizione = inizio + 6;
      continue;
    }

    let datiInizio = inizio + 6;

    if (binario[datiInizio] === "\r") datiInizio += 1;
    if (binario[datiInizio] === "\n") datiInizio += 1;

    const fine = binario.indexOf("endstream", datiInizio);

    if (fine < 0) break;

    posizione = fine + 9;

    const dizionario = binario.slice(
      Math.max(0, inizio - 800),
      inizio
    );

    if (
      /\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/JBIG2Decode|\/CCITTFaxDecode/.test(
        dizionario
      )
    ) {
      continue;
    }

    let dati = bytes.subarray(datiInizio, fine);

    while (
      dati.length > 0 &&
      (dati[dati.length - 1] === 10 ||
        dati[dati.length - 1] === 13)
    ) {
      dati = dati.subarray(0, dati.length - 1);
    }

    if (/\/FlateDecode/.test(dizionario)) {
      try {
        dati = await decomprimiBytes(dati, "deflate");
      } catch (errore) {
        try {
          dati = await decomprimiBytes(dati, "deflate-raw");
        } catch (errore2) {
          continue;
        }
      }
    } else if (/\/Filter/.test(dizionario)) {
      continue;
    }

    const contenuto = bytesInStringaBinaria(dati);

    if (!/\bBT\b/.test(contenuto)) continue;

    const testo = estraiTestoDaContenutoPdf(contenuto);

    if (testo) parti.push(testo);
  }

  const risultato = parti
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (
    !risultato ||
    risultato.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 30
  ) {
    return "";
  }

  return risultato;
}

/*
 * Legge le voci di un file ZIP (Word, Excel): restituisce una mappa
 * nome -> byte decompressi, solo per le voci che passano il filtro.
 */
async function leggiVociZip(bytes, filtro) {
  const vista = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength
  );
  let fineDirectory = -1;

  for (
    let i = bytes.length - 22;
    i >= Math.max(0, bytes.length - 65557);
    i -= 1
  ) {
    if (vista.getUint32(i, true) === 0x06054b50) {
      fineDirectory = i;
      break;
    }
  }

  if (fineDirectory < 0) return {};

  const numeroVoci = vista.getUint16(
    fineDirectory + 10,
    true
  );
  const inizioDirectory = vista.getUint32(
    fineDirectory + 16,
    true
  );
  let posizione = inizioDirectory;
  const voci = {};

  for (let k = 0; k < numeroVoci; k += 1) {
    if (
      posizione + 46 > bytes.length ||
      vista.getUint32(posizione, true) !== 0x02014b50
    ) {
      break;
    }

    const metodo = vista.getUint16(posizione + 10, true);
    const dimensioneCompressa = vista.getUint32(
      posizione + 20,
      true
    );
    const lunghezzaNome = vista.getUint16(posizione + 28, true);
    const lunghezzaExtra = vista.getUint16(posizione + 30, true);
    const lunghezzaCommento = vista.getUint16(
      posizione + 32,
      true
    );
    const offsetLocale = vista.getUint32(posizione + 42, true);
    const nome = new TextDecoder().decode(
      bytes.subarray(
        posizione + 46,
        posizione + 46 + lunghezzaNome
      )
    );

    posizione +=
      46 + lunghezzaNome + lunghezzaExtra + lunghezzaCommento;

    if (filtro && !filtro(nome)) continue;
    if (voci[nome]) continue;

    if (
      offsetLocale + 30 > bytes.length ||
      vista.getUint32(offsetLocale, true) !== 0x04034b50
    ) {
      continue;
    }

    const lunghezzaNomeLocale = vista.getUint16(
      offsetLocale + 26,
      true
    );
    const lunghezzaExtraLocale = vista.getUint16(
      offsetLocale + 28,
      true
    );
    const inizioDati =
      offsetLocale +
      30 +
      lunghezzaNomeLocale +
      lunghezzaExtraLocale;
    let dati = bytes.subarray(
      inizioDati,
      inizioDati + dimensioneCompressa
    );

    try {
      if (metodo === 8) {
        dati = await decomprimiBytes(dati, "deflate-raw");
      } else if (metodo !== 0) {
        continue;
      }
    } catch (errore) {
      continue;
    }

    voci[nome] = dati;
  }

  return voci;
}

async function estraiTestoDocx(bytes) {
  const voci = await leggiVociZip(
    bytes,
    (nome) => nome === "word/document.xml"
  );
  const dati = voci["word/document.xml"];

  if (!dati) return "";

  let xml = new TextDecoder("utf-8").decode(dati);

  xml = xml
    .replace(/<w:instrText[\s\S]*?<\/w:instrText>/gi, "")
    .replace(/<w:delText[\s\S]*?<\/w:delText>/gi, "")
    .replace(/<w:tab[^>]*\/>/gi, "\t")
    .replace(/<w:br[^>]*\/>/gi, "\n")
    .replace(/<\/w:p>/gi, "\n")
    .replace(/<\/w:tr>/gi, "\n")
    .replace(/<\/w:tc>/gi, "\t")
    .replace(/<[^>]+>/g, "");

  return decodificaEntitaHtml(xml)
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const FORMATI_DATA_EXCEL = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32,
  33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58
]);

function formatoExcelInData(codice, formati) {
  if (FORMATI_DATA_EXCEL.has(codice)) return true;

  const formato = formati[codice] || "";

  if (!formato) return false;

  const senzaTesto = formato
    .replace(/"[^"]*"/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\\./g, "");

  return /[dmy]/i.test(senzaTesto);
}

function leggiStiliDataXlsx(xml) {
  const testo = String(xml || "");
  const formati = {};
  const numFmt =
    testo.match(/<numFmt\b[^>]*\/?>/gi) || [];

  numFmt.forEach((tag) => {
    const id = /\bnumFmtId="(\d+)"/i.exec(tag);
    const codice = /\bformatCode="([^"]*)"/i.exec(tag);

    if (id && codice) {
      formati[Number(id[1])] = decodificaEntitaHtml(
        codice[1]
      );
    }
  });

  const sezione = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/i.exec(
    testo
  );
  const xfs = sezione
    ? sezione[1].match(/<xf\b[^>]*\/?>/gi) || []
    : [];

  return xfs.map((tag) => {
    const trovato = /\bnumFmtId="(\d+)"/i.exec(tag);
    const id = trovato ? Number(trovato[1]) : 0;
    return formatoExcelInData(id, formati);
  });
}

function formattaDataExcel(seriale) {
  const numero = Number(seriale);

  if (!Number.isFinite(numero) || numero <= 0) {
    return String(seriale);
  }

  const giorni = Math.floor(numero);
  const frazione = numero - giorni;
  const data = new Date(
    Date.UTC(1899, 11, 30) + giorni * 86400000
  );
  const dueCifre = (valore) =>
    String(valore).padStart(2, "0");
  const minutiTotali = Math.round(frazione * 24 * 60);

  if (minutiTotali >= 24 * 60) {
    data.setUTCDate(data.getUTCDate() + 1);
  }

  const ora = Math.floor(
    (minutiTotali % (24 * 60)) / 60
  );
  const minuti = minutiTotali % 60;

  if (giorni < 1) {
    return `${dueCifre(ora)}:${dueCifre(minuti)}`;
  }

  const giorno =
    `${dueCifre(data.getUTCDate())}/` +
    `${dueCifre(data.getUTCMonth() + 1)}/` +
    `${data.getUTCFullYear()}`;

  return minutiTotali > 0
    ? `${giorno} ${dueCifre(ora)}:${dueCifre(minuti)}`
    : giorno;
}

function leggiStringheCondiviseXlsx(xml) {
  const blocchi =
    String(xml || "").match(
      /<si\b[^>]*>[\s\S]*?<\/si>/gi
    ) || [];

  return blocchi.map((blocco) => {
    const pulito = blocco.replace(
      /<rPh\b[\s\S]*?<\/rPh>/gi,
      ""
    );
    const parti =
      pulito.match(/<t\b[^>]*>[\s\S]*?<\/t>/gi) || [];

    return parti
      .map((parte) =>
        decodificaEntitaHtml(
          parte
            .replace(/^<t\b[^>]*>/i, "")
            .replace(/<\/t>$/i, "")
        )
      )
      .join("");
  });
}

function colonnaExcelIndice(riferimento) {
  const lettere = /^([A-Z]+)/i.exec(
    String(riferimento || "")
  );

  if (!lettere) return -1;

  let indice = 0;

  for (const carattere of lettere[1].toUpperCase()) {
    indice =
      indice * 26 + (carattere.charCodeAt(0) - 64);
  }

  return indice - 1;
}

function estraiRigheFoglioXlsx(xml, stringhe, stiliData) {
  const righe = [];
  const blocchiRiga =
    String(xml || "").match(
      /<row\b[^>]*>[\s\S]*?<\/row>/gi
    ) || [];

  for (const blocco of blocchiRiga) {
    const celle =
      blocco.match(
        /<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/gi
      ) || [];
    const valori = [];
    let ultimaColonna = -1;
    let prossimaColonna = 0;

    for (const cella of celle) {
      const apertura = /^<c\b([^>]*)>/i.exec(cella);
      const attributi = apertura ? apertura[1] : "";
      const rifTrovato = /\br="([A-Z]+\d+)"/i.exec(
        attributi
      );
      const tipoTrovato = /\bt="([^"]*)"/i.exec(
        attributi
      );
      const stileTrovato = /\bs="(\d+)"/i.exec(
        attributi
      );
      const tipo = tipoTrovato ? tipoTrovato[1] : "";
      const stile = stileTrovato
        ? Number(stileTrovato[1])
        : 0;
      const valoreTrovato = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(
        cella
      );
      const valore = valoreTrovato
        ? decodificaEntitaHtml(valoreTrovato[1])
        : "";
      let testo = "";

      if (tipo === "s") {
        const indice = Number(valore);
        testo =
          Number.isInteger(indice) &&
          stringhe[indice] !== undefined
            ? stringhe[indice]
            : "";
      } else if (tipo === "inlineStr") {
        const inline =
          /<is\b[^>]*>([\s\S]*?)<\/is>/i.exec(cella);
        const parti = inline
          ? inline[1].match(
              /<t\b[^>]*>[\s\S]*?<\/t>/gi
            ) || []
          : [];

        testo = parti
          .map((parte) =>
            decodificaEntitaHtml(
              parte
                .replace(/^<t\b[^>]*>/i, "")
                .replace(/<\/t>$/i, "")
            )
          )
          .join("");
      } else if (tipo === "b") {
        testo =
          valore === "1"
            ? "Sì"
            : valore === "0"
            ? "No"
            : valore;
      } else if (tipo === "str" || tipo === "e") {
        testo = valore;
      } else if (valore !== "") {
        const numero = Number(valore);

        if (
          Number.isFinite(numero) &&
          stiliData[stile]
        ) {
          testo = formattaDataExcel(numero);
        } else {
          testo = valore;
        }
      }

      testo = testo
        .replace(/\r/g, "")
        .replace(/\n+/g, " ")
        .trim();

      const colonna =
        rifTrovato && colonnaExcelIndice(rifTrovato[1]) >= 0
          ? colonnaExcelIndice(rifTrovato[1])
          : prossimaColonna;

      prossimaColonna = colonna + 1;
      valori[colonna] = testo;

      if (colonna > ultimaColonna) {
        ultimaColonna = colonna;
      }
    }

    if (ultimaColonna < 0) continue;

    const riga = [];

    for (let i = 0; i <= ultimaColonna; i += 1) {
      riga.push(valori[i] || "");
    }

    if (riga.some((valore) => valore !== "")) {
      righe.push(riga.join("\t").replace(/\t+$/g, ""));
    }
  }

  return righe;
}

function normalizzaPercorsoVoceXlsx(valore) {
  let percorso = String(valore || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");

  if (!percorso.toLowerCase().startsWith("xl/")) {
    percorso = `xl/${percorso}`;
  }

  return percorso;
}

/*
 * Legge un file Excel (.xlsx): ogni foglio diventa testo, con le
 * righe separate da a capo e le celle da tabulazione. Le date sono
 * convertite da numero seriale a GG/MM/AAAA.
 */
async function estraiTestoXlsx(bytes) {
  const voci = await leggiVociZip(bytes, (nome) =>
    /^xl\/(workbook\.xml|_(?:rels\/workbook\.xml\.rels)|sharedStrings\.xml|styles\.xml|worksheets\/sheet\d+\.xml)$/i.test(
      nome
    )
  );
  const chiavi = Object.keys(voci);

  if (chiavi.length === 0) return "";

  const trovaVoce = (nome) =>
    chiavi.find(
      (chiave) => chiave.toLowerCase() === nome.toLowerCase()
    );
  const leggiXml = (nome) => {
    const chiave = trovaVoce(nome);

    return chiave
      ? new TextDecoder("utf-8").decode(voci[chiave])
      : "";
  };
  const stringhe = leggiStringheCondiviseXlsx(
    leggiXml("xl/sharedStrings.xml")
  );
  const stiliData = leggiStiliDataXlsx(
    leggiXml("xl/styles.xml")
  );
  const relazioni = {};

  for (const tag of leggiXml(
    "xl/_rels/workbook.xml.rels"
  ).match(/<Relationship\b[^>]*\/?>/gi) || []) {
    const id = /\bId="([^"]+)"/i.exec(tag);
    const target = /\bTarget="([^"]+)"/i.exec(tag);

    if (id && target) {
      relazioni[id[1]] = decodificaEntitaHtml(target[1]);
    }
  }

  const fogli = [];

  for (const tag of leggiXml("xl/workbook.xml").match(
    /<sheet\b[^>]*\/?>/gi
  ) || []) {
    const nome = /\bname="([^"]*)"/i.exec(tag);
    const id = /\br:id="([^"]+)"/i.exec(tag);
    const target = id ? relazioni[id[1]] : "";

    if (!target) continue;

    fogli.push({
      nome: nome ? decodificaEntitaHtml(nome[1]) : "",
      percorso: normalizzaPercorsoVoceXlsx(target)
    });
  }

  if (fogli.length === 0) {
    chiavi
      .filter((chiave) =>
        /^xl\/worksheets\/sheet\d+\.xml$/i.test(chiave)
      )
      .sort((a, b) =>
        a.localeCompare(b, "en", { numeric: true })
      )
      .forEach((chiave, indice) =>
        fogli.push({
          nome: `Foglio ${indice + 1}`,
          percorso: chiave
        })
      );
  }

  const parti = [];

  fogli.forEach((foglio, indice) => {
    const xml = leggiXml(foglio.percorso);

    if (!xml) return;

    const righe = estraiRigheFoglioXlsx(
      xml,
      stringhe,
      stiliData
    );

    if (righe.length === 0) return;

    /*
     * Le righe con una data gia' passata non servono all'IA e
     * riempirebbero il testo fino a nascondere gli eventi futuri.
     */
    const oggi = dataChiaveItalia(new Date());
    const righeUtili = righe.filter((riga) => {
      const trovata = /^(\d{4}-\d{2}-\d{2})\b/.exec(
        String(riga).trim()
      );

      return !trovata || trovata[1] >= oggi;
    });

    if (righeUtili.length === 0) return;

    parti.push(
      `Foglio: ${
        foglio.nome || `Foglio ${indice + 1}`
      }\n${righeUtili.join("\n")}`
    );
  });

  return parti.join("\n\n").trim();
}

async function scaricaTestoGoogleDrive(url, info, nomeFile) {
  const candidati = [];

  if (info.tipo === "documento") {
    candidati.push(
      `https://docs.google.com/document/d/${info.id}/export?format=txt`
    );
  } else if (info.tipo === "foglio") {
    /*
     * Il file Excel esportato contiene tutti i fogli del documento;
     * il CSV contiene solo il primo foglio. Si prova prima l'Excel.
     */
    candidati.push(
      `https://docs.google.com/spreadsheets/d/${info.id}/export?format=xlsx`
    );
    candidati.push(
      `https://docs.google.com/spreadsheets/d/${info.id}/export?format=csv`
    );
  } else if (info.tipo === "presentazione") {
    candidati.push(
      `https://docs.google.com/presentation/d/${info.id}/export?format=txt`
    );
  } else {
    candidati.push(
      `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        info.id
      )}&export=download`
    );
    candidati.push(
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
        info.id
      )}`
    );
    candidati.push(
      `https://drive.google.com/uc?id=${encodeURIComponent(
        info.id
      )}&export=download`
    );
  }

  let ultimoErrore = "";
  let nonPubblico = false;
  let formatoNonSupportato = false;

  for (const candidato of candidati) {
    let risposta;

    try {
      risposta = await fetch(candidato, {
        headers: {
          "User-Agent": UA_BROWSER_EVENTI,
          "Accept-Language": "it-IT,it;q=0.9"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(20000)
      });
    } catch (errore) {
      ultimoErrore = "Google Drive non ha risposto.";
      continue;
    }

    const urlFinale = risposta.url || candidato;
    const tipoContenuto = String(
      risposta.headers.get("content-type") || ""
    ).toLowerCase();

    if (!risposta.ok) {
      if (
        risposta.status === 401 ||
        risposta.status === 403 ||
        risposta.status === 404
      ) {
        nonPubblico = true;
      }
      ultimoErrore = `Google Drive ha risposto ${risposta.status}.`;
      continue;
    }

    if (
      /accounts\.google\.com/i.test(urlFinale) ||
      tipoContenuto.includes("text/html")
    ) {
      const html = await risposta.text();

      if (
        /accounts\.google\.com\/ServiceLogin|Richiedi accesso|Request access|You need access|Accedi per continuare/i.test(
          html
        )
      ) {
        nonPubblico = true;
      }

      ultimoErrore =
        "Google Drive non mostra il contenuto del file: forse è privato o è in un formato non supportato.";
      continue;
    }

    const dimensione = Number(
      risposta.headers.get("content-length") || 0
    );

    if (dimensione > 12 * 1024 * 1024) {
      ultimoErrore =
        "Il file Google Drive è troppo grande: il limite è 12 MB.";
      formatoNonSupportato = true;
      continue;
    }

    const bytes = new Uint8Array(await risposta.arrayBuffer());

    if (bytes.length === 0) {
      ultimoErrore = "Il file Google Drive è vuoto.";
      continue;
    }

    const nome =
      nomeFile ||
      nomeFileDaDisposizione(risposta.headers.get("content-disposition"));
    const estensione = /\.([A-Za-z0-9]{1,6})$/.exec(
      String(nome || "").trim()
    );
    const est = estensione ? estensione[1].toLowerCase() : "";
    const inizioPdf =
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d;
    let inizioZip = false;

    if (
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    ) {
      inizioZip = true;
    }

    if (inizioPdf || est === "pdf" || tipoContenuto.includes("pdf")) {
      const testo = await estraiTestoPdf(bytes);

      if (testo) return { testo, tipoContenuto };

      ultimoErrore =
        "Non riesco a leggere il testo di questo PDF: forse è una scansione o un'immagine. Prova a caricarlo come Documento Google o a incollare il testo.";
      formatoNonSupportato = true;
      continue;
    }

    if (
      inizioZip &&
      (est === "docx" ||
        tipoContenuto.includes("wordprocessingml"))
    ) {
      const testo = await estraiTestoDocx(bytes);

      if (testo) return { testo, tipoContenuto };

      ultimoErrore =
        "Non riesco a leggere questo file Word. Prova a caricarlo come Documento Google.";
      formatoNonSupportato = true;
      continue;
    }

    if (
      inizioZip &&
      (est === "xlsx" ||
        tipoContenuto.includes("spreadsheetml") ||
        String(candidato).includes("format=xlsx"))
    ) {
      const testo = await estraiTestoXlsx(bytes);

      if (testo) return { testo, tipoContenuto };

      ultimoErrore =
        "Non riesco a leggere questo file Excel. Prova a caricarlo come Foglio Google.";
      formatoNonSupportato = true;
      continue;
    }

    let testo = testoDaBytesText(bytes);

    if (
      testo &&
      /^\{\\rtf/i.test(testo)
    ) {
      testo = testoDaRtf(testo);
    }

    if (testo && testo.length > 0) {
      return { testo, tipoContenuto };
    }

    if (
      est &&
      ["txt", "md", "markdown", "csv", "tsv", "json", "xml", "ics", "rtf", "text"].includes(
        est
      ) &&
      bytes.length > 0
    ) {
      const testoForzato = new TextDecoder("windows-1252")
        .decode(bytes)
        .replace(/\u0000/g, "")
        .trim();

      if (testoForzato) {
        return { testo: testoForzato, tipoContenuto };
      }
    }

    formatoNonSupportato = true;
    ultimoErrore =
      "Questo tipo di file non è supportato: usa Documenti Google, Fogli Google, Presentazioni, file di testo (.txt, .md, .csv), Word (.docx), Excel (.xlsx) o PDF.";
  }

  if (nonPubblico) {
    throw erroreImportBrowser(
      "Il file Google Drive non è pubblico. Aprilo e tocca Condividi, imposta «Chiunque abbia il link» come lettore, poi riprova.",
      422
    );
  }

  if (formatoNonSupportato && !ultimoErrore) {
    ultimoErrore =
      "Questo tipo di file non è supportato: usa Documenti Google, Fogli Google, Presentazioni, file di testo (.txt, .md, .csv), Word (.docx), Excel (.xlsx) o PDF.";
  }

  throw erroreImportBrowser(
    ultimoErrore || "Non riesco a leggere questo file Google Drive.",
    422
  );
}

async function contenutoDaLinkGoogleDrive(url, info) {
  if (info.tipo === "cartella") {
    let htmlCartella = "";

    try {
      const risposta = await scaricaHtmlEventi(
        `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
          info.id
        )}#list`,
        UA_BROWSER_EVENTI
      );
      htmlCartella = risposta.html || "";
    } catch (errore) {
      throw erroreImportBrowser(
        "La cartella Google Drive non è pubblica o non è raggiungibile. Condividila con «Chiunque abbia il link» come lettore, poi riprova.",
        422
      );
    }

    const voci = estraiVociCartellaDrive(htmlCartella);
    const file = voci.filter(
      (voce) => !voce.cartella && voce.href
    );

    if (file.length === 0) {
      throw erroreImportBrowser(
        "La cartella Google Drive è vuota oppure non è pubblica. Condividila con «Chiunque abbia il link» come lettore e riprova.",
        422
      );
    }

    const parti = [`Cartella Google Drive: ${url.href}`];
    const errori = [];

    for (const voce of file.slice(0, 20)) {
      let infoFile = null;

      try {
        infoFile = analizzaLinkGoogleDrive(
          new URL(voce.href)
        );
      } catch (errore) {
        infoFile = null;
      }

      if (!infoFile) continue;

      try {
        const contenuto = await scaricaTestoGoogleDrive(
          voce.href,
          infoFile,
          voce.titolo
        );

        /* Tutto il file, senza tagliare righe o eventi. */
        parti.push(
          `\n--- File: ${
            voce.titolo || infoFile.id
          } ---\n${contenuto.testo.slice(
            0,
            EVENTI_CARATTERI_MASSIMI_FILE
          )}`
        );
      } catch (errore) {
        errori.push(
          `${voce.titolo || infoFile.id}: ${errore.message}`
        );
      }
    }

    if (parti.length === 1) {
      throw erroreImportBrowser(
        errori.length > 0
          ? `Nessun file leggibile nella cartella. ${errori[0]}`
          : "Nella cartella non ho trovato documenti o file di testo leggibili.",
        422
      );
    }

    const testo = parti
      .join("\n")
      .slice(0, EVENTI_CARATTERI_MASSIMI_FILE);

    return {
      tipo: "google-drive",
      testo,
      impronta: await improntaTestoEventi(testo)
    };
  }

  const contenuto = await scaricaTestoGoogleDrive(
    url.href,
    info
  );
  const testo = `Google Drive (${info.tipo})\n\n${contenuto.testo}`.slice(
    0,
    EVENTI_CARATTERI_MASSIMI_FILE
  );

  return {
    tipo: "google-drive",
    testo,
    impronta: await improntaTestoEventi(testo)
  };
}

async function contenutoDaLinkEventi(url) {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const isInstagram =
    host === "instagram.com" ||
    host === "instagr.am" ||
    host.endsWith(".instagram.com") ||
    host.endsWith(".instagr.am");

  if (isInstagram) {
    if (!/^\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(url.pathname)) {
      throw erroreImportBrowser(
        "I profili Instagram non si possono leggere senza login. Incolla il link di un post o reel pubblico.",
        422
      );
    }

    const dati = await scaricaHtmlEventi(
      url.href,
      UA_INSTAGRAM_EVENTI
    );

    if (/\/accounts\/login/i.test(dati.urlFinale || "")) {
      throw erroreImportBrowser(
        "Instagram chiede il login per questo link: usa il link di un post o reel pubblico.",
        422
      );
    }

    const meta = leggiMetaHtml(dati.html);
    const descrizione = String(
      meta.descrizione || ""
    ).trim();

    if (
      !descrizione ||
      /accedi per|log in to|login to/i.test(descrizione)
    ) {
      throw erroreImportBrowser(
        "Non riesco a leggere questo post Instagram: forse è privato o non è pubblico. Incolla il testo del post in un altro modo oppure usa un link di una pagina web.",
        422
      );
    }

    return {
      tipo: "instagram",
      testo: `Post Instagram\n\n${descrizione}`.slice(0, 12000)
    };
  }

  const drive = analizzaLinkGoogleDrive(url);

  if (drive) {
    return contenutoDaLinkGoogleDrive(url, drive);
  }

  const hostGoogle = url.hostname.toLowerCase();

  if (
    hostGoogle === "drive.google.com" ||
    hostGoogle === "docs.google.com" ||
    hostGoogle === "drive.usercontent.google.com"
  ) {
    throw erroreImportBrowser(
      "Il link Google non contiene un file o una cartella. Copia il link di un documento, foglio, presentazione o cartella.",
      400
    );
  }

  let html = "";
  let erroreDiretto = "";

  try {
    const diretto = await scaricaHtmlEventi(
      url.href,
      UA_BROWSER_EVENTI
    );
    html = diretto.html || "";
  } catch (errore) {
    erroreDiretto = errore.message;
  }

  let contenuto = "";

  if (html && html.length > 200) {
    const meta = leggiMetaHtml(html);
    const eventiJsonLd = estraiEventiJsonLd(html);
    const corpo = testoVisibileDaHtml(html);
    const parti = [`Pagina: ${url.href}`];

    if (meta.titolo) {
      parti.push(`Titolo: ${meta.titolo.slice(0, 200)}`);
    }

    if (meta.descrizione && meta.descrizione !== meta.titolo) {
      parti.push(`Descrizione: ${meta.descrizione.slice(0, 800)}`);
    }

    if (eventiJsonLd.length > 0) {
      parti.push("Dati evento della pagina:");

      eventiJsonLd.slice(0, 10).forEach((evento) => {
        const riga = [
          evento.titolo,
          evento.data,
          evento.luogo,
          evento.descrizione.slice(0, 300)
        ]
          .filter(Boolean)
          .join(" | ");

        if (riga) parti.push(`- ${riga}`);
      });
    }

    if (corpo) {
      parti.push(`Testo:\n${corpo}`);
    }

    contenuto = parti.join("\n");
  }

  const soloTesto = contenuto
    .replace(/^Pagina:[^\n]*\n?/i, "")
    .trim();

  if (soloTesto.length < 80) {
    try {
      const risposta = await fetch(
        `https://r.jina.ai/${url.href}`,
        {
          headers: {
            "User-Agent": UA_BROWSER_EVENTI,
            "Accept-Language": "it-IT,it;q=0.9"
          },
          signal: AbortSignal.timeout(25000)
        }
      );
      const testo = await risposta.text();

      if (risposta.ok && testo && testo.trim().length >= 80) {
        contenuto = `Pagina: ${url.href}\n\n${testo}`;
      }
    } catch (errore) {
      console.warn(
        "Lettura pagina evento non riuscita:",
        errore.message
      );
    }
  }

  if (!contenuto || contenuto.trim().length < 80) {
    throw erroreImportBrowser(
      erroreDiretto
        ? `Non riesco a leggere questa pagina (${erroreDiretto}).`
        : "Non ho trovato testo in questa pagina: forse serve il login o il sito blocca la lettura.",
      422
    );
  }

  return { tipo: "pagina", testo: contenuto.slice(0, 14000) };
}

const PAROLE_EVENTO_GENERICHE = new Set([
  "dalle",
  "alle",
  "one",
  "all",
  "the",
  "and",
  "for",
  "per",
  "con",
  "del",
  "dal",
  "nel",
  "sul",
  "tra",
  "fra",
  "gli",
  "dei",
  "che",
  "non",
  "una",
  "uno",
  "della",
  "dello",
  "degli",
  "delle",
  "nella",
  "nelle",
  "presso",
  "circa",
  "gratis",
  "gratuito",
  "gratuita",
  "evento",
  "eventi",
  "capodanno",
  "natale",
  "bologna",
  "bolognese",
  "provincia",
  "comune",
  "club",
  "live",
  "djset",
  "serata",
  "serate",
  "festa",
  "feste",
  "party",
  "night",
  "new",
  "year",
  "eve",
  "2025",
  "2026",
  "2027",
  "2028",
  "ingresso",
  "libero",
  "libera",
  "prevendita",
  "tessera",
  "posto",
  "concerto",
  "concerti",
  "spettacolo",
  "rassegna",
  "set",
  "dj",
  "live",
  "club",
  "hall",
  "music",
  "night",
  "xmas",
  "christmas",
  "party",
  "prom",
  "tour",
  "show",
  "opening",
  "release",
  "special",
  "edition",
  "winter",
  "summer",
  "cena",
  "cenone",
  "brunch",
  "serata",
  "via",
  "viale",
  "piazza",
  "piazzale",
  "strada",
  "vicolo",
  "largo",
  "corso",
  "teatro",
  "arena",
  "cinema",
  "circolo",
  "casa",
  "sala",
  "salone",
  "parco",
  "villa",
  "palazzo",
  "museo",
  "ostello",
  "spazio",
  "centro",
  "storico",
  "quartiere",
  "zona",
  "locale",
  "locali",
  "bar",
  "pub",
  "bistrot",
  "cafe",
  "caffe",
  "ristorante",
  "osteria",
  "musica",
  "music",
  "san",
  "sant",
  "santa",
  "santo",
  "borgo",
  "social",
  "hub"
]);

function normalizzaTestoConfronto(valore) {
  return String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function paroleEventoDistintive(valore) {
  const parole = normalizzaTestoConfronto(valore)
    .split(" ")
    .filter(
      (parola) =>
        parola.length >= 3 &&
        !PAROLE_EVENTO_GENERICHE.has(parola)
    );

  return new Set(parole);
}

/*
 * Parole del locale: usa solo il nome del locale (prima della
 * virgola), non la via o il comune, cosi' due eventi in locali
 * diversi non risultano nello stesso posto. Se il luogo e' solo un
 * indirizzo, confronta l'indirizzo intero.
 */
function paroleLuogoEvento(luogo) {
  const parti = String(luogo || "")
    .split(",")
    .map((parte) => parte.trim())
    .filter(Boolean);
  const primo = parti[0] || "";

  if (
    /^(via|viale|piazza|piazzale|strada|vicolo|largo|corso|circonvallazione)\b/i.test(
      primo
    )
  ) {
    return new Set([normalizzaTestoConfronto(primo)]);
  }

  return paroleEventoDistintive(primo);
}

/*
 * Quante parole hanno in comune due insiemi di parole: comuni,
 * rapporto sul totale (somiglianza) e copertura sul testo piu'
 * corto. Servono per capire se titoli o descrizioni si somigliano.
 */
function somiglianzaParoleEvento(prime, seconde) {
  if (prime.size === 0 || seconde.size === 0) {
    return { comuni: 0, rapporto: 0, copertura: 0 };
  }

  let comuni = 0;

  for (const parola of prime) {
    if (seconde.has(parola)) comuni += 1;
  }

  const unione = new Set([...prime, ...seconde]).size;

  return {
    comuni,
    rapporto: comuni / unione,
    copertura: comuni / Math.min(prime.size, seconde.size)
  };
}

function trovaEventoEsistente(evento, eventiEsistenti) {
  const titoloCandidato = normalizzaTestoConfronto(
    evento.titolo
  );

  if (!titoloCandidato) return null;

  const titoloCandidatoParole = paroleEventoDistintive(
    evento.titolo
  );
  const descrizioneCandidatoParole = paroleEventoDistintive(
    evento.descrizione
  );
  const luogoCandidatoParole = paroleLuogoEvento(
    evento.luogo
  );
  const oraCandidato = String(evento.ora || "").trim();
  /*
   * Un titolo e' "ricco" se e' lungo o ha almeno due parole
   * distintive: cosi' "Dj set" o "Capodanno" da soli non vengono
   * scambiati per lo stesso evento in locali diversi.
   */
  const titoloCandidatoRicco =
    titoloCandidato.length >= 12 ||
    titoloCandidatoParole.size >= 2;

  for (const esistente of eventiEsistenti) {
    if (
      String(esistente.data || "") !==
      String(evento.data || "")
    ) {
      continue;
    }

    const titoloEsistente = normalizzaTestoConfronto(
      esistente.titolo
    );
    const titoloEsistenteParole = paroleEventoDistintive(
      esistente.titolo
    );
    const descrizioneEsistenteParole = paroleEventoDistintive(
      esistente.descrizione
    );
    const luogoEsistenteParole = paroleLuogoEvento(
      esistente.luogo
    );
    const oraEsistente = String(
      esistente.ora || ""
    ).trim();
    const stessoOrario =
      Boolean(oraCandidato) && oraCandidato === oraEsistente;
    /*
     * L'ora non contraddice l'unione se e' uguale oppure manca in
     * almeno una delle due versioni. Cosi' un evento senza orario e
     * uno con l'orario nello stesso posto sono la stessa cosa.
     */
    const oraCompatibile =
      !oraCandidato || !oraEsistente || stessoOrario;
    let stessoLuogo = false;

    for (const parola of luogoCandidatoParole) {
      if (luogoEsistenteParole.has(parola)) {
        stessoLuogo = true;
        break;
      }
    }

    const stessoTitolo = titoloEsistente === titoloCandidato;
    const titoloContenuto =
      titoloCandidato.length >= 12 &&
      titoloEsistente.length >= 12 &&
      (titoloCandidato.includes(titoloEsistente) ||
        titoloEsistente.includes(titoloCandidato));

    /* Stesso titolo nello stesso locale: e' lo stesso evento. */
    if (stessoTitolo && stessoLuogo) return esistente;

    /*
     * Un titolo vecchio che ripete solo il nome del locale (es.
     * «Capodanno – Estragon») e un evento nuovo nello stesso locale
     * e data sono lo stesso evento, scritto con un titolo migliore.
     */
    if (stessoLuogo && titoloEsistenteParole.size > 0) {
      let titoloSoloLocale = true;

      for (const parola of titoloEsistenteParole) {
        if (
          !luogoEsistenteParole.has(parola) &&
          !luogoCandidatoParole.has(parola)
        ) {
          titoloSoloLocale = false;
          break;
        }
      }

      if (titoloSoloLocale) return esistente;
    }

    /*
     * Stesso titolo lungo o con piu' parole distintive: e' lo
     * stesso evento anche se il luogo e' scritto in modo diverso.
     */
    if (stessoTitolo && titoloCandidatoRicco) return esistente;

    /* Titolo quasi uguale nello stesso locale. */
    if (titoloContenuto && stessoLuogo) return esistente;

    /* Stesso locale e stesso orario. */
    if (stessoLuogo && stessoOrario) return esistente;

    /*
     * Stesso posto e stessa data, con ora uguale oppure mancante in
     * una versione: titolo o descrizione simili indicano lo stesso
     * evento. Es. «Festa di fine estate» senza ora e «Festa fine
     * estate» alle 21:00 nello stesso locale sono un solo evento.
     */
    if (stessoLuogo && oraCompatibile) {
      const somiglianzaTitolo =
        somiglianzaParoleEvento(
          titoloCandidatoParole,
          titoloEsistenteParole
        );
      const somiglianzaDescrizione =
        somiglianzaParoleEvento(
          descrizioneCandidatoParole,
          descrizioneEsistenteParole
        );

      if (
        (somiglianzaTitolo.comuni >= 2 &&
          somiglianzaTitolo.rapporto >= 0.5) ||
        (somiglianzaDescrizione.comuni >= 3 &&
          somiglianzaDescrizione.copertura >= 0.6)
      ) {
        return esistente;
      }
    }
  }

  return null;
}

function pulisciTestoEvento(valore) {
  return String(valore ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/*
 * Unisce due versioni dello stesso evento senza perdere
 * informazioni: se un campo manca si usa l'altro; se ci sono
 * entrambi vince il testo piu' ricco (piu' lungo). A parita' di
 * lunghezza vince il nuovo, cioe' la versione piu' recente.
 */
function scegliTestoEventoUnito(vecchio, nuovo) {
  const prima = pulisciTestoEvento(vecchio);
  const dopo = pulisciTestoEvento(nuovo);

  if (!dopo) return prima;
  if (!prima) return dopo;

  return dopo.length >= prima.length ? dopo : prima;
}

function calcolaUnioneEvento(esistente, evento) {
  const aggiorna = {};
  const ripetizioniNuove = Array.isArray(evento.ripetizioni)
    ? evento.ripetizioni
    : [];
  const ripetizioniVecchie = Array.isArray(
    esistente.ripetizioni
  )
    ? esistente.ripetizioni
    : [];
  const titoloEsistente = pulisciEtichetteRicorrenza(
    esistente.titolo
  );
  const titoloNuovo = pulisciEtichetteRicorrenza(evento.titolo);
  const titolo =
    ripetizioniNuove.length > 0 && titoloNuovo
      ? titoloNuovo
      : scegliTestoEventoUnito(titoloEsistente, titoloNuovo);
  const ora = scegliTestoEventoUnito(
    esistente.ora,
    evento.ora
  );
  const oraFine = scegliTestoEventoUnito(
    esistente.oraFine,
    evento.oraFine
  );
  const luogo = scegliTestoEventoUnito(
    esistente.luogo,
    evento.luogo
  );
  const descrizione = scegliTestoEventoUnito(
    pulisciEtichetteRicorrenza(esistente.descrizione),
    pulisciEtichetteRicorrenza(evento.descrizione)
  );
  const fonte = scegliTestoEventoUnito(
    esistente.fonte,
    evento.fonte
  );

  if (
    titolo &&
    titolo !== pulisciTestoEvento(esistente.titolo)
  ) {
    aggiorna.titolo = titolo;
  }

  if (ora !== pulisciTestoEvento(esistente.ora)) {
    aggiorna.ora = ora;
  }

  if (oraFine !== pulisciTestoEvento(esistente.oraFine)) {
    aggiorna.oraFine = oraFine;
  }

  if (luogo && luogo !== pulisciTestoEvento(esistente.luogo)) {
    aggiorna.luogo = luogo;
  }

  if (
    descrizione !==
    pulisciTestoEvento(esistente.descrizione)
  ) {
    aggiorna.descrizione = descrizione;
  }

  if (fonte && fonte !== pulisciTestoEvento(esistente.fonte)) {
    aggiorna.fonte = fonte;
  }

  if (
    ripetizioniVecchie.length === 0 &&
    ripetizioniNuove.length > 0
  ) {
    aggiorna.ripetizioni = ripetizioniNuove;
  }

  return aggiorna;
}

function ripetizioniDaFirestore(campo) {
  const valori = Array.isArray(campo?.arrayValue?.values)
    ? campo.arrayValue.values
    : [];

  return valori
    .map((voce) => {
      const campi = voce?.mapValue?.fields || {};
      const tipo = String(
        valoreFirestore(campi.tipo) || ""
      ).trim();

      if (
        !["giornaliera", "settimanale", "mensile"].includes(tipo)
      ) {
        return null;
      }

      const ogni = Math.max(
        1,
        Math.trunc(Number(valoreFirestore(campi.ogni)) || 1)
      );
      const giorni = (
        Array.isArray(campi.giorni?.arrayValue?.values)
          ? campi.giorni.arrayValue.values
          : []
      )
        .map((giorno) => Number(valoreFirestore(giorno)) || 0)
        .filter(
          (giorno) =>
            Number.isInteger(giorno) &&
            giorno >= 0 &&
            giorno <= 6
        );
      const fine = String(
        valoreFirestore(campi.fine) || ""
      ).trim();
      const volte = Math.max(
        0,
        Math.trunc(Number(valoreFirestore(campi.volte)) || 0)
      );

      return { tipo, ogni, giorni, fine, volte };
    })
    .filter(Boolean);
}

/*
 * Prepara la scrittura di aggiornamento per un evento unito e
 * aggiorna subito la copia in memoria usata dai controlli successivi.
 */
function aggiornaEventoDaUnione({
  env,
  esistente,
  aggiorna,
  adesso
}) {
  const campi = {};

  if ("titolo" in aggiorna) {
    campi.titolo = { stringValue: aggiorna.titolo };
  }

  if ("ora" in aggiorna) {
    campi.ora = { stringValue: aggiorna.ora };
  }

  if ("oraFine" in aggiorna) {
    campi.oraFine = { stringValue: aggiorna.oraFine };
  }

  if ("luogo" in aggiorna) {
    campi.luogo = { stringValue: aggiorna.luogo };
    /* Il locale e' cambiato: la mappa lo cerca di nuovo. */
    campi.luogoLat = { nullValue: null };
    campi.luogoLon = { nullValue: null };
    campi.luogoNonTrovato = { stringValue: "" };
  }

  if ("descrizione" in aggiorna) {
    campi.descrizione = {
      stringValue: aggiorna.descrizione
    };
  }

  if ("fonte" in aggiorna) {
    campi.fonte = { stringValue: aggiorna.fonte };
  }

  if ("categorie" in aggiorna) {
    campi.categoria = {
      stringValue: aggiorna.categoria || ""
    };
    campi.categorie = {
      arrayValue: {
        values: (aggiorna.categorie || []).map((valore) => ({
          stringValue: valore
        }))
      }
    };
  }

  if ("ripetizioni" in aggiorna) {
    campi.ripetizioni = campiRipetizioniFirestore(
      aggiorna.ripetizioni
    );
  }

  campi.updatedAt = { stringValue: adesso };

  if ("titolo" in aggiorna) {
    esistente.titolo = aggiorna.titolo;
  }
  if ("ora" in aggiorna) esistente.ora = aggiorna.ora;
  if ("oraFine" in aggiorna) {
    esistente.oraFine = aggiorna.oraFine;
  }
  if ("luogo" in aggiorna) {
    esistente.luogo = aggiorna.luogo;
    esistente.luogoLat = null;
    esistente.luogoLon = null;
    esistente.luogoNonTrovato = "";
  }
  if ("descrizione" in aggiorna) {
    esistente.descrizione = aggiorna.descrizione;
  }
  if ("fonte" in aggiorna) esistente.fonte = aggiorna.fonte;
  if ("categorie" in aggiorna) {
    esistente.categoria = aggiorna.categoria || "";
    esistente.categorie = aggiorna.categorie;
  }
  if ("ripetizioni" in aggiorna) {
    esistente.ripetizioni = aggiorna.ripetizioni;
  }

  return {
    update: {
      name: percorsoDocumentoFirestore(
        env,
        "eventi",
        esistente.id
      ),
      fields: campi
    },
    updateMask: { fieldPaths: Object.keys(campi) }
  };
}

/*
 * Spezza il testo in blocchi di righe intere, senza tagliare nessuna
 * riga: cosi' l'IA legge tutto il foglio, anche quando e' lungo, e
 * ogni blocco sta nel limite di risposta del modello.
 */
function dividiTestoInBlocchi(
  testo,
  caratteriMassimi = EVENTI_CARATTERI_PER_BLOCCO
) {
  const righe = String(testo || "").split(/\r?\n/);
  const blocchi = [];
  let corrente = [];
  let lunghezza = 0;
  const chiudi = () => {
    if (corrente.length === 0) return;

    const blocco = corrente.join("\n").trim();

    if (blocco) blocchi.push(blocco);
    corrente = [];
    lunghezza = 0;
  };

  for (const riga of righe) {
    if (riga.length > caratteriMassimi) {
      chiudi();

      for (
        let inizio = 0;
        inizio < riga.length;
        inizio += caratteriMassimi
      ) {
        const pezzo = riga
          .slice(inizio, inizio + caratteriMassimi)
          .trim();

        if (pezzo) blocchi.push(pezzo);
      }

      continue;
    }

    if (lunghezza + riga.length + 1 > caratteriMassimi) {
      chiudi();
    }

    corrente.push(riga);
    lunghezza += riga.length + 1;
  }

  chiudi();
  return blocchi;
}

/*
 * Coordinate di un evento creato dal Worker: restano vuote. La mappa
 * del Centro eventi le salva dopo con /eventi/geocodifica, in
 * blocchi: cosi' il controllo eventi non supera il limite di
 * subrequest del Worker e la mappa le trova gia' pronte.
 */
function campiPosizioneEventoNonAssegnata() {
  return {
    luogoLat: { nullValue: null },
    luogoLon: { nullValue: null },
    luogoNonTrovato: { stringValue: "" }
  };
}

/*
 * Lettura diretta dei fogli Excel / Google Sheet: ogni riga del
 * foglio diventa un evento, senza passare dall'IA. Prima colonna =
 * Data, poi Locale, Via, Zona, Evento / Artisti, Genere, Categoria,
 * Ricorrenza, Data e orario, Prezzo, Tessera, Fonte, Link.
 */
const QUARTIERI_BOLOGNA_FOGLIO = [
  "bolognina",
  "navile",
  "borgo panigale",
  "centro storico",
  "cirenaica",
  "colli",
  "corticella",
  "costa saragozza",
  "fiera",
  "galvani",
  "irnerio",
  "lame",
  "malpighi",
  "marconi",
  "mazzini",
  "montagnola",
  "murri",
  "parco nord",
  "pilastro",
  "pratello",
  "roveri",
  "saffi",
  "san donato",
  "san vitale",
  "santo stefano",
  "saragozza",
  "savena",
  "scandellara"
];

function dataIsoDaFoglio(valore) {
  const testo = String(valore || "").trim();
  let trovata = /^(\d{4})-(\d{2})-(\d{2})/.exec(testo);

  if (trovata) return `${trovata[1]}-${trovata[2]}-${trovata[3]}`;

  trovata = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(testo);

  if (trovata) {
    return `${trovata[3]}-${trovata[2].padStart(
      2,
      "0"
    )}-${trovata[1].padStart(2, "0")}`;
  }

  return "";
}

function orariDaFoglio(valore) {
  const testo = String(valore || "").replace(
    /^\s*\d{1,2}\/\d{1,2}\/\d{4}/,
    ""
  );
  const primo = /(\d{1,2})[.:](\d{2})/.exec(testo);

  if (!primo) return { ora: "", oraFine: "" };

  const ora = `${primo[1].padStart(2, "0")}:${primo[2]}`;
  const dopo = testo.slice(primo.index + primo[0].length);
  const intervallo =
    /^\s*(?:-|–|—|–|a|alle)\s+(?:till late\s*)?(\d{1,2})[.:](\d{2})/i.exec(
      dopo
    );
  const oraFine = intervallo
    ? `${intervallo[1].padStart(2, "0")}:${intervallo[2]}`
    : "";

  return { ora, oraFine };
}

function comuneDaZonaFoglio(zona) {
  const testo = String(zona || "").trim();

  if (!testo) return "Bologna";

  const semplice = testo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (semplice.startsWith("imola")) return "Imola";
  if (/[()]/.test(testo)) return "Bologna";

  if (
    QUARTIERI_BOLOGNA_FOGLIO.some((quartiere) =>
      semplice.includes(quartiere)
    )
  ) {
    return "Bologna";
  }

  return testo.replace(/\s*\([^)]*\)\s*$/, "").trim() || "Bologna";
}

/*
 * La fonte dell'evento non va mai nella descrizione mostrata a
 * tutti: si tiene a parte e la legge solo l'admin.
 */
function pulisciDescrizioneSenzaFonte(testo) {
  const pulito = String(testo || "")
    .replace(/\s+/g, " ")
    .trim();
  const indice = pulito.search(/(?:^|[\s.;])fonte\s*:/i);

  if (indice < 0) return pulito;

  return pulito
    .slice(0, indice)
    .replace(/[\s.;,]+$/, "")
    .trim();
}

function separaFonteDaDescrizione(descrizione, fonteEsplicita = "") {
  const testo = String(descrizione || "")
    .replace(/\s+/g, " ")
    .trim();
  let fonte = String(fonteEsplicita || "")
    .replace(/\s+/g, " ")
    .trim();
  const trovata = /(?:^|[\s.;])fonte\s*:\s*([\s\S]*)$/i.exec(testo);

  if (trovata) {
    if (!fonte) {
      fonte = trovata[1].trim();
    }

    return {
      descrizione: pulisciDescrizioneSenzaFonte(testo).slice(0, 600),
      fonte: fonte.slice(0, 200)
    };
  }

  return {
    descrizione: testo.slice(0, 600),
    fonte: fonte.slice(0, 200)
  };
}

/*
 * Sposta la fonte rimasta dentro la descrizione dei vecchi eventi
 * nel campo a parte, cosi' resta visibile solo agli admin.
 */
async function migraFontiEventi({ env, accessToken }) {
  let documenti = [];

  try {
    documenti = await leggiCollezioneConServiceAccount({
      env,
      accessToken,
      percorso: "eventi"
    });
  } catch (errore) {
    console.warn(
      "Eventi non letti per la migrazione della fonte:",
      errore.message
    );
    return { aggiornati: 0 };
  }

  const scritture = [];

  documenti.forEach((documento) => {
    const campi = documento.fields || {};
    const descrizione = String(
      valoreFirestore(campi.descrizione) || ""
    ).trim();

    if (!/(?:^|[\s.;])fonte\s*:/i.test(descrizione)) return;

    const id = String(documento.name || "").split("/").pop();

    if (!id) return;

    const fonte = String(
      valoreFirestore(campi.fonte) || ""
    ).trim();
    const separata = separaFonteDaDescrizione(descrizione, fonte);

    scritture.push({
      update: {
        name: percorsoDocumentoFirestore(env, "eventi", id),
        fields: {
          descrizione: {
            stringValue: separata.descrizione
          },
          fonte: { stringValue: separata.fonte }
        }
      },
      updateMask: {
        fieldPaths: ["descrizione", "fonte"]
      }
    });
  });

  for (let inizio = 0; inizio < scritture.length; inizio += 400) {
    await eseguiCommitFirestore({
      env,
      accessToken,
      scritture: scritture.slice(inizio, inizio + 400)
    });
  }

  return { aggiornati: scritture.length };
}

/*
 * La colonna «Ricorrenza» del foglio dice se un evento e' singolo o
 * ricorrente. Le parole «ricorrente» e «singolo» non devono mai
 * arrivare nel titolo o nella descrizione mostrati sulla mappa.
 */
function pulisciEtichetteRicorrenza(testo) {
  return String(testo || "")
    .replace(/\s+/g, " ")
    .replace(
      /\b(?:ricorrente|ricorrenti|singolo|singola|singoli|singole)\b/gi,
      " "
    )
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*([,;:])/g, "$1")
    .replace(/^[\s,;:.-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const GIORNI_SETTIMANA_FOGLIO = {
  domenica: 0,
  domeniche: 0,
  dom: 0,
  lunedi: 1,
  lun: 1,
  martedi: 2,
  mar: 2,
  mercoledi: 3,
  mer: 3,
  giovedi: 4,
  gio: 4,
  venerdi: 5,
  ven: 5,
  sabato: 6,
  sabati: 6,
  sab: 6
};

function testoNormalizzatoRicorrenza(valore) {
  return String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function giornoSettimanaDaDataIso(dataIso) {
  const parti = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(dataIso || "")
  );

  if (!parti) return null;

  return new Date(
    Date.UTC(
      Number(parti[1]),
      Number(parti[2]) - 1,
      Number(parti[3])
    )
  ).getUTCDay();
}

function giorniSettimanaDaFraseFoglio(frase) {
  const testo = testoNormalizzatoRicorrenza(frase)
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:eccezione|tranne|eccetto)\b[\s\S]*$/i, " ");
  const modelloGiorno =
    "(domenica|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|dom|lun|mar|mer|gio|ven|sab)";
  const giorni = new Set();
  const intervallo = new RegExp(
    `\\b${modelloGiorno}\\s*(?:-|–|—|\\bal\\b|\\balla\\b|\\ba\\b)\\s*${modelloGiorno}\\b`,
    "gi"
  );
  const singoli = new RegExp(`\\b${modelloGiorno}\\b`, "gi");
  let trovato;

  while ((trovato = intervallo.exec(testo))) {
    const inizio = GIORNI_SETTIMANA_FOGLIO[trovato[1]];
    const fine = GIORNI_SETTIMANA_FOGLIO[trovato[2]];

    if (inizio === undefined || fine === undefined) continue;

    let giorno = inizio;

    for (let passo = 0; passo < 7; passo += 1) {
      giorni.add(giorno);
      if (giorno === fine) break;
      giorno = (giorno + 1) % 7;
    }
  }

  while ((trovato = singoli.exec(testo))) {
    const giorno = GIORNI_SETTIMANA_FOGLIO[trovato[1]];

    if (giorno !== undefined) giorni.add(giorno);
  }

  return [...giorni].sort((primo, secondo) => primo - secondo);
}

function regoleRicorrenzaDaFoglio({
  ricorrenza,
  data,
  orario,
  titolo,
  genere
}) {
  const tipoRicorrenza = normalizzaTestoConfronto(ricorrenza);

  if (!tipoRicorrenza.includes("ricorrent")) return [];

  const testoOrario = String(orario || "");
  const partiVisibili = [titolo, genere]
    .map((valore) =>
      String(valore || "").replace(/\([^)]*\)/g, " ")
    )
    .join(" ");
  let giorni = giorniSettimanaDaFraseFoglio(testoOrario);

  if (giorni.length === 0) {
    giorni = giorniSettimanaDaFraseFoglio(partiVisibili);
  }

  const testo = testoNormalizzatoRicorrenza(
    [testoOrario, partiVisibili].join(" ")
  )
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:eccezione|tranne|eccetto)\b[\s\S]*$/i, " ");
  const numeroMassimo = 365;
  const leggiNumero = (trovato) =>
    Math.min(
      numeroMassimo,
      Math.max(1, Math.trunc(Number(trovato?.[1]) || 1))
    );
  const giorniTrovati = /ogni\s+(\d{1,3})\s+giorn/.exec(testo);
  const settimaneTrovate = /ogni\s+(\d{1,3})\s+settiman/.exec(testo);
  const mesiTrovati = /ogni\s+(\d{1,3})\s+(?:mese|mesi)/.exec(testo);
  let tipo = "";
  let ogni = 1;

  if (giorniTrovati) {
    tipo = "giornaliera";
    ogni = leggiNumero(giorniTrovati);
  } else if (
    /ogni\s+giorno\b|tutti\s+i\s+giorni\b|giornalier/.test(testo)
  ) {
    tipo = "giornaliera";
  } else if (settimaneTrovate) {
    tipo = "settimanale";
    ogni = leggiNumero(settimaneTrovate);
  } else if (
    giorni.length > 0 ||
    /ogni\s+settimana\b|settimanal/.test(testo)
  ) {
    tipo = "settimanale";
  } else if (mesiTrovati) {
    tipo = "mensile";
    ogni = leggiNumero(mesiTrovati);
  } else if (/ogni\s+mese\b|mensil/.test(testo)) {
    tipo = "mensile";
  } else {
    tipo = "settimanale";
  }

  if (tipo === "settimanale" && giorni.length === 0) {
    const giornoInizio = giornoSettimanaDaDataIso(data);

    if (giornoInizio !== null) giorni = [giornoInizio];
  }

  if (tipo === "settimanale" && giorni.length === 0) {
    return [];
  }

  const dataGrezza =
    "(\\d{1,2}\\/\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}-\\d{2})";
  const fineTrovata = new RegExp(
    `(?:fino\\s+al|fino\\s+a|sino\\s+al|sino\\s+a|fino\\s+all['’]?)\\s*(?:il\\s+)?${dataGrezza}`
  ).exec(testo);
  const intervalloDate = new RegExp(
    `(?:^|\\s)dal\\s+${dataGrezza}\\s+al\\s+${dataGrezza}`
  ).exec(testo);
  let fine = "";
  const dataFineGrezza =
    fineTrovata?.[1] || intervalloDate?.[2] || "";

  if (dataFineGrezza) {
    const dataFine = dataIsoDaFoglio(dataFineGrezza);

    if (dataFine && dataFine >= data) fine = dataFine;
  }

  const volteTrovate = /(?:per\s+|solo\s+)?(\d{1,3})\s+volte\b/.exec(
    testo
  );
  const volte = volteTrovate
    ? Math.min(999, Math.max(1, Number(volteTrovate[1]) || 0))
    : 0;

  return [
    {
      tipo,
      ogni,
      giorni: tipo === "settimanale" ? giorni : [],
      fine,
      volte
    }
  ];
}

function descrizioneDaFoglio({ genere, prezzo, tessera }) {
  const conPunto = (valore) => {
    const testo = pulisciEtichetteRicorrenza(valore);

    if (!testo) return "";
    if (/[.!?]$/.test(testo)) {
      return testo.charAt(0).toUpperCase() + testo.slice(1);
    }

    return `${testo.charAt(0).toUpperCase() + testo.slice(1)}.`;
  };
  const parti = [
    conPunto(genere),
    conPunto(prezzo ? `Prezzo: ${prezzo}` : ""),
    conPunto(tessera ? `Tessera: ${tessera}` : "")
  ].filter(Boolean);

  return parti.join(" ").slice(0, 600);
}

function leggiEventiDaFoglio(testo) {
  const righe = String(testo || "").split(/\r?\n/);
  const eventi = [];
  let colonne = null;

  for (const riga of righe) {
    const pulita = String(riga || "").trim();

    if (!pulita) {
      colonne = null;
      continue;
    }

    const celle = String(riga)
      .split("\t")
      .map((cella) => decodificaEntitaHtml(cella).trim());
    const nomi = celle.map((cella) =>
      normalizzaTestoConfronto(cella)
    );
    const indiceData = nomi.findIndex((nome) => nome === "data");
    const indiceLocale = nomi.findIndex((nome) => nome === "locale");
    const indiceTitolo = nomi.findIndex((nome) =>
      nome.startsWith("evento")
    );

    if (indiceData >= 0 && indiceLocale >= 0 && indiceTitolo >= 0) {
      const trova = (inizio) =>
        nomi.findIndex((nome) => nome.startsWith(inizio));

      colonne = {
        data: indiceData,
        locale: indiceLocale,
        via: trova("via"),
        zona: trova("zona"),
        titolo: indiceTitolo,
        genere: trova("genere"),
        categoria: trova("categoria"),
        ricorrenza: trova("ricorrenza"),
        orario: trova("data e orario"),
        prezzo: trova("prezzo"),
        tessera: trova("tessera"),
        fonte: trova("fonte"),
        link: trova("link")
      };
      continue;
    }

    if (!colonne) continue;

    const valore = (indice) =>
      indice >= 0 ? celle[indice] || "" : "";
    const data = dataIsoDaFoglio(valore(colonne.data));
    const titoloGrezzo = valore(colonne.titolo)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    const titolo =
      pulisciEtichetteRicorrenza(titoloGrezzo).slice(0, 120) ||
      titoloGrezzo;

    if (!data || !titolo) continue;

    const locale = valore(colonne.locale);
    const via = valore(colonne.via);
    const comune = comuneDaZonaFoglio(valore(colonne.zona));
    const luogo = [locale, via, comune]
      .filter(Boolean)
      .join(", ")
      .slice(0, 200);

    if (!luogo) continue;

    const orarioTesto = valore(colonne.orario);
    const { ora, oraFine } = orariDaFoglio(orarioTesto);
    const categorie = valore(colonne.categoria)
      .split(",")
      .map((nome) => nome.trim())
      .filter(Boolean)
      .slice(0, 2);
    const descrizione = descrizioneDaFoglio({
      genere: valore(colonne.genere),
      prezzo: valore(colonne.prezzo),
      tessera: valore(colonne.tessera)
    });
    const fonte = valore(colonne.fonte)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    const ripetizioni = regoleRicorrenzaDaFoglio({
      ricorrenza: valore(colonne.ricorrenza),
      data,
      orario: orarioTesto,
      titolo: titoloGrezzo,
      genere: valore(colonne.genere)
    });

    eventi.push({
      titolo,
      data,
      ora,
      oraFine,
      prezzo: valore(colonne.prezzo),
      luogo,
      categorie,
      descrizione,
      fonte,
      ripetizioni
    });
  }

  return eventi;
}

async function creaEventiDaContenuto({
  env,
  accessToken,
  contenuto,
  origine = "browser",
  messaggioVuoto = "Nessun evento trovato in questa pagina.",
  massimoEventi = 10,
  istruzioni = "",
  istruzioniLink = "",
  correzioni = [],
  approvaAutomaticamente = false
}) {
  const configurazioneIA =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  const { predefinite, personalizzate, eliminate } =
    await leggiCategorieEventiAttive({ env, accessToken });

  const eventiEsistenti = [];

  try {
    const documentiEventi =
      await leggiCollezioneConServiceAccount({
        env,
        accessToken,
        percorso: "eventi"
      });

    documentiEventi.forEach((documento) => {
      const campi = documento.fields || {};
      const id =
        String(documento.name || "").split("/").pop() || "";
      const categorieDoc =
        listaFirestore(campi.categorie) || [];
      const categoriaDoc = String(
        valoreFirestore(campi.categoria) || ""
      ).trim();

      eventiEsistenti.push({
        id,
        titolo: String(
          valoreFirestore(campi.titolo) || ""
        ).trim(),
        data: String(
          valoreFirestore(campi.data) || ""
        ).trim(),
        luogo: String(
          valoreFirestore(campi.luogo) || ""
        ).trim(),
        ora: String(
          valoreFirestore(campi.ora) || ""
        ).trim(),
        oraFine: String(
          valoreFirestore(campi.oraFine) || ""
        ).trim(),
        descrizione: String(
          valoreFirestore(campi.descrizione) || ""
        ).trim(),
        fonte: String(
          valoreFirestore(campi.fonte) || ""
        ).trim(),
        categorie: categorieDoc.length
          ? categorieDoc
          : categoriaDoc
          ? [categoriaDoc]
          : [],
        ripetizioni: ripetizioniDaFirestore(campi.ripetizioni)
      });
    });
  } catch (errore) {
    console.warn(
      "Eventi esistenti non letti:",
      errore.message
    );
  }

  const oggi = dataChiaveItalia(new Date());
  const eventiFoglio = leggiEventiDaFoglio(contenuto.testo);
  const usaFoglio = eventiFoglio.length > 0;
  const blocchi = usaFoglio
    ? []
    : dividiTestoInBlocchi(
        contenuto.testo,
        EVENTI_CARATTERI_PER_BLOCCO
      );
  const esito = {
    ok: true,
    tipo: contenuto.tipo,
    trovati: 0,
    eventi: 0,
    aggiornati: 0,
    duplicati: 0,
    saltati: 0,
    blocchi: usaFoglio ? 1 : blocchi.length,
    creati: []
  };
  const scrittureCategorie = [];
  const scrittureEventi = [];
  const conteggiUso = [];
  let blocchiNonLetti = 0;
  let ultimoErroreIA = null;

  const testoPulito = (valore) =>
    String(valore ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const categorieUguali = (prime, seconde) => {
    const a = [...new Set((prime || []).map(String))].sort();
    const b = [...new Set((seconde || []).map(String))].sort();

    return (
      a.length === b.length &&
      a.every((valore, indice) => valore === b[indice])
    );
  };

  const aggiungiEvento = async (evento) => {
    if (!evento) {
      esito.saltati += 1;
      return;
    }

    const esistente = trovaEventoEsistente(
      evento,
      eventiEsistenti
    );

    if (esistente) {
      /*
       * L'evento c'e' gia': se nel foglio sono cambiate le
       * informazioni si corregge quello esistente, senza perdere
       * stato, like, dislike, segnalazioni e data di creazione.
       */
      const aggiorna = calcolaUnioneEvento(
        esistente,
        evento
      );

      if (
        Array.isArray(evento.categorie) &&
        evento.categorie.length > 0
      ) {
        const categorieId = await risolviCategorieEvento({
          nomi: evento.categorie,
          predefinite,
          personalizzate,
          eliminate,
          env,
          accessToken,
          scrittureCategorie
        });

        if (!categorieUguali(categorieId, esistente.categorie)) {
          aggiorna.categoria = categorieId[0] || "";
          aggiorna.categorie = categorieId;
        }
      }

      if (!esistente.id) {
        esito.duplicati += 1;
        return;
      }

      if (Object.keys(aggiorna).length === 0) {
        esito.duplicati += 1;
        return;
      }

      const adesso = new Date().toISOString();

      scrittureEventi.push(
        aggiornaEventoDaUnione({
          env,
          esistente,
          aggiorna,
          adesso
        })
      );

      esito.aggiornati += 1;
      return;
    }

    if (evento.data < oggi || eventoPassato(evento)) {
      esito.saltati += 1;
      return;
    }

    const categorieId = await risolviCategorieEvento({
      nomi: evento.categorie,
      predefinite,
      personalizzate,
      eliminate,
      env,
      accessToken,
      scrittureCategorie
    });
    const nuovoId = generaIdFirestore();

    eventiEsistenti.push({
      id: nuovoId,
      titolo: evento.titolo,
      data: evento.data,
      luogo: evento.luogo,
      ora: evento.ora,
      oraFine: evento.oraFine || "",
      prezzo: evento.prezzo || "",
      descrizione: evento.descrizione || "",
      fonte: evento.fonte || "",
      categorie: categorieId,
      ripetizioni: Array.isArray(evento.ripetizioni)
        ? evento.ripetizioni
        : []
    });

    const posizione = campiPosizioneEventoNonAssegnata();
    const adesso = new Date().toISOString();

    scrittureEventi.push({
      create: {
        name: percorsoDocumentoFirestore(
          env,
          "eventi",
          nuovoId
        ),
        fields: {
          titolo: { stringValue: evento.titolo },
          categoria: { stringValue: categorieId[0] || "" },
          categorie: {
            arrayValue: {
              values: categorieId.map((valore) => ({
                stringValue: valore
              }))
            }
          },
          data: { stringValue: evento.data },
          ora: { stringValue: evento.ora },
          oraFine: { stringValue: evento.oraFine || "" },
          prezzo: { stringValue: evento.prezzo || "" },
          luogo: { stringValue: evento.luogo },
          luogoLat: posizione.luogoLat,
          luogoLon: posizione.luogoLon,
          luogoNonTrovato: posizione.luogoNonTrovato,
          descrizione: {
            stringValue: evento.descrizione
          },
          fonte: { stringValue: evento.fonte || "" },
          ripetizioni: campiRipetizioniFirestore(
            evento.ripetizioni || []
          ),
          stato: {
            stringValue: approvaAutomaticamente
              ? "approvato"
              : "inAttesa"
          },
          origine: { stringValue: origine },
          createdAt: { stringValue: adesso }
        }
      }
    });

    esito.creati.push({
      titolo: evento.titolo,
      data: evento.data,
      ora: evento.ora
    });
  };

  if (usaFoglio) {
    /*
     * Foglio strutturato: ogni riga diventa un evento, senza
     * passare dall'IA. Cosi' nessuna riga viene saltata e il
     * risultato e' sempre uguale a ogni controllo.
     */
    for (const eventoRiga of eventiFoglio) {
      if (esito.creati.length >= massimoEventi) break;
      esito.trovati += 1;
      await aggiungiEvento(eventoRiga);
    }
  } else {
  if (
    !moderazioneDisponibile({
      env,
      configurazione: configurazioneIA
    })
  ) {
    throw new Error(
      "Nessun fornitore IA disponibile: configura una chiave nella Dashboard Community."
    );
  }

  /*
   * Testo libero: ogni blocco viene letto dall'IA, cosi' anche un
   * testo lungo viene esaminato tutto, senza tagliare nulla.
   */
  for (const blocco of blocchi) {
    if (esito.creati.length >= massimoEventi) break;

    const mancanti = massimoEventi - esito.creati.length;
    const righeAttese = String(blocco || "")
      .split(/\r?\n/)
      .filter((riga) =>
        /^\s*(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/.test(
          riga
        )
      ).length;
    const sistema = promptEventiGmail({
      categorie: [...predefinite, ...personalizzate],
      oggi,
      massimoEventi: Math.min(
        EVENTI_MASSIMI_PER_BLOCCO,
        mancanti
      ),
      istruzioni,
      istruzioniLink,
      correzioni,
      righeAttese
    });
    let rispostaIA;

    try {
      rispostaIA = await generaEventiConIA({
        env,
        accessToken,
        funzione: "Eventi",
        configurazione: configurazioneIA,
        sistema,
        testo: blocco,
        conteggiUso
      });
    } catch (erroreBlocco) {
      blocchiNonLetti += 1;
      ultimoErroreIA = erroreBlocco;
      console.warn(
        "Import eventi: blocco non letto —",
        erroreBlocco.message
      );
      continue;
    }

    const eventiGrezzi = leggiEventiJson(
      rispostaIA.grezzo
    );
    esito.trovati += eventiGrezzi.length;

    for (const grezzo of eventiGrezzi) {
      if (esito.creati.length >= massimoEventi) break;
      await aggiungiEvento(normalizzaEventoGrezzo(grezzo));
    }
  }
  }

  if (blocchi.length > 0 && blocchiNonLetti >= blocchi.length) {
    throw (
      ultimoErroreIA ||
      new Error("Nessun fornitore IA ha risposto.")
    );
  }

  if (
    scrittureCategorie.length > 0 ||
    scrittureEventi.length > 0
  ) {
    await eseguiCommitFirestore({
      env,
      accessToken,
      scritture: [...scrittureCategorie, ...scrittureEventi]
    });
  }

  await registraUsoAIConConteggi({
    env,
    accessToken,
    voci: conteggiUso
  });

  esito.eventi = esito.creati.length;
  esito.aggiornati = esito.aggiornati || 0;
  esito.blocchiNonLetti = blocchiNonLetti;
  esito.messaggio =
    esito.eventi > 0
      ? `Trovati ${esito.eventi} nuovi eventi da controllare${
          esito.duplicati
            ? ` (${esito.duplicati} già presenti)`
            : ""
        }${
          esito.aggiornati
            ? `. Aggiornati ${esito.aggiornati} ${
                esito.aggiornati === 1
                  ? "evento già presente"
                  : "eventi già presenti"
              } con le nuove informazioni`
            : ""
        }.`
      : esito.aggiornati > 0
      ? `Nessun evento nuovo: aggiornati ${esito.aggiornati} ${
          esito.aggiornati === 1
            ? "evento già presente"
            : "eventi già presenti"
        } con le nuove informazioni${
          esito.duplicati
            ? ` (${esito.duplicati} senza cambiamenti)`
            : ""
        }.`
      : esito.duplicati > 0
      ? `Nessun evento nuovo: ${esito.duplicati} erano già presenti.`
      : messaggioVuoto;

  if (esito.eventi > 0 && blocchiNonLetti > 0) {
    esito.messaggio += ` ${blocchiNonLetti} parti del file non lette: riprova più tardi.`;
  }

  return esito;
}

async function importaEventiDaBrowser({
  env,
  accessToken,
  url,
  frase = ""
}) {
  const urlPulita = pulisciUrlEvento(url);
  const contenuto = await contenutoDaLinkEventi(urlPulita);
  const configGmail = await leggiConfigGmailEventi({
    env,
    accessToken
  });
  const esito = await creaEventiDaContenuto({
    env,
    accessToken,
    contenuto,
    origine: "browser",
    istruzioni: configGmail.istruzioni,
    istruzioniLink: pulisciIstruzioniEventi(frase),
    correzioni: configGmail.correzioni
  });

  return {
    ...esito,
    ok: true,
    tipo: contenuto.tipo,
    url: urlPulita.href
  };
}

/*
 * Controllo della cartella Google Drive salvata: se il contenuto non
 * e' cambiato non chiama l'IA, se e' cambiato crea solo gli eventi
 * nuovi con stato "inAttesa".
 */
async function importaEventiDrive({
  env,
  accessToken,
  cartella,
  forza = true
}) {
  const configGmail = await leggiConfigGmailEventi({
    env,
    accessToken
  });
  const link =
    cartella !== undefined
      ? pulisciLinkCartellaDrive(cartella)
      : configGmail.cartellaDrive;

  if (!link) {
    throw erroreImportBrowser(
      "Incolla e salva il link della cartella Google Drive.",
      400
    );
  }

  try {
    const migrazione = await migraFontiEventi({
      env,
      accessToken
    });

    if (migrazione.aggiornati > 0) {
      console.log(
        `Fonti spostate dal testo: ${migrazione.aggiornati}`
      );
    }
  } catch (erroreMigrazione) {
    console.warn(
      "Migrazione fonti eventi non riuscita:",
      erroreMigrazione.message
    );
  }

  const url = new URL(link);
  const info = analizzaLinkGoogleDrive(url);
  const chiave = info?.id || link;
  const adesso = new Date().toISOString();

  try {
    const contenuto = await contenutoDaLinkGoogleDrive(
      url,
      info
    );
    const impronta =
      contenuto.impronta ||
      (await improntaTestoEventi(contenuto.testo));
    let esito;

    if (
      !forza &&
      configGmail.driveImpronte?.[chiave] === impronta
    ) {
      esito = {
        ok: true,
        tipo: "google-drive",
        url: link,
        trovati: 0,
        eventi: 0,
        duplicati: 0,
        saltati: 0,
        creati: [],
        nessunaNovita: true,
        messaggio:
          "Nessuna novità nella cartella Google Drive."
      };
    } else {
      const impostazioniEventi = await leggiImpostazioniEventi({
        env,
        accessToken
      });
      esito = await creaEventiDaContenuto({
        env,
        accessToken,
        contenuto,
        origine: "drive",
        messaggioVuoto:
          "Nessun evento trovato nei file della cartella.",
        massimoEventi: EVENTI_MASSIMI_DRIVE,
        istruzioni: configGmail.istruzioni,
        correzioni: configGmail.correzioni,
        approvaAutomaticamente:
          impostazioniEventi.approvazioneAutomaticaDrive
      });
      esito.tipo = "google-drive";
      esito.url = link;
      configGmail.driveImpronte = Object.fromEntries(
        Object.entries({
          ...(configGmail.driveImpronte || {}),
          [chiave]: impronta
        }).slice(-DRIVE_IMPRONTE_MASSIME)
      );
    }

    configGmail.cartellaDrive = link;
    configGmail.ultimoControlloDrive = adesso;
    configGmail.ultimoEsitoDrive = esito.messaggio;

    try {
      await salvaConfigGmailEventi({
        env,
        accessToken,
        configurazione: configGmail
      });
    } catch (errore) {
      console.warn(
        "Stato controllo Drive non salvato:",
        errore.message
      );
    }

    esito.ultimoControllo = adesso;
    return esito;
  } catch (errore) {
    configGmail.ultimoControlloDrive = adesso;
    configGmail.ultimoEsitoDrive = `Errore: ${
      errore.message || "controllo non riuscito"
    }`.slice(0, 300);

    try {
      await salvaConfigGmailEventi({
        env,
        accessToken,
        configurazione: configGmail
      });
    } catch (erroreSalvataggio) {
      console.warn(
        "Stato controllo Drive non salvato:",
        erroreSalvataggio.message
      );
    }

    throw errore;
  }
}


/*
 * Legge le newsletter recenti e crea gli eventi trovati con stato
 * "inAttesa". Restituisce un riepilogo per la pagina Centro eventi.
 */
async function importaEventiGmail({
  env,
  accessToken,
  opzioni = {}
}) {
  if (!gmailConfigurato(env)) {
    throw new Error(
      "Gmail non è collegato: mancano i segreti Gmail nel Worker."
    );
  }

  const giorni = Math.min(
    90,
    Math.max(
      1,
      Math.trunc(
        Number(opzioni.giorni) || GIORNI_CONTROLLO_GMAIL
      )
    )
  );
  const massimoMessaggi = Math.min(
    GMAIL_MESSAGGI_MASSIMI,
    Math.max(
      1,
      Math.trunc(
        Number(opzioni.massimoMessaggi) ||
          GMAIL_MESSAGGI_MASSIMI
      )
    )
  );

  const configurazioneIA =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  if (
    !moderazioneDisponibile({
      env,
      configurazione: configurazioneIA
    })
  ) {
    throw new Error(
      "Nessun fornitore IA disponibile: configura una chiave nella Dashboard Community."
    );
  }

  const configGmail = await leggiConfigGmailEventi({
    env,
    accessToken
  });

  if (opzioni.mittenti !== undefined) {
    configGmail.mittenti = ripulisciMittenti(
      opzioni.mittenti
    );
  }

  const { predefinite, personalizzate, eliminate } =
    await leggiCategorieEventiAttive({ env, accessToken });

  const eventiEsistenti = [];

  try {
    const documentiEventi =
      await leggiCollezioneConServiceAccount({
        env,
        accessToken,
        percorso: "eventi"
      });

    documentiEventi.forEach((documento) => {
      const campi = documento.fields || {};
      const id =
        String(documento.name || "").split("/").pop() || "";
      const categorieDoc =
        listaFirestore(campi.categorie) || [];
      const categoriaDoc = String(
        valoreFirestore(campi.categoria) || ""
      ).trim();

      eventiEsistenti.push({
        id,
        titolo: String(
          valoreFirestore(campi.titolo) || ""
        ).trim(),
        data: String(
          valoreFirestore(campi.data) || ""
        ).trim(),
        luogo: String(
          valoreFirestore(campi.luogo) || ""
        ).trim(),
        ora: String(
          valoreFirestore(campi.ora) || ""
        ).trim(),
        oraFine: String(
          valoreFirestore(campi.oraFine) || ""
        ).trim(),
        descrizione: String(
          valoreFirestore(campi.descrizione) || ""
        ).trim(),
        fonte: String(
          valoreFirestore(campi.fonte) || ""
        ).trim(),
        categorie: categorieDoc.length
          ? categorieDoc
          : categoriaDoc
          ? [categoriaDoc]
          : [],
        ripetizioni: ripetizioniDaFirestore(campi.ripetizioni)
      });
    });
  } catch (errore) {
    console.warn(
      "Eventi esistenti non letti:",
      errore.message
    );
  }

  const token = await gmailAccessToken(env);
  const oggi = dataChiaveItalia(new Date());

  const partiQuery = [
    "in:inbox",
    `newer_than:${giorni}d`
  ];
  const mittenti = String(
    configGmail.mittenti || ""
  ).trim();

  if (mittenti) {
    const elencoMittenti = mittenti
      .split(",")
      .filter(Boolean)
      .slice(0, 20);

    if (elencoMittenti.length > 0) {
      partiQuery.push(
        `(${elencoMittenti
          .map((voce) => `from:${voce}`)
          .join(" OR ")})`
      );
    }
  }

  const elencoMessaggi = await gmailChiamata(
    token,
    "messages",
    {
      maxResults: 50,
      q: partiQuery.join(" ")
    }
  );

  const visti = new Set(configGmail.messaggiVisti);
  const candidati = (
    elencoMessaggi.messages || []
  )
    .map((voce) => String(voce.id || ""))
    .filter((id) => id && !visti.has(id));

  const esito = {
    ok: true,
    controllati: 0,
    conEventi: 0,
    eventi: 0,
    aggiornati: 0,
    duplicati: 0,
    saltati: 0,
    creati: []
  };
  const scrittureCategorie = [];
  const scrittureEventi = [];
  const conteggiUso = [];

  const sistema = promptEventiGmail({
    categorie: [...predefinite, ...personalizzate],
    oggi,
    istruzioni: configGmail.istruzioni,
    correzioni: configGmail.correzioni
  });

  let elaborati = 0;

  for (const id of candidati) {
    if (elaborati >= massimoMessaggi) break;

    elaborati += 1;

    let completo = null;

    try {
      completo = await gmailChiamata(
        token,
        `messages/${encodeURIComponent(id)}`,
        { format: "full" }
      );
    } catch (errore) {
      console.warn(
        `Messaggio Gmail ${id} non letto:`,
        errore.message
      );
      esito.saltati += 1;
      continue;
    }

    const intestazioni = completo?.payload || {};
    const da = intestazioneMessaggio(
      intestazioni,
      "from"
    );
    const oggetto = intestazioneMessaggio(
      intestazioni,
      "subject"
    );
    const puoDisiscriversi = intestazioneMessaggio(
      intestazioni,
      "list-unsubscribe"
    );
    const lista = intestazioneMessaggio(
      intestazioni,
      "list-id"
    );
    const precedenza = intestazioneMessaggio(
      intestazioni,
      "precedence"
    ).toLowerCase();
    const newsletter = Boolean(
      puoDisiscriversi ||
        lista ||
        /bulk|list|junk/.test(precedenza)
    );

    /*
     * Senza mittenti indicati leggo solo le newsletter. Gli altri
     * messaggi li segno come visti, cosi' non li ricontrollo.
     */
    if (!mittenti && !newsletter) {
      configGmail.messaggiVisti.push(id);
      esito.saltati += 1;
      continue;
    }

    const testo = corpoTestoMessaggio(completo?.payload);

    if (!testo || testo.length < 40) {
      configGmail.messaggiVisti.push(id);
      esito.saltati += 1;
      continue;
    }

    const contenuto =
      `Email da: ${da.slice(0, 120)}\n` +
      `Oggetto: ${oggetto.slice(0, 200)}\n` +
      `Data email: ${intestazioneMessaggio(
        intestazioni,
        "date"
      ).slice(0, 80)}\n\n` +
      testo;

    let eventiGrezzi = [];

    try {
      const rispostaIA = await generaEventiConIA({
        env,
        accessToken,
        funzione: "Eventi",
        configurazione: configurazioneIA,
        sistema,
        testo: contenuto,
        conteggiUso
      });

      eventiGrezzi = leggiEventiJson(
        rispostaIA.grezzo
      );
    } catch (erroreIA) {
      console.warn(
        `Import eventi: IA non riuscita sul messaggio ${id}:`,
        erroreIA.message
      );
      esito.saltati += 1;
      continue;
    }

    configGmail.messaggiVisti.push(id);
    esito.controllati += 1;

    let creatiPerMessaggio = 0;

    for (const grezzo of eventiGrezzi.slice(
      0,
      EVENTI_MASSIMI_PER_MAIL
    )) {
      const evento =
        normalizzaEventoGrezzo(grezzo);

      if (!evento) continue;

      const esistente = trovaEventoEsistente(
        evento,
        eventiEsistenti
      );

      if (esistente) {
        const aggiorna = calcolaUnioneEvento(
          esistente,
          evento
        );

        if (
          Array.isArray(evento.categorie) &&
          evento.categorie.length > 0
        ) {
          const categorieId = await risolviCategorieEvento({
            nomi: evento.categorie,
            predefinite,
            personalizzate,
            eliminate,
            env,
            accessToken,
            scrittureCategorie
          });
          const prime = [
            ...new Set((categorieId || []).map(String))
          ].sort();
          const seconde = [
            ...new Set((esistente.categorie || []).map(String))
          ].sort();
          const uguali =
            prime.length === seconde.length &&
            prime.every(
              (valore, indice) => valore === seconde[indice]
            );

          if (!uguali) {
            aggiorna.categoria = categorieId[0] || "";
            aggiorna.categorie = categorieId;
          }
        }

        if (Object.keys(aggiorna).length === 0) {
          esito.duplicati += 1;
          continue;
        }

        scrittureEventi.push(
          aggiornaEventoDaUnione({
            env,
            esistente,
            aggiorna,
            adesso: new Date().toISOString()
          })
        );
        esito.aggiornati += 1;
        continue;
      }

      const categorieId = await risolviCategorieEvento({
        nomi: evento.categorie,
        predefinite,
        personalizzate,
        eliminate,
        env,
        accessToken,
        scrittureCategorie
      });
      const posizione = campiPosizioneEventoNonAssegnata();
      const adesso = new Date().toISOString();
      const nuovoId = generaIdFirestore();

      eventiEsistenti.push({
        id: nuovoId,
        titolo: evento.titolo,
        data: evento.data,
        luogo: evento.luogo,
        ora: evento.ora,
      oraFine: evento.oraFine || "",
      prezzo: evento.prezzo || "",
      descrizione: evento.descrizione || "",
      fonte: evento.fonte || "",
      categorie: categorieId,
      ripetizioni: Array.isArray(evento.ripetizioni)
        ? evento.ripetizioni
        : []
    });

      scrittureEventi.push({
        create: {
          name: percorsoDocumentoFirestore(
            env,
            "eventi",
            nuovoId
          ),
          fields: {
            titolo: { stringValue: evento.titolo },
            categoria: { stringValue: categorieId[0] || "" },
            categorie: {
              arrayValue: {
                values: categorieId.map((valore) => ({
                  stringValue: valore
                }))
              }
            },
            data: { stringValue: evento.data },
            ora: { stringValue: evento.ora },
            oraFine: { stringValue: evento.oraFine || "" },
            prezzo: { stringValue: evento.prezzo || "" },
            luogo: { stringValue: evento.luogo },
            luogoLat: posizione.luogoLat,
            luogoLon: posizione.luogoLon,
            luogoNonTrovato: posizione.luogoNonTrovato,
            descrizione: {
              stringValue: evento.descrizione
            },
            fonte: { stringValue: evento.fonte || "" },
            ripetizioni: campiRipetizioniFirestore(
              evento.ripetizioni
            ),
            stato: { stringValue: "inAttesa" },
            origine: { stringValue: "gmail" },
            messaggioId: { stringValue: id },
            mittente: {
              stringValue: da
                .replace(/<[^>]*>/g, "")
                .trim()
                .slice(0, 120)
            },
            createdAt: { stringValue: adesso },
            updatedAt: { stringValue: adesso }
          }
        }
      });

      esito.creati.push({
        titolo: evento.titolo,
        data: evento.data
      });
      creatiPerMessaggio += 1;
    }

    if (creatiPerMessaggio > 0) {
      esito.conEventi += 1;
    }
  }

  if (
    scrittureCategorie.length > 0 ||
    scrittureEventi.length > 0
  ) {
    await eseguiCommitFirestore({
      env,
      accessToken,
      scritture: [...scrittureCategorie, ...scrittureEventi]
    });
  }

  await registraUsoAIConConteggi({
    env,
    accessToken,
    voci: conteggiUso
  });

  esito.eventi = esito.creati.length;

  let riepilogo =
    `Messaggi controllati: ${esito.controllati}. ` +
    `Eventi trovati: ${esito.eventi}.`;

  if (esito.duplicati > 0) {
    riepilogo += ` Già presenti: ${esito.duplicati}.`;
  }

  if (esito.aggiornati > 0) {
    riepilogo += ` Uniti con le nuove informazioni: ${esito.aggiornati}.`;
  }

  configGmail.ultimoControllo =
    new Date().toISOString();
  configGmail.ultimoEsito = riepilogo;
  configGmail.messaggiVisti =
    configGmail.messaggiVisti.slice(
      -GMAIL_MESSAGGI_VISTI_MASSIMI
    );

  try {
    await salvaConfigGmailEventi({
      env,
      accessToken,
      configurazione: configGmail
    });
  } catch (errore) {
    console.warn(
      "Stato import Gmail non salvato:",
      errore.message
    );
  }

  esito.messaggio = riepilogo;
  esito.ultimoControllo = configGmail.ultimoControllo;

  return esito;
}

/* Ora locale italiana (0-23) di un istante. */
function oraItalia(adesso = new Date()) {
  const parti = new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSO_ITALIA,
    hour: "2-digit",
    hourCycle: "h23"
  }).formatToParts(adesso);

  return Number(
    parti.find((parte) => parte.type === "hour")?.value
  );
}

/*
 * Controllo automatico della cartella Drive: ogni giorno alle 8 (ora
 * italiana). Il cron del Worker scatta ogni ora: qui si guarda l'ora
 * italiana e si controlla una sola volta al giorno. Se il cron salta
 * le 8, il controllo recupera alla prima esecuzione utile. Ogni volta
 * si rilegge tutto il file Excel, senza saltarlo.
 */
async function importaEventiDriveAutomatica(env) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );
  const accessToken = await ottieniAccessToken(
    serviceAccount
  );
  const configGmail = await leggiConfigGmailEventi({
    env,
    accessToken
  });

  if (!configGmail.cartellaDrive) return;

  const adesso = new Date();

  if (oraItalia(adesso) < ORA_CONTROLLO_DRIVE) return;

  const oggi = dataChiaveItalia(adesso);
  const ultimo = Date.parse(
    configGmail.ultimoControlloDrive || ""
  );

  if (
    Number.isFinite(ultimo) &&
    dataChiaveItalia(new Date(ultimo)) === oggi
  ) {
    return;
  }

  const configurazioneIA =
    await leggiConfigurazioneModerazione({
      env,
      accessToken
    });

  if (
    !moderazioneDisponibile({
      env,
      configurazione: configurazioneIA
    })
  ) {
    return;
  }

  await importaEventiDrive({
    env,
    accessToken,
    forza: true
  });
}

/*
 * Controllo giornaliero automatico: solo la cartella Google Drive.
 * Gmail si controlla solo a mano dal Centro eventi.
 */
async function eseguiControlliAutomaticiEventi(env) {
  try {
    await importaEventiDriveAutomatica(env);
  } catch (errore) {
    console.error(
      "Errore controllo automatico Drive:",
      errore
    );
  }
}

/* ------------------------------------------------------------------ *
 * Pulizia automatica degli eventi passati
 * ------------------------------------------------------------------ */

const FUSO_EVENTI = "Europe/Rome";

function minutiDaOraEvento(valore) {
  const trovata = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(
    String(valore || "").trim()
  );

  if (!trovata) return null;

  return Number(trovata[1]) * 60 + Number(trovata[2]);
}

/* Giorno successivo a una data YYYY-MM-DD. */
function giornoDopoIso(isoData) {
  const trovata = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(isoData || "")
  );

  if (!trovata) return "";

  const data = new Date(
    Date.UTC(
      Number(trovata[1]),
      Number(trovata[2]) - 1,
      Number(trovata[3]) + 1
    )
  );

  return data.toISOString().slice(0, 10);
}

/* Istante UTC di una data e di un'ora locali italiane. */
function istanteItalia(isoData, ore, minuti) {
  const partiData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(isoData || "")
  );

  if (!partiData) return null;

  const anno = Number(partiData[1]);
  const mese = Number(partiData[2]);
  const giorno = Number(partiData[3]);
  const fittizio = Date.UTC(
    anno,
    mese - 1,
    giorno,
    ore || 0,
    minuti || 0
  );
  const pezzi = new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSO_EVENTI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(fittizio));
  const prendi = (tipo) =>
    Number(
      pezzi.find((parte) => parte.type === tipo)?.value
    );
  const comeUtc = Date.UTC(
    prendi("year"),
    prendi("month") - 1,
    prendi("day"),
    prendi("hour") % 24,
    prendi("minute")
  );
  const scarto = comeUtc - fittizio;

  return new Date(fittizio - scarto);
}

/*
 * Un evento senza ripetizioni e' finito quando:
 * - c'e' l'ora di fine: dopo quell'ora (se non e' dopo l'inizio, il
 *   giorno seguente);
 * - c'e' solo l'ora di inizio: dopo 6 ore dall'inizio, e comunque non
 *   prima della mezzanotte;
 * - non c'e' l'ora: dopo la fine del giorno dell'evento.
 */
function eventoPassato(evento, adesso = new Date()) {
  if (!evento) return false;

  const ripetizioni = Array.isArray(evento.ripetizioni)
    ? evento.ripetizioni
    : [];

  /* Le ripetizioni non si eliminano mai da soli. */
  if (ripetizioni.length > 0) return false;

  const data = String(evento.data || "").trim();
  const inizioMinuti = minutiDaOraEvento(evento.ora);
  const fineMinuti = minutiDaOraEvento(evento.oraFine);
  const inizioGiorno = istanteItalia(data, 0, 0);

  if (!inizioGiorno) return false;

  const fineGiorno = new Date(
    inizioGiorno.getTime() + 24 * 60 * 60 * 1000
  );
  let limite = fineGiorno;

  if (fineMinuti !== null) {
    let fine = istanteItalia(
      data,
      Math.floor(fineMinuti / 60),
      fineMinuti % 60
    );

    if (fine && inizioMinuti !== null) {
      const inizio = istanteItalia(
        data,
        Math.floor(inizioMinuti / 60),
        inizioMinuti % 60
      );

      if (inizio && fine.getTime() <= inizio.getTime()) {
        fine = new Date(fine.getTime() + 24 * 60 * 60 * 1000);
      }
    } else if (fine && fineMinuti < 6 * 60) {
      /* Solo l'ora di fine, dopo mezzanotte. */
      fine = new Date(fine.getTime() + 24 * 60 * 60 * 1000);
    }

    if (fine) limite = fine;
  } else if (inizioMinuti !== null) {
    const inizio = istanteItalia(
      data,
      Math.floor(inizioMinuti / 60),
      inizioMinuti % 60
    );

    if (inizio) {
      const dopoSeiOre = new Date(
        inizio.getTime() + 6 * 60 * 60 * 1000
      );

      limite =
        dopoSeiOre.getTime() > fineGiorno.getTime()
          ? dopoSeiOre
          : fineGiorno;
    }
  }

  /*
   * La giornata degli eventi comincia alle 5 del mattino: nessun
   * evento si elimina prima delle 5 del giorno dopo la sua data,
   * cosi' resta visibile a chi fa serata oltre la mezzanotte.
   */
  const cinqueDelGiornoDopo = istanteItalia(
    giornoDopoIso(data),
    5,
    0
  );

  if (
    cinqueDelGiornoDopo &&
    limite.getTime() < cinqueDelGiornoDopo.getTime()
  ) {
    limite = cinqueDelGiornoDopo;
  }

  return adesso.getTime() >= limite.getTime();
}

async function pulisciEventiPassati({
  env,
  accessToken,
  adesso = new Date()
}) {
  /*
   * Gli eventi stanno nella cache D1: il cron orario non rilegge piu'
   * tutta la raccolta da Firestore a ogni giro.
   */
  const documenti = await leggiCollezioneConServiceAccount({
    env,
    accessToken,
    percorso: "eventi"
  });

  const scritture = [];
  const eliminati = [];

  for (const documento of Array.isArray(documenti)
    ? documenti
    : []) {
    const fields = documento.fields || {};
    const evento = {
      titolo: valoreFirestore(fields.titolo) || "",
      data: valoreFirestore(fields.data) || "",
      ora: valoreFirestore(fields.ora) || "",
      oraFine: valoreFirestore(fields.oraFine) || "",
      ripetizioni:
        fields.ripetizioni?.arrayValue?.values || []
    };

    if (!eventoPassato(evento, adesso)) continue;

    const nome = String(documento.name || "");
    const percorso = nome.split("/documents/")[1];

    if (!percorso) continue;

    scritture.push({ delete: nome });
    eliminati.push(evento.titolo);
  }

  for (let inizio = 0; inizio < scritture.length; inizio += 400) {
    await eseguiCommitFirestore({
      env,
      accessToken,
      scritture: scritture.slice(inizio, inizio + 400)
    });
  }

  return {
    controllati: Array.isArray(documenti) ? documenti.length : 0,
    eliminati: eliminati.length,
    titoli: eliminati
  };
}

async function pulisciEventiPassatiAutomatico(env) {
  try {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );
    const accessToken = await ottieniAccessToken(
      serviceAccount
    );
    const esito = await pulisciEventiPassati({
      env,
      accessToken
    });

    if (esito.eliminati > 0) {
      console.log(
        `Eventi passati eliminati: ${esito.eliminati}`
      );
    }

    const migrazione = await migraFontiEventi({
      env,
      accessToken
    });

    if (migrazione.aggiornati > 0) {
      console.log(
        `Fonti spostate dal testo: ${migrazione.aggiornati}`
      );
    }
  } catch (errore) {
    console.error(
      "Errore pulizia eventi passati:",
      errore
    );
  }
}

/* ------------------------------------------------------------------ *
 * Consumi e limiti dei servizi per la Panoramica (solo admin)
 * ------------------------------------------------------------------ */

function numeroIt(valore) {
  const numero = Math.round(Number(valore) || 0);
  return String(numero).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    "."
  );
}

function decimaliIt(valore, cifre = 1) {
  return Number(valore || 0)
    .toFixed(cifre)
    .replace(".", ",");
}

function formattaByteIt(valore) {
  const byte = Math.max(0, Number(valore) || 0);

  if (byte >= 1024 * 1024 * 1024) {
    return `${decimaliIt(byte / (1024 * 1024 * 1024), 2)} GB`;
  }
  if (byte >= 1024 * 1024) {
    return `${decimaliIt(byte / (1024 * 1024))} MB`;
  }
  if (byte >= 1024) {
    return `${numeroIt(byte / 1024)} KB`;
  }

  return `${numeroIt(byte)} B`;
}

async function statisticheCloudflare({ env, accessToken }) {
  const vuoto = {
    ok: false,
    worker: { richieste: 0, errori: 0, script: "" },
    ai: {
      neuroni: 0,
      chiamate: 0,
      modello: "",
      resetAt: new Date(fineGiornoUtc()).toISOString()
    }
  };

  try {
    let cfAccountId = String(
      env.CLOUDFLARE_ACCOUNT_ID || ""
    ).trim();
    let cfApiToken = String(
      env.CLOUDFLARE_API_TOKEN || ""
    ).trim();

    try {
      const configurazione =
        await leggiConfigurazioneModerazione({
          env,
          accessToken
        });

      if (!cfAccountId) {
        cfAccountId = String(
          configurazione.cfAccountId || ""
        ).trim();
      }
      if (!cfApiToken) {
        cfApiToken = String(
          configurazione.cfApiToken || ""
        ).trim();
      }
    } catch (erroreConfig) {
      /* Si usa quello che c'e' nell'ambiente. */
    }

    if (!cfAccountId || !cfApiToken) return vuoto;

    const adesso = new Date();
    const oggi = adesso.toISOString().slice(0, 10);
    const inizioGiorno = `${oggi}T00:00:00Z`;
    const fineAdesso = adesso
      .toISOString()
      .replace(/\.\d{3}Z$/, "Z");
    /*
     * Stesso periodo per Worker e Workers AI: dal principio del giorno
     * UTC a ora. La quota gratuita di Workers AI si azzera a mezzanotte
     * UTC (in Italia alle 01:00).
     */
    const query =
      "query { viewer { accounts(filter: {accountTag: \"" +
      cfAccountId.replace(/[^a-zA-Z0-9]/g, "") +
      "\"}) { workersInvocationsAdaptive(limit: 100, filter: {date_geq: \"" +
      oggi +
      "\", date_leq: \"" +
      oggi +
      "\"}) { sum { requests errors subrequests } dimensions { scriptName } } aiInferenceAdaptiveGroups(limit: 10, filter: {datetime_geq: \"" +
      inizioGiorno +
      "\", datetime_leq: \"" +
      fineAdesso +
      "\"}, orderBy: [sum_totalNeurons_DESC]) { count sum { totalNeurons } dimensions { modelId } } } } }";
    const risposta = await fetch(
      "https://api.cloudflare.com/client/v4/graphql",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfApiToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ query })
      }
    );
    const dati = await risposta.json().catch(() => null);
    const account =
      dati?.data?.viewer?.accounts?.[0];

    if (!risposta.ok || !account) return vuoto;

    const workers = Array.isArray(
      account.workersInvocationsAdaptive
    )
      ? account.workersInvocationsAdaptive
      : [];
    const richieste = workers.reduce(
      (totale, voce) =>
        totale + (Number(voce?.sum?.requests) || 0),
      0
    );
    const errori = workers.reduce(
      (totale, voce) =>
        totale + (Number(voce?.sum?.errors) || 0),
      0
    );
    const script =
      workers
        .slice()
        .sort(
          (primo, secondo) =>
            (Number(secondo?.sum?.requests) || 0) -
            (Number(primo?.sum?.requests) || 0)
        )[0]?.dimensions?.scriptName || "";
    const ai = Array.isArray(
      account.aiInferenceAdaptiveGroups
    )
      ? account.aiInferenceAdaptiveGroups
      : [];
    const neuroni = ai.reduce(
      (totale, voce) =>
        totale +
        (Number(voce?.sum?.totalNeurons) || 0),
      0
    );
    const chiamate = ai.reduce(
      (totale, voce) =>
        totale + (Number(voce?.count) || 0),
      0
    );

    return {
      ok: true,
      worker: { richieste, errori, script },
      ai: {
        neuroni,
        chiamate,
        modello:
          ai[0]?.dimensions?.modelId || "",
        resetAt: new Date(fineGiornoUtc()).toISOString()
      }
    };
  } catch (errore) {
    console.warn(
      "Statistiche Cloudflare non lette:",
      errore.message
    );
    return vuoto;
  }
}

async function statisticheFirebase({ env, accessToken }) {
  try {
    const base =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/`;
    const rispostaElenco = await fetch(
      `${base}documents:listCollectionIds`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ pageSize: 100 })
      }
    );
    const datiElenco = await rispostaElenco
      .json()
      .catch(() => null);
    const collezioni = Array.isArray(
      datiElenco?.collectionIds
    )
      ? datiElenco.collectionIds
      : [];
    const conteggi = await Promise.all(
      collezioni.map(async (nome) => {
        try {
          const risposta = await fetch(
            `${base}documents:runAggregationQuery`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                structuredAggregationQuery: {
                  structuredQuery: {
                    from: [{ collectionId: nome }]
                  },
                  aggregations: [
                    {
                      count: { upTo: 1000000 },
                      alias: "n"
                    }
                  ]
                }
              })
            }
          );
          const dati = await risposta
            .json()
            .catch(() => null);
          const campo =
            dati?.[0]?.result?.aggregateFields?.n;
          const valore =
            Number(
              campo?.integerValue ??
                campo?.doubleValue ??
                0
            ) || 0;

          return { nome, documenti: valore };
        } catch (errore) {
          return { nome, documenti: 0 };
        }
      })
    );

    conteggi.sort(
      (primo, secondo) =>
        secondo.documenti - primo.documenti
    );

    return {
      ok: true,
      documenti: conteggi.reduce(
        (totale, voce) => totale + voce.documenti,
        0
      ),
      collezioni: conteggi.filter(
        (voce) => voce.documenti > 0
      ),
      top: conteggi[0] || null
    };
  } catch (errore) {
    console.warn(
      "Statistiche Firebase non lette:",
      errore.message
    );
    return { ok: false };
  }
}

async function statisticheSupabase({ env }) {
  try {
    const token = String(
      env.SUPABASE_ACCESS_TOKEN || ""
    ).trim();
    const progetto = String(
      env.SUPABASE_PROJECT_ID || ""
    ).trim();

    if (!token || !progetto) return { ok: false };

    const intestazioni = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    };
    const eseguiSql = async (query) => {
      const risposta = await fetch(
        `https://api.supabase.com/v1/projects/${progetto}/database/query`,
        {
          method: "POST",
          headers: intestazioni,
          body: JSON.stringify({ query })
        }
      );

      if (!risposta.ok) {
        throw new Error(
          `Supabase SQL ha risposto ${risposta.status}.`
        );
      }

      return risposta.json();
    };
    const [dimensione, tabelle] = await Promise.all([
      eseguiSql(
        "select pg_database_size(current_database()) as bytes"
      ),
      eseguiSql(
        "select relname as name, pg_total_relation_size(relid) as bytes, n_live_tup as rows from pg_stat_user_tables where schemaname = 'public' order by pg_total_relation_size(relid) desc limit 10"
      )
    ]);
    const dbBytes =
      Number(dimensione?.[0]?.bytes) || 0;
    const elencoTabelle = (
      Array.isArray(tabelle) ? tabelle : []
    )
      .map((voce) => ({
        nome: String(voce.name || ""),
        bytes: Number(voce.bytes) || 0,
        righe: Number(voce.rows) || 0
      }))
      .filter((voce) => voce.nome)
      .sort((primo, secondo) => secondo.bytes - primo.bytes);
    let richieste = 0;

    try {
      const risposta = await fetch(
        `https://api.supabase.com/v1/projects/${progetto}/analytics/endpoints/usage.api-counts?interval=1day`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const dati = await risposta.json().catch(() => null);
      const righe = Array.isArray(dati?.result)
        ? dati.result
        : [];

      richieste = righe.reduce(
        (totale, voce) =>
          totale +
          (Number(voce.total_rest_requests) || 0) +
          (Number(voce.total_auth_requests) || 0) +
          (Number(voce.total_storage_requests) || 0) +
          (Number(voce.total_realtime_requests) || 0),
        0
      );
    } catch (erroreRichieste) {
      /* Le richieste API restano a zero. */
    }

    return {
      ok: true,
      dbBytes,
      tabelle: elencoTabelle,
      richieste24h: richieste
    };
  } catch (errore) {
    console.warn(
      "Statistiche Supabase non lette:",
      errore.message
    );
    return { ok: false };
  }
}

const NOMI_FORNITORI_IA = {
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
  hugging_face: "Hugging Face",
  workers_ai: "Workers AI",
  openai: "OpenAI",
  altro: "Altro"
};

const NOMI_FUNZIONI_IA = {
  moderazione: "Moderazione",
  eventi: "Ricerca eventi",
  instagram: "Instagram",
  luoghi_eventi: "Luoghi eventi",
  verifica_automatica: "Verifica automatica",
  altro: "Altro"
};

function classificaContatori(mappa, nomi) {
  return Object.entries(mappa || {})
    .map(([chiave, valore]) => ({
      nome:
        nomi[chiave] ||
        chiave.replace(/_/g, " "),
      valore: Number(valore) || 0
    }))
    .sort((primo, secondo) => secondo.valore - primo.valore);
}

async function statisticheAI({ env, accessToken }) {
  let chiamate = 0;
  let fornitori = [];
  let funzioni = [];
  let esiti = {};
  let configurati = [];
  let inPausa = {};
  let modelli = {};
  let ultimoFornitore = "";
  let ultimaFunzione = "";
  let ultimoEsito = "";
  let ultimaChiamata = "";

  try {
    const giorno = dataChiaveItalia(new Date());
    const documento =
      await leggiDocumentoConServiceAccount({
        env,
        accessToken,
        percorso: `usageAI/${giorno}`
      }).catch(() => null);
    const fields = documento?.fields || {};

    chiamate = Number(valoreFirestore(fields.totale)) || 0;
    fornitori = classificaContatori(
      leggiMappaContatoriFirestore(fields.perFornitore),
      NOMI_FORNITORI_IA
    );
    funzioni = classificaContatori(
      leggiMappaContatoriFirestore(fields.perFunzione),
      NOMI_FUNZIONI_IA
    );
    esiti = leggiMappaContatoriFirestore(fields.perEsito);
    ultimoFornitore = String(
      valoreFirestore(fields.ultimoFornitore) || ""
    );
    ultimaFunzione = String(
      valoreFirestore(fields.ultimaFunzione) || ""
    );
    ultimoEsito = String(
      valoreFirestore(fields.ultimoEsito) || ""
    );
    ultimaChiamata = String(
      valoreFirestore(fields.ultimaChiamata) || ""
    );
  } catch (errore) {
    /* Restano i valori vuoti. */
  }

  try {
    const configurazione =
      await leggiConfigurazioneModerazione({
        env,
        accessToken
      });

    if (configurazione.chiave) configurati.push("Gemini");
    if (configurazione.chiaveGroq) configurati.push("Groq");
    if (configurazione.chiaveOpenrouter) {
      configurati.push("OpenRouter");
    }
    if (configurazione.chiaveHuggingface) {
      configurati.push("Hugging Face");
    }
    if (workersAiPronto(env, configurazione)) {
      configurati.push("Workers AI");
    }

    inPausa = configurazione.fornitoriInPausa || {};
    modelli = {
      gemini: configurazione.modello || "",
      groq: configurazione.modelloGroq || "",
      openrouter: configurazione.modelloOpenrouter || "",
      huggingface: configurazione.modelloHuggingface || "",
      workers_ai: MODELLI_WORKERS_AI[0]
    };
  } catch (errore) {
    /* Nessun fornitore elencato. */
  }

  return {
    chiamate,
    successi: Number(esiti.ok) || 0,
    errori: Number(esiti.errore) || 0,
    fornitori,
    funzioni,
    configurati,
    inPausa,
    modelli,
    ultimoFornitore,
    ultimaFunzione,
    ultimoEsito,
    ultimaChiamata
  };
}


/*
 * Consumi dei servizi e avvisi agli admin.
 *
 * Ogni voce con un limite del piano gratuito ha valore, limite,
 * percentuale e livello (ok / attenzione / critico). Le letture,
 * scritture ed eliminazioni Firestore sono contate dal Worker su D1.
 */
function voceConsumo({
  chiave = "",
  nome,
  valore = null,
  limite = null,
  unita = "",
  testo = "",
  nota = "",
  stato = ""
}) {
  const numero = Number(valore);
  const haValore =
    valore !== null &&
    valore !== undefined &&
    Number.isFinite(numero);
  const limiteNumero = Number(limite);
  const haLimite = Number.isFinite(limiteNumero) && limiteNumero > 0;
  const percentuale =
    haValore && haLimite
      ? Math.min(100, Math.round((numero / limiteNumero) * 100))
      : null;
  const esaurito = haValore && haLimite && numero >= limiteNumero;
  const livello =
    percentuale === null
      ? "info"
      : percentuale >= 95
      ? "critico"
      : percentuale >= 80
      ? "attenzione"
      : "ok";

  return {
    chiave,
    nome,
    valore: haValore ? numero : null,
    limite: haLimite ? limiteNumero : null,
    unita,
    testo,
    percentuale,
    livello,
    esaurito,
    residuo:
      haValore && haLimite
        ? Math.max(0, limiteNumero - numero)
        : null,
    stato,
    nota
  };
}

async function calcolaConsumiServizi({ env, accessToken }) {
  const cloudflare = await statisticheCloudflare({
    env,
    accessToken
  });
  const [firebase, supabase, ai, usoFirestore] = await Promise.all([
    statisticheFirebase({ env, accessToken }).catch(() => ({ ok: false })),
    statisticheSupabase({ env }).catch(() => ({ ok: false })),
    statisticheAI({ env, accessToken }).catch(() => ({
      chiamate: 0,
      successi: 0,
      errori: 0,
      fornitori: [],
      funzioni: [],
      configurati: [],
      inPausa: {},
      modelli: {}
    })),
    leggiUsoFirestore(env)
  ]);
  const servizi = [];

  /* Cloudflare */
  {
    const consumo = [];

    if (cloudflare.ok) {
      consumo.push(
        voceConsumo({
          chiave: "worker_richieste",
          nome: "Worker",
          valore: cloudflare.worker.richieste,
          limite: 100000,
          unita: "richieste",
          testo: `${numeroIt(cloudflare.worker.richieste)} di 100.000 richieste oggi`,
          nota: "Richieste giornaliere del Worker"
        })
      );
    } else {
      consumo.push(
        voceConsumo({
          chiave: "cloudflare",
          nome: "Cloudflare",
          testo: "Dati non disponibili"
        })
      );
    }

    const top = [];

    if (cloudflare.ok && cloudflare.worker.richieste > 0) {
      top.push(
        `Worker ${cloudflare.worker.script || ""}: ${numeroIt(
          cloudflare.worker.richieste
        )} richieste`
      );
    }

    servizi.push({
      id: "cloudflare",
      nome: "Cloudflare",
      icona: "☁️",
      piano: "Piano gratuito",
      ok: cloudflare.ok,
      consumo,
      limiti: [
        "100.000 richieste Worker al giorno",
        "L'AI di Cloudflare è nella sezione 🤖 AI, una volta sola"
      ],
      top: top.join(" · ") || "Nessun consumo registrato oggi"
    });
  }

  /* Firebase */
  {
    const consumo = [];

    consumo.push(
      voceConsumo({
        chiave: "documenti",
        nome: "Documenti salvati",
        valore: firebase.ok ? firebase.documenti : null,
        unita: "documenti",
        testo: firebase.ok
          ? `${numeroIt(firebase.documenti)} documenti salvati su Firestore`
          : "Documenti salvati: dati non disponibili",
        nota: "Archivio Firestore: limite gratuito 1 GiB"
      })
    );
    consumo.push(
      voceConsumo({
        chiave: "letture",
        nome: "Letture Firestore",
        valore: usoFirestore.letture,
        limite: 50000,
        unita: "letture",
        testo: `${numeroIt(usoFirestore.letture)} di 50.000 letture oggi`,
        nota: "Letture Firestore fatte dal Worker; quelle servite dalla cache D1 sono a parte"
      })
    );
    consumo.push(
      voceConsumo({
        chiave: "scritture",
        nome: "Scritture Firestore",
        valore: usoFirestore.scritture,
        limite: 20000,
        unita: "scritture",
        testo: `${numeroIt(usoFirestore.scritture)} di 20.000 scritture oggi`
      })
    );
    consumo.push(
      voceConsumo({
        chiave: "eliminazioni",
        nome: "Eliminazioni Firestore",
        valore: usoFirestore.eliminazioni,
        limite: 20000,
        unita: "eliminazioni",
        testo: `${numeroIt(usoFirestore.eliminazioni)} di 20.000 eliminazioni oggi`
      })
    );
    consumo.push(
      voceConsumo({
        chiave: "cache",
        nome: "Letture dalla cache D1",
        valore: usoFirestore.lettureCache,
        unita: "documenti",
        testo: `${numeroIt(usoFirestore.lettureCache)} documenti serviti dalla cache oggi`,
        nota: "Le letture dalla cache non consumano quota Firestore"
      })
    );

    const fontiLetture = Object.entries(
      usoFirestore.fonti || {}
    )
      .sort((primo, secondo) => secondo[1] - primo[1])
      .slice(0, 5)
      .map(
        ([nomeFonte, valoreFonte]) =>
          `${String(nomeFonte).replace(/_/g, " ")} ${numeroIt(
            valoreFonte
          )}`
      )
      .join(" · ");

    if (fontiLetture) {
      consumo.push(
        voceConsumo({
          chiave: "fonti_letture",
          nome: "Principali letture Firestore",
          testo: fontiLetture,
          nota: "Ripartizione per collezione delle letture fatte dal Worker oggi"
        })
      );
    }

    servizi.push({
      id: "firebase",
      nome: "Firebase",
      icona: "🔥",
      piano: "Quota gratuita",
      ok: true,
      consumo,
      limiti: [
        "1 GiB di archivio Firestore",
        "50.000 letture, 20.000 scritture, 20.000 eliminazioni al giorno",
        "Letture, scritture ed eliminazioni fatte dal Worker sono contate qui"
      ],
      top:
        firebase.ok && firebase.top
          ? `${firebase.top.nome} (${numeroIt(firebase.top.documenti)} documenti)`
          : "Nessun dato disponibile"
    });
  }

  /* Supabase */
  {
    const consumo = [];

    if (supabase.ok) {
      consumo.push(
        voceConsumo({
          chiave: "database",
          nome: "Database",
          valore: supabase.dbBytes,
          limite: 500 * 1024 * 1024,
          unita: "byte",
          testo: `${formattaByteIt(supabase.dbBytes)} di 500 MB usati`,
          nota: "Spazio occupato dal database Supabase"
        })
      );
      consumo.push(
        voceConsumo({
          chiave: "api",
          nome: "API",
          valore: supabase.richieste24h,
          unita: "richieste",
          testo: `${numeroIt(supabase.richieste24h)} richieste nelle ultime 24 ore`,
          nota: "Il traffico gratuito è 5 GB al mese"
        })
      );
    } else {
      consumo.push(
        voceConsumo({
          chiave: "database",
          nome: "Database",
          testo: "Dati non disponibili"
        })
      );
    }

    const tabellaTop =
      supabase.ok && supabase.tabelle?.[0]
        ? supabase.tabelle[0]
        : null;

    servizi.push({
      id: "supabase",
      nome: "Supabase",
      icona: "🗄️",
      piano: "Piano gratuito",
      ok: supabase.ok,
      consumo,
      limiti: [
        "500 MB di database",
        "5 GB di traffico al mese",
        "50.000 utenti attivi al mese"
      ],
      top: tabellaTop
        ? `${tabellaTop.nome} (${formattaByteIt(
            tabellaTop.bytes
          )}, ${numeroIt(tabellaTop.righe)} righe)`
        : "Nessun dato disponibile"
    });
  }

  /* AI */
  {
    const oraBreve = (iso) => {
      const data = new Date(iso || "");

      if (Number.isNaN(data.getTime())) return "";

      return new Intl.DateTimeFormat("it-IT", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        minute: "2-digit"
      }).format(data);
    };
    const pausaAttiva = (chiave) => {
      const pausa = ai.inPausa?.[chiave];

      if (!pausa) return null;

      const finoA = Date.parse(pausa.finoA || "");

      return Number.isFinite(finoA) && finoA > Date.now()
        ? pausa
        : null;
    };
    const chiamateFornitore = (nome) => {
      const trovato = (ai.fornitori || []).find(
        (voce) =>
          String(voce.nome || "").toLowerCase() ===
          nome.toLowerCase()
      );

      return trovato ? Number(trovato.valore) || 0 : 0;
    };
    const modelloCorto = (valore) =>
      String(valore || "").split("/").filter(Boolean).pop() || "";
    const consumo = [
      voceConsumo({
        chiave: "chiamate_ia",
        nome: "Chiamate IA (Spotted)",
        valore: ai.chiamate,
        unita: "chiamate",
        testo: `${numeroIt(ai.chiamate)} chiamate oggi · ${numeroIt(ai.successi)} riuscite · ${numeroIt(ai.errori)} errori`,
        nota: "Oggi ora italiana · tutti i tentativi del Worker Spotted Bologna, compresi verifica automatica e fallimenti"
      })
    ];

    if (cloudflare.ok) {
      const pausaWorkers = pausaAttiva("workers_ai");
      const esaurito =
        cloudflare.ai.neuroni >= 10000;

      consumo.push(
        voceConsumo({
          chiave: "workers_ai_neuroni",
          nome: "Cloudflare AI (Workers AI)",
          valore: cloudflare.ai.neuroni,
          limite: 10000,
          unita: "neuroni",
          testo: `${decimaliIt(cloudflare.ai.neuroni)} di 10.000 neuroni oggi (UTC) · ${numeroIt(cloudflare.ai.chiamate)} chiamate`,
          nota: `Quota dell'intero account Cloudflare, non solo Spotted · giorno UTC (reset ufficiale alle ${oraBreve(cloudflare.ai.resetAt)} in Italia)${
            esaurito ? " · quota esaurita" : ""
          }${
            pausaWorkers
              ? ` · in pausa fino alle ${oraBreve(pausaWorkers.finoA)}`
              : ""
          }`,
          stato: pausaWorkers
            ? "in-pausa"
            : esaurito
            ? "esaurito"
            : "pronto"
        })
      );
    } else {
      consumo.push(
        voceConsumo({
          chiave: "workers_ai_neuroni",
          nome: "Cloudflare AI (Workers AI)",
          testo: "Dati Cloudflare non disponibili",
          nota: "Controlla il token API Cloudflare"
        })
      );
    }

    const fornitori = [
      { chiave: "gemini", nome: "Gemini" },
      { chiave: "groq", nome: "Groq" },
      { chiave: "openrouter", nome: "OpenRouter" },
      { chiave: "huggingface", nome: "Hugging Face" }
    ];

    for (const fornitore of fornitori) {
      const chiamate = chiamateFornitore(fornitore.nome);
      const modello = modelloCorto(
        ai.modelli?.[fornitore.chiave]
      );
      const attivo = (ai.configurati || []).includes(
        fornitore.nome
      );
      const pausa = pausaAttiva(fornitore.chiave);
      const parti = [];

      if (!attivo) {
        parti.push("Non configurato");
      } else if (pausa) {
        parti.push(
          `In pausa fino alle ${oraBreve(pausa.finoA)}${
            pausa.motivo ? ` · ${pausa.motivo}` : ""
          }`
        );
      } else {
        parti.push("Pronto");
      }
      if (modello) parti.push(`Modello: ${modello}`);
      parti.push("Chiamate registrate dal Worker Spotted");

      consumo.push(
        voceConsumo({
          chiave: `${fornitore.chiave}_chiamate`,
          nome: fornitore.nome,
          valore: chiamate,
          unita: "chiamate",
          testo: `${numeroIt(chiamate)} chiamate oggi`,
          nota: parti.join(" · "),
          stato: !attivo
            ? "non-configurato"
            : pausa
            ? "in-pausa"
            : "pronto"
        })
      );
    }

    const topAI = [];

    if (ai.funzioni?.[0]) {
      topAI.push(
        `Più usata: ${ai.funzioni[0].nome} (${numeroIt(
          ai.funzioni[0].valore
        )} chiamate)`
      );
    }

    const fornitoriConChiamate = (ai.fornitori || []).filter(
      (voce) => (Number(voce.valore) || 0) > 0
    );

    if (fornitoriConChiamate.length > 0) {
      topAI.push(
        `Spotted: ${fornitoriConChiamate
          .map(
            (voce) =>
              `${voce.nome} ${numeroIt(voce.valore)}`
          )
          .join(", ")}`
      );
    }

    if (ai.ultimoFornitore) {
      topAI.push(
        `Ultima: ${ai.ultimoFornitore}${
          ai.ultimaFunzione ? ` · ${ai.ultimaFunzione}` : ""
        }${ai.ultimoEsito === "errore" ? " (errore)" : ""}`
      );
    } else if (cloudflare.ok && cloudflare.ai.chiamate > 0) {
      topAI.push(
        `Cloudflare AI (account): ${numeroIt(cloudflare.ai.chiamate)} chiamate`
      );
    }

    const inPausa = ORDINE_FORNITORI_IA
      .filter((chiave) => pausaAttiva(chiave))
      .map(
        (chiave) =>
          `${NOMI_FORNITORI_IA_CHIAVE[chiave]} fino alle ${oraBreve(
            ai.inPausa[chiave].finoA
          )}`
      );

    servizi.push({
      id: "ai",
      nome: "AI",
      icona: "🤖",
      piano: "Fornitori gratuiti · failover automatico",
      ok: true,
      consumo,
      limiti: [
        "Cloudflare AI (Workers AI): 10.000 neuroni al giorno per l'intero account; il contatore segue il giorno UTC (reset ufficiale a mezzanotte UTC, 01:00 in Italia)",
        "Ordine automatico: Gemini → Groq → OpenRouter → Hugging Face → Workers AI",
        "Se una AI finisce la quota o non risponde, il Worker passa da solo alla successiva e la mette in pausa",
        `Attivi: ${
          ai.configurati.length > 0
            ? ai.configurati.join(", ")
            : "nessuno"
        }`,
        ...(inPausa.length > 0
          ? [`In pausa: ${inPausa.join(", ")}`]
          : []),
        "Il totale Cloudflare AI include tutti i Worker dell'account (anche Affitto Bologna)"
      ],
      top:
        topAI.join(" · ") ||
        "Nessuna chiamata del Worker Spotted registrata oggi"
    });
  }

  return servizi;
}

const SOGLIA_AVVISO_CONSUMI = 80;

function chiaveAvvisoConsumo(servizio, voce) {
  return [
    servizio.id,
    voce.chiave || voce.nome,
    dataChiaveItalia(new Date())
  ]
    .join("_")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
}

/*
 * Manda una notifica interna e una push solo agli admin quando un
 * consumo con limite arriva all'80%. L'ID stabile per giorno e voce
 * evita avvisi ripetuti nello stesso giorno.
 */
async function inviaAvvisiConsumi({ env, accessToken, servizi }) {
  let inviati = 0;

  for (const servizio of servizi || []) {
    for (const voce of servizio.consumo || []) {
      const percentuale = Number(voce.percentuale);

      if (
        voce.percentuale === null ||
        !Number.isFinite(percentuale) ||
        percentuale < SOGLIA_AVVISO_CONSUMI
      ) {
        continue;
      }

      const titolo =
        percentuale >= 100
          ? `🚨 Limite raggiunto: ${voce.nome}`
          : percentuale >= 95
          ? `🚨 Consumo quasi esaurito: ${voce.nome}`
          : `⚠️ Consumo all'80%: ${voce.nome}`;
      const testo = `${servizio.nome}: ${voce.testo}. Limite del piano gratuito: ${
        voce.limite
          ? `${numeroIt(voce.limite)} ${voce.unita}`
          : "vedi dashboard"
      }.`;

      try {
        const risultato = await notificaAmministratoriServer({
          env,
          accessToken,
          attore: { uid: chiaveAvvisoConsumo(servizio, voce) },
          type: "usage-alert",
          title: titolo,
          testo,
          inviaPush: true
        });
        inviati += risultato.notificate || 0;
      } catch (erroreAvviso) {
        console.error(
          "Avviso consumo non inviato:",
          servizio.id,
          voce.nome,
          erroreAvviso?.message || erroreAvviso
        );
      }
    }
  }

  return { inviati };
}

async function controlloAvvisiConsumiAutomatico(env) {
  const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const accessToken = await ottieniAccessToken(serviceAccount);
  const servizi = await calcolaConsumiServizi({ env, accessToken });
  return inviaAvvisiConsumi({ env, accessToken, servizi });
}

/*
 * Geocodifica dei luoghi per la mappa del Centro eventi.
 *
 * La richiesta arriva dal sito a questo Worker, cosi' il browser non
 * incontra i blocchi CORS di Photon. Si prova prima Photon; se non
 * risponde o non trova il luogo vicino a Bologna, si usa Nominatim
 * (OpenStreetMap) come servizio di riserva. Le richieste a Nominatim
 * sono distanziate di oltre un secondo, come chiede il servizio
 * pubblico, e i risultati riusciti restano in cache.
 */
const GEOCODIFICA_BOLOGNA = { lat: 44.4949, lon: 11.3426 };
const GEOCODIFICA_VIEWBOX_BOLOGNA = "10.95,44.95,11.95,44.1";
const GEOCODIFICA_DISTANZA_MASSIMA_KM = 45;
const GEOCODIFICA_USER_AGENT =
  "SpottedBologna/1.0 (https://spotted-bologna.centrogestionebologna.workers.dev)";
const cacheGeocodifica = new Map();
let ultimaRichiestaNominatim = 0;
let codaNominatim = Promise.resolve();

function coordinateVicineBologna(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return false;
  }

  if (lat < 35 || lat > 48.5 || lon < 6 || lon > 19) {
    return false;
  }

  const dLat = (lat - GEOCODIFICA_BOLOGNA.lat) * 111;
  const dLon =
    (lon - GEOCODIFICA_BOLOGNA.lon) *
    111 *
    Math.cos((GEOCODIFICA_BOLOGNA.lat * Math.PI) / 180);

  return (
    Math.sqrt(dLat * dLat + dLon * dLon) <=
    GEOCODIFICA_DISTANZA_MASSIMA_KM
  );
}

/*
 * Dal testo del luogo ricava anche versioni piu' corte: "Nome, Via 1,
 * Citta" diventa "Via 1, Citta" e "Nome, Citta". I servizi di
 * geocodifica trovano prima la via o il nome del posto da solo.
 */
const PAROLE_VIA_EVENTI =
  "Via|Viale|Piazza|Piazzetta|Piazzale|Strada|Vicolo|Corso|Largo|Rotonda|Passaggio|Salita|Discesa|Borgo|Lungoreno|Lungomuro|Stradello";

function variantiLuogo(luogo) {
  const pulito = String(luogo || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

  if (pulito.length < 3) return [];

  const paroleVia = new RegExp(
    `\\b(?:${PAROLE_VIA_EVENTI})\\b`,
    "i"
  );
  const sembraVia = (testo) =>
    paroleVia.test(String(testo || ""));
  const stripCivic = (testo) =>
    String(testo || "")
      .replace(/\s+\d+\s*(?:\/\s*[A-Za-z0-9]+)?\s*$/, "")
      .trim();
  const parti = pulito
    .split(",")
    .map((parte) => parte.trim())
    .filter(Boolean);
  const varianti = [];

  const aggiungi = (valore) => {
    const testo = String(valore || "")
      .replace(/\s+/g, " ")
      .replace(/\s*,\s*/g, ", ")
      .replace(/^,\s*|,\s*$/g, "")
      .trim();

    if (testo.length < 3 || testo.length > 140) return;
    if (/^bologna,\s*bologna$/i.test(testo)) return;

    const minuscolo = testo.toLowerCase();

    if (
      varianti.some(
        (variante) => variante.toLowerCase() === minuscolo
      )
    ) {
      return;
    }

    varianti.push(testo);
  };
  const ultima = parti[parti.length - 1] || "";
  const quartiereBologna =
    parti.length >= 2 &&
    (/[()]/.test(ultima) ||
      /\b(centro storico|bolognina|navile|san donato|san vitale|santo stefano|saragozza|pratello|irnerio|marconi|malpighi|saffi|savena|corticella|barca|mascarella|borgo panigale|certosa)\b/i.test(
        ultima
      ));
  const citta =
    parti.length >= 2 &&
    !quartiereBologna &&
    !sembraVia(ultima)
      ? ultima
      : "Bologna";
  const stripIniziali = (via) => {
    const parole = String(via || "")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ");

    if (parole.length < 3) return "";

    const senzaIniziale = parole.filter(
      (parola, indice) =>
        !(indice > 0 && /^[A-Za-z]\.$/.test(parola))
    );

    return senzaIniziale.length < parole.length
      ? senzaIniziale.join(" ")
      : "";
  };
  const scambiaIacopo = (testo) => {
    const valore = String(testo || "");

    if (/\bJacopo\b/i.test(valore)) {
      return valore.replace(/\bJacopo\b/gi, "Iacopo");
    }

    if (/\bIacopo\b/i.test(valore)) {
      return valore.replace(/\bIacopo\b/gi, "Jacopo");
    }

    return "";
  };
  const versioniVia = (via) => {
    const versioni = [];
    const aggiungiVersione = (voce) => {
      const testo = String(voce || "")
        .replace(/\s+/g, " ")
        .trim();

      if (
        !testo ||
        versioni.some(
          (altra) => altra.toLowerCase() === testo.toLowerCase()
        )
      ) {
        return;
      }

      versioni.push(testo);
    };
    const base = String(via || "").replace(/\s+/g, " ").trim();
    const senzaIniziali = stripIniziali(base);
    const alias = scambiaIacopo(base);
    const senzaNumero = stripCivic(base);
    const senzaInizialiNumero = senzaIniziali
      ? stripCivic(senzaIniziali)
      : "";
    const aliasNumero = alias ? stripCivic(alias) : "";

    /*
     * Si provano subito le varianti che correggono iniziali e
     * grafie diffuse a Bologna (es. «Via B. Cavalieri» e
     * «Via Iacopo Barozzi»).
     */
    [
      base,
      senzaIniziali,
      alias,
      senzaNumero,
      senzaInizialiNumero,
      aliasNumero
    ].forEach(aggiungiVersione);

    return versioni;
  };
  const aggiungiVia = (testo) => {
    const ripulito = String(testo || "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const trovata = new RegExp(
      `\\b((?:${PAROLE_VIA_EVENTI})\\s+[^,;()]+)`,
      "i"
    ).exec(ripulito);

    if (!trovata) return;

    const via = trovata[1].replace(/\s+/g, " ").trim();

    versioniVia(via).forEach((voce) => {
      aggiungi(`${voce}, ${citta}`);

      if (citta.toLowerCase() !== "bologna") {
        aggiungi(`${voce}, Bologna`);
      }
    });
  };

  /*
   * Si parte dal testo intero (Photon lo usa bene quando c'e' il
   * nome del locale), poi si tolgono parentesi e descrizioni e si
   * prova la via da sola. Ogni variante utile viene aggiunta una
   * volta sola.
   */
  const senzaParentesi = pulito
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .trim();

  aggiungi(pulito);
  if (senzaParentesi && senzaParentesi !== pulito) {
    aggiungi(senzaParentesi);
  }

  aggiungiVia(pulito);
  if (senzaParentesi && senzaParentesi !== pulito) {
    aggiungiVia(senzaParentesi);
  }

  const segmenti = [];
  parti.forEach((parte) => {
    const senza = parte
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!senza) return;

    segmenti.push(senza);

    if (/\s+[–—]\s+|\s+-\s+/.test(senza)) {
      senza
        .split(/\s+[–—]\s+|\s+-\s+/)
        .map((voce) => voce.trim())
        .filter(Boolean)
        .forEach((voce) => segmenti.push(voce));
    }

    /*
     * La barra separa due locali solo se ha spazi attorno:
     * «25/2» o «7/c» sono numeri civici e restano uniti.
     */
    if (/\s+\/\s+/.test(senza)) {
      senza
        .split(/\s+\/\s+/)
        .map((voce) => voce.trim())
        .filter(Boolean)
        .forEach((voce) => segmenti.push(voce));
    }
  });

  segmenti.forEach((testo) => {
    if (sembraVia(testo)) {
      aggiungiVia(testo);

      const soloVia = testo
        .replace(/\([^)]*\)/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (soloVia.length >= 3) aggiungi(soloVia);

      const viaSenzaNumero = stripCivic(soloVia);

      if (viaSenzaNumero && viaSenzaNumero !== soloVia) {
        aggiungi(viaSenzaNumero);
      }

      return;
    }

    const nome = testo
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\s+[–-]\s+.*$/, "")
      .trim();

    if (nome.length >= 3) {
      aggiungi(`${nome}, ${citta}`);

      if (!/^bologna\b/i.test(nome)) {
        aggiungi(nome);
      }
    }
  });

  if (parti.length >= 3) {
    const viaParte = parti[parti.length - 2]
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const viaSenzaNumero = stripCivic(viaParte);

    if (viaParte.length >= 3) {
      aggiungi(`${viaParte}, ${citta}`);
      if (viaSenzaNumero && viaSenzaNumero !== viaParte) {
        aggiungi(`${viaSenzaNumero}, ${citta}`);
      }
    }
  } else if (parti.length === 1) {
    aggiungi(`${pulito}, Bologna`);
  }

  return varianti.slice(0, 10);
}

function leggiCacheGeocodifica(chiave) {
  const voce = cacheGeocodifica.get(chiave);

  if (!voce) return null;

  if (Date.now() - voce.tempo > 24 * 60 * 60 * 1000) {
    cacheGeocodifica.delete(chiave);
    return null;
  }

  return voce.risultato;
}

function scriviCacheGeocodifica(chiave, risultato) {
  if (cacheGeocodifica.size >= 300) {
    const prima = cacheGeocodifica.keys().next().value;

    if (prima !== undefined) cacheGeocodifica.delete(prima);
  }

  cacheGeocodifica.set(chiave, {
    tempo: Date.now(),
    risultato
  });
}

async function attendiTurnoNominatim() {
  const turno = codaNominatim.then(async () => {
    const attesa = Math.max(
      0,
      ultimaRichiestaNominatim + 1100 - Date.now()
    );

    if (attesa > 0) {
      await new Promise((risolvi) => setTimeout(risolvi, attesa));
    }

    ultimaRichiestaNominatim = Date.now();
  });

  codaNominatim = turno.catch(() => {});
  return turno;
}

const pausaGeocodifica = (ms) =>
  new Promise((risolvi) => setTimeout(risolvi, ms));

const testoNormalizzatoGeocodifica = (valore) =>
  String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/*
 * Se un locale non si trova sulle mappe, l'evento resta comunque
 * visibile sulla mappa nel centro del suo comune.
 */
const CENTRI_COMUNI_BOLOGNA = [
  ["casalecchio", 44.4756, 11.2742],
  ["imola", 44.353, 11.715],
  ["san lazzaro", 44.469, 11.415],
  ["san pietro in casale", 44.697, 11.403],
  ["crevalcore", 44.718, 11.149],
  ["castel maggiore", 44.578, 11.363],
  ["castel san pietro", 44.398, 11.592],
  ["anzola", 44.547, 11.196],
  ["zola predosa", 44.492, 11.218],
  ["nonantola", 44.677, 10.999],
  ["sasso marconi", 44.4, 11.25],
  ["pianoro", 44.393, 11.343],
  ["budrio", 44.537, 11.534],
  ["minerbio", 44.618, 11.47]
];

function coordinateApprossimateLuogo(luogo) {
  const testo = testoNormalizzatoGeocodifica(luogo);

  for (const [nome, lat, lon] of CENTRI_COMUNI_BOLOGNA) {
    if (testo.includes(nome)) return { lat, lon };
  }

  return {
    lat: GEOCODIFICA_BOLOGNA.lat,
    lon: GEOCODIFICA_BOLOGNA.lon
  };
}

function distanzaDaBolognaKm(lat, lon) {
  const dLat = (lat - GEOCODIFICA_BOLOGNA.lat) * 111;
  const dLon =
    (lon - GEOCODIFICA_BOLOGNA.lon) *
    111 *
    Math.cos((GEOCODIFICA_BOLOGNA.lat * Math.PI) / 180);

  return Math.sqrt(dLat * dLat + dLon * dLon);
}

async function geocodificaConPhoton(testo) {
  const parametri = new URLSearchParams({
    q: testo,
    limit: "1",
    lat: String(GEOCODIFICA_BOLOGNA.lat),
    lon: String(GEOCODIFICA_BOLOGNA.lon)
  });

  /* Photon a volte risponde 503: si riprova una volta. */
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    let risposta;

    try {
      risposta = await fetch(
        `https://photon.komoot.io/api/?${parametri.toString()}`,
        { signal: AbortSignal.timeout(8000) }
      );
    } catch (errore) {
      if (tentativo === 0) {
        await pausaGeocodifica(500);
        continue;
      }

      return { errore: true };
    }

    if (!risposta.ok) {
      if (tentativo === 0) {
        await pausaGeocodifica(500);
        continue;
      }

      return { errore: true };
    }

    try {
      const dati = await risposta.json();
      const features = Array.isArray(dati?.features)
        ? dati.features
        : [];

      for (const feature of features) {
        const coordinate =
          feature?.geometry?.coordinates || [];
        const lat = Number(coordinate[1]);
        const lon = Number(coordinate[0]);

        if (coordinateVicineBologna(lat, lon)) {
          return { lat, lon };
        }
      }

      return null;
    } catch (errore) {
      if (tentativo === 0) continue;

      return { errore: true };
    }
  }

  return { errore: true };
}

/*
 * Tra i risultati di Nominatim sceglie quello che corrisponde alla
 * citta' scritta nel luogo; se nessuno la nomina, prende il piu'
 * vicino a Bologna. Cosi' una via omonima in un altro comune non
 * sposta il segnaposto lontano.
 */
function scegliRisultatoNominatim(elementi, cittaAttesa) {
  const candidati = [];

  (Array.isArray(elementi) ? elementi : []).forEach((elemento) => {
    const lat = Number(elemento?.lat);
    const lon = Number(elemento?.lon);

    if (!coordinateVicineBologna(lat, lon)) return;

    const indirizzo = elemento?.address || {};

    candidati.push({
      lat,
      lon,
      distanza: distanzaDaBolognaKm(lat, lon),
      /* Solo il comune, non la provincia: cosi' Imola non vale come
         Bologna solo perche' sta nella citta' metropolitana. */
      comune: testoNormalizzatoGeocodifica(
        [
          indirizzo.city,
          indirizzo.town,
          indirizzo.village,
          indirizzo.municipality
        ]
          .filter(Boolean)
          .join(" ")
      )
    });
  });

  if (candidati.length === 0) return null;

  const attesa = testoNormalizzatoGeocodifica(cittaAttesa);
  let scelti = candidati;

  if (attesa) {
    const corrispondenti = candidati.filter(
      (candidato) =>
        candidato.comune &&
        (candidato.comune.includes(attesa) ||
          attesa.includes(candidato.comune))
    );

    if (corrispondenti.length > 0) {
      scelti = corrispondenti;
    }
  }

  /* Tra i risultati del comune giusto si prende il piu' vicino a
     Bologna: cosi' una via omonima lontana non vince. */
  return scelti.reduce((migliore, candidato) =>
    candidato.distanza < migliore.distanza ? candidato : migliore
  );
}

async function geocodificaConNominatim(testo, cittaAttesa) {
  const parametri = new URLSearchParams({
    q: testo,
    format: "jsonv2",
    addressdetails: "1",
    limit: "5",
    "accept-language": "it",
    viewbox: GEOCODIFICA_VIEWBOX_BOLOGNA,
    bounded: "1"
  });

  /* Anche Nominatim a volte risponde 503: si riprova una volta. */
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    await attendiTurnoNominatim();

    let risposta;

    try {
      risposta = await fetch(
        `https://nominatim.openstreetmap.org/search?${parametri.toString()}`,
        {
          headers: {
            "User-Agent": GEOCODIFICA_USER_AGENT,
            "Accept-Language": "it"
          },
          signal: AbortSignal.timeout(8000)
        }
      );
    } catch (errore) {
      if (tentativo === 0) {
        await pausaGeocodifica(1000);
        continue;
      }

      return { errore: true };
    }

    if (!risposta.ok) {
      if (tentativo === 0) {
        await pausaGeocodifica(
          risposta.status === 429 ? 3000 : 1200
        );
        continue;
      }

      return { errore: true };
    }

    try {
      const dati = await risposta.json();
      const scelta = scegliRisultatoNominatim(
        dati,
        cittaAttesa
      );

      if (scelta) {
        return { lat: scelta.lat, lon: scelta.lon };
      }

      return null;
    } catch (errore) {
      if (tentativo === 0) continue;

      return { errore: true };
    }
  }

  return { errore: true };
}

const COLLEZIONE_LUOGHI_APPRESI = "luoghiEventi";

function testoChiaveLuogo(luogo) {
  return testoNormalizzatoGeocodifica(luogo)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ID stabile del luogo: stesso testo, stesso documento Firestore. */
function idLuogoAppreso(luogo) {
  const chiave = testoChiaveLuogo(luogo);
  let hash = 2166136261;

  for (let indice = 0; indice < chiave.length; indice += 1) {
    hash ^= chiave.charCodeAt(indice);
    hash = Math.imul(hash, 16777619);
  }

  const slug = chiave.replace(/\s+/g, "-").slice(0, 48) || "luogo";
  return `l_${slug}_${(hash >>> 0).toString(36)}`;
}

/*
 * Luoghi gia' risolti in passato: la AI li usa come esempi e il
 * geocodificatore li riusa subito per gli eventi con lo stesso
 * testo, senza rifare tutte le ricerche.
 */
async function leggiLuoghiAppresi({ env, accessToken }) {
  const mappa = new Map();

  if (!env || !accessToken) return mappa;

  try {
    const documenti = await leggiCollezioneConServiceAccount({
      env,
      accessToken,
      percorso: COLLEZIONE_LUOGHI_APPRESI
    });

    (Array.isArray(documenti) ? documenti : []).forEach(
      (documento) => {
        const campi = documento?.fields || {};
        const luogo = String(
          valoreFirestore(campi.luogo) || ""
        ).trim();
        const indirizzo = String(
          valoreFirestore(campi.indirizzo) || ""
        ).trim();
        const lat = Number(valoreFirestore(campi.lat));
        const lon = Number(valoreFirestore(campi.lon));

        if (!luogo || !coordinateVicineBologna(lat, lon)) return;

        mappa.set(testoChiaveLuogo(luogo), {
          luogo,
          indirizzo,
          lat,
          lon,
          fonte: String(
            valoreFirestore(campi.fonte) || "appreso"
          ),
          appreso: true
        });
      }
    );
  } catch (errore) {
    console.warn(
      "Luoghi appresi non letti:",
      errore?.message || errore
    );
  }

  return mappa;
}

async function salvaLuogoAppreso({
  env,
  accessToken,
  luogo,
  risultato
}) {
  if (!env || !accessToken || !luogo || !risultato) return;

  const lat = Number(risultato.lat);
  const lon = Number(risultato.lon);
  const fonte = String(risultato.fonte || "");
  const chiave = testoChiaveLuogo(luogo);

  if (
    chiave.length < 3 ||
    !coordinateVicineBologna(lat, lon) ||
    !fonte ||
    fonte === "ai" ||
    fonte === "appreso"
  ) {
    return;
  }

  try {
    await scriviDocumentoConServiceAccount({
      env,
      accessToken,
      percorso:
        `${COLLEZIONE_LUOGHI_APPRESI}/` +
        idLuogoAppreso(luogo),
      fields: {
        luogo: { stringValue: luogo.slice(0, 200) },
        chiave: { stringValue: chiave.slice(0, 200) },
        indirizzo: {
          stringValue: String(
            risultato.indirizzo || luogo
          ).slice(0, 200)
        },
        lat: numeroEventoFirestore(lat),
        lon: numeroEventoFirestore(lon),
        fonte: { stringValue: fonte.slice(0, 40) },
        aggiornatoIl: {
          stringValue: new Date().toISOString()
        }
      }
    });
  } catch (errore) {
    console.warn(
      "Luogo appreso non salvato:",
      errore?.message || errore
    );
  }
}

function estraiJsonLuogoIA(testo) {
  const pulito = String(testo || "")
    .replace(/```json|```/gi, "")
    .trim();
  const inizio = pulito.indexOf("{");
  const fine = pulito.lastIndexOf("}");

  if (inizio < 0 || fine <= inizio) return null;

  try {
    const letto = JSON.parse(pulito.slice(inizio, fine + 1));
    return letto && typeof letto === "object" ? letto : null;
  } catch (errore) {
    return null;
  }
}

/*
 * Chiede alla AI di capire il luogo scritto male o incompleto:
 * restituisce un indirizzo pulito da verificare sulla mappa. Non ci
 * si fida delle coordinate inventate dalla AI: prima si cercano
 * l'indirizzo e il locale con Photon e Nominatim.
 */
async function chiediLuogoAIA({
  env,
  accessToken = "",
  configurazione,
  luogo,
  esempi = []
}) {
  if (
    !configurazione ||
    !moderazioneDisponibile({ env, configurazione })
  ) {
    return null;
  }

  const esempiTesto = (Array.isArray(esempi) ? esempi : [])
    .filter(
      (voce) =>
        voce &&
        voce.luogo &&
        (voce.indirizzo || Number.isFinite(Number(voce.lat)))
    )
    .slice(-20)
    .map((voce) => {
      const dove = voce.indirizzo
        ? String(voce.indirizzo).slice(0, 140)
        : `${voce.lat}, ${voce.lon}`;
      return `- «${String(voce.luogo).slice(0, 100)}» → ${dove}`;
    })
    .join("\n");
  const messaggioSistema = [
    "Sei l'assistente che corregge i luoghi degli eventi di Spotted Bologna per la mappa.",
    "Ricevi il testo del luogo scritto nell'evento (può contenere nome del locale, via, descrizioni o errori). Devi indicare l'indirizzo reale o il punto più preciso a Bologna o provincia.",
    "Regole:",
    "- Se il testo contiene una via, piazza, viale, piazzetta, largo o simili, mantienila e togli solo il rumore (nome dell'evento, «ritrovo», «arrivo», parentesi, doppioni).",
    "- Se c'è solo il nome di un locale noto, usa la tua conoscenza per ricavarne l'indirizzo; se non sei sicuro lascia confidenza bassa.",
    "- Non inventare indirizzi o numeri civici. Per luoghi generici come «Bologna (sedi varie)» usa il centro di Bologna.",
    "- Usa prima gli esempi di luoghi già risolti qui sotto, quando il testo è uguale o simile.",
    '- Rispondi SOLO con JSON valido: {"indirizzo":"...","lat":44.49,"lon":11.34,"confidenza":"alta|media|bassa"}. I numeri devono essere decimali con il punto.',
    esempiTesto
      ? `Esempi di luoghi già risolti:\n${esempiTesto}`
      : ""
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const rispostaIA = await generaTestoIA({
      env,
      accessToken,
      configurazione,
      sistema: messaggioSistema,
      testo: `Luogo dell'evento: «${String(luogo || "").slice(0, 140)}»`,
      funzione: "Luoghi eventi",
      maxTokens: 350,
      temperature: 0,
      json: true
    });
    const letto = estraiJsonLuogoIA(rispostaIA.grezzo);

    if (!letto) return null;

    const indirizzo = String(
      letto.indirizzo || letto.luogo || ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);
    const lat = Number(letto.lat);
    const lon = Number(letto.lon);

    return {
      indirizzo,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      confidenza: String(letto.confidenza || "").toLowerCase(),
      modello: rispostaIA.modello || ""
    };
  } catch (errore) {
    console.warn(
      "Luogo IA non risolto:",
      errore?.message || errore
    );
    return null;
  }
}

async function risolviLuogoConIA({
  env,
  accessToken,
  luogo,
  esempi = []
}) {
  let configurazione = null;

  try {
    configurazione = await leggiConfigurazioneModerazione({
      env,
      accessToken
    });
  } catch (erroreConfigurazione) {
    console.warn(
      "Configurazione IA non letta per il luogo:",
      erroreConfigurazione.message
    );
    return null;
  }

  const risposta = await chiediLuogoAIA({
    env,
    accessToken,
    configurazione,
    luogo,
    esempi
  });

  if (!risposta) return null;

  let risultato = null;
  const indirizzo = risposta.indirizzo;

  if (indirizzo.length >= 3) {
    const variantiIndirizzo = variantiLuogo(indirizzo);
    const iniziaConVia = new RegExp(
      `^(?:${PAROLE_VIA_EVENTI})\\b`,
      "i"
    );
    const conVia = variantiIndirizzo.filter((voce) =>
      iniziaConVia.test(voce)
    );
    const baseProve =
      conVia.length > 0 ? conVia : variantiIndirizzo;
    const prove = [];

    [indirizzo, ...baseProve].forEach((voce) => {
      const testo = String(voce || "").trim();

      if (
        testo.length >= 3 &&
        !prove.some(
          (altra) => altra.toLowerCase() === testo.toLowerCase()
        )
      ) {
        prove.push(testo);
      }
    });

    for (const prova of prove.slice(0, 2)) {
      const esito = await geocodificaConPhoton(prova);

      if (esito?.errore) break;

      if (esito) {
        risultato = {
          lat: esito.lat,
          lon: esito.lon,
          fonte: "ai+photon",
          indirizzo
        };
        break;
      }
    }

    if (!risultato) {
      const parti = indirizzo
        .split(",")
        .map((parte) => parte.trim())
        .filter(Boolean);
      const cittaAttesa =
        parti.length >= 2
          ? parti[parti.length - 1]
          : "Bologna";

      for (const prova of prove.slice(0, 2)) {
        const esito = await geocodificaConNominatim(
          prova,
          cittaAttesa
        );

        if (esito?.errore) break;

        if (esito) {
          risultato = {
            lat: esito.lat,
            lon: esito.lon,
            fonte: "ai+nominatim",
            indirizzo
          };
          break;
        }
      }
    }
  }

  /*
   * Le coordinate dette dalla AI non si usano mai da sole: contano
   * solo se una mappa trova l'indirizzo. Cosi' un luogo non si sposta
   * nel posto sbagliato.
   */
  return risultato;
}

async function geocodificaEventoLuogo(luogo, opzioni = {}) {
  const {
    env = null,
    accessToken = "",
    luoghiAppresi = null
  } = opzioni;
  const pulito = String(luogo || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

  if (pulito.length < 3) return null;

  /* Eventi in tutta la citta' o in sedi varie: punto sul centro. */
  if (
    /\b(?:sedi\s+varie|varie\s+sedi|luoghi\s+vari|in\s+vari\s+luoghi|tutta\s+la\s+citt[aà])\b/i.test(
      pulito
    )
  ) {
    return {
      lat: GEOCODIFICA_BOLOGNA.lat,
      lon: GEOCODIFICA_BOLOGNA.lon,
      fonte: "citta",
      indirizzo: "Bologna"
    };
  }

  const chiave = pulito.toLowerCase();
  const inCache = leggiCacheGeocodifica(chiave);

  if (inCache) return inCache;

  if (luoghiAppresi && typeof luoghiAppresi.get === "function") {
    const appreso = luoghiAppresi.get(testoChiaveLuogo(pulito));

    if (appreso) {
      return {
        ...appreso,
        fonte: appreso.fonte || "appreso",
        appreso: true
      };
    }
  }

  const varianti = variantiLuogo(pulito);

  if (varianti.length === 0) return null;

  let risultato = null;
  let photonBloccato = false;

  /* Prima Photon, dal testo intero alle versioni piu' corte. */
  for (const variante of varianti.slice(0, 4)) {
    if (photonBloccato) break;

    const esito = await geocodificaConPhoton(variante);

    if (esito?.errore) {
      photonBloccato = true;
    } else if (esito) {
      risultato = {
        lat: esito.lat,
        lon: esito.lon,
        fonte: "photon",
        indirizzo: variante
      };
      break;
    }
  }

  /*
   * Se Photon non risponde o non trova nulla, si usa Nominatim.
   * Per i luoghi con via e citta' si parte dalla via, perche' le
   * ricerche troppo lunghe spesso non danno risultati.
   */
  if (!risultato) {
    const parti = pulito
      .split(",")
      .map((parte) => parte.trim())
      .filter(Boolean);
    const cittaAttesa =
      parti.length >= 2 ? parti[parti.length - 1] : "";
    const iniziaConVia = new RegExp(
      `^(?:${PAROLE_VIA_EVENTI})\\b`,
      "i"
    );
    const conVia = varianti.filter((variante) =>
      iniziaConVia.test(variante)
    );
    const senzaVia = varianti.filter(
      (variante) => !conVia.includes(variante)
    );
    const perNominatim = [...conVia, ...senzaVia];

    for (const variante of perNominatim.slice(0, 2)) {
      const esito = await geocodificaConNominatim(
        variante,
        cittaAttesa
      );

      if (esito?.errore) break;

      if (esito) {
        risultato = {
          lat: esito.lat,
          lon: esito.lon,
          fonte: "nominatim",
          indirizzo: variante
        };
        break;
      }
    }
  }

  /* Ultima riserva: la AI capisce il luogo e propone un indirizzo. */
  if (!risultato && accessToken) {
    const esempi = luoghiAppresi
      ? [...luoghiAppresi.values()]
      : [];

    try {
      risultato = await risolviLuogoConIA({
        env,
        accessToken,
        luogo: pulito,
        esempi
      });
    } catch (errore) {
      console.warn(
        "Luogo non risolto dalla AI:",
        errore?.message || errore
      );
      risultato = null;
    }
  }

  if (risultato) {
    scriviCacheGeocodifica(chiave, risultato);

    if (accessToken && risultato.fonte !== "appreso") {
      await salvaLuogoAppreso({
        env,
        accessToken,
        luogo: pulito,
        risultato
      });
    }
  }

  return risultato;
}

/*
 * Geocodifica gli eventi che non hanno ancora le coordinate e le
 * salva tutte con un'unica richiesta Firestore. Restituisce anche i
 * dettagli per aggiornare subito la mappa nel Centro eventi.
 */
async function geocodificaEventiMancanti({
  env,
  accessToken,
  limite = 10,
  riprova = false
}) {
  /*
   * Al massimo 4 eventi per richiesta: ognuno puo' fare piu'
   * ricerche (anche con la AI), cosi' restiamo sotto il limite di 50
   * subrequest del Worker contando letture e scritture Firestore.
   */
  const quanti = Math.min(
    4,
    Math.max(1, Math.trunc(Number(limite) || 10))
  );
  const documenti =
    await leggiCollezioneConServiceAccount({
      env,
      accessToken,
      percorso: "eventi"
    });
  const adesso = new Date();
  const oggi = dataChiaveItalia(adesso);
  const daAggiornare = eventiDaDocumenti(
    documenti
  ).filter((evento) => {
    if (String(evento.data || "").trim() < oggi) return false;

    const luogoTesto = String(evento.luogo || "").trim();
    const nonTrovato = String(
      evento.luogoNonTrovato || ""
    ).trim();
    const haCoordinate =
      evento.luogoLat !== null &&
      evento.luogoLat !== undefined &&
      evento.luogoLat !== "" &&
      evento.luogoLon !== null &&
      evento.luogoLon !== undefined &&
      evento.luogoLon !== "" &&
      Number.isFinite(Number(evento.luogoLat)) &&
      Number.isFinite(Number(evento.luogoLon));

    const aggiornatoIl = Date.parse(
      String(evento.updatedAt || evento.createdAt || "")
    );
    const vecchio =
      !Number.isFinite(aggiornatoIl) ||
      adesso.getTime() - aggiornatoIl > 3 * 24 * 60 * 60 * 1000;

    if (riprova) {
      return (
        luogoTesto.length >= 3 &&
        (!haCoordinate || Boolean(nonTrovato))
      );
    }

    return (
      !haCoordinate &&
      luogoTesto.length >= 3 &&
      (nonTrovato !== luogoTesto || vecchio)
    );
  });
  const elenco = daAggiornare.slice(0, quanti);
  const luoghiAppresi = await leggiLuoghiAppresi({
    env,
    accessToken
  });
  const posizioni = new Array(elenco.length).fill(null);
  let prossimo = 0;
  const lavoratori = Array.from(
    { length: Math.min(3, elenco.length) },
    async () => {
      while (prossimo < elenco.length) {
        const indice = prossimo;
        prossimo += 1;

        try {
          posizioni[indice] = await geocodificaEventoLuogo(
            elenco[indice].luogo,
            { env, accessToken, luoghiAppresi }
          );
        } catch (errore) {
          posizioni[indice] = null;
        }
      }
    }
  );

  await Promise.all(lavoratori);

  const aggiornati = [];
  const nonTrovati = [];
  const scritture = [];
  const momento = new Date().toISOString();

  elenco.forEach((evento, indice) => {
    const luogoTesto = String(evento.luogo || "").trim();
    const posizione = posizioni[indice];
    const trovata = Boolean(
      posizione &&
        Number.isFinite(Number(posizione.lat)) &&
        Number.isFinite(Number(posizione.lon))
    );
    const coordinate = trovata
      ? posizione
      : coordinateApprossimateLuogo(luogoTesto);
    const voce = {
      id: evento.id,
      luogo: luogoTesto,
      lat: coordinate.lat,
      lon: coordinate.lon
    };

    if (trovata) aggiornati.push(voce);
    else nonTrovati.push(voce);

    scritture.push({
      update: {
        name: percorsoDocumentoFirestore(
          env,
          "eventi",
          evento.id
        ),
        fields: {
          luogoLat: numeroEventoFirestore(coordinate.lat),
          luogoLon: numeroEventoFirestore(coordinate.lon),
          luogoNonTrovato: {
            stringValue: trovata
              ? ""
              : luogoTesto.slice(0, 200)
          },
          updatedAt: { stringValue: momento }
        }
      },
      updateMask: {
        fieldPaths: [
          "luogoLat",
          "luogoLon",
          "luogoNonTrovato",
          "updatedAt"
        ]
      }
    });
  });

  await eseguiCommitFirestore({
    env,
    accessToken,
    scritture
  });

  return {
    controllati: elenco.length,
    aggiornati: aggiornati.length,
    nonTrovati: nonTrovati.length,
    rimasti: Math.max(
      0,
      daAggiornare.length - elenco.length
    ),
    dettagli: { aggiornati, nonTrovati }
  };
}

const GEOCODIFICA_AUTOMATICA_LIMITE = 4;

/*
 * Salva le coordinate degli eventi nuovi a piccoli blocchi, a ogni
 * giro del cron: dopo, la mappa li mostra subito senza aspettare.
 */
async function geocodificaEventiMancantiAutomatica(env) {
  try {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );
    const accessToken = await ottieniAccessToken(
      serviceAccount
    );
    const esito = await geocodificaEventiMancanti({
      env,
      accessToken,
      limite: GEOCODIFICA_AUTOMATICA_LIMITE
    });

    if (esito.controllati > 0) {
      console.log(
        `Coordinate eventi: ${esito.aggiornati} salvate, ${esito.nonTrovati} non trovate, ${esito.rimasti} rimaste.`
      );
    }
  } catch (errore) {
    console.error(
      "Errore geocodifica eventi mancanti:",
      errore
    );
  }
}

/*
 * Promemoria push degli eventi: legge solo i promemoria scaduti
 * (query su un campo, quindi nessun indice composto da creare) e
 * manda la notifica al proprietario. Dopo l'invio il promemoria
 * viene eliminato, cosi' non parte due volte.
 */
async function inviaPromemoriaEventiAutomatici(env) {
  try {
    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );
    const accessToken = await ottieniAccessToken(
      serviceAccount
    );
    const adesso = new Date().toISOString();
    const endpoint =
      `https://firestore.googleapis.com/v1/projects/` +
      `${env.FIREBASE_PROJECT_ID}/databases/(default)/` +
      `documents:runQuery`;
    const risposta = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [
            {
              collectionId: "eventiPromemoria",
              allDescendants: false
            }
          ],
          where: {
            fieldFilter: {
              field: { fieldPath: "quando" },
              op: "LESS_THAN_OR_EQUAL",
              value: { stringValue: adesso }
            }
          },
          limit: 5
        }
      })
    });
    const risultato = await risposta
      .json()
      .catch(() => null);

    if (!risposta.ok || !Array.isArray(risultato)) {
      console.error(
        "Errore lettura promemoria eventi:",
        risultato
      );
      return;
    }

    const promemoria = risultato
      .filter((elemento) => elemento?.document)
      .map((elemento) => ({
        percorso: String(
          elemento.document.name || ""
        )
          .split("/documents/")
          .pop(),
        dati: eventiDatiDaDocumento(elemento.document)
      }))
      .filter((voce) => voce.percorso);

    for (const voce of promemoria) {
      const uid = String(voce.dati.userId || "");
      const titoloEvento = String(
        voce.dati.titolo || "Evento"
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100);
      const luogo = String(voce.dati.luogo || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);
      const oraEvento = String(voce.dati.oraEvento || "");
      const dataEvento = String(voce.dati.dataEvento || "");
      const eventoId = String(voce.dati.eventoId || "promemoria");

      if (uid) {
        try {
          const corpo = `${titoloEvento}${
            oraEvento ? ` alle ${oraEvento}` : ""
          }${luogo ? ` · ${luogo}` : ""}`.slice(0, 450);
          const esito = await inviaPushAUtente({
            env,
            accessToken,
            recipientUserId: uid,
            title: "📅 Promemoria evento",
            body: corpo,
            url: "/",
            notificationId: `evento-${eventoId}-${dataEvento}`
          });

          console.log(
            `Promemoria evento ${eventoId}: ${esito.sent || 0} push inviate.`
          );
        } catch (errore) {
          console.error(
            "Errore invio promemoria evento:",
            errore
          );
        }
      }

      try {
        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: voce.percorso
        });
      } catch (errore) {
        console.error(
          "Errore eliminazione promemoria evento:",
          errore
        );
      }
    }
  } catch (errore) {
    console.error(
      "Errore promemoria eventi automatici:",
      errore
    );
  }
}

/* ------------------------------------------------------------------ *
 * Rifiuto automatico dopo 7 giorni per Instagram (modalità manuale)
 * ------------------------------------------------------------------ */

const GIORNI_ATTESA_APPROVAZIONE_INSTAGRAM = 7;
const MS_GIORNO_APPROVAZIONE_INSTAGRAM = 24 * 60 * 60 * 1000;

async function leggiImpostazioniInstagram({ env, accessToken }) {
  const documento = await leggiDocumentoConServiceAccount({
    env,
    accessToken,
    percorso: "settings/general"
  }).catch(() => null);
  const campi = documento?.fields || {};
  const valoreSpotted = valoreFirestore(campi.instagramAutoSpotted);
  const valorePubblicazione = valoreFirestore(
    campi.instagramAutoPublish
  );
  const valoreEventi = valoreFirestore(campi.instagramAutoEventi);

  return {
    autoSpotted:
      typeof valoreSpotted === "boolean"
        ? valoreSpotted
        : typeof valorePubblicazione === "boolean"
        ? valorePubblicazione
        : true,
    autoEventi:
      typeof valoreEventi === "boolean" ? valoreEventi : true
  };
}

/*
 * Pulizia automatica di spotted ed eventi in attesa.
 *
 * Spotted: chi resta in «Spotted da approvare» per piu' di 7 giorni
 * viene archiviato tra i pending rifiutati e tolto dalla lista. Le
 * vecchie righe non pubblicate rimaste nella tabella posts vengono
 * spostate in pending (se recenti) oppure rimosse: in «Spotted
 * pubblicati» restano solo gli spotted approvati.
 *
 * Eventi: con la pubblicazione manuale su Instagram, quelli non
 * approvati entro 7 giorni vengono rifiutati in automatico.
 * Il controllo gira a ogni ora insieme agli altri lavori del cron.
 */
async function pulisciScadutiAutomatico(env) {
  const serviceAccount = JSON.parse(
    env.FIREBASE_SERVICE_ACCOUNT
  );
  const accessToken = await ottieniAccessToken(serviceAccount);
  const impostazioni = await leggiImpostazioniInstagram({
    env,
    accessToken
  });

  const adesso = new Date();
  const adessoIso = adesso.toISOString();
  const limiteMs =
    adesso.getTime() -
    GIORNI_ATTESA_APPROVAZIONE_INSTAGRAM *
      MS_GIORNO_APPROVAZIONE_INSTAGRAM;
  let pendingEliminati = 0;
  let postSpostati = 0;
  let postRimossi = 0;
  let eventiRifiutati = 0;

  /* 1. Pending spotted scaduti: archivio e rimozione dalla lista. */
  let pendingDocumenti = [];

  try {
    pendingDocumenti = await leggiCollezioneConServiceAccount({
      env,
      accessToken,
      percorso: "pendingPosts"
    });
  } catch (errore) {
    console.error(
      "Pulizia pending: lista non letta:",
      errore
    );
  }

  for (const documento of Array.isArray(pendingDocumenti)
    ? pendingDocumenti
    : []) {
    const campi = documento?.fields || {};
    const dati = datiDaCampiFirestore(campi);

    if (
      dati.type === "groupProposal" ||
      dati.type === "moderatorRequest" ||
      dati.tipo === "segnalazione-admin" ||
      dati.flagReason === "Segnalato dalla community"
    ) {
      continue;
    }

    const creatoMs = Date.parse(String(dati.createdAt || ""));

    if (!Number.isFinite(creatoMs) || creatoMs > limiteMs) {
      continue;
    }

    const id = String(documento?.name || "")
      .split("/")
      .pop();

    if (!id) continue;

    try {
      await creaDocumentoConServiceAccount({
        env,
        accessToken,
        collectionId: "pendingRifiutati",
        fields: {
          ...campi,
          rifiutatoIl: { stringValue: adessoIso },
          rifiutatoMs: {
            integerValue: String(adesso.getTime())
          },
          rifiutatoDa: { stringValue: "Automatico" },
          motivoRifiuto: {
            stringValue: "Non approvato entro 7 giorni"
          }
        }
      });
    } catch (errore) {
      console.warn(
        "Pending scaduto non archiviato:",
        id,
        errore
      );
    }

    try {
      await eliminaDocumentoConServiceAccount({
        env,
        accessToken,
        percorso: `pendingPosts/${encodeURIComponent(id)}`
      });
      pendingEliminati += 1;
    } catch (errore) {
      console.error(
        "Pending scaduto non rimosso:",
        id,
        errore
      );
    }
  }

  /*
   * 2. Vecchie righe non pubblicate nella tabella posts: quelle
   * recenti tornano in pending, le altre vengono tolte dal database.
   */
  let righePost = [];

  try {
    righePost = await supabaseLeggiRighe(
      env,
      "posts",
      "select=id,data"
    );
  } catch (errore) {
    console.error(
      "Pulizia posts non pubblicati: lettura non riuscita:",
      errore
    );
  }

  for (const riga of Array.isArray(righePost) ? righePost : []) {
    const post = riga?.data || {};

    if (String(post.status || "") === "published") continue;

    if (
      post.type === "groupProposal" ||
      post.type === "moderatorRequest" ||
      post.tipo === "segnalazione-admin"
    ) {
      continue;
    }

    const id = String(riga?.id || "");

    if (!id) continue;

    const creatoMs = Date.parse(String(post.createdAt || ""));

    if (Number.isFinite(creatoMs) && creatoMs > limiteMs) {
      try {
        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `pendingPosts/${encodeURIComponent(id)}`,
          fields: campiFirestoreDaDati({
            ...post,
            status: "pending",
            moderationState:
              post.moderationState || "pending"
          })
        });
        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `posts/${encodeURIComponent(id)}`
        });
        postSpostati += 1;
      } catch (errore) {
        console.error(
          "Post non pubblicato non spostato in pending:",
          id,
          errore
        );
      }
      continue;
    }

    try {
      await eliminaDocumentoConServiceAccount({
        env,
        accessToken,
        percorso: `posts/${encodeURIComponent(id)}`
      });
      postRimossi += 1;
    } catch (errore) {
      console.error(
        "Post non pubblicato non rimosso:",
        id,
        errore
      );
    }
  }

  if (!impostazioni.autoEventi) {
    let documenti = [];

    try {
      documenti = await leggiCollezioneConServiceAccount({
        env,
        accessToken,
        percorso: "eventi"
      });
    } catch (errore) {
      console.error(
        "Rifiuto automatico Instagram: eventi non letti:",
        errore
      );
    }

    for (const documento of Array.isArray(documenti)
      ? documenti
      : []) {
      const evento = eventiDatiDaDocumento(documento);

      /* Gli eventi non ancora approvati nella community non sono in lista. */
      if (evento.stato === "inAttesa") continue;

      if (
        evento.instagramStato === "approvato" ||
        evento.instagramStato === "rifiutato"
      ) {
        continue;
      }

      const creatoMs = Date.parse(String(evento.createdAt || ""));

      if (!Number.isFinite(creatoMs) || creatoMs > limiteMs) {
        continue;
      }

      const id = String(documento?.name || "")
        .split("/")
        .pop();

      if (!id) continue;

      try {
        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`,
          fields: {
            instagramStato: { stringValue: "rifiutato" },
            instagramApprovatoIl: { stringValue: "" },
            instagramApprovatoDa: { stringValue: "" },
            instagramRifiutatoIl: { stringValue: adessoIso },
            instagramRifiutatoDa: {
              stringValue: "Automatico"
            },
            updatedAt: { stringValue: adessoIso }
          },
          campiAggiornati: [
            "instagramStato",
            "instagramApprovatoIl",
            "instagramApprovatoDa",
            "instagramRifiutatoIl",
            "instagramRifiutatoDa",
            "updatedAt"
          ]
        });
        eventiRifiutati += 1;
      } catch (errore) {
        console.error(
          "Rifiuto automatico evento non salvato:",
          id,
          errore
        );
      }
    }
  }

  if (
    pendingEliminati > 0 ||
    postSpostati > 0 ||
    postRimossi > 0 ||
    eventiRifiutati > 0
  ) {
    console.log(
      `Pulizia dopo ${GIORNI_ATTESA_APPROVAZIONE_INSTAGRAM} giorni: ${pendingEliminati} pending eliminati, ${postSpostati} post spostati in pending, ${postRimossi} post non pubblicati rimossi, ${eventiRifiutati} eventi rifiutati.`
    );
  }

  return {
    pendingEliminati,
    postSpostati,
    postRimossi,
    eventiRifiutati
  };
}

export default {
  /*
   * Cron Trigger.
   * - ogni ora: riepiloghi, controlli automatici e pulizia;
   * - una volta al giorno (CRON_VERIFICA_MODERAZIONE): verifica dei
   *   fornitori IA, in un'esecuzione separata per non consumare la
   *   quota a ogni ora e non superare il limite di richieste.
   */
  async scheduled(event, env, ctx) {
    const cron = String(event?.cron || "");

    if (cron === CRON_VERIFICA_MODERAZIONE) {
      const verifica = verificaModerazionePeriodica(env).catch(
        (errore) => {
          console.error(
            "Errore verifica moderazione:",
            errore
          );
        }
      );

      if (ctx?.waitUntil) {
        ctx.waitUntil(verifica);
      } else {
        await verifica;
      }

      return;
    }

    const esecuzione = eseguiRiepiloghiAutomatici(
      env
    ).catch((errore) => {
      console.error(
        "Errore riepiloghi automatici:",
        errore
      );
    });

    /*
     * Il token Instagram scade dopo 60 giorni: lo rinnoviamo con lo
     * stesso cron dei riepiloghi, senza bloccare l'invio.
     */
    const manutenzioneInstagram =
      rinnovaTokenInstagramSeNecessario(env).catch(
        (errore) => {
          console.error(
            "Errore manutenzione Instagram:",
            errore
          );
        }
      );

    /*
     * Una fotografia al giorno: senza storico i grafici dei
     * concorrenti non esistono e non si recuperano.
     */
    const analisiInstagram =
      eseguiAnalisiInstagramAutomatica(env).catch(
        (errore) => {
          console.error(
            "Errore analisi Instagram automatica:",
            errore
          );
        }
      );

    /*
     * Rete di sicurezza: se un avviso non e' partito dal browser di
     * chi ha scritto (rete caduta, pagina chiusa di notte), lo
     * recupera qui e lo manda agli admin.
     */
    const recuperoNotifiche =
      recuperaNotificheMancanti(env).catch(
        (errore) => {
          console.error(
            "Errore recupero notifiche:",
            errore
          );
        }
      );

    /*
     * Una volta al giorno cerca eventi nella cartella Google Drive
     * condivisa e li salva come "inAttesa". Le email non si
     * controllano in automatico.
     */
    const controlliEventi =
      eseguiControlliAutomaticiEventi(env).catch(
        (errore) => {
          console.error(
            "Errore controlli automatici eventi:",
            errore
          );
        }
      );

    /*
     * Salva le coordinate degli eventi nuovi, a piccoli blocchi:
     * cosi' la mappa li mostra subito, senza cercarli ogni volta.
     */
    const geocodificaEventi =
      geocodificaEventiMancantiAutomatica(env).catch(
        (errore) => {
          console.error(
            "Errore geocodifica automatica eventi:",
            errore
          );
        }
      );

    /*
     * Ogni ora toglie gli eventi passati senza ripetizioni. Le
     * ripetizioni restano sempre.
     */
    const puliziaEventi =
      pulisciEventiPassatiAutomatico(env).catch(
        (errore) => {
          console.error(
            "Errore pulizia eventi passati:",
            errore
          );
        }
      );

    /*
     * Ogni ora controlla i consumi dei servizi: se una voce con limite
     * arriva all'80%, avvisa solo gli admin (una volta al giorno).
     */
    const avvisiConsumi =
      controlloAvvisiConsumiAutomatico(env).catch((errore) => {
        console.error("Errore avvisi consumi:", errore);
      });

    /*
     * Gruppi permanenti: elimina i messaggi più vecchi della durata
     * scelta dagli admin (1 settimana di base, 15 giorni, 30 giorni,
     * 3 mesi oppure mai).
     */
    const puliziaMessaggiGruppi =
      pulisciMessaggiGruppiScaduti(env).catch((errore) => {
        console.error(
          "Errore pulizia messaggi gruppi:",
          errore
        );
      });

    /*
     * Chat: tutte le foto spariscono dopo 7 giorni.
     */
    const puliziaFotoChat =
      pulisciFotoChatScadute(env).catch(
        (errore) => {
          console.error(
            "Errore pulizia foto chat:",
            errore
          );
        }
      );

    /*
     * Promemoria push degli eventi: manda le notifiche scadute.
     */
    const promemoriaEventi =
      inviaPromemoriaEventiAutomatici(env).catch(
        (errore) => {
          console.error(
            "Errore promemoria eventi:",
            errore
          );
        }
      );

    /*
     * Pubblicazione manuale Instagram: spotted ed eventi non
     * approvati entro 7 giorni vengono rifiutati in automatico.
     */
    const rifiutoInstagram =
      pulisciScadutiAutomatico(env).catch(
        (errore) => {
          console.error(
            "Errore pulizia automatica scaduti:",
            errore
          );
        }
      );

    if (ctx?.waitUntil) {
      ctx.waitUntil(esecuzione);
      ctx.waitUntil(manutenzioneInstagram);
      ctx.waitUntil(analisiInstagram);
      ctx.waitUntil(recuperoNotifiche);
      ctx.waitUntil(controlliEventi);
      ctx.waitUntil(geocodificaEventi);
      ctx.waitUntil(puliziaEventi);
      ctx.waitUntil(avvisiConsumi);
      ctx.waitUntil(puliziaMessaggiGruppi);
      ctx.waitUntil(puliziaFotoChat);
      ctx.waitUntil(promemoriaEventi);
      ctx.waitUntil(rifiutoInstagram);
    } else {
      await esecuzione;
      await manutenzioneInstagram;
      await analisiInstagram;
      await recuperoNotifiche;
      await controlliEventi;
      await geocodificaEventi;
      await puliziaEventi;
      await avvisiConsumi;
      await puliziaMessaggiGruppi;
      await puliziaFotoChat;
      await promemoriaEventi;
      await rifiutoInstagram;
    }
  },

  async fetch(request, env, ctx) {
    const origin =
      request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers:
          creaHeadersCors(origin, env)
      });
    }

    const urlRichiesta =
      new URL(request.url);

    /*
     * Ponte dalla chat di Affitto Bologna: elimina in Spotted un
     * messaggio cancellato nell'altra chat.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/affitto-chat/elimina"
    ) {
      try {
        const chiave =
          request.headers.get("x-affitto-bridge-secret") || "";

        if (
          !env.AFFITTO_BRIDGE_SECRET ||
          chiave !== env.AFFITTO_BRIDGE_SECRET
        ) {
          return rispostaJson(
            { success: false, error: "Non autorizzato." },
            401,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const risultato = await eliminaMessaggioMirrorAffitto({
          env,
          accessToken,
          id: corpo.originMessageId || corpo.id
        });

        if (risultato.errore) {
          return rispostaJson(
            { success: false, error: risultato.errore },
            400,
            origin,
            env
          );
        }

        return rispostaJson(
          { success: true, deleted: risultato.deleted },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /affitto-chat/elimina:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'eliminazione del messaggio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Ponte dalla chat di Affitto Bologna: copia un messaggio nel gruppo
     * AFFITTO BOLOGNA di Spotted e avvisa i membri del gruppo.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/affitto-chat/mirror"
    ) {
      try {
        const chiave =
          request.headers.get("x-affitto-bridge-secret") || "";

        if (
          !env.AFFITTO_BRIDGE_SECRET ||
          chiave !== env.AFFITTO_BRIDGE_SECRET
        ) {
          return rispostaJson(
            { success: false, error: "Non autorizzato." },
            401,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const azione = String(corpo.action || "")
          .trim()
          .toLowerCase();

        if (
          azione === "delete" ||
          azione === "elimina" ||
          corpo.deleted === true ||
          corpo.eliminato === true
        ) {
          const serviceAccount = JSON.parse(
            env.FIREBASE_SERVICE_ACCOUNT
          );
          const accessToken = await ottieniAccessToken(
            serviceAccount
          );
          const risultato = await eliminaMessaggioMirrorAffitto({
            env,
            accessToken,
            id: corpo.originMessageId || corpo.id
          });

          if (risultato.errore) {
            return rispostaJson(
              { success: false, error: risultato.errore },
              400,
              origin,
              env
            );
          }

          return rispostaJson(
            { success: true, deleted: risultato.deleted },
            200,
            origin,
            env
          );
        }

        const idAffitto = String(corpo.id || "").trim();
        const testo = String(corpo.text || "").trim().slice(0, 1000);
        const senderId = String(corpo.senderId || "")
          .trim()
          .slice(0, 80);
        const senderName =
          String(corpo.senderName || "Utente Affitto Bologna")
            .trim()
            .slice(0, 60) || "Utente Affitto Bologna";
        const tipoMessaggio = String(corpo.type || "")
          .trim()
          .toLowerCase();
        const listingId = /^[A-Za-z0-9_-]{1,120}$/.test(
          String(corpo.listingId || "").trim()
        )
          ? String(corpo.listingId || "").trim()
          : "";
        const listingType =
          corpo.listingType === "roommateAds"
            ? "roommateAds"
            : corpo.listingType === "properties"
            ? "properties"
            : "";
        const annuncio =
          tipoMessaggio === "listing" ||
          Boolean(listingId) ||
          Boolean(listingType) ||
          (!senderId && senderName === "Affitto Bologna");
        const dataCreazione = new Date(
          String(corpo.createdAt || "")
        );
        const createdAt = Number.isNaN(dataCreazione.getTime())
          ? new Date().toISOString()
          : dataCreazione.toISOString();
        const fotoGrezza = String(corpo.photo || "");
        const fotoValida =
          /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
            fotoGrezza
          ) && fotoGrezza.length <= 700000
            ? fotoGrezza
            : "";

        if (
          !/^[A-Za-z0-9_-]{1,80}$/.test(idAffitto) ||
          (!testo && !fotoValida)
        ) {
          return rispostaJson(
            { success: false, error: "Messaggio non valido." },
            400,
            origin,
            env
          );
        }

        const docId = `aff-${idAffitto}`;
        const percorso =
          `groupChats/${AFFITTO_BOLOGNA_GROUP_ID}` +
          `/messages/${docId}`;
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const esistente = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        }).catch(() => null);

        if (esistente) {
          return rispostaJson(
            { success: true, duplicate: true, id: docId },
            200,
            origin,
            env
          );
        }

        const fields = {
          postId: { stringValue: AFFITTO_BOLOGNA_GROUP_ID },
          userId: {
            stringValue: `affitto:${senderId || "ospite"}`
          },
          nickname: { stringValue: senderName },
          text: { stringValue: testo || "📷 Foto" },
          createdAt: { stringValue: createdAt },
          origin: { stringValue: "affitto" },
          originMessageId: { stringValue: idAffitto },
          originUrl: {
            stringValue: AFFITTO_BOLOGNA_CHAT_URL
          },
          clientId: { stringValue: `affitto-${idAffitto}` }
        };

        if (annuncio) {
          fields.type = { stringValue: "listing" };

          if (listingId) {
            fields.listingId = { stringValue: listingId };
          }

          if (listingType) {
            fields.listingType = { stringValue: listingType };
          }
        }

        if (fotoValida) {
          fields.photo = { stringValue: fotoValida };
          fields.photoExpiresAt = {
            stringValue: new Date(
              Date.parse(createdAt) + 7 * 24 * 60 * 60 * 1000
            ).toISOString()
          };
        }

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso,
          fields
        });

        try {
          const bucketAnnunci = Math.floor(
            Date.parse(createdAt) / (30 * 60 * 1000)
          );

          await notificaChatGruppo({
            env,
            accessToken,
            attore: {
              uid: `affitto:${senderId || "ospite"}`
            },
            postId: AFFITTO_BOLOGNA_GROUP_ID,
            eventId: docId,
            eventIdNotifica: annuncio
              ? `annunci-${bucketAnnunci}`
              : docId,
            testoNotifica: annuncio
              ? "Ci sono nuovi annunci in chat"
              : "",
            tipo: "messaggio",
            nome: senderName,
            conteggio: 1
          });
        } catch (erroreNotifica) {
          console.warn(
            "Messaggio di Affitto copiato, notifica non inviata:",
            erroreNotifica?.message || erroreNotifica
          );
        }

        return rispostaJson(
          { success: true, id: docId },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /affitto-chat/mirror:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la copia del messaggio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Endpoint pubblico di controllo.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/"
    ) {



      return rispostaJson(
        {
          success: true,
          service:
            "Spotted Bologna Push Worker",
          status: "online"
        },
        200,
        origin,
        env
      );
    }

    /*
     * Controllo rapido di email e nickname liberi. Lo usano la
     * registrazione, il primo accesso e il cambio nickname prima di
     * salvare: cosi' l'utente vede subito un messaggio chiaro.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/utenti/verifica"
    ) {
      try {
        const corpo = await request.json().catch(() => ({}));
        const email = String(corpo.email || "").trim().toLowerCase();
        const nickname = String(corpo.nickname || "").trim().toLowerCase();

        if (!email && !nickname) {
          return rispostaJson(
            { success: false, error: "Email o nickname mancante." },
            400,
            origin,
            env
          );
        }

        const conflitto = await trovaConflittiUtente(env, {
          email,
          nickname
        });

        return rispostaJson(
          {
            success: true,
            ...(email ? { emailDisponibile: !conflitto.email } : {}),
            ...(nickname
              ? { nicknameDisponibile: !conflitto.nickname }
              : {})
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error("Errore endpoint /utenti/verifica:", errore);
        return rispostaJson(
          { success: false, error: "Controllo non riuscito. Riprova." },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Dati pubblici su Supabase: letture con cache e scritture.
     * Tutte le scritture arrivano da qui, cosi' la chiave di Supabase
     * resta solo nel Worker e la versione della cache cambia subito.
     */
    if (urlRichiesta.pathname.startsWith("/data/")) {
      try {
        if (
          request.method === "GET" &&
          urlRichiesta.pathname === "/data/attendi"
        ) {
          return await gestisciAttesaVersione(env, urlRichiesta);
        }
        if (request.method === "GET") {
          return await gestisciLetturaDati(
            request,
            env,
            urlRichiesta
          );
        }
        if (
          request.method === "POST" &&
          urlRichiesta.pathname === "/data/write"
        ) {
          return await gestisciScritturaDati(request, env);
        }
        return rispostaDati(
          { ok: false, error: "Metodo non supportato." },
          405
        );
      } catch (errore) {
        console.error("Errore endpoint /data:", errore);
        return rispostaDati(
          {
            ok: false,
            error: errore?.message || "Errore dati."
          },
          500
        );
      }
    }

    /*
     * Moderazione automatica con Gemini.
     *
     * Endpoint pubblico: lo usa anche chi scrive senza account. Il
     * Worker tiene la chiave API, quindi non finisce nel browser.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/moderate"
    ) {
      try {
        if (origin && !origineInElenco(origin, env)) {
          console.warn(
            "Origine fuori da ALLOWED_ORIGIN:",
            origin
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const testo = String(corpo.testo || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, MODERAZIONE_MAX_CARATTERI);

        if (!testo) {
          return rispostaJson(
            {
              success: false,
              error: "Testo mancante."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const verdetto = await analizzaTestoConGemini({
          env,
          accessToken,
          testo
        });

        return rispostaJson(
          {
            success: true,
            attiva: verdetto.attiva,
            flagged: verdetto.flagged,
            motivo: verdetto.motivo
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /moderate:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore della moderazione automatica."
          },
          502,
          origin,
          env
        );
      }
    }

    /*
     * Spotted appena inviato.
     *
     * Il browser salva lo spotted in pendingPosts e chiama qui: la
     * risposta parte subito, il controllo di Gemini gira dopo (in
     * background). Chi scrive non aspetta l'IA, e i clic ripetuti non
     * creano una coda di controlli.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/moderate-spotted"
    ) {
      try {
        const corpo = await request
          .json()
          .catch(() => ({}));

        const pendingPostId = String(
          corpo.pendingPostId || ""
        ).trim();

        if (!pendingPostId) {
          return rispostaJson(
            {
              success: false,
              error: "Spotted mancante."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const documento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `pendingPosts/` +
              `${encodeURIComponent(pendingPostId)}`
          });

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Lo spotted non esiste."
            },
            404,
            origin,
            env
          );
        }

        const controllo = moderaSpottedInCoda({
          env,
          accessToken,
          pendingPostId
        }).catch((errore) => {
          console.error(
            "Controllo dello spotted in coda non riuscito:",
            errore
          );
        });

        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(controllo);
        } else {
          await controllo;
        }

        return rispostaJson(
          {
            success: true,
            presoInCarico: true
          },
          202,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /moderate-spotted:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore del controllo automatico."
          },
          502,
          origin,
          env
        );
      }
    }

    /*
     * Geocodifica un luogo per la mappa del Centro eventi.
     * Photon come primo servizio, Nominatim come riserva.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/geocodifica"
    ) {
      try {
        const luogo = String(
          urlRichiesta.searchParams.get("q") || ""
        ).trim();

        if (luogo.length < 3) {
          return rispostaJson(
            { ok: false, error: "Luogo troppo corto." },
            400,
            origin,
            env
          );
        }

        const risultato = await geocodificaEventoLuogo(luogo, {
          env
        });

        if (!risultato) {
          return rispostaJson(
            { ok: false, error: "Luogo non trovato." },
            404,
            origin,
            env
          );
        }

        return rispostaJson(
          { ok: true, ...risultato },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error("Errore endpoint /geocodifica:", errore);
        return rispostaJson(
          {
            ok: false,
            error: "Ricerca del luogo non riuscita."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Centro eventi: elenco di eventi e categorie per admin,
     * moderatori e collaboratori.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/eventi/dati"
    ) {
      try {
        let uid = "";
        let ruolo = "ospite";
        const idTokenEventi = leggiBearerToken(request);

        if (idTokenEventi) {
          try {
            const identita = await verificaFirebaseIdToken(
              idTokenEventi,
              env
            );
            const profilo = await recuperaUtenteFirestore(
              identita.uid,
              idTokenEventi,
              env
            );
            uid = identita.uid;
            ruolo = String(profilo?.role || "user");
          } catch (erroreToken) {
            return rispostaJson(
              {
                success: false,
                error: "Sessione scaduta: rifai l'accesso."
              },
              401,
              origin,
              env
            );
          }
        } else {
          const ospite = idOspiteEvento(request);

          if (ospite) {
            uid = ospite;
            ruolo = "ospite";
          }
        }

        const membroStaff = [
          "admin",
          "moderatore",
          "collaboratore"
        ].includes(ruolo);
        const amministratore = ruolo === "admin";
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const proposteCommunityPromise = supabaseLeggiRighe(
          env,
          "posts",
          `select=id,data&${parametroUguale(
            "type",
            "groupProposal"
          )}`
        )
          .then((righe) => proposteCommunityDaRighe(righe))
          .catch((erroreProposte) => {
            console.warn(
              "Proposte community non lette:",
              erroreProposte?.message || erroreProposte
            );
            return [];
          });
        const [
          documentiEventi,
          documentiCategorie,
          documentiEliminati,
          proposteCommunity
        ] = await Promise.all([
          leggiCollezioneConServiceAccount({
            env,
            accessToken,
            percorso: "eventi"
          }),
          leggiCollezioneConServiceAccount({
            env,
            accessToken,
            percorso: "eventiCategorie"
          }),
          leggiCollezioneConServiceAccount({
            env,
            accessToken,
            percorso: "eventiCategorieEliminate"
          }),
          proposteCommunityPromise
        ]);

        let collaboratori = null;

        if (amministratore) {
          try {
            const righeUtenti = await supabaseLeggiRighe(
              env,
              "users",
              "select=id,data"
            );
            collaboratori = righeUtenti
              .filter(
                (riga) => riga?.data?.role === "collaboratore"
              )
              .map((riga) => ({
                uid: String(riga.id || ""),
                nome: String(
                  riga.data.nickname ||
                    riga.data.name ||
                    riga.data.email ||
                    riga.id ||
                    ""
                )
                  .trim()
                  .slice(0, 80)
              }))
              .filter((voce) => voce.uid)
              .sort((a, b) =>
                a.nome.localeCompare(b.nome, "it")
              );
          } catch (erroreCollaboratori) {
            console.warn(
              "Collaboratori non letti:",
              erroreCollaboratori.message
            );
          }
        }

        let listaEventi = eventiDaDocumenti(
          documentiEventi,
          uid,
          amministratore
        );

        if (!membroStaff) {
          listaEventi = listaEventi
            .filter((evento) => evento.stato !== "inAttesa")
            .map((evento) => {
              const copia = { ...evento };
              delete copia.autoreId;
              delete copia.segnalazioniDettagli;
              return copia;
            });
        }

        return rispostaJson(
          {
            success: true,
            eventi: listaEventi,
            proposteCommunity,
            ...(collaboratori
              ? { collaboratori }
              : {}),
            categorie: eventiDaDocumenti(
              documentiCategorie
            ),
            categorieEliminate: documentiEliminati
              .map((documento) =>
                String(documento.name || "")
                  .split("/")
                  .pop()
              )
              .filter(Boolean)
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/dati:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile leggere gli eventi."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Promemoria push di un evento: lo attiva un utente registrato
     * dal popup del tasto Calendario. Il cron orario manda la push
     * quando arriva il momento.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/promemoria"
    ) {
      try {
        const controllo = await verificaUtenteRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const eventoId = String(corpo.eventoId || "")
          .trim()
          .slice(0, 128);
        const dataEvento = String(corpo.data || "").trim();
        const oraEvento = String(corpo.ora || "").trim();

        if (
          !eventoId ||
          !/^\d{4}-\d{2}-\d{2}$/.test(dataEvento) ||
          (oraEvento && !/^\d{1,2}:\d{2}$/.test(oraEvento))
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Evento, data o orario non validi."
            },
            400,
            origin,
            env
          );
        }

        const adesso = new Date();
        const calcolo = calcolaQuandoPromemoriaEvento({
          data: dataEvento,
          ora: oraEvento,
          adesso
        });

        if (calcolo.errore) {
          return rispostaJson(
            {
              success: false,
              error: calcolo.errore
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoEvento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso: `eventi/${encodeURIComponent(eventoId)}`
          });

        if (!documentoEvento) {
          return rispostaJson(
            { success: false, error: "Evento non trovato." },
            404,
            origin,
            env
          );
        }

        const datiEvento = eventiDatiDaDocumento(documentoEvento);
        const titolo = String(
          datiEvento.titolo || corpo.titolo || "Evento"
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120);
        const luogo = String(
          datiEvento.luogo || corpo.luogo || ""
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 140);
        const percorso =
          "eventiPromemoria/" +
          encodeURIComponent(
            idPromemoriaEvento(
              controllo.uid,
              eventoId,
              dataEvento
            )
          );

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso,
          fields: {
            userId: { stringValue: controllo.uid },
            eventoId: { stringValue: eventoId },
            titolo: { stringValue: titolo },
            luogo: { stringValue: luogo },
            dataEvento: { stringValue: dataEvento },
            oraEvento: { stringValue: oraEvento },
            quando: {
              stringValue: calcolo.quando.toISOString()
            },
            creatoIl: {
              stringValue: adesso.toISOString()
            }
          }
        });

        const quandoItalia = new Intl.DateTimeFormat(
          "it-IT",
          {
            timeZone: FUSO_ITALIA,
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
          }
        ).format(calcolo.quando);

        return rispostaJson(
          {
            success: true,
            quando: calcolo.quando.toISOString(),
            messaggio: `Notifica push attivata: ti avvisiamo il ${quandoItalia}.`
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/promemoria:",
          errore
        );
        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile attivare la notifica."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Salva le coordinate degli eventi che non le hanno ancora.
     * Si usa una volta per riempire la mappa: dopo, gli eventi sono
     * gia' pronti e il Centro eventi non deve piu' cercarli.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/geocodifica"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin"],
          "Solo gli admin possono aggiornare le coordinate degli eventi."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const esito = await geocodificaEventiMancanti({
          env,
          accessToken,
          limite: corpo.limite,
          riprova: Boolean(corpo.riprova)
        });

        return rispostaJson(
          {
            success: true,
            ...esito
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/geocodifica:",
          errore
        );
        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile aggiornare le coordinate."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Salva un evento: admin per tutti, collaboratore solo per i
     * propri eventi. I nuovi eventi del collaboratore vanno in
     * "inAttesa" per l'approvazione.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/salva"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin", "collaboratore"],
          "Solo admin e collaboratori possono salvare gli eventi."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "").trim();
        const evento =
          corpo.evento &&
          typeof corpo.evento === "object"
            ? corpo.evento
            : {};
        const campi = campiEventoDaCliente(evento);
        const descrizioneCliente = separaFonteDaDescrizione(
          campi.descrizione.stringValue,
          ""
        );
        const fonteCliente = descrizioneCliente.fonte;

        campi.descrizione = {
          stringValue: descrizioneCliente.descrizione
        };

        if (
          !campi.titolo.stringValue ||
          !campi.categoria.stringValue ||
          !/^\d{4}-\d{2}-\d{2}$/.test(campi.data.stringValue)
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Titolo, categoria e data sono obbligatori."
            },
            400,
            origin,
            env
          );
        }

        /*
         * Se l'indirizzo non e' stato scelto dall'elenco, le
         * coordinate si ricavano qui e restano salvate: la mappa
         * mostra subito il segnaposto.
         */
        const luogoTesto = String(
          campi.luogo?.stringValue || ""
        ).trim();
        const haCoordinate =
          campi.luogoLat &&
          !("nullValue" in campi.luogoLat);
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );

        if (!haCoordinate && luogoTesto.length >= 3) {
          const luoghiAppresi = await leggiLuoghiAppresi({
            env,
            accessToken
          });
          const posizione = await geocodificaEventoLuogo(
            luogoTesto,
            { env, accessToken, luoghiAppresi }
          );

          campi.luogoLat = numeroEventoFirestore(
            posizione?.lat
          );
          campi.luogoLon = numeroEventoFirestore(
            posizione?.lon
          );
          campi.luogoNonTrovato = {
            stringValue: posizione
              ? ""
              : luogoTesto.slice(0, 200)
          };
        } else {
          campi.luogoNonTrovato = { stringValue: "" };

          if (haCoordinate && luogoTesto.length >= 3) {
            await salvaLuogoAppreso({
              env,
              accessToken,
              luogo: luogoTesto,
              risultato: {
                lat: valoreFirestore(campi.luogoLat),
                lon: valoreFirestore(campi.luogoLon),
                fonte: "manuale",
                indirizzo: luogoTesto
              }
            });
          }
        }

        const amministratore =
          controllo.profilo?.role === "admin";
        const adesso = new Date().toISOString();

        if (!id) {
          if (fonteCliente) {
            campi.fonte = {
              stringValue: fonteCliente.slice(0, 200)
            };
          }

          if (!amministratore) {
            let approvaCollaboratore = false;

            try {
              const impostazioniEventi =
                await leggiImpostazioniEventi({
                  env,
                  accessToken
                });
              approvaCollaboratore = Boolean(
                impostazioniEventi.approvazioneAutomaticaCollaboratori
              );
            } catch (erroreImpostazioni) {
              console.warn(
                "Impostazioni eventi non lette:",
                erroreImpostazioni.message
              );
            }

            campi.stato = {
              stringValue: approvaCollaboratore
                ? "approvato"
                : "inAttesa"
            };
            campi.origine = {
              stringValue: "collaboratore"
            };
            campi.autoreId = {
              stringValue: controllo.uid
            };
            campi.autoreNome = {
              stringValue: String(
                controllo.profilo?.nickname || ""
              ).slice(0, 80)
            };
          }

          campi.createdAt = { stringValue: adesso };
          campi.updatedAt = { stringValue: adesso };

          const creato = await creaDocumentoConServiceAccount(
            {
              env,
              accessToken,
              collectionId: "eventi",
              fields: campi
            }
          );
          const nuovoId = String(creato?.name || "")
            .split("/")
            .pop();

          return rispostaJson(
            { success: true, id: nuovoId },
            200,
            origin,
            env
          );
        }

        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`
        });

        if (!documento) {
          return rispostaJson(
            { success: false, error: "Evento non trovato." },
            404,
            origin,
            env
          );
        }

        const esistente = eventiDatiDaDocumento(documento);

        if (
          !amministratore &&
          String(esistente.autoreId || "") !== controllo.uid
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Puoi modificare solo i tuoi eventi."
            },
            403,
            origin,
            env
          );
        }

        const fonteEsistente = separaFonteDaDescrizione(
          String(esistente.descrizione || ""),
          String(esistente.fonte || "")
        ).fonte;
        const fonteFinale =
          String(fonteEsistente || "").trim() ||
          String(fonteCliente || "").trim();

        if (fonteFinale) {
          campi.fonte = {
            stringValue: fonteFinale.slice(0, 200)
          };
        }

        /*
         * Solo l'admin puo' assegnare un evento gia' presente a un
         * collaboratore (o toglierlo). Il collaboratore poi lo vede
         * tra i propri eventi e lo puo' modificare.
         */
        if (
          amministratore &&
          corpo.assegnaA !== undefined
        ) {
          const targetUid = String(
            corpo.assegnaA || ""
          ).trim();

          if (!targetUid) {
            campi.autoreId = { stringValue: "" };
            campi.autoreNome = { stringValue: "" };
          } else {
            const profiloDestinatario =
              await leggiProfiloDaSupabase(env, targetUid);

            if (
              !profiloDestinatario ||
              profiloDestinatario.role !== "collaboratore"
            ) {
              return rispostaJson(
                {
                  success: false,
                  error:
                    "Puoi assegnare l'evento solo a un collaboratore."
                },
                400,
                origin,
                env
              );
            }

            campi.autoreId = { stringValue: targetUid };
            campi.autoreNome = {
              stringValue: String(
                profiloDestinatario.nickname ||
                  profiloDestinatario.name ||
                  ""
              ).slice(0, 80)
            };
          }
        }

        campi.updatedAt = { stringValue: adesso };

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`,
          fields: campi,
          campiAggiornati: Object.keys(campi)
        });

        if (amministratore) {
          await imparaDaModificaEvento({
            env,
            accessToken,
            esistente,
            nuovo: {
              titolo: campi.titolo.stringValue,
              luogo: campi.luogo.stringValue,
              descrizione: campi.descrizione.stringValue,
              data: campi.data.stringValue,
              ora: campi.ora.stringValue,
              categorie: (
                campi.categorie?.arrayValue?.values || []
              ).map((voce) => voce.stringValue)
            }
          });
        }

        return rispostaJson(
          { success: true, id },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/salva:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile salvare l'evento."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Elimina un evento: admin per tutti, collaboratore per i propri,
     * moderatore solo per le proposte in attesa.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/elimina"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin", "moderatore", "collaboratore"],
          "Solo admin, moderatori e collaboratori possono eliminare gli eventi."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "").trim();

        if (!id) {
          return rispostaJson(
            { success: false, error: "Evento mancante." },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`
        });

        if (!documento) {
          return rispostaJson(
            { success: false, error: "Evento non trovato." },
            404,
            origin,
            env
          );
        }

        const amministratore =
          controllo.profilo?.role === "admin";
        const moderatore =
          controllo.profilo?.role === "moderatore";
        const esistente = eventiDatiDaDocumento(documento);

        if (moderatore) {
          if (String(esistente.stato || "") !== "inAttesa") {
            return rispostaJson(
              {
                success: false,
                error:
                  "Il moderatore può eliminare solo le proposte in attesa."
              },
              403,
              origin,
              env
            );
          }
        } else if (
          !amministratore &&
          String(esistente.autoreId || "") !== controllo.uid
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Puoi eliminare solo i tuoi eventi."
            },
            403,
            origin,
            env
          );
        }

        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`
        });

        return rispostaJson(
          { success: true, id },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/elimina:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile eliminare l'evento."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /* Approva un evento in ingresso: admin e moderatori. */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/approva"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin", "moderatore"],
          "Solo admin e moderatori possono approvare gli eventi."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "").trim();

        if (!id) {
          return rispostaJson(
            { success: false, error: "Evento mancante." },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const adesso = new Date().toISOString();

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`,
          fields: {
            stato: { stringValue: "approvato" },
            updatedAt: { stringValue: adesso }
          },
          campiAggiornati: ["stato", "updatedAt"]
        });

        return rispostaJson(
          { success: true, id },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/approva:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile approvare l'evento."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Approva o rifiuta un evento per la lista Instagram: admin e
     * moderatori. Lo stato decide se l'evento compare nella sezione
     * «📸 Instagram» della dashboard community.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/instagram"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin", "moderatore"],
          "Solo admin e moderatori possono approvare o rifiutare gli eventi per Instagram."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "").trim();
        const azione = corpo.azione === "rifiuta" ? "rifiuta" : "approva";

        if (!id) {
          return rispostaJson(
            { success: false, error: "Evento mancante." },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const adesso = new Date().toISOString();
        const da = String(
          controllo.profilo?.nickname ||
            controllo.profilo?.name ||
            "Staff"
        ).slice(0, 80);
        const approvato = azione === "approva";

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`,
          fields: {
            instagramStato: {
              stringValue: approvato ? "approvato" : "rifiutato"
            },
            instagramApprovatoIl: {
              stringValue: approvato ? adesso : ""
            },
            instagramApprovatoDa: {
              stringValue: approvato ? da : ""
            },
            instagramRifiutatoIl: {
              stringValue: approvato ? "" : adesso
            },
            instagramRifiutatoDa: {
              stringValue: approvato ? "" : da
            },
            updatedAt: { stringValue: adesso }
          },
          campiAggiornati: [
            "instagramStato",
            "instagramApprovatoIl",
            "instagramApprovatoDa",
            "instagramRifiutatoIl",
            "instagramRifiutatoDa",
            "updatedAt"
          ]
        });

        return rispostaJson(
          {
            success: true,
            id,
            instagramStato: approvato ? "approvato" : "rifiutato",
            instagramApprovatoIl: approvato ? adesso : "",
            instagramApprovatoDa: approvato ? da : "",
            instagramRifiutatoIl: approvato ? "" : adesso,
            instagramRifiutatoDa: approvato ? "" : da
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/instagram:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile aggiornare l'evento per Instagram."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Like, dislike e segnala di un evento: li usano admin,
     * moderatori e collaboratori del Centro eventi. Si salvano gli
     * uid, cosi' la stessa persona puo' togliere il proprio voto.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/reazione"
    ) {
      try {
        const idTokenReazione = leggiBearerToken(request);
        const corpo = await request
          .json()
          .catch(() => ({}));
        let controllo = null;

        if (idTokenReazione) {
          try {
            const identita = await verificaFirebaseIdToken(
              idTokenReazione,
              env
            );
            const profilo = await recuperaUtenteFirestore(
              identita.uid,
              idTokenReazione,
              env
            );
            controllo = { uid: identita.uid, profilo };
          } catch (erroreToken) {
            return rispostaJson(
              {
                success: false,
                error: "Sessione scaduta: rifai l'accesso."
              },
              401,
              origin,
              env
            );
          }
        } else {
          const ospite = idOspiteEvento(request, corpo);

          if (ospite) {
            controllo = { uid: ospite, profilo: null };
          }
        }

        if (!controllo) {
          return rispostaJson(
            {
              success: false,
              error: "Accedi per reagire agli eventi."
            },
            401,
            origin,
            env
          );
        }
        const id = String(corpo.id || "").trim();
        const azione = String(corpo.azione || "")
          .trim()
          .toLowerCase();
        const motivo = String(corpo.motivo || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300);

        if (
          !id ||
          !["like", "dislike", "segnala", "annulla-segnala"].includes(
            azione
          )
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Evento o azione non validi."
            },
            400,
            origin,
            env
          );
        }

        if (azione === "segnala" && motivo.length < 3) {
          return rispostaJson(
            {
              success: false,
              error:
                "Scrivi la motivazione della segnalazione (almeno 3 caratteri)."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`
        });

        if (!documento) {
          return rispostaJson(
            { success: false, error: "Evento non trovato." },
            404,
            origin,
            env
          );
        }

        const esistente = eventiDatiDaDocumento(documento);
        const ruoloUtente = String(
          controllo.profilo?.role ||
            (uidOspiteEvento(controllo.uid) ? "ospite" : "user")
        );

        if (
          esistente.stato === "inAttesa" &&
          !["admin", "moderatore", "collaboratore"].includes(
            ruoloUtente
          )
        ) {
          return rispostaJson(
            { success: false, error: "Evento non trovato." },
            404,
            origin,
            env
          );
        }

        const uid = controllo.uid;
        const adesso = new Date().toISOString();
        let likeUtenti = elencoUtentiEvento(
          esistente.likeUtenti
        );
        let dislikeUtenti = elencoUtentiEvento(
          esistente.dislikeUtenti
        );
        let segnalatoDa = elencoUtentiEvento(
          esistente.segnalatoDa
        );
        let dettagliSegnalazioni = (
          Array.isArray(esistente.segnalazioniDettagli)
            ? esistente.segnalazioniDettagli
            : []
        )
          .map((voce) => ({
            uid: String(voce?.uid || ""),
            motivo: String(voce?.motivo || "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 300),
            autore: String(voce?.autore || "")
              .trim()
              .slice(0, 80),
            quando: String(voce?.quando || "")
          }))
          .filter((voce) => voce.uid && voce.motivo);

        if (azione === "like") {
          if (likeUtenti.includes(uid)) {
            likeUtenti = likeUtenti.filter(
              (voce) => voce !== uid
            );
          } else {
            likeUtenti = [...likeUtenti, uid];
            dislikeUtenti = dislikeUtenti.filter(
              (voce) => voce !== uid
            );
          }
        } else if (azione === "dislike") {
          if (dislikeUtenti.includes(uid)) {
            dislikeUtenti = dislikeUtenti.filter(
              (voce) => voce !== uid
            );
          } else {
            dislikeUtenti = [...dislikeUtenti, uid];
            likeUtenti = likeUtenti.filter(
              (voce) => voce !== uid
            );
          }
        } else if (azione === "segnala") {
          if (!segnalatoDa.includes(uid)) {
            segnalatoDa = [...segnalatoDa, uid];
          }

          dettagliSegnalazioni = dettagliSegnalazioni.filter(
            (voce) => voce.uid !== uid
          );
          dettagliSegnalazioni.push({
            uid,
            motivo,
            autore: String(
              controllo.profilo?.nickname ||
                (uidOspiteEvento(uid) ? "Ospite" : "")
            ).slice(0, 80),
            quando: adesso
          });
          dettagliSegnalazioni = dettagliSegnalazioni.slice(-100);
        } else if (azione === "annulla-segnala") {
          segnalatoDa = segnalatoDa.filter(
            (voce) => voce !== uid
          );
          dettagliSegnalazioni = dettagliSegnalazioni.filter(
            (voce) => voce.uid !== uid
          );
        }

        const arrayFirestore = (elenco) => ({
          arrayValue: {
            values: elenco.map((voce) => ({
              stringValue: voce
            }))
          }
        });

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventi/${encodeURIComponent(id)}`,
          fields: {
            likeUtenti: arrayFirestore(likeUtenti),
            dislikeUtenti: arrayFirestore(dislikeUtenti),
            segnalatoDa: arrayFirestore(segnalatoDa),
            segnalazioniDettagli: campoFirestore(
              dettagliSegnalazioni
            ),
            updatedAt: { stringValue: adesso }
          },
          campiAggiornati: [
            "likeUtenti",
            "dislikeUtenti",
            "segnalatoDa",
            "segnalazioniDettagli",
            "updatedAt"
          ]
        });

        return rispostaJson(
          {
            success: true,
            id,
            like: likeUtenti.length,
            dislike: dislikeUtenti.length,
            segnalazioni: Math.max(
              segnalatoDa.length,
              dettagliSegnalazioni.length
            ),
            segnalazioniDettagli: [
              "admin",
              "moderatore",
              "collaboratore"
            ].includes(ruoloUtente)
              ? dettagliSegnalazioni.map((voce) => ({
                  motivo: voce.motivo,
                  autore: voce.autore,
                  quando: voce.quando,
                  mia: voce.uid === uid
                }))
              : [],
            mioLike: likeUtenti.includes(uid),
            mioDislike: dislikeUtenti.includes(uid),
            miaSegnalazione: segnalatoDa.includes(uid)
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/reazione:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile salvare la reazione."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /* Categorie eventi: crea o aggiorna (solo admin). */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/eventi/categorie/salva"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "")
          .trim()
          .toLowerCase();
        const nome = String(corpo.nome || "")
          .trim()
          .slice(0, 40);

        if (
          !/^[a-z0-9][a-z0-9-]{0,59}$/.test(id) ||
          !nome
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Nome o identificativo della categoria non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const percorsoCategoria = `eventiCategorie/${encodeURIComponent(
          id
        )}`;
        let documentoCategoria = null;

        try {
          documentoCategoria =
            await leggiDocumentoConServiceAccount({
              env,
              accessToken,
              percorso: percorsoCategoria
            });
        } catch (erroreLetturaCategoria) {
          documentoCategoria = null;
        }

        const createdAtEsistente = String(
          valoreFirestore(
            documentoCategoria?.fields?.createdAt
          ) || ""
        );
        const campiCategoria = {
          nome: { stringValue: nome },
          createdAt: {
            stringValue:
              createdAtEsistente ||
              new Date().toISOString()
          }
        };
        const campiAggiornatiCategoria = [
          "nome",
          "createdAt"
        ];

        if (corpo.emoji !== undefined) {
          const emoji = Array.from(
            String(corpo.emoji ?? "").trim()
          )
            .slice(0, 8)
            .join("");

          campiCategoria.emoji = { stringValue: emoji };
          campiAggiornatiCategoria.push("emoji");
        }

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: percorsoCategoria,
          fields: campiCategoria,
          campiAggiornati: campiAggiornatiCategoria
        });

        /* Se la categoria era stata eliminata, ora torna attiva. */
        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventiCategorieEliminate/${encodeURIComponent(
            id
          )}`
        });

        return rispostaJson(
          { success: true, id },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/categorie/salva:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile salvare la categoria."
          },
          500,
          origin,
          env
        );
      }
    }

    /* Categorie eventi: elimina (solo admin). */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/eventi/categorie/elimina"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));
        const id = String(corpo.id || "").trim();
        const nome = String(corpo.nome || "")
          .trim()
          .slice(0, 40);

        if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)) {
          return rispostaJson(
            {
              success: false,
              error: "Categoria non valida."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );

        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventiCategorie/${encodeURIComponent(
            id
          )}`
        });

        /*
         * Vale anche per le categorie predefinite: il segnaposto
         * eliminato le toglie dal Centro eventi e dall'IA finche'
         * l'admin non ne crea una nuova con lo stesso nome.
         */
        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `eventiCategorieEliminate/${encodeURIComponent(
            id
          )}`,
          fields: {
            nome: { stringValue: nome },
            eliminataAt: {
              stringValue: new Date().toISOString()
            }
          },
          campiAggiornati: ["nome", "eliminataAt"]
        });

        return rispostaJson(
          { success: true, id },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/categorie/elimina:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non è stato possibile eliminare la categoria."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Mittenti Gmail da leggere (solo admin): elenco salvato e
     * modifica. Senza mittenti il Worker legge solo le newsletter.
     */
    if (
      (request.method === "GET" &&
        urlRichiesta.pathname === "/eventi/gmail") ||
      (request.method === "POST" &&
        urlRichiesta.pathname ===
          "/eventi/gmail/config")
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configGmail =
          await leggiConfigGmailEventi({
            env,
            accessToken
          });
        const impostazioniEventi =
          await leggiImpostazioniEventi({
            env,
            accessToken
          }).catch(() => ({
            approvazioneAutomaticaDrive: false,
            approvazioneAutomaticaCollaboratori: false
          }));

        if (request.method === "GET") {
          return rispostaJson(
            {
              success: true,
              mittenti: elencoMittenti(
                configGmail.mittenti
              ),
              ultimoControllo:
                configGmail.ultimoControllo,
              ultimoEsito: configGmail.ultimoEsito,
              gmailCollegato: gmailConfigurato(env),
              cartellaDrive:
                configGmail.cartellaDrive,
              ultimoControlloDrive:
                configGmail.ultimoControlloDrive,
              ultimoEsitoDrive:
                configGmail.ultimoEsitoDrive,
              istruzioni: configGmail.istruzioni,
              approvazioneAutomaticaDrive:
                impostazioniEventi.approvazioneAutomaticaDrive,
              approvazioneAutomaticaCollaboratori:
                impostazioniEventi.approvazioneAutomaticaCollaboratori
            },
            200,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        if (corpo.mittenti !== undefined) {
          configGmail.mittenti = ripulisciMittenti(
            corpo.mittenti
          );
        }

        if (corpo.cartellaDrive !== undefined) {
          try {
            configGmail.cartellaDrive =
              pulisciLinkCartellaDrive(
                corpo.cartellaDrive
              );
          } catch (erroreCartella) {
            return rispostaJson(
              {
                success: false,
                error: erroreCartella.message
              },
              400,
              origin,
              env
            );
          }
        }

        if (corpo.istruzioni !== undefined) {
          configGmail.istruzioni = pulisciIstruzioniEventi(
            corpo.istruzioni
          );
        }

        await salvaConfigGmailEventi({
          env,
          accessToken,
          configurazione: configGmail
        });

        const modificheImpostazioni = {};

        if (corpo.approvazioneAutomaticaDrive !== undefined) {
          modificheImpostazioni.approvazioneAutomaticaDrive =
            Boolean(corpo.approvazioneAutomaticaDrive);
        }

        if (
          corpo.approvazioneAutomaticaCollaboratori !== undefined
        ) {
          modificheImpostazioni.approvazioneAutomaticaCollaboratori =
            Boolean(corpo.approvazioneAutomaticaCollaboratori);
        }

        if (Object.keys(modificheImpostazioni).length > 0) {
          await salvaImpostazioniEventi({
            env,
            accessToken,
            modifiche: modificheImpostazioni
          });
          Object.assign(
            impostazioniEventi,
            modificheImpostazioni
          );
        }

        return rispostaJson(
          {
            success: true,
            mittenti: elencoMittenti(
              configGmail.mittenti
            ),
            cartellaDrive:
              configGmail.cartellaDrive,
            istruzioni: configGmail.istruzioni,
            approvazioneAutomaticaDrive:
              impostazioniEventi.approvazioneAutomaticaDrive,
            approvazioneAutomaticaCollaboratori:
              impostazioniEventi.approvazioneAutomaticaCollaboratori
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/gmail/config:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Salvataggio dei mittenti non riuscito."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Import eventi dalle newsletter Gmail (solo admin). Crea gli
     * eventi in "eventi" con stato "inAttesa" per la revisione.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/gmail"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const esito = await importaEventiGmail({
          env,
          accessToken,
          opzioni: {
            giorni: corpo.giorni,
            massimoMessaggi: corpo.massimoMessaggi,
            ...(corpo.mittenti !== undefined
              ? { mittenti: corpo.mittenti }
              : {})
          }
        });

        return rispostaJson(
          {
            success: true,
            ...esito
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/gmail:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Import eventi da Gmail non riuscito."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Controllo eventi dalla cartella Google Drive salvata (solo
     * admin). Aggiorna lo stato mostrato nella card Controlli
     * automatici e crea gli eventi nuovi come "inAttesa".
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/drive"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const esito = await importaEventiDrive({
          env,
          accessToken,
          ...(corpo.url !== undefined
            ? { cartella: corpo.url }
            : {}),
          forza: corpo.forza !== false
        });

        return rispostaJson(
          {
            success: true,
            ...esito
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/drive:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Controllo eventi da Google Drive non riuscito."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Import eventi da un link incollato (pagina web o post Instagram
     * pubblico), solo admin. Crea gli eventi in "eventi" con stato
     * "inAttesa" per la revisione.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/eventi/browser"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const esito = await importaEventiDaBrowser({
          env,
          accessToken,
          url: corpo.url,
          frase: corpo.frase
        });

        return rispostaJson(
          {
            success: true,
            ...esito
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /eventi/browser:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Import eventi dal browser non riuscito."
          },
          errore.stato || 500,
          origin,
          env
        );
      }
    }

    /*
     * Configurazione della moderazione (solo admin): stato, modelli,
     * chiavi e istruzioni. Le chiavi si scrivono qui ma non si
     * rileggono mai: il browser riceve solo le ultime 4 cifre.
     */
    if (
      urlRichiesta.pathname === "/moderation/config" &&
      (request.method === "GET" ||
        request.method === "POST")
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        if (request.method === "POST") {
          const corpo = await request
            .json()
            .catch(() => ({}));

          const testo = (valore) =>
            typeof valore === "string"
              ? valore.trim()
              : "";

          const chiave = testo(corpo.apiKey).slice(
            0,
            300
          );
          const chiaveGroq = testo(
            corpo.groqKey
          ).slice(0, 300);
          const chiaveOpenrouter = testo(
            corpo.openrouterKey
          ).slice(0, 300);
          const chiaveHuggingface = testo(
            corpo.huggingfaceKey
          ).slice(0, 300);
          const cfAccountId = testo(
            corpo.cfAccountId
          ).slice(0, 100);
          const cfApiToken = testo(
            corpo.cfApiToken
          ).slice(0, 300);

          const modelli = {
            modello: testo(corpo.modello).slice(
              0,
              80
            ),
            modelloGroq: testo(
              corpo.modelloGroq
            ).slice(0, 100),
            modelloOpenrouter: testo(
              corpo.modelloOpenrouter
            ).slice(0, 140),
            modelloHuggingface: testo(
              corpo.modelloHuggingface
            ).slice(0, 140)
          };

          for (const valore of Object.values(modelli)) {
            if (
              valore &&
              !/^[a-z0-9._:/@-]+$/i.test(valore)
            ) {
              return rispostaJson(
                {
                  success: false,
                  error: "Nome del modello non valido."
                },
                400,
                origin,
                env
              );
            }
          }

          const attuale =
            await leggiConfigurazioneModerazione({
              env,
              accessToken
            });

          await salvaConfigurazioneModerazione({
            env,
            accessToken,
            attivo: corpo.attivo === true,
            modello:
              modelli.modello ||
              attuale.modello ||
              MODELLO_GEMINI_PREDEFINITO,
            modelloGroq:
              modelli.modelloGroq ||
              attuale.modelloGroq ||
              MODELLO_GROQ_PREDEFINITO,
            modelloOpenrouter:
              modelli.modelloOpenrouter ||
              attuale.modelloOpenrouter ||
              MODELLO_OPENROUTER_PREDEFINITO,
            modelloHuggingface:
              modelli.modelloHuggingface ||
              attuale.modelloHuggingface ||
              MODELLO_HUGGINGFACE_PREDEFINITO,
            chiave: chiave || attuale.chiave,
            chiaveGroq:
              chiaveGroq || attuale.chiaveGroq,
            chiaveOpenrouter:
              chiaveOpenrouter ||
              attuale.chiaveOpenrouter,
            chiaveHuggingface:
              chiaveHuggingface ||
              attuale.chiaveHuggingface,
            cfAccountId:
              cfAccountId || attuale.cfAccountId,
            cfApiToken:
              cfApiToken || attuale.cfApiToken,
            istruzioni: istruzioniModerazione(
              corpo.istruzioni
            )
          });
        }

        const configurazione =
          await leggiConfigurazioneModerazione({
            env,
            accessToken
          });

        const coda = (valore) =>
          valore && valore.length > 4
            ? `…${valore.slice(-4)}`
            : "";

        return rispostaJson(
          {
            success: true,
            attiva: configurazione.attivo,
            modello: configurazione.modello,
            modelloGroq: configurazione.modelloGroq,
            modelloOpenrouter:
              configurazione.modelloOpenrouter,
            modelloHuggingface:
              configurazione.modelloHuggingface,
            istruzioni: configurazione.istruzioni,
            chiaveConfigurata:
              Boolean(configurazione.chiave),
            chiaveSuggerimento: coda(
              configurazione.chiave
            ),
            chiaveGroqConfigurata: Boolean(
              configurazione.chiaveGroq
            ),
            chiaveGroqSuggerimento: coda(
              configurazione.chiaveGroq
            ),
            chiaveOpenrouterConfigurata: Boolean(
              configurazione.chiaveOpenrouter
            ),
            chiaveOpenrouterSuggerimento: coda(
              configurazione.chiaveOpenrouter
            ),
            chiaveHuggingfaceConfigurata: Boolean(
              configurazione.chiaveHuggingface
            ),
            chiaveHuggingfaceSuggerimento: coda(
              configurazione.chiaveHuggingface
            ),
            cfAccountIdConfigurato: Boolean(
              configurazione.cfAccountId
            ),
            cfAccountIdSuggerimento: coda(
              configurazione.cfAccountId
            ),
            cfApiTokenConfigurato: Boolean(
              configurazione.cfApiToken
            ),
            cfApiTokenSuggerimento: coda(
              configurazione.cfApiToken
            ),
            workersAiCollegato: workersAiPronto(
              env,
              configurazione
            ),
            workersAiBinding: Boolean(
              env.AI && typeof env.AI.run === "function"
            ),
            statoFornitori:
              configurazione.statoFornitori,
            fornitoriInPausa:
              configurazione.fornitoriInPausa || {},
            ultimaVerifica:
              configurazione.ultimaVerifica,
            ultimaVerificaOk:
              configurazione.ultimaVerificaOk,
            ultimaVerificaMessaggio:
              configurazione.ultimaVerificaMessaggio
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /moderation/config:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore della configurazione moderazione."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Verifica immediata chiesta dal pannello: il modello esiste, la
     * versione e' aggiornata e Gemini risponde davvero.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/moderation/test"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneModerazione({
            env,
            accessToken
          });

        const esito = await eseguiVerificaModerazione({
          env,
          accessToken,
          configurazione
        });

        return rispostaJson(
          {
            success: true,
            ok: esito.ok,
            aggiornato: esito.aggiornato,
            modello: esito.modello,
            modelloGroq: esito.modelloGroq,
            modelloOpenrouter:
              esito.modelloOpenrouter,
            modelloHuggingface:
              esito.modelloHuggingface,
            suggerimento: esito.suggerimento,
            riconosceProva: esito.riconosceProva,
            fornitori: esito.fornitori || [],
            messaggio: esito.messaggio,
            controllatoIl: esito.controllatoIl
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /moderation/test:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Verifica della moderazione non riuscita."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Push di prova richiesta dall'utente autenticato: serve a
     * verificare permesso, token e consegna senza creare una
     * notifica nella campanella. Ogni utente puo' testare solo i
     * propri dispositivi.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/test-push"
    ) {
      try {
        if (origin && !origineInElenco(origin, env)) {
          console.warn(
            "Origine fuori da ALLOWED_ORIGIN:",
            origin
          );
        }

        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const risultato =
          await inviaPushAUtente({
            env,
            recipientUserId: identita.uid,
            title: "Spotted Bologna",
            body: "Le notifiche sono attive!",
            url: "/",
            notificationId: "test-push"
          });

        if (risultato.totalDevices === 0) {
          return rispostaJson(
            {
              success: false,
              error:
                "Nessun dispositivo registrato: attiva prima le notifiche push."
            },
            400,
            origin,
            env
          );
        }

        if (risultato.sent === 0) {
          return rispostaJson(
            {
              success: false,
              error:
                "FCM non ha consegnato la notifica. Riprova tra poco.",
              totalDevices:
                risultato.totalDevices,
              sent: 0,
              failed: risultato.failed
            },
            502,
            origin,
            env
          );
        }

        return rispostaJson(
          {
            success: true,
            totalDevices:
              risultato.totalDevices,
            sent: risultato.sent,
            failed: risultato.failed
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /test-push:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'invio della notifica di prova."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Video di uno spotted o di una risposta: stesso accesso delle
     * immagini (anche senza account), ma il file va su Supabase
     * Storage perche' e' troppo pesante per il documento del post.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/media/video"
    ) {
      try {
        const tipo = String(
          request.headers.get("Content-Type") || ""
        )
          .split(";")[0]
          .trim()
          .toLowerCase();

        if (!VIDEO_TIPI[tipo]) {
          return rispostaJson(
            {
              success: false,
              error:
                "Formato video non supportato. Usa MP4, MOV, WebM o OGG."
            },
            415,
            origin,
            env
          );
        }

        const lunghezzaDichiarata = Number(
          request.headers.get("Content-Length") || 0
        );

        if (
          Number.isFinite(lunghezzaDichiarata) &&
          lunghezzaDichiarata > VIDEO_MAX_BYTES
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Video troppo pesante: massimo 25 MB."
            },
            413,
            origin,
            env
          );
        }

        const bytes = await request.arrayBuffer();

        if (!bytes || bytes.byteLength === 0) {
          return rispostaJson(
            { success: false, error: "Video mancante." },
            400,
            origin,
            env
          );
        }

        if (bytes.byteLength > VIDEO_MAX_BYTES) {
          return rispostaJson(
            {
              success: false,
              error: "Video troppo pesante: massimo 25 MB."
            },
            413,
            origin,
            env
          );
        }

        const urlVideo = await salvaVideoSupabase(
          env,
          bytes,
          tipo
        );

        return rispostaJson(
          { success: true, url: urlVideo },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /media/video:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Non e' stato possibile caricare il video. Riprova."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Immagine pubblica della card: e' l'URL che Instagram scarica
     * quando crea il contenitore. La stessa immagine finisce sul
     * profilo, quindi non c'e' nulla di privato da proteggere.
     */
    if (
      (request.method === "GET" ||
        request.method === "HEAD") &&
      urlRichiesta.pathname.startsWith("/media/") &&
      urlRichiesta.pathname.endsWith(".jpg")
    ) {
      const postId = urlRichiesta.pathname.slice(
        "/media/".length,
        -".jpg".length
      );

      if (!/^[A-Za-z0-9_-]+$/.test(postId)) {
        return new Response("Not found", {
          status: 404
        });
      }

      try {
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const documento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `instagramMedia/${encodeURIComponent(
                postId
              )}`
          });

        const base64 = valoreFirestore(
          documento?.fields?.jpegBase64
        );

        if (!base64) {
          return new Response("Not found", {
            status: 404
          });
        }

        return new Response(base64InBytes(base64), {
          status: 200,
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control":
              "public, max-age=31536000, immutable"
          }
        });
      } catch (errore) {
        console.error(
          "Errore immagine Instagram:",
          errore
        );

        return new Response("Errore immagine", {
          status: 500
        });
      }
    }

    /*
     * Endpoint per inviare una push a tutti i dispositivi
     * di un determinato utente.
     *
     * In questa fase è utilizzabile soltanto dall'admin.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/send-to-user"
    ) {
      try {
        if (origin && !origineInElenco(origin, env)) {
          console.warn(
            "Origine fuori da ALLOWED_ORIGIN:",
            origin
          );
        }

        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (
          !utenteAmministratore(profilo)
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono usare questo endpoint."
            },
            403,
            origin,
            env
          );
        }

        let corpo;

        try {
          corpo = await request.json();
        } catch {
          return rispostaJson(
            {
              success: false,
              error:
                "Corpo JSON della richiesta non valido."
            },
            400,
            origin,
            env
          );
        }

        const recipientUserId =
          typeof corpo.recipientUserId ===
          "string"
            ? corpo.recipientUserId.trim()
            : "";

        const title =
          typeof corpo.title === "string"
            ? corpo.title.trim()
            : "";

        const body =
          typeof corpo.body === "string"
            ? corpo.body.trim()
            : "";

        if (
          !recipientUserId ||
          !title ||
          !body
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "recipientUserId, title e body sono obbligatori."
            },
            400,
            origin,
            env
          );
        }

        if (
          recipientUserId.length > 128 ||
          title.length > 100 ||
          body.length > 500
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Uno o più campi superano la lunghezza consentita."
            },
            400,
            origin,
            env
          );
        }

        const notificationId =
          typeof corpo.notificationId ===
          "string"
            ? corpo.notificationId.trim()
            : "";

        /*
         * La notifica interna viene salvata prima della push: il suo ID
         * identifica l'evento in modo stabile. Se lo stesso invio viene
         * ripetuto (ricarica della pagina, piu' schede aperte) la
         * prenotazione esiste gia' e il destinatario non riceve una
         * seconda copia.
         */
        if (notificationId) {
          const serviceAccount =
            JSON.parse(
              env.FIREBASE_SERVICE_ACCOUNT
            );

          const accessToken =
            await ottieniAccessToken(
              serviceAccount
            );

          const prenotato =
            await prenotaInvioNotifica({
              env,
              accessToken,
              notificationId
            });

          if (!prenotato) {
            return rispostaJson(
              {
                success: true,
                alreadySent: true,
                recipientUserId,
                notificationId,
                totalDevices: 0,
                sent: 0,
                failed: 0,
                removedTokens: 0,
                results: []
              },
              200,
              origin,
              env
            );
          }
        }

        const risultato =
          await inviaPushAUtente({
            env,
            recipientUserId,
            title,
            body,
            url:
              typeof corpo.url === "string"
                ? corpo.url
                : "/",
            notificationId,
            postId:
              typeof corpo.postId === "string"
                ? corpo.postId
                : ""
          });

        return rispostaJson(
          {
            ...risultato,
            recipientUserId,
            sentBy: identita.uid
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /send-to-user:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'invio della push."
          },
          500,
          origin,
          env
        );
      }
    }

if (
  request.method === "POST" &&
  urlRichiesta.pathname ===
    "/notify-pending"
) {
  try {
    if (origin && !origineInElenco(origin, env)) {
      console.warn(
        "Origine fuori da ALLOWED_ORIGIN:",
        origin
      );
    }

    const idToken =
      leggiBearerToken(request);

    if (!idToken) {
      return rispostaJson(
        {
          success: false,
          error:
            "Token Firebase Authentication mancante."
        },
        401,
        origin,
        env
      );
    }

    const identita =
      await verificaFirebaseIdToken(
        idToken,
        env
      );

    let corpo;

    try {
      corpo = await request.json();
    } catch {
      return rispostaJson(
        {
          success: false,
          error:
            "Corpo JSON non valido."
        },
        400,
        origin,
        env
      );
    }

    const pendingPostId =
      typeof corpo.pendingPostId ===
      "string"
        ? corpo.pendingPostId.trim()
        : "";

    if (!pendingPostId) {
      return rispostaJson(
        {
          success: false,
          error:
            "pendingPostId è obbligatorio."
        },
        400,
        origin,
        env
      );
    }

    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    const accessToken =
      await ottieniAccessToken(
        serviceAccount
      );

    const pendingDocumento =
      await leggiDocumentoConServiceAccount({
        env,
        percorso:
          `pendingPosts/` +
          `${encodeURIComponent(
            pendingPostId
          )}`,
        accessToken
      });

    if (!pendingDocumento) {
      return rispostaJson(
        {
          success: false,
          error:
            "Lo spotted pending non esiste."
        },
        404,
        origin,
        env
      );
    }

    const pendingFields =
      pendingDocumento.fields || {};

    /*
     * Le proposte di gruppo hanno la loro notifica dedicata
     * (/notify-group-proposal): qui non va il generico avviso spotted.
     */
    if (
      valoreFirestore(pendingFields.type) ===
      "groupProposal"
    ) {
      return rispostaJson(
        {
          success: true,
          skipped: true,
          alreadySent: false,
          adminsFound: 0,
          internalNotifications: 0,
          pushSent: 0,
          pushFailed: 0
        },
        200,
        origin,
        env
      );
    }

    const tipoPending = valoreFirestore(
      pendingFields.type
    );
    const sottotipoPending = valoreFirestore(
      pendingFields.tipo
    );
    const segnalazioneAdminPending =
      sottotipoPending === "segnalazione-admin";
    const titoloPending =
      tipoPending === "moderatorRequest"
        ? "🛡️ Proposta moderatore"
        : segnalazioneAdminPending
        ? "🔒 Segnalazione per gli amministratori"
        : "📩 Nuovo spotted pending";
    const corpoPending =
      tipoPending === "moderatorRequest"
        ? "Un utente si propone come moderatore"
        : segnalazioneAdminPending
        ? "Segnalazione privata da leggere"
        : "Richiede approvazione";
    const corpoPushPending =
      tipoPending === "moderatorRequest"
        ? "Un utente si propone come moderatore."
        : segnalazioneAdminPending
        ? "Una segnalazione privata è in attesa."
        : "Un nuovo spotted richiede approvazione.";

    const authorId =
      valoreFirestore(
        pendingFields.authorId
      );

    const profiloRichiedente =
      await recuperaUtenteFirestore(
        identita.uid,
        idToken,
        env
      );

    const richiedenteAdmin =
      utenteAmministratore(
        profiloRichiedente
      );

    if (
      authorId !== identita.uid &&
      !richiedenteAdmin
    ) {
      return rispostaJson(
        {
          success: false,
          error:
            "Non puoi notificare uno spotted creato da un altro utente."
        },
        403,
        origin,
        env
      );
    }

    const invioPrenotato =
      await prenotaInvioPending({
        env,
        accessToken, 
        pendingPostId
      });

    if (!invioPrenotato) {
      return rispostaJson(
        {
          success: true,
          alreadySent: true,
          adminsFound: 0,
          internalNotifications: 0,
          pushSent: 0,
          pushFailed: 0
        },
        200,
        origin,
        env
      );
    }

    const amministratori =
      await recuperaAmministratori({
        env,
        accessToken
      });

    const amministratoriAbilitati =
      amministratori.filter(
        (admin) =>
          admin.notifyPending !== false
      );

    let notificheInterneCreate = 0;
    let pushInviate = 0;
    let pushFallite = 0;

    for (
      const admin
      of amministratoriAbilitati
    ) {
      /*
       * Stesso ID della notifica che l'app crea dal browser
       * dell'admin: chi arriva secondo prende un 409 e non duplica.
       */
      const notificaInterna =
        await creaNotificaInterna({
          env,
          accessToken,
          userId: admin.uid,
          type: "pending",
          title: titoloPending,
          body: corpoPending,
          postId: pendingPostId,
          notificationId:
            `pending_${pendingPostId}_${admin.uid}`
        });

      if (!notificaInterna) continue;

      notificheInterneCreate += 1;

      /*
       * La push non dipende dalla frequenza dei riepiloghi:
       * una moderazione in attesa va segnalata subito.
       */
      const risultatoPush =
        await inviaPushAUtente({
          env,
          recipientUserId:
            admin.uid,
          title: titoloPending,
          body: corpoPushPending,
          url: "/",
          notificationId:
            `pending_${pendingPostId}`,
          postId:
            pendingPostId
        });

      pushInviate +=
        risultatoPush.sent;

      pushFallite +=
        risultatoPush.failed;
    }

    return rispostaJson(
      {
        success: true,
        alreadySent: false,
        adminsFound:
          amministratori.length,
        adminsEnabled:
          amministratoriAbilitati.length,
        internalNotifications:
          notificheInterneCreate,
        pushSent:
          pushInviate,
        pushFailed:
          pushFallite
      },
      200,
      origin,
      env
    );
  } catch (errore) {
    console.error(
      "Errore endpoint /notify-pending:",
      errore
    );

    return rispostaJson(
      {
        success: false,
        error:
          errore.message ||
          "Errore durante la notifica pending."
      },
      500,
      origin,
      env
    );
  }
}

if (
  request.method === "POST" &&
  urlRichiesta.pathname ===
    "/notify-report"
) {
  try {
    if (origin && !origineInElenco(origin, env)) {
      console.warn(
        "Origine fuori da ALLOWED_ORIGIN:",
        origin
      );
    }

    const idToken =
      leggiBearerToken(request);

    if (!idToken) {
      return rispostaJson(
        {
          success: false,
          error:
            "Token Firebase Authentication mancante."
        },
        401,
        origin,
        env
      );
    }

    await verificaFirebaseIdToken(
      idToken,
      env
    );

    let corpo;

    try {
      corpo = await request.json();
    } catch {
      return rispostaJson(
        {
          success: false,
          error:
            "Corpo JSON non valido."
        },
        400,
        origin,
        env
      );
    }

    const pendingPostId =
      typeof corpo.pendingPostId ===
      "string"
        ? corpo.pendingPostId.trim()
        : "";

    if (!pendingPostId) {
      return rispostaJson(
        {
          success: false,
          error:
            "pendingPostId è obbligatorio."
        },
        400,
        origin,
        env
      );
    }

    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    const accessToken =
      await ottieniAccessToken(
        serviceAccount
      );

    const pendingDocumento =
      await leggiDocumentoConServiceAccount({
        env,
        percorso:
          `pendingPosts/` +
          `${encodeURIComponent(
            pendingPostId
          )}`,
        accessToken
      });

    if (!pendingDocumento) {
      return rispostaJson(
        {
          success: false,
          error:
            "Il documento pending non esiste."
        },
        404,
        origin,
        env
      );
    }

    const pendingFields =
      pendingDocumento.fields || {};

    const flagReason =
      valoreFirestore(
        pendingFields.flagReason
      );

    const originalId =
      valoreFirestore(
        pendingFields.originalId
      );

    if (
      flagReason !==
        "Segnalato dalla community" ||
      !originalId
    ) {
      return rispostaJson(
        {
          success: false,
          error:
            "Il documento non corrisponde a uno spotted segnalato."
        },
        400,
        origin,
        env
      );
    }

    const invioPrenotato =
      await prenotaInvioSegnalazione({
        env,
        accessToken,
        pendingPostId
      });

    if (!invioPrenotato) {
      return rispostaJson(
        {
          success: true,
          alreadySent: true,
          adminsFound: 0,
          adminsEnabled: 0,
          internalNotifications: 0,
          pushSent: 0,
          pushFailed: 0
        },
        200,
        origin,
        env
      );
    }

    const amministratori =
      await recuperaAmministratori({
        env,
        accessToken
      });

    const amministratoriAbilitati =
      amministratori.filter(
        (admin) =>
          admin.notifyReports !== false
      );

    let notificheInterneCreate = 0;
    let pushInviate = 0;
    let pushFallite = 0;

    for (
      const admin
      of amministratoriAbilitati
    ) {
      /*
       * ID stabile per admin: se l'endpoint viene richiamato (doppio
       * clic, retry) la notifica non viene duplicata e la push non
       * riparte.
       */
      const notificationId =
        `report_${pendingPostId}_${admin.uid}`;

      const notifica =
        await creaNotificaInterna({
          env,
          accessToken,
          userId: admin.uid,
          type: "report",
          title:
            "🚩 Spotted segnalato",
          body:
            "Uno spotted ha raggiunto 3 segnalazioni ed è stato rimosso dalla community.",
          /*
           * Lo spotted pubblico e' gia' stato cancellato: senza
           * postId la notifica non offre un collegamento che
           * porterebbe a una card inesistente.
           */
          postId: null,
          notificationId
        });

      if (!notifica) continue;

      notificheInterneCreate += 1;

      const risultatoPush =
        await inviaPushAUtente({
          env,
          recipientUserId:
            admin.uid,
          title:
            "🚩 Spotted segnalato",
          body:
            "Uno spotted ha raggiunto 3 segnalazioni e richiede moderazione.",
          url: "/",
          notificationId,
          postId: ""
        });

      pushInviate +=
        risultatoPush.sent;

      pushFallite +=
        risultatoPush.failed;
    }

    return rispostaJson(
      {
        success: true,
        alreadySent: false,
        adminsFound:
          amministratori.length,
        adminsEnabled:
          amministratoriAbilitati.length,
        internalNotifications:
          notificheInterneCreate,
        pushSent:
          pushInviate,
        pushFailed:
          pushFallite
      },
      200,
      origin,
      env
    );
  } catch (errore) {
    console.error(
      "Errore endpoint /notify-report:",
      errore
    );

    return rispostaJson(
      {
        success: false,
        error:
          errore.message ||
          "Errore durante la notifica della segnalazione."
      },
      500,
      origin,
      env
    );
  }
}

if (
  request.method === "POST" &&
  urlRichiesta.pathname ===
    "/notify-new-user"
) {
  try {
    if (origin && !origineInElenco(origin, env)) {
      console.warn(
        "Origine fuori da ALLOWED_ORIGIN:",
        origin
      );
    }

    const idToken =
      leggiBearerToken(request);

    if (!idToken) {
      return rispostaJson(
        {
          success: false,
          error:
            "Token Firebase Authentication mancante."
        },
        401,
        origin,
        env
      );
    }

    const identita =
      await verificaFirebaseIdToken(
        idToken,
        env
      );

    const corpoRichiesta =
      await request.json().catch(() => ({}));

    const cursore =
      typeof corpoRichiesta.cursor === "string"
        ? corpoRichiesta.cursor.trim()
        : "";

    const serviceAccount = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT
    );

    const accessToken =
      await ottieniAccessToken(
        serviceAccount
      );

    /*
     * Il profilo deve esistere davvero in Firestore.
     * Nome e nickname si leggono da qui, mai dal corpo
     * della richiesta, cosi' non sono falsificabili.
     */
    const documentoUtente =
      await leggiDocumentoConServiceAccount({
        env,
        percorso:
          `users/${encodeURIComponent(
            identita.uid
          )}`,
        accessToken
      });

    if (!documentoUtente) {
      return rispostaJson(
        {
          success: false,
          error:
            "Il profilo del nuovo utente non esiste."
        },
        404,
        origin,
        env
      );
    }

    const fields =
      documentoUtente.fields || {};

    const uidDocumento =
      valoreFirestore(fields.uid);

    if (
      uidDocumento &&
      uidDocumento !== identita.uid
    ) {
      return rispostaJson(
        {
          success: false,
          error:
            "Il profilo non corrisponde all'utente autenticato."
        },
        403,
        origin,
        env
      );
    }

    /*
     * Contatore pubblico: e' un conteggio reale, quindi puo'
     * essere aggiornato anche se la notifica era gia' partita.
     */
    const numeroIscritti =
      await aggiornaNumeroIscritti({
        env,
        accessToken
      });

    /*
     * Prenotazione complessiva: se esiste gia' e non ci sono lotti
     * in corso (nessun cursore), l'iscrizione e' gia' stata annunciata
     * e non si rimanda nulla. Con un cursore si continua invece il
     * fan-out iniziato da una chiamata precedente.
     */
    const invioPrenotato =
      await prenotaInvioNuovoUtente({
        env,
        accessToken,
        userId: identita.uid
      });

    if (!invioPrenotato && !cursore) {
      return rispostaJson(
        {
          success: true,
          alreadySent: true,
          numeroIscritti,
          hasMore: false,
          nextCursor: "",
          adminsFound: 0,
          adminsEnabled: 0,
          internalNotifications: 0,
          pushSent: 0,
          pushFailed: 0
        },
        200,
        origin,
        env
      );
    }

    const descrizioneUtente =
      descrizioneNuovoIscritto(fields);

    const amministratori =
      await recuperaAmministratori({
        env,
        accessToken
      });

    const amministratoriAbilitati =
      amministratori.filter(
        (admin) =>
          admin.notifyNewUsers !== false &&
          admin.uid !== identita.uid
      );

    /*
     * La mappa contiene tutti gli admin, anche quelli che hanno
     * spento l'avviso: cosi' non ricevono per errore la notifica
     * generica riservata agli utenti normali.
     */
    const adminPerUid = new Map(
      amministratori.map((admin) => [admin.uid, admin])
    );

    /*
     * Destinatari in un'unica mappa (un ID stabile per utente): gli
     * admin ricevono i dati di contatto del nuovo iscritto (nickname,
     * nome, email), tutti gli altri solo "Un nuovo utente si è
     * registrato/a"; il nuovo iscritto riceve il benvenuto. Chi ha
     * spento la preferenza "Nuovi iscritti" non riceve nulla.
     */
    const profili =
      await recuperaProfiliUtenti({
        env,
        accessToken
      });

    const elencoDestinatari = [];

    for (const profilo of profili) {
      if (!profilo.uid) continue;
      if (profilo.uid === identita.uid) continue;

      const admin = adminPerUid.get(profilo.uid);

      if (admin) {
        if (admin.uid === identita.uid) continue;
        if (admin.notifyNewUsers === false) continue;

        elencoDestinatari.push({
          uid: profilo.uid,
          type: "newUser",
          title: "👤 Nuovo iscritto",
          body: `${descrizioneUtente} si è registrato.`,
          notificationId:
            `newUser_${identita.uid}_${profilo.uid}`
        });
        continue;
      }

      if (profilo.banned) continue;
      if (profilo.notifyNewUsers === false) continue;

      elencoDestinatari.push({
        uid: profilo.uid,
        type: "newUser",
        title: TITOLO_NUOVO_ISCRITTO,
        body: TESTO_NUOVO_ISCRITTO,
        notificationId:
          `newUser_${identita.uid}_${profilo.uid}`
      });
    }

    elencoDestinatari.sort((a, b) =>
      a.uid.localeCompare(b.uid)
    );

    /*
     * Invii a lotti: il piano gratuito limita le sotto-richieste per
     * esecuzione, quindi il browser ripete la chiamata con il cursore
     * finche' hasMore resta true. L'ID stabile per destinatario
     * garantisce una sola notifica a testa in ogni caso.
     */
    const LOTTO = 8;

    const indiceCursore = cursore
      ? elencoDestinatari.findIndex(
          (destinatario) =>
            destinatario.uid === cursore
        )
      : -1;

    const inizioLotto = Math.max(indiceCursore + 1, 0);

    const lotto = elencoDestinatari.slice(
      inizioLotto,
      inizioLotto + LOTTO
    );

    let notificheInterneCreate = 0;
    let pushInviate = 0;
    let pushFallite = 0;

    const inviaA = async (destinatario) => {
      try {
        const notifica = await creaNotificaInterna({
          env,
          accessToken,
          userId: destinatario.uid,
          type: destinatario.type,
          title: destinatario.title,
          body: destinatario.body,
          postId: null,
          notificationId: destinatario.notificationId
        });

        if (!notifica) return;

        notificheInterneCreate += 1;

        const risultatoPush = await inviaPushAUtente({
          env,
          accessToken,
          recipientUserId: destinatario.uid,
          title: destinatario.title,
          body: destinatario.body,
          url: "/",
          notificationId: destinatario.notificationId,
          postId: ""
        });

        pushInviate += risultatoPush.sent;
        pushFallite += risultatoPush.failed;
      } catch (erroreInvio) {
        pushFallite += 1;

        console.error(
          "Notifica nuovo iscritto non inviata a",
          destinatario.uid,
          erroreInvio
        );
      }
    };

    for (const destinatario of lotto) {
      await inviaA(destinatario);
    }

    /*
     * Benvenuto al nuovo utente: parte una sola volta (con la prima
     * chiamata, senza cursore) e ha un ID suo, quindi non arriva
     * mai due volte.
     */
    if (!cursore) {
      await inviaA({
        uid: identita.uid,
        type: "newUser",
        title: "👋 Benvenuto!",
        body: "Benvenuto su Spotted Bologna Official!",
        notificationId:
          `welcome_${identita.uid}`
      });
    }

    const prossimoIndice =
      inizioLotto + lotto.length;

    const hasMore =
      prossimoIndice < elencoDestinatari.length;

    return rispostaJson(
      {
        success: true,
        alreadySent: false,
        numeroIscritti,
        adminsFound:
          amministratori.length,
        adminsEnabled:
          amministratoriAbilitati.length,
        destinatari:
          elencoDestinatari.length,
        internalNotifications:
          notificheInterneCreate,
        pushSent:
          pushInviate,
        pushFailed:
          pushFallite,
        hasMore,
        nextCursor: hasMore
          ? lotto[lotto.length - 1]?.uid || ""
          : ""
      },
      200,
      origin,
      env
    );
  } catch (errore) {
    console.error(
      "Errore endpoint /notify-new-user:",
      errore
    );

    return rispostaJson(
      {
        success: false,
        error:
          errore.message ||
          "Errore durante la notifica del nuovo utente."
      },
      500,
      origin,
      env
    );
  }
}

    /*
     * Conteggio pubblico degli iscritti.
     *
     * Le regole Firestore permettono la lettura di
     * publicStats/community a tutti, ma la scrittura solo al
     * service account, e la collezione users non e' leggibile
     * dagli utenti normali: quindi il numero esatto puo' essere
     * calcolato e pubblicato soltanto qui. Il client chiama
     * questo endpoint all'avvio e poi legge il documento in
     * tempo reale tramite il listener.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/community-count"
    ) {
      try {
        if (origin && !origineInElenco(origin, env)) {
          console.warn(
            "Origine fuori da ALLOWED_ORIGIN:",
            origin
          );
        }

        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        await verificaFirebaseIdToken(
          idToken,
          env
        );

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const numeroIscritti =
          await aggiornaNumeroIscritti({
            env,
            accessToken
          });

        if (numeroIscritti === null) {
          return rispostaJson(
            {
              success: false,
              error:
                "Conteggio iscritti non disponibile."
            },
            500,
            origin,
            env
          );
        }

        return rispostaJson(
          {
            success: true,
            numeroIscritti
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /community-count:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il conteggio degli iscritti."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Notifica di uno spotted inviato senza account.
     *
     * Chi pubblica da non loggato non ha un Firebase ID token, quindi
     * non puo' chiamare /notify-admins. Qui il Worker riceve solo
     * l'ID del documento e rilegge testo e autore con il service
     * account: il contenuto della notifica non e' falsificabile.
     * La data limita gli invii ai soli spotted appena creati, perche'
     * il feed e' pubblico e senza questo controllo si potrebbero far
     * ripartire notifiche per vecchi spotted anonimi.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-anonymous-post"
    ) {
      try {
        if (origin && !origineInElenco(origin, env)) {
          console.warn(
            "Origine fuori da ALLOWED_ORIGIN:",
            origin
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId =
          typeof corpo.postId === "string"
            ? corpo.postId.trim()
            : "";

        const pendingPostId =
          typeof corpo.pendingPostId === "string"
            ? corpo.pendingPostId.trim()
            : "";

        if (
          (!postId && !pendingPostId) ||
          (postId && pendingPostId)
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Indica uno e un solo spotted."
            },
            400,
            origin,
            env
          );
        }

        const identificativo =
          postId || pendingPostId;

        if (
          identificativo.length > 128 ||
          identificativo.includes("/")
        ) {
          return rispostaJson(
            {
              success: false,
              error: "ID spotted non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const documento =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso: postId
                ? `posts/${encodeURIComponent(
                    postId
                  )}`
                : `pendingPosts/${encodeURIComponent(
                    pendingPostId
                  )}`
            }
          );

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Lo spotted non esiste."
            },
            404,
            origin,
            env
          );
        }

        const campi = documento.fields || {};

        if (
          valoreFirestore(campi.authorId) !==
          "anonimo"
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Lo spotted non è anonimo."
            },
            403,
            origin,
            env
          );
        }

        const createdAt = valoreFirestore(
          campi.createdAt
        );

        const eta =
          Date.now() -
          new Date(createdAt).getTime();

        if (
          !createdAt ||
          !Number.isFinite(eta) ||
          eta > 15 * 60 * 1000
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Lo spotted non è recente."
            },
            400,
            origin,
            env
          );
        }

        const testo = String(
          valoreFirestore(campi.text) || ""
        ).trim();

        /*
         * Le risposte alle domande sono spotted anonimi con domanda e
         * risposta: l'avviso deve dirlo, altrimenti agli admin arriva
         * solo la risposta senza il contesto della domanda.
         */
        const domanda = String(
          valoreFirestore(campi.questionText) || ""
        ).trim();

        const isQuestionAnswer =
          valoreFirestore(campi.type) ===
            "questionAnswer" ||
          Boolean(domanda);

        const haFoto = Boolean(
          valoreFirestore(campi.photo)
        );
        const haVideo = Boolean(
          valoreFirestore(campi.video)
        );
        const segnalazioneAdminAnonima =
          valoreFirestore(campi.tipo) ===
          "segnalazione-admin";

        await notificaAmministratoriServer({
          env,
          accessToken,
          attore: { uid: "anonimo" },
          type: postId
            ? "new-post"
            : "pending",
          title: postId
            ? isQuestionAnswer
              ? "💬 Nuova risposta a una domanda"
              : "📝 Nuovo spotted pubblicato"
            : segnalazioneAdminAnonima
            ? "🔒 Segnalazione per gli amministratori"
            : "📩 Nuovo spotted pending",
          testo: postId
            ? (
                isQuestionAnswer && domanda
                  ? `“${domanda}”\n${testo}`
                  : testo ||
                    (haVideo
                      ? "🎥 Spotted con video."
                      : haFoto
                      ? "📷 Spotted con foto."
                      : "È stato pubblicato un nuovo spotted.")
              ).slice(0, 240)
            : segnalazioneAdminAnonima
            ? (testo || "Segnalazione privata da leggere").slice(
                0,
                240
              )
            : "Richiede approvazione",
          postId: identificativo,
          inviaPush: true
        });

        /*
         * Nessun conteggio nel corpo: l'endpoint e' pubblico e non
         * serve esporre quanti admin o dispositivi ci sono.
         */
        return rispostaJson(
          { success: true },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-anonymous-post:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica dello spotted anonimo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Notifica agli amministratori (nuovo iscritto, nuovo spotted,
     * pending, segnalazione). La chiama il browser dell'autore
     * dell'azione; l'elenco admin e le preferenze li legge il Worker.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-admins"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const type =
          typeof corpo.type === "string"
            ? corpo.type.trim()
            : "";

        const title =
          typeof corpo.title === "string"
            ? corpo.title.trim().slice(0, 120)
            : "";

        const testo =
          typeof corpo.body === "string"
            ? corpo.body.trim().slice(0, 300)
            : "";

        const postId =
          typeof corpo.postId === "string" &&
          corpo.postId.trim() !== ""
            ? corpo.postId.trim()
            : null;

        const dedupKey =
          typeof corpo.dedupKey === "string"
            ? corpo.dedupKey.trim().slice(0, 160)
            : "";

        if (!PREFERENZA_ADMIN[type] || !title || !testo) {
          return rispostaJson(
            {
              success: false,
              error:
                "Tipo, titolo o testo della notifica non validi."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const risultato =
          await notificaAmministratoriServer({
            env,
            accessToken,
            attore: { uid: identita.uid },
            type,
            title,
            testo,
            postId,
            inviaPush: corpo.inviaPush !== false,
            dedupKey
          });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-admins:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica agli amministratori."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Notifica immediata di un commento o di un like.
     *
     * La chiama il browser dell'autore del commento/like: qui il
     * service account legge seguaci e preferenze e manda le notifiche
     * a chi le ha attive.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-post-activity"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const type =
          corpo.type === "like"
            ? "like"
            : corpo.type === "comment"
              ? "comment"
              : "";

        const postId =
          typeof corpo.postId === "string"
            ? corpo.postId.trim()
            : "";

        const eventId =
          typeof corpo.eventId === "string"
            ? corpo.eventId.trim()
            : "";

        const testo =
          typeof corpo.testo === "string"
            ? corpo.testo.trim().slice(0, 240)
            : "";

        if (!type || !postId || !eventId) {
          return rispostaJson(
            {
              success: false,
              error:
                "Tipo, spotted o evento mancante."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const documentoAttore =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso:
                `users/${identita.uid}`
            }
          );

        const attore = {
          uid: identita.uid,
          nickname: valoreFirestore(
            documentoAttore?.fields?.nickname
          )
        };

        const risultato =
          await notificaAttivitaPost({
            env,
            accessToken,
            attore,
            type,
            postId,
            eventId,
            testo
          });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-post-activity:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica dell'attività."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Comunicazione di servizio: l'admin la pubblica e arriva come
     * notifica interna + push immediata a un destinatario per
     * chiamata. Il fan-out lo pilota il browser dell'admin, che ha
     * gia' l'elenco degli iscritti: una invocazione per utente resta
     * dentro il limite di sotto-richieste del piano gratuito, che un
     * ciclo unico su tutti gli iscritti supererebbe.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-service-notice"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (
          !utenteAmministratore(profilo)
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono pubblicare una comunicazione di servizio."
            },
            403,
            origin,
            env
          );
        }

        let corpo;

        try {
          corpo = await request.json();
        } catch {
          return rispostaJson(
            {
              success: false,
              error:
                "Corpo JSON della richiesta non valido."
            },
            400,
            origin,
            env
          );
        }

        const noticeId =
          typeof corpo.noticeId === "string"
            ? corpo.noticeId.trim()
            : "";

        const recipientUserId =
          typeof corpo.recipientUserId ===
          "string"
            ? corpo.recipientUserId.trim()
            : "";

        const testo =
          typeof corpo.text === "string"
            ? corpo.text.trim()
            : "";

        if (
          !noticeId ||
          !recipientUserId ||
          !testo
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "noticeId, recipientUserId e text sono obbligatori."
            },
            400,
            origin,
            env
          );
        }

        if (
          noticeId.length > 200 ||
          recipientUserId.length > 128 ||
          testo.length > 500
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Uno o più campi superano la lunghezza consentita."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount =
          JSON.parse(
            env.FIREBASE_SERVICE_ACCOUNT
          );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const titolo =
          "🔧 Comunicazione di servizio";

        const notificationId =
          `service_${noticeId}_${recipientUserId}`;

        /*
         * Preferenza del destinatario: chi ha spento "Comunicazioni
         * di servizio" dalle impostazioni non riceve nulla. Si
         * controlla qui, sul Worker, perche' il browser dell'admin
         * potrebbe avere un elenco vecchio.
         */
        const documentoDestinatario =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `users/${encodeURIComponent(
                recipientUserId
              )}`
          });

        /*
         * Chi pubblica la comunicazione non riceve l'avviso di se
         * stesso. Si controlla qui, sul Worker, perche' l'elenco
         * degli iscritti nel browser puo' essere vecchio.
         */
        const documentoComunicazione =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `serviceNotices/${encodeURIComponent(
                noticeId
              )}`
          }).catch(() => null);

        const autoreComunicazione =
          valoreFirestore(
            documentoComunicazione?.fields?.authorId
          );

        if (
          (autoreComunicazione &&
            autoreComunicazione ===
              recipientUserId) ||
          valoreFirestore(
            documentoDestinatario?.fields
              ?.notifyServiceNotices
          ) === false
        ) {
          return rispostaJson(
            {
              success: true,
              skipped: true,
              recipientUserId,
              notificationId,
              totalDevices: 0,
              sent: 0,
              failed: 0
            },
            200,
            origin,
            env
          );
        }

        /*
         * La notifica interna viene creata una volta sola: con un
         * nuovo tentativo (doppio clic, ricarica) l'ID esiste gia' e
         * il destinatario non riceve una seconda push.
         */
        const notifica =
          await creaNotificaInterna({
            env,
            accessToken,
            userId: recipientUserId,
            type: "service",
            title: titolo,
            body: testo.slice(0, 500),
            postId: null,
            notificationId
          });

        if (!notifica) {
          return rispostaJson(
            {
              success: true,
              alreadySent: true,
              recipientUserId,
              notificationId,
              totalDevices: 0,
              sent: 0,
              failed: 0
            },
            200,
            origin,
            env
          );
        }

        const push =
          await inviaPushAUtente({
            env,
            accessToken,
            recipientUserId,
            title: titolo,
            body: testo.slice(0, 200),
            url: "/",
            notificationId,
            postId: ""
          });

        return rispostaJson(
          {
            success: true,
            recipientUserId,
            notificationId,
            ...push
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-service-notice:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'invio della comunicazione di servizio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Sondaggio o feedback pubblicato: notifica interna + push a un
     * destinatario per chiamata, come le comunicazioni di servizio.
     * Qui il Worker controlla la preferenza "Sondaggi e feedback" del
     * destinatario e lo esclude se l'ha spenta.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-service-form"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (
          !utenteAmministratore(profilo)
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono notificare sondaggi e feedback."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const formId = String(
          corpo.formId || ""
        ).trim();

        const kind =
          corpo.kind === "sondaggio"
            ? "sondaggio"
            : "feedback";

        const recipientUserId = String(
          corpo.recipientUserId || ""
        ).trim();

        const testo = String(
          corpo.text || ""
        ).trim();

        if (
          !formId ||
          !recipientUserId ||
          !testo ||
          formId.length > 200 ||
          recipientUserId.length > 128 ||
          testo.length > 500
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "formId, recipientUserId e text sono obbligatori e validi."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const titolo =
          kind === "sondaggio"
            ? "📊 Nuovo sondaggio"
            : "💬 Nuovo feedback";

        const notificationId =
          `form_${formId}_${recipientUserId}`;

        /*
         * Chi ha spento "Sondaggi e feedback" non riceve nulla; chi
         * pubblica il modulo non viene avvisato da se stesso.
         */
        const documentoDestinatario =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `users/${encodeURIComponent(
                recipientUserId
              )}`
          });

        if (
          recipientUserId === identita.uid ||
          valoreFirestore(
            documentoDestinatario?.fields
              ?.notifyModules
          ) === false
        ) {
          return rispostaJson(
            {
              success: true,
              skipped: true,
              recipientUserId,
              notificationId,
              totalDevices: 0,
              sent: 0,
              failed: 0
            },
            200,
            origin,
            env
          );
        }

        const notifica =
          await creaNotificaInterna({
            env,
            accessToken,
            userId: recipientUserId,
            type: "serviceForm",
            title: titolo,
            body: testo.slice(0, 500),
            postId: null,
            notificationId
          });

        if (!notifica) {
          return rispostaJson(
            {
              success: true,
              alreadySent: true,
              recipientUserId,
              notificationId,
              totalDevices: 0,
              sent: 0,
              failed: 0
            },
            200,
            origin,
            env
          );
        }

        const push =
          await inviaPushAUtente({
            env,
            accessToken,
            recipientUserId,
            title: titolo,
            body: testo.slice(0, 200),
            url: "/",
            notificationId,
            postId: ""
          });

        return rispostaJson(
          {
            success: true,
            recipientUserId,
            notificationId,
            ...push
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-service-form:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica del sondaggio/feedback."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Sblocco del link di una proposta gruppo.
     *
     * La chiama l'utente che ha appena dato il like decisivo: qui il
     * service account conta i like, segna lo sblocco e avvisa tutti
     * quelli che avevano messo like. Gli invii viaggiano a lotti per
     * non superare le sotto-richieste del piano gratuito; il browser
     * ripete la chiamata finche' hasMore resta true.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-unlock"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        await verificaFirebaseIdToken(
          idToken,
          env
        );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId =
          typeof corpo.postId === "string"
            ? corpo.postId.trim()
            : "";

        const cursore =
          typeof corpo.cursor === "string"
            ? corpo.cursor.trim()
            : "";

        if (!postId) {
          return rispostaJson(
            {
              success: false,
              error: "postId mancante."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const documentoPost =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso: `posts/${postId}`
            }
          );

        if (!documentoPost) {
          return rispostaJson(
            {
              success: false,
              error:
                "Questo spotted non esiste più."
            },
            404,
            origin,
            env
          );
        }

        const campiPost =
          documentoPost.fields || {};

        /* Un gruppo nasce con almeno 3 utenti. */
        const requiredLikes = Math.max(
          3,
          Number(
            valoreFirestore(
              campiPost.requiredLikes
            )
          ) || 10
        );

        const testoPost = String(
          valoreFirestore(campiPost.text) ||
            ""
        );

        const likes =
          await recuperaDocumentiPerCampo({
            env,
            accessToken,
            collectionId: "likes",
            campo: "postId",
            valore: postId
          });

        if (likes.length < requiredLikes) {
          return rispostaJson(
            {
              success: false,
              error:
                "Il link si sblocca solo quando i like raggiungono l'obiettivo."
            },
            400,
            origin,
            env
          );
        }

        if (
          !valoreFirestore(
            campiPost.unlockedAt
          )
        ) {
          await aggiornaDocumentiInBlocco({
            env,
            accessToken,
            documenti: [
              {
                name: documentoPost.name,
                fields: {
                  unlockedAt: {
                    stringValue:
                      new Date().toISOString()
                  }
                }
              }
            ]
          });
        }

        /*
         * Oltre a chi ha messo like, lo sblocco del gruppo interessa
         * anche agli admin che seguono tutte le chat dei gruppi.
         */
        const amministratori = await recuperaAmministratori({
          env,
          accessToken
        });

        const elencoDestinatari = new Set(
          likes
            .map((like) =>
              valoreFirestore(
                like.fields.userId
              )
            )
            .filter(
              (uid) =>
                typeof uid === "string" &&
                uid !== ""
            )
        );

        amministratori.forEach((admin) => {
          const attiva = admin.adminNotificationsConfigured
            ? admin.notifyGroupMessages !== false
            : true;

          if (attiva) {
            elencoDestinatari.add(admin.uid);
          }
        });

        const destinatari =
          Array.from(elencoDestinatari).sort();

        const LOTTO = 8;

        const indiceCursore =
          cursore > ""
            ? destinatari.indexOf(cursore)
            : -1;

        const inizio = Math.max(
          indiceCursore + 1,
          0
        );

        const lotto = destinatari.slice(
          inizio,
          inizio + LOTTO
        );

        const titolo = "🎉 Gruppo sbloccato";

        const anteprima = anteprimaTesto(
          testoPost
        );

        const corpoNotifica = anteprima
          ? `Il link di «${anteprima}» è disponibile.`
          : "Il link del gruppo è disponibile.";

        let notificati = 0;
        let pushInviate = 0;
        let pushFallite = 0;

        for (const uid of lotto) {
          const notificationId =
            `unlock_${postId}_${uid}`;

          try {
            const notifica =
              await creaNotificaInterna({
                env,
                accessToken,
                userId: uid,
                type: "unlock",
                title: titolo,
                body: corpoNotifica,
                postId,
                notificationId
              });

            if (!notifica) continue;

            notificati += 1;

            const push =
              await inviaPushAUtente({
                env,
                accessToken,
                recipientUserId: uid,
                title: titolo,
                body: corpoNotifica,
                url: "/",
                notificationId,
                postId
              });

            pushInviate += push.sent;
            pushFallite += push.failed;
          } catch (errore) {
            console.error(
              "Notifica sblocco non inviata a",
              uid,
              errore
            );
          }
        }

        return rispostaJson(
          {
            success: true,
            totaleDestinatari: destinatari.length,
            notificati,
            pushInviate,
            pushFallite,
            hasMore:
              inizio + lotto.length <
              destinatari.length,
            nextCursor:
              lotto[lotto.length - 1] || ""
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-unlock:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica dello sblocco."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Approvazione del cambio nickname (solo admin).
     *
     * Il service account rinomina l'utente e tutte le sue attività
     * (commenti e like) in un solo commit: dalle regole Firestore un
     * admin non potrebbe riscrivere i documenti altrui, e una PATCH per
     * documento esaurirebbe le sotto-richieste del piano gratuito.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/approve-nickname"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteModeratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori e i moderatori possono approvare un cambio nickname."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const requestId =
          typeof corpo.requestId === "string"
            ? corpo.requestId.trim()
            : "";

        if (!requestId) {
          return rispostaJson(
            {
              success: false,
              error: "requestId mancante."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const richiesta =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso:
                `nicknameRequests/${requestId}`
            }
          );

        if (!richiesta) {
          return rispostaJson(
            {
              success: false,
              error:
                "Richiesta di cambio nickname non trovata."
            },
            404,
            origin,
            env
          );
        }

        const campiRichiesta =
          richiesta.fields || {};

        const userId = String(
          valoreFirestore(
            campiRichiesta.userId
          ) || ""
        );

        const vecchioNickname = String(
          valoreFirestore(
            campiRichiesta.oldNickname
          ) || ""
        );

        const nuovoNickname = String(
          valoreFirestore(
            campiRichiesta.newNickname
          ) || ""
        ).trim();

        const stato = String(
          valoreFirestore(
            campiRichiesta.status
          ) || ""
        );

        if (!userId || !nuovoNickname) {
          return rispostaJson(
            {
              success: false,
              error:
                "La richiesta non contiene utente o nuovo nickname."
            },
            400,
            origin,
            env
          );
        }

        if (stato !== "pending") {
          return rispostaJson(
            {
              success: false,
              error:
                "Questa richiesta è già stata gestita."
            },
            409,
            origin,
            env
          );
        }

        if (
          nuovoNickname.length < 3 ||
          nuovoNickname.length > 30
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Il nickname deve contenere da 3 a 30 caratteri."
            },
            400,
            origin,
            env
          );
        }

        const conflittoNickname = await trovaConflittiUtente(env, {
          id: userId,
          nickname: nuovoNickname
        });

        if (conflittoNickname.nickname) {
          return rispostaJson(
            {
              success: false,
              error:
                "Questo nickname è già in uso. Rifiuta la richiesta o chiedi all'utente di sceglierne un altro."
            },
            409,
            origin,
            env
          );
        }

        const documentiDaRinominare =
          vecchioNickname
            ? [
                ...(await recuperaDocumentiPerCampo({
                  env,
                  accessToken,
                  collectionId: "comments",
                  campo: "nickname",
                  valore: vecchioNickname
                })),
                ...(await recuperaDocumentiPerCampo({
                  env,
                  accessToken,
                  collectionId: "likes",
                  campo: "nickname",
                  valore: vecchioNickname
                }))
              ]
            : [];

        if (documentiDaRinominare.length > 0) {
          await aggiornaDocumentiInBlocco({
            env,
            accessToken,
            documenti:
              documentiDaRinominare.map(
                (documento) => ({
                  name: documento.name,
                  fields: {
                    nickname: {
                      stringValue:
                        nuovoNickname
                    }
                  }
                })
              )
          });
        }

        const utente =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso: `users/${userId}`
            }
          );

        const daAggiornare = [
          {
            name: richiesta.name,
            fields: {
              status: {
                stringValue: "approved"
              },
              reviewedAt: {
                stringValue:
                  new Date().toISOString()
              },
              reviewedBy: {
                stringValue: identita.uid
              }
            }
          }
        ];

        if (utente) {
          daAggiornare.push({
            name: utente.name,
            fields: {
              nickname: {
                stringValue: nuovoNickname
              }
            }
          });
        }

        await aggiornaDocumentiInBlocco({
          env,
          accessToken,
          documenti: daAggiornare
        });

        /*
         * L'utente vede subito l'esito: notifica interna + push.
         */
        const notificationId =
          `nickname_${requestId}`;

        const notifica =
          await creaNotificaInterna({
            env,
            accessToken,
            userId,
            type: "nickname",
            title: "✅ Nickname aggiornato",
            body:
              `Il tuo nuovo nickname è «${nuovoNickname}».`,
            postId: null,
            notificationId
          });

        if (notifica) {
          await inviaPushAUtente({
            env,
            accessToken,
            recipientUserId: userId,
            title: "✅ Nickname aggiornato",
            body:
              `Il tuo nuovo nickname è «${nuovoNickname}».`,
            url: "/",
            notificationId,
            postId: ""
          }).catch((errore) => {
            console.warn(
              "Nickname aggiornato, push non inviata:",
              errore
            );
          });
        }

        return rispostaJson(
          {
            success: true,
            userId,
            nickname: nuovoNickname,
            attivitaAggiornate:
              documentiDaRinominare.length
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /approve-nickname:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il cambio nickname."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: ingresso di un utente nel gruppo. Il Worker
     * crea o riattiva il documento da membro e, la prima volta, il
     * messaggio di sistema. Per i gruppi interna controlla che ci sia
     * il like alla proposta; per quelli permanenti basta il gruppo in
     * Supabase. Così l'ingresso non dipende dalle regole Firestore
     * del browser.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/group-chat/entra"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);

        if (!groupId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo non valido."
            },
            400,
            origin,
            env
          );
        }

        let permanente = false;
        let gruppoValido = false;

        try {
          const rigaGruppo = await supabaseLeggiPerId(
            env,
            "groups",
            groupId
          );
          if (rigaGruppo?.data) {
            permanente = true;
            gruppoValido = true;
          }
        } catch (erroreGruppo) {
          gruppoValido = false;
        }

        if (!gruppoValido) {
          try {
            const rigaPost = await supabaseLeggiPerId(
              env,
              "posts",
              groupId
            );
            gruppoValido = Boolean(
              rigaPost?.data &&
                rigaPost.data.type === "groupProposal"
            );
          } catch (errorePost) {
            gruppoValido = false;
          }
        }

        if (!gruppoValido) {
          return rispostaJson(
            {
              success: false,
              error: "Questo gruppo non esiste più."
            },
            404,
            origin,
            env
          );
        }

        if (!permanente) {
          const like = await supabaseLeggiRighe(
            env,
            "likes",
            `select=id&postId=eq.${encodeURIComponent(
              groupId
            )}&userId=eq.${encodeURIComponent(
              identita.uid
            )}&limit=1`
          ).catch(() => []);

          if (!Array.isArray(like) || like.length === 0) {
            return rispostaJson(
              {
                success: false,
                error:
                  "Per entrare nel gruppo devi prima mettere like alla proposta."
              },
              403,
              origin,
              env
            );
          }
        }

        const profilo =
          (await leggiProfiloDaSupabase(env, identita.uid)) || {};
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoMembro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId: identita.uid
        });
        const campiMembro = documentoMembro?.fields || {};
        const nickname =
          String(
            valoreFirestore(campiMembro.nickname) ||
              profilo.nickname ||
              identita.name ||
              "Utente"
          )
            .trim()
            .slice(0, 60) || "Utente";
        const percorsoMembro =
          `groupChats/${encodeURIComponent(groupId)}` +
          `/members/${encodeURIComponent(identita.uid)}`;

        if (documentoMembro) {
          if (valoreFirestore(campiMembro.notifications) === false) {
            await scriviDocumentoConServiceAccount({
              env,
              accessToken,
              percorso: percorsoMembro,
              campiAggiornati: ["notifications"],
              fields: { notifications: { booleanValue: true } }
            });
          }

          return rispostaJson(
            {
              success: true,
              nuovo: false,
              eventId: "",
              nickname
            },
            200,
            origin,
            env
          );
        }

        const adesso = new Date().toISOString();

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: percorsoMembro,
          fields: {
            groupId: { stringValue: groupId },
            postId: { stringValue: groupId },
            userId: { stringValue: identita.uid },
            nickname: { stringValue: nickname },
            joinedAt: { stringValue: adesso },
            notifications: { booleanValue: true },
            gruppoPermanente: { booleanValue: permanente }
          }
        });

        let eventId = "";

        try {
          const creato = await creaDocumentoConServiceAccount({
            env,
            accessToken,
            collectionId:
              `groupChats/${encodeURIComponent(groupId)}` +
              "/messages",
            fields: {
              postId: { stringValue: groupId },
              userId: { stringValue: identita.uid },
              nickname: { stringValue: "Spotted Bologna" },
              text: {
                stringValue: `${nickname} si è unito/a al gruppo`
              },
              type: { stringValue: "system" },
              createdAt: { stringValue: adesso }
            }
          });
          eventId = String(creato?.name || "")
            .split("/")
            .pop();
        } catch (erroreMessaggio) {
          console.warn(
            "Ingresso fatto, messaggio di sistema non scritto:",
            erroreMessaggio
          );
        }

        return rispostaJson(
          {
            success: true,
            nuovo: true,
            eventId,
            nickname
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/entra:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'ingresso nel gruppo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: invio di un messaggio. Lo scrive il Worker con
     * il service account dopo aver controllato che chi scrive sia
     * membro del gruppo e non sia sospeso: la sospensione vale anche
     * lato server, non solo nel browser.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/group-chat/invia-messaggio"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const tipo =
          corpo.tipo === "ingresso"
            ? "ingresso"
            : corpo.tipo === "uscita"
            ? "uscita"
            : "messaggio";

        if (!groupId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo non valido."
            },
            400,
            origin,
            env
          );
        }

        let gruppoValido = false;

        try {
          const rigaGruppo = await supabaseLeggiPerId(
            env,
            "groups",
            groupId
          );
          gruppoValido = Boolean(rigaGruppo?.data);
        } catch (erroreGruppo) {
          gruppoValido = false;
        }

        if (!gruppoValido) {
          try {
            const rigaPost = await supabaseLeggiPerId(
              env,
              "posts",
              groupId
            );
            gruppoValido = Boolean(
              rigaPost?.data &&
                rigaPost.data.type === "groupProposal"
            );
          } catch (errorePost) {
            gruppoValido = false;
          }
        }

        if (!gruppoValido) {
          return rispostaJson(
            {
              success: false,
              error: "Questo gruppo non esiste più."
            },
            404,
            origin,
            env
          );
        }

        const profilo =
          (await leggiProfiloDaSupabase(env, identita.uid)) || {};
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoMembro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId: identita.uid
        });
        const campiMembro = documentoMembro?.fields || {};
        const nickname =
          String(
            valoreFirestore(campiMembro.nickname) ||
              profilo.nickname ||
              identita.name ||
              "Utente"
          )
            .trim()
            .slice(0, 60) || "Utente";

        if (tipo === "messaggio" || tipo === "ingresso") {
          if (!documentoMembro) {
            return rispostaJson(
              {
                success: false,
                error: "Devi prima entrare nel gruppo."
              },
              403,
              origin,
              env
            );
          }
        }

        if (tipo === "messaggio") {
          const sospesoFinoA = String(
            valoreFirestore(campiMembro.sospesoFinoA) || ""
          );
          const finoMs = new Date(sospesoFinoA).getTime();

          if (
            Number.isFinite(finoMs) &&
            finoMs > Date.now()
          ) {
            return rispostaJson(
              {
                success: false,
                error: `Sei sospeso dal gruppo fino al ${new Date(
                  finoMs
                ).toLocaleString("it-IT", {
                  timeZone: "Europe/Rome",
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit"
                })}.`,
                sospesoFinoA
              },
              403,
              origin,
              env
            );
          }
        }

        const adesso = new Date().toISOString();
        const clientId = String(corpo.clientId || "")
          .trim()
          .slice(0, 80);
        let fields;

        if (tipo === "messaggio") {
          const testo = String(corpo.text || "").trim();
          const foto = corpo.photo ? String(corpo.photo) : "";
          const fotoViewOnce = corpo.photoViewOnce === true;

          if (foto) {
            if (
              !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
                foto
              ) ||
              foto.length > 700000
            ) {
              return rispostaJson(
                {
                  success: false,
                  error:
                    "Foto non valida o troppo grande (massimo 500 KB)."
                },
                400,
                origin,
                env
              );
            }
          }

          if ((!testo && !foto) || testo.length > 500) {
            return rispostaJson(
              {
                success: false,
                error:
                  "Scrivi un messaggio o aggiungi una foto (testo massimo 500 caratteri)."
              },
              400,
              origin,
              env
            );
          }

          let replyTo = { nullValue: null };
          const risposta = corpo.replyTo;

          if (
            risposta &&
            typeof risposta === "object"
          ) {
            const replyId = idSicuroChat(risposta.id);
            const replyNickname = String(
              risposta.nickname || ""
            ).slice(0, 60);
            const replyText = String(
              risposta.text || ""
            ).slice(0, 120);

            if (replyId || replyNickname || replyText) {
              replyTo = {
                mapValue: {
                  fields: {
                    id: { stringValue: replyId },
                    nickname: { stringValue: replyNickname },
                    text: { stringValue: replyText }
                  }
                }
              };
            }
          }

          fields = {
            postId: { stringValue: groupId },
            userId: { stringValue: identita.uid },
            nickname: { stringValue: nickname },
            text: { stringValue: testo },
            createdAt: { stringValue: adesso },
            replyTo
          };

          if (clientId) {
            fields.clientId = { stringValue: clientId };
          }

          if (foto) {
            fields.photo = { stringValue: foto };
            fields.photoViewOnce = {
              booleanValue: fotoViewOnce
            };
            fields.photoExpiresAt = {
              stringValue: new Date(
                Date.now() + 7 * 24 * 60 * 60 * 1000
              ).toISOString()
            };
          }
        } else {
          const testo =
            tipo === "ingresso"
              ? `${nickname} si è unito/a al gruppo`
              : `${nickname} è uscito/a dal gruppo`;

          fields = {
            postId: { stringValue: groupId },
            userId: { stringValue: identita.uid },
            nickname: { stringValue: "Spotted Bologna" },
            text: { stringValue: testo },
            type: { stringValue: "system" },
            createdAt: { stringValue: adesso }
          };
        }

        const creato = await creaDocumentoConServiceAccount({
          env,
          accessToken,
          collectionId:
            `groupChats/${encodeURIComponent(groupId)}` +
            "/messages",
          fields
        });
        const messageId = String(creato?.name || "")
          .split("/")
          .pop();

        /* Solo il gruppo AFFITTO BOLOGNA viaggia anche sull'altro sito. */
        if (
          groupId === AFFITTO_BOLOGNA_GROUP_ID &&
          tipo === "messaggio"
        ) {
          const inoltro = inoltraMessaggioSpottedAdAffitto({
            env,
            id: messageId,
            nickname,
            userId: identita.uid,
            text: fields.text?.stringValue || "",
            createdAt: adesso,
            photo: fields.photo?.stringValue || ""
          });

          if (ctx && typeof ctx.waitUntil === "function") {
            ctx.waitUntil(inoltro);
          } else {
            await inoltro;
          }
        }

        return rispostaJson(
          {
            success: true,
            id: messageId,
            createdAt: adesso
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/invia-messaggio:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'invio del messaggio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: foto a visualizzazione singola. Dopo che è
     * stata aperta, il Worker cancella i byte della foto per tutti.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/group-chat/foto-vista"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const messageId = idSicuroChat(corpo.messageId);

        if (!groupId || !messageId) {
          return rispostaJson(
            {
              success: false,
              error: "Foto non valida."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoMembro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId: identita.uid
        });

        if (!documentoMembro) {
          return rispostaJson(
            {
              success: false,
              error: "Devi prima entrare nel gruppo."
            },
            403,
            origin,
            env
          );
        }

        const percorso =
          `groupChats/${encodeURIComponent(groupId)}` +
          `/messages/${encodeURIComponent(messageId)}`;
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        }).catch(() => null);

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non trovato."
            },
            404,
            origin,
            env
          );
        }

        const campi = documento.fields || {};

        if (
          valoreFirestore(campi.photoViewOnce) !== true &&
          valoreFirestore(campi.photoVisto) === true
        ) {
          return rispostaJson(
            { success: true },
            200,
            origin,
            env
          );
        }

        if (valoreFirestore(campi.photoViewOnce) !== true) {
          return rispostaJson(
            {
              success: false,
              error:
                "Questa foto non è a visualizzazione singola."
            },
            400,
            origin,
            env
          );
        }

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso,
          campiAggiornati: [
            "photo",
            "photoExpiresAt",
            "photoViewOnce",
            "photoVisto"
          ],
          fields: {
            photoVisto: { booleanValue: true },
            photoViewOnce: { booleanValue: false }
          }
        });

        return rispostaJson(
          { success: true },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/foto-vista:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'apertura della foto."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Accesso Muse: solo gli spotted approvati per Instagram in
     * «📷 Da pubblicare su Instagram». Gli spotted approvati dal solo
     * workflow pending restano nel feed del sito e non entrano qui.
     * Il Worker controlla che chi chiede sia muse@gmail.com (o ruolo
     * muse o admin), non solo il browser.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/muse/spotted"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const profilo =
          (await leggiProfiloDaSupabase(env, identita.uid)) || {};
        const email = String(identita.email || "").toLowerCase();
        const ruolo = String(profilo.role || "");

        if (
          email !== "muse@gmail.com" &&
          ruolo !== "muse" &&
          ruolo !== "admin"
        ) {
          return rispostaJson(
            {
              success: false,
              error: "Accesso non autorizzato."
            },
            403,
            origin,
            env
          );
        }

        const righe = await supabaseLeggiRighe(
          env,
          "posts",
          "select=id,data"
        ).catch(() => []);
        const spotted = (Array.isArray(righe) ? righe : [])
          .filter((riga) => {
            const dati = riga?.data;

            if (!dati || String(dati.status || "") !== "published") {
              return false;
            }

            if (dati.instagramStato === "rifiutato") return false;

            return (
              dati.instagramStato === "approvato" ||
              dati.museApprovato === true
            );
          })
          .map((riga) => ({ id: riga.id, ...riga.data }));

        return rispostaJson(
          { success: true, spotted },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /muse/spotted:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il caricamento degli spotted."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: segnalazione di un messaggio. Avvisa gli admin
     * che hanno attiva la preferenza delle segnalazioni.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/group-chat/segnala"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const messageId = idSicuroChat(corpo.messageId);

        if (!groupId || !messageId) {
          return rispostaJson(
            {
              success: false,
              error: "Segnalazione non valida."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const membro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId: identita.uid
        });

        if (!membro) {
          return rispostaJson(
            {
              success: false,
              error: "Devi prima entrare nel gruppo."
            },
            403,
            origin,
            env
          );
        }

        const percorso =
          `groupChats/${encodeURIComponent(groupId)}` +
          `/messages/${encodeURIComponent(messageId)}`;
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        }).catch(() => null);

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non trovato."
            },
            404,
            origin,
            env
          );
        }

        const campi = documento.fields || {};
        const testo =
          String(valoreFirestore(campi.text) || "") ||
          (campi.photo ? "📷 Foto" : "");
        const nickname =
          String(valoreFirestore(membro.fields?.nickname) || "Un utente")
            .trim()
            .slice(0, 60) || "Un utente";
        const nomeGruppo = await nomeChatGruppo({
          env,
          accessToken,
          postId: groupId
        });

        await notificaAmministratoriServer({
          env,
          accessToken,
          attore: { uid: identita.uid },
          type: "report",
          title: "🚩 Messaggio segnalato in chat",
          testo: `${nickname} ha segnalato un messaggio in «${nomeGruppo}»: ${testo.slice(
            0,
            160
          )}`,
          postId: null,
          inviaPush: true,
          dedupKey: `chat_${groupId}_${messageId}`
        });

        return rispostaJson(
          { success: true },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/segnala:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la segnalazione."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: scheda di un utente del gruppo. La vede chi
     * clicca il nome di un autore; email e ruolo completo solo allo
     * staff di moderazione.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/group-chat/profilo"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error: "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita = await verificaFirebaseIdToken(
          idToken,
          env
        );
        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const userId = idSicuroChat(corpo.userId);

        if (!groupId || !userId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo o utente non validi."
            },
            400,
            origin,
            env
          );
        }

        const chiamante =
          (await leggiProfiloDaSupabase(env, identita.uid)) || {};
        const chiamanteAdmin = chiamante.role === "admin";
        const chiamanteStaff =
          chiamanteAdmin || chiamante.role === "moderatore";
        const profiloUtente = await leggiProfiloDaSupabase(
          env,
          userId
        );

        if (!profiloUtente) {
          return rispostaJson(
            {
              success: false,
              error: "Utente non trovato."
            },
            404,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoMembro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId
        });
        const campiMembro = documentoMembro?.fields || {};
        const profilo = {
          uid: userId,
          nickname: String(profiloUtente.nickname || ""),
          name: String(profiloUtente.name || ""),
          photoURL: String(
            profiloUtente.photoURL || profiloUtente.photo || ""
          ),
          createdAt: String(profiloUtente.createdAt || "")
        };

        if (chiamanteStaff) {
          profilo.role = profiloUtente.role || "user";
        }

        if (chiamanteAdmin) {
          profilo.email = String(profiloUtente.email || "");
          profilo.banned = profiloUtente.banned === true;
        }

        return rispostaJson(
          {
            success: true,
            profilo,
            membro: {
              joinedAt:
                valoreFirestore(campiMembro.joinedAt) || "",
              sospesoFinoA:
                valoreFirestore(campiMembro.sospesoFinoA) || "",
              sospesoMotivo:
                valoreFirestore(campiMembro.sospesoMotivo) || "",
              sospesoDa:
                valoreFirestore(campiMembro.sospesoDa) || "",
              sospesoDaNome:
                valoreFirestore(campiMembro.sospesoDaNome) || ""
            },
            chiamante: {
              admin: chiamanteAdmin,
              staff: chiamanteStaff
            }
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/profilo:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la lettura del profilo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: sospensione di un membro. I moderatori
     * possono sospendere solo utenti non moderatori, per al massimo
     * 7 giorni; gli admin hanno tempi liberi.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/group-chat/sospendi"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin", "moderatore"],
          "Solo amministratori e moderatori possono sospendere gli utenti."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const userId = idSicuroChat(corpo.userId);

        if (!groupId || !userId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo o utente non validi."
            },
            400,
            origin,
            env
          );
        }

        const chiamanteAdmin = utenteAmministratore(
          controllo.profilo
        );

        if (userId === controllo.uid) {
          return rispostaJson(
            {
              success: false,
              error: "Non puoi sospendere te stesso."
            },
            400,
            origin,
            env
          );
        }

        const profiloUtente = await leggiProfiloDaSupabase(
          env,
          userId
        );

        if (!profiloUtente) {
          return rispostaJson(
            {
              success: false,
              error: "Utente non trovato."
            },
            404,
            origin,
            env
          );
        }

        const ruoloUtente = profiloUtente.role || "user";

        if (ruoloUtente === "admin") {
          return rispostaJson(
            {
              success: false,
              error:
                "Gli account amministratore non possono essere sospesi."
            },
            403,
            origin,
            env
          );
        }

        if (!chiamanteAdmin && ruoloUtente === "moderatore") {
          return rispostaJson(
            {
              success: false,
              error:
                "I moderatori possono sospendere solo utenti non moderatori."
            },
            403,
            origin,
            env
          );
        }

        const revoca = corpo.revoca === true;
        const minuti = Math.floor(Number(corpo.minuti));

        if (!revoca) {
          if (!Number.isFinite(minuti) || minuti < 1) {
            return rispostaJson(
              {
                success: false,
                error: "Durata della sospensione non valida."
              },
              400,
              origin,
              env
            );
          }

          const massimo = chiamanteAdmin
            ? 5256000
            : 7 * 24 * 60;

          if (minuti > massimo) {
            return rispostaJson(
              {
                success: false,
                error: chiamanteAdmin
                  ? "La durata è troppo lunga."
                  : "I moderatori possono sospendere al massimo per 1 settimana."
              },
              400,
              origin,
              env
            );
          }
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documentoMembro = await leggiMembroGruppoChat({
          env,
          accessToken,
          groupId,
          userId
        });

        if (!documentoMembro) {
          return rispostaJson(
            {
              success: false,
              error: "L'utente non è più nel gruppo."
            },
            404,
            origin,
            env
          );
        }

        const adesso = new Date();
        const motivo = String(corpo.motivo || "")
          .trim()
          .slice(0, 200);
        const sospesoFinoA = revoca
          ? ""
          : new Date(
              adesso.getTime() + minuti * 60 * 1000
            ).toISOString();
        const valori = revoca
          ? {
              sospesoFinoA: "",
              sospesoIl: "",
              sospesoDa: "",
              sospesoDaNome: "",
              sospesoMotivo: ""
            }
          : {
              sospesoFinoA,
              sospesoIl: adesso.toISOString(),
              sospesoDa: controllo.uid,
              sospesoDaNome: String(
                controllo.profilo?.nickname || ""
              ).slice(0, 60),
              sospesoMotivo: motivo
            };
        const fields = Object.fromEntries(
          Object.entries(valori).map(([chiave, valore]) => [
            chiave,
            { stringValue: valore }
          ])
        );

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso:
            `groupChats/${encodeURIComponent(groupId)}` +
            `/members/${encodeURIComponent(userId)}`,
          campiAggiornati: Object.keys(fields),
          fields
        });

        return rispostaJson(
          {
            success: true,
            sospesoFinoA
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/sospendi:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la sospensione."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: solo gli admin fissano e tolgono il fissaggio
     * a un messaggio. Il segno del fissaggio sta sul documento del
     * messaggio, così tutti i membri lo vedono in tempo reale.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/group-chat/fissa"
    ) {
      try {
        const controllo = await verificaRuoloRichiesta(
          request,
          env,
          ["admin"],
          "Solo gli amministratori possono fissare i messaggi."
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const messageId = idSicuroChat(corpo.messageId);
        const fissato = corpo.fissato !== false;

        if (!groupId || !messageId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo o messaggio non validi."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const percorso =
          `groupChats/${encodeURIComponent(groupId)}` +
          `/messages/${encodeURIComponent(messageId)}`;
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        }).catch(() => null);

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non trovato."
            },
            404,
            origin,
            env
          );
        }

        if (
          valoreFirestore(documento.fields?.type) === "system"
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "I messaggi di sistema non si possono fissare."
            },
            400,
            origin,
            env
          );
        }

        const adesso = new Date().toISOString();
        const fields = fissato
          ? {
              pinnedAt: { stringValue: adesso },
              pinnedBy: { stringValue: controllo.uid },
              pinnedByNickname: {
                stringValue: String(
                  controllo.profilo?.nickname || ""
                ).slice(0, 60)
              }
            }
          : {
              pinnedAt: { stringValue: "" },
              pinnedBy: { stringValue: "" },
              pinnedByNickname: { stringValue: "" }
            };

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso,
          fields,
          campiAggiornati: [
            "pinnedAt",
            "pinnedBy",
            "pinnedByNickname"
          ]
        });

        return rispostaJson(
          {
            success: true,
            fissato,
            pinnedAt: fissato ? adesso : ""
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/fissa:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il fissaggio del messaggio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat temporanea: la campanella dell'utente. Senza "attive"
     * restituisce lo stato; con true/false lo salva. La preferenza
     * vive in riverPrefs/{uid}, letta solo dal Worker.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/river/campanella"
    ) {
      try {
        const controllo = await verificaUtenteRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const percorso =
          `riverPrefs/${encodeURIComponent(controllo.uid)}`;
        let attive = false;

        if (typeof corpo.attive === "boolean") {
          attive = corpo.attive;

          await scriviDocumentoConServiceAccount({
            env,
            accessToken,
            percorso,
            fields: {
              attive: { booleanValue: attive },
              aggiornatoIl: {
                stringValue: new Date().toISOString()
              }
            },
            campiAggiornati: ["attive", "aggiornatoIl"]
          });
        } else {
          const documento =
            await leggiDocumentoConServiceAccount({
              env,
              accessToken,
              percorso
            }).catch(() => null);

          attive =
            valoreFirestore(documento?.fields?.attive) ===
            true;
        }

        return rispostaJson(
          { success: true, attive },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /river/campanella:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il salvataggio della campanella."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat temporanea: avvisa con una notifica e una push chi ha
     * acceso la campanella, tranne chi ha scritto il messaggio.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/river/notifica"
    ) {
      try {
        const controllo = await verificaUtenteRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const messageId = idSicuroChat(corpo.messageId);

        if (!messageId) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const documento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `riverMessages/${encodeURIComponent(messageId)}`
          }).catch(() => null);

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non trovato."
            },
            404,
            origin,
            env
          );
        }

        const campi = documento.fields || {};
        const autoreId = String(
          valoreFirestore(campi.authorId) || ""
        );

        if (autoreId && autoreId !== controllo.uid) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo chi ha scritto il messaggio può inviarne la notifica."
            },
            403,
            origin,
            env
          );
        }

        const testo = String(
          valoreFirestore(campi.text) || ""
        )
          .trim()
          .slice(0, 200);

        if (!testo) {
          return rispostaJson(
            {
              success: true,
              destinatari: 0,
              notificate: 0,
              pushInviate: 0,
              pushFallite: 0
            },
            200,
            origin,
            env
          );
        }

        const nickname =
          String(
            valoreFirestore(campi.nickname) ||
              controllo.profilo?.nickname ||
              "Utente"
          )
            .trim()
            .slice(0, 60) || "Utente";
        const preferenze =
          await leggiCollezioneConServiceAccount({
            env,
            accessToken,
            percorso: "riverPrefs"
          }).catch(() => []);
        const titolo = "🛰️ Chat temporanea";
        const corpoNotifica = `${nickname}: ${testo}`;
        let destinatari = 0;
        let notificate = 0;
        let pushInviate = 0;
        let pushFallite = 0;

        for (const preferenza of preferenze) {
          if (destinatari >= 200) break;

          const uid = String(preferenza.name || "")
            .split("/")
            .pop();

          if (
            !uid ||
            uid === controllo.uid ||
            valoreFirestore(preferenza.fields?.attive) !==
              true
          ) {
            continue;
          }

          destinatari += 1;
          const notificationId = `river_${messageId}_${uid}`;

          try {
            const notifica = await creaNotificaInterna({
              env,
              accessToken,
              userId: uid,
              type: "riverChat",
              title: titolo,
              body: corpoNotifica,
              notificationId
            });

            if (!notifica) continue;

            notificate += 1;

            const push = await inviaPushAUtente({
              env,
              accessToken,
              recipientUserId: uid,
              title: titolo,
              body: corpoNotifica,
              url: "/",
              notificationId
            });

            pushInviate += Number(push.sent) || 0;
            pushFallite += Number(push.failed) || 0;
          } catch (erroreNotifica) {
            console.error(
              "Notifica chat temporanea non inviata a",
              uid,
              erroreNotifica
            );
          }
        }

        return rispostaJson(
          {
            success: true,
            destinatari,
            notificate,
            pushInviate,
            pushFallite
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /river/notifica:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica della chat temporanea."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi: chi scrive elimina i propri messaggi; admin e
     * moderatori eliminano anche quelli degli altri. Il Worker copia
     * l'eliminazione anche nella chat di Affitto Bologna.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/group-chat/elimina-messaggio"
    ) {
      try {
        const controllo = await verificaUtenteRichiesta(
          request,
          env
        );

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const groupId = idSicuroChat(corpo.groupId);
        const messageId = idSicuroChat(corpo.messageId);

        if (!groupId || !messageId) {
          return rispostaJson(
            {
              success: false,
              error: "Gruppo o messaggio non validi."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );
        const percorso =
          `groupChats/${encodeURIComponent(groupId)}` +
          `/messages/${encodeURIComponent(messageId)}`;
        const documento = await leggiDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        }).catch(() => null);

        if (!documento) {
          return rispostaJson(
            {
              success: false,
              error: "Messaggio non trovato."
            },
            404,
            origin,
            env
          );
        }

        const autoreMessaggio = valoreFirestore(
          documento.fields?.userId
        );
        const ruolo = String(controllo.profilo?.role || "");
        const puoEliminare =
          autoreMessaggio === controllo.uid ||
          ruolo === "admin" ||
          ruolo === "moderatore";

        if (!puoEliminare) {
          return rispostaJson(
            {
              success: false,
              error: "Puoi eliminare solo i tuoi messaggi."
            },
            403,
            origin,
            env
          );
        }

        await eliminaDocumentoConServiceAccount({
          env,
          accessToken,
          percorso
        });

        if (groupId === AFFITTO_BOLOGNA_GROUP_ID) {
          const inoltro = inoltraEliminazioneSpottedAdAffitto({
            env,
            id: messageId,
            origin:
              valoreFirestore(documento.fields?.origin) || "",
            originMessageId:
              valoreFirestore(
                documento.fields?.originMessageId
              ) || ""
          });

          if (ctx && typeof ctx.waitUntil === "function") {
            ctx.waitUntil(inoltro);
          } else {
            await inoltro;
          }
        }

        return rispostaJson(
          {
            success: true
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /group-chat/elimina-messaggio:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante l'eliminazione del messaggio."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Chat dei gruppi interni e permanenti: avvisa i membri con la
     * campanella accesa e gli admin che seguono tutte le chat dei
     * gruppi.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-group-chat"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId = String(
          corpo.postId || ""
        ).trim();

        const eventId = String(
          corpo.eventId || ""
        ).trim();

        const tipo =
          corpo.tipo === "ingresso"
            ? "ingresso"
            : "messaggio";

        const nome = String(
          corpo.nome || ""
        ).slice(0, 60);

        if (
          !postId ||
          !eventId ||
          postId.includes("/") ||
          eventId.includes("/") ||
          postId.length > 128 ||
          eventId.length > 128
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "Gruppo o evento non validi."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const gruppo =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso: `posts/${postId}`
          }).catch(() => null);
        let gruppoValido = Boolean(
          gruppo &&
            valoreFirestore(gruppo.fields?.type) ===
              "groupProposal"
        );

        if (!gruppoValido) {
          const rigaGruppo = await supabaseLeggiPerId(
            env,
            "groups",
            postId
          ).catch(() => null);
          gruppoValido = Boolean(rigaGruppo?.data);
        }

        if (!gruppoValido) {
          return rispostaJson(
            {
              success: false,
              error:
                "Questo gruppo non esiste più."
            },
            404,
            origin,
            env
          );
        }

        const risultato =
          await notificaChatGruppo({
            env,
            accessToken,
            attore: { uid: identita.uid },
            postId,
            eventId,
            tipo,
            nome,
            conteggio: Math.min(
              50,
              Math.max(1, Number(corpo.conteggio) || 1)
            )
          });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-group-chat:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica della chat."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Proposta gruppo: avvisa gli admin che hanno attiva la
     * preferenza dedicata.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/notify-group-proposal"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId = String(
          corpo.postId || ""
        ).trim();

        if (
          !postId ||
          postId.includes("/") ||
          postId.length > 128
        ) {
          return rispostaJson(
            {
              success: false,
              error: "ID proposta non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        let documento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `pendingPosts/${encodeURIComponent(
                postId
              )}`
          });

        if (!documento) {
          documento =
            await leggiDocumentoConServiceAccount({
              env,
              accessToken,
              percorso: `posts/${encodeURIComponent(
                postId
              )}`
            });
        }

        if (
          !documento ||
          valoreFirestore(
            documento.fields?.type
          ) !== "groupProposal"
        ) {
          return rispostaJson(
            {
              success: false,
              error:
                "La proposta gruppo non esiste più."
            },
            404,
            origin,
            env
          );
        }

        const nomeGruppo = String(
          valoreFirestore(
            documento.fields?.groupName
          ) || "Proposta gruppo"
        ).slice(0, 60);

        const testo = String(
          valoreFirestore(
            documento.fields?.text
          ) || ""
        ).slice(0, 200);

        const risultato =
          await notificaAmministratoriServer({
            env,
            accessToken,
            attore: {
              uid:
                valoreFirestore(
                  documento.fields?.authorId
                ) || identita.uid
            },
            type: "group-proposal",
            title: "📚 Nuova proposta gruppo",
            testo: `${nomeGruppo}: ${testo}`,
            postId,
            inviaPush: true
          });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /notify-group-proposal:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la notifica della proposta."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Visita alla pagina di login: si chiama all'apertura della pagina
     * da chi non ha un account. Non richiede token: registra solo un
     * identificativo anonimo del browser.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/usage-login-visit"
    ) {
      try {
        const corpo = await request.json().catch(() => ({}));
        const visitatoreId =
          typeof corpo.visitorId === "string"
            ? corpo.visitorId.trim()
            : "";

        if (!/^[A-Za-z0-9_-]{8,64}$/.test(visitatoreId)) {
          return rispostaJson(
            {
              success: false,
              error: "Identificativo visitatore non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const giorno = await registraVisitaLogin({
          env,
          accessToken,
          visitatoreId
        });

        return rispostaJson(
          {
            success: true,
            day: giorno
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /usage-login-visit:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la registrazione della visita."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Uso della mappa da parte di chi non ha un account: secondi,
     * sessioni e visitatori anonimi del giorno. Nessun token.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/usage-mappa-ospite"
    ) {
      try {
        const corpo = await request.json().catch(() => ({}));
        const visitatoreId =
          typeof corpo.visitorId === "string"
            ? corpo.visitorId.trim()
            : "";

        if (!/^[A-Za-z0-9_-]{8,64}$/.test(visitatoreId)) {
          return rispostaJson(
            {
              success: false,
              error: "Identificativo visitatore non valido."
            },
            400,
            origin,
            env
          );
        }

        const secondi = numeroLimite(corpo.seconds, 0, 600);
        const nuovaSessione = corpo.newSession === true;
        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );

        const giorno = await registraUsoMappaOspite({
          env,
          accessToken,
          visitatoreId,
          secondi,
          nuovaSessione
        });

        return rispostaJson(
          {
            success: true,
            day: giorno
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /usage-mappa-ospite:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la registrazione dell'uso della mappa."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Utilizzo dell'app: una chiamata ogni cinque minuti da chi ha
     * l'app aperta. Registra secondi, aperture e utenti attivi del
     * giorno.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/usage-ping"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const corpo = await request
          .json()
          .catch(() => ({}));

        const secondi = numeroLimite(
          corpo.seconds,
          0,
          600
        );
        const nuovaSessione =
          corpo.newSession === true;

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const giorno = await registraUtilizzo({
          env,
          accessToken,
          uid: identita.uid,
          secondi,
          nuovaSessione,
          sezioni: corpo.sections
        });

        return rispostaJson(
          {
            success: true,
            day: giorno
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /usage-ping:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la registrazione dell'utilizzo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Impostazioni generali del sito (solo admin): le scritture
     * passano dal Worker cosi' la copia in cache D1 resta allineata
     * senza rileggere il documento a ogni controllo automatico.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/impostazioni/salva"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(request, env);

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const corpo = await request.json().catch(() => ({}));
        const richieste = corpo?.campi;
        const campiAmmessi = new Set([
          "approvalEnabledPosts",
          "approvalEnabledGroups",
          "approvalEnabledPhotos",
          "approvazioneAutomaticaEventiDrive",
          "approvazioneAutomaticaEventiCollaboratori",
          "instagramAutoSpotted",
          "instagramAutoEventi",
          "instagramHashtags"
        ]);
        const fields = {};

        if (richieste && typeof richieste === "object") {
          Object.entries(richieste).forEach(([campo, valore]) => {
            if (!campiAmmessi.has(campo)) return;

            if (campo === "instagramHashtags") {
              fields[campo] = {
                stringValue: String(valore || "").slice(0, 1000)
              };
            } else {
              fields[campo] = { booleanValue: Boolean(valore) };
            }
          });
        }

        if (Object.keys(fields).length === 0) {
          return rispostaJson(
            {
              success: false,
              error: "Nessuna impostazione da salvare."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(
          serviceAccount
        );

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: "settings/general",
          fields,
          campiAggiornati: Object.keys(fields)
        });

        return rispostaJson(
          { success: true },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /impostazioni/salva:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il salvataggio dell'impostazione."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Consumi e limiti di Cloudflare, Firebase, Supabase e AI per la
     * Panoramica della Dashboard Community (solo admin).
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/usage-servizi"
    ) {
      try {
        const controllo = await verificaAdminRichiesta(request, env);

        if (controllo.errore) {
          return rispostaJson(
            {
              success: false,
              error: controllo.errore.messaggio
            },
            controllo.errore.stato,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );
        const accessToken = await ottieniAccessToken(serviceAccount);
        const servizi = await calcolaConsumiServizi({
          env,
          accessToken
        });

        const avvisoConsumi = inviaAvvisiConsumi({
          env,
          accessToken,
          servizi
        }).catch((erroreAvviso) => {
          console.error(
            "Avvisi consumi non inviati:",
            erroreAvviso?.message || erroreAvviso
          );
        });

        if (ctx?.waitUntil) {
          ctx.waitUntil(avvisoConsumi);
        } else {
          await avvisoConsumi;
        }

        return rispostaJson(
          {
            success: true,
            generatedAt: new Date().toISOString(),
            servizi
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error("Errore endpoint /usage-servizi:", errore);

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il calcolo dei consumi."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Statistiche di utilizzo per la Dashboard Community (solo admin).
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/usage-stats"
    ) {
      try {
        const idToken = leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo = await recuperaUtenteFirestore(
          identita.uid,
          idToken,
          env
        );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono vedere l'utilizzo."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const giorni = numeroLimite(
          corpo.days,
          7,
          90
        );

        const escludiAdmin =
          corpo.excludeAdmins === true;

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(
            serviceAccount
          );

        const giorniRichiesti = [];
        const oggiPerGiorni = new Date();

        for (
          let indietro = giorni - 1;
          indietro >= 0;
          indietro -= 1
        ) {
          const dataGiorno = new Date(
            oggiPerGiorni.getFullYear(),
            oggiPerGiorni.getMonth(),
            oggiPerGiorni.getDate() - indietro
          );
          giorniRichiesti.push(dataChiaveItalia(dataGiorno));
        }

        const documenti = (
          await Promise.all(
            giorniRichiesti.map((chiave) =>
              leggiDocumentoConServiceAccount({
                env,
                accessToken,
                percorso: `usageDaily/${chiave}`
              }).catch(() => null)
            )
          )
        ).filter(Boolean);

        const perGiorno = new Map();

        documenti.forEach((documento) => {
          const fields = documento.fields || {};
          const giorno = valoreFirestore(
            fields.day
          );

          if (!giorno) return;

          const sezioniGiorno = {};
          const utentiSezione = {};

          SEZIONI_UTILIZZO.forEach((chiave) => {
            sezioniGiorno[chiave] =
              Number(
                valoreFirestore(fields[`sec_${chiave}`])
              ) || 0;
            utentiSezione[chiave] =
              listaFirestore(fields[`secu_${chiave}`]) || [];
          });

          const fasceGiorno = Array.from(
            { length: 7 },
            () => Array(24).fill(0)
          );

          for (let g = 0; g < 7; g += 1) {
            for (let h = 0; h < 24; h += 1) {
              fasceGiorno[g][h] =
                Number(
                  valoreFirestore(fields[`slot_${g}_${h}`])
                ) || 0;
            }
          }

          /* Dettaglio per utente del giorno (secondi, sessioni, sezioni). */
          const utentiGiorno = [];
          const campiUtenti =
            fields.utenti?.mapValue?.fields || {};

          Object.entries(campiUtenti).forEach(
            ([uid, valore]) => {
              const f =
                valore?.mapValue?.fields || {};
              const sezioniUtente = {};

              SEZIONI_UTILIZZO.forEach((chiave) => {
                sezioniUtente[chiave] =
                  Number(
                    valoreFirestore(
                      f[`sec_${chiave}`]
                    )
                  ) || 0;
              });

              const fasceUtente = Array.from(
                { length: 7 },
                () => Array(24).fill(0)
              );

              for (let g = 0; g < 7; g += 1) {
                for (let h = 0; h < 24; h += 1) {
                  fasceUtente[g][h] =
                    Number(
                      valoreFirestore(
                        f[`slot_${g}_${h}`]
                      )
                    ) || 0;
                }
              }

              utentiGiorno.push({
                uid,
                seconds:
                  Number(
                    valoreFirestore(f.seconds)
                  ) || 0,
                sessions:
                  Number(
                    valoreFirestore(f.sessions)
                  ) || 0,
                sezioni: sezioniUtente,
                fasce: fasceUtente
              });
            }
          );

          perGiorno.set(giorno, {
            day: giorno,
            seconds:
              Number(
                valoreFirestore(fields.seconds)
              ) || 0,
            views:
              Number(
                valoreFirestore(fields.views)
              ) || 0,
            sessions:
              Number(
                valoreFirestore(fields.sessions)
              ) || 0,
            userIds:
              listaFirestore(fields.userIds) || [],
            sezioni: sezioniGiorno,
            utentiSezione,
            utenti: utentiGiorno,
            fasce: fasceGiorno,
            loginVisits:
              Number(
                valoreFirestore(fields.loginVisits)
              ) || 0,
            loginIds:
              listaFirestore(fields.loginIds) || [],
            mappaOspitiSecondi:
              Number(
                valoreFirestore(fields.mappaOspitiSecondi)
              ) || 0,
            mappaOspitiSessioni:
              Number(
                valoreFirestore(fields.mappaOspitiSessioni)
              ) || 0,
            mappaOspitiVisite:
              Number(
                valoreFirestore(fields.mappaOspitiVisite)
              ) || 0,
            mappaOspitiIds:
              listaFirestore(fields.mappaOspitiIds) || []
          });
        });

        const profili =
          await recuperaProfiliUtenti({
            env,
            accessToken
          }).catch(() => []);

        const adminUids = new Set(
          (profili || [])
            .filter((utente) => utente.role === "admin")
            .map((utente) => utente.uid)
        );

        const oggi = new Date();
        const elenco = [];

        for (
          let indietro = giorni - 1;
          indietro >= 0;
          indietro -= 1
        ) {
          const data = new Date(
            oggi.getFullYear(),
            oggi.getMonth(),
            oggi.getDate() - indietro
          );
          const chiave = dataChiaveItalia(data);
          const giorno = perGiorno.get(chiave);

          const idsGiorno = giorno?.userIds || [];
          const idsFiltrati = escludiAdmin
            ? idsGiorno.filter((uid) => !adminUids.has(uid))
            : idsGiorno;

          /* Secondi e sessioni per il giorno, escludendo gli admin se richiesto. */
          let secondiGiorno = giorno ? giorno.seconds : 0;
          let sessioniGiorno = giorno ? giorno.sessions : 0;

          if (escludiAdmin && giorno?.utenti?.length) {
            secondiGiorno = giorno.utenti
              .filter((utente) => !adminUids.has(utente.uid))
              .reduce(
                (totale, utente) =>
                  totale + (utente.seconds || 0),
                0
              );
            sessioniGiorno = giorno.utenti
              .filter((utente) => !adminUids.has(utente.uid))
              .reduce(
                (totale, utente) =>
                  totale + (utente.sessions || 0),
                0
              );
          }

          let mappaRegistratiSecondi = giorno
            ? giorno.sezioni.mappa || 0
            : 0;
          let mappaRegistratiUtenti = giorno
            ? (giorno.utentiSezione.mappa || []).length
            : 0;

          if (escludiAdmin && giorno?.utenti?.length) {
            const utentiMappa = giorno.utenti.filter(
              (utente) =>
                !adminUids.has(utente.uid) &&
                (utente.sezioni?.mappa || 0) > 0
            );
            mappaRegistratiSecondi = utentiMappa.reduce(
              (totale, utente) =>
                totale + (utente.sezioni?.mappa || 0),
              0
            );
            mappaRegistratiUtenti = utentiMappa.length;
          }

          elenco.push({
            day: chiave,
            activeUsers: idsFiltrati.length,
            seconds: secondiGiorno,
            views: giorno ? giorno.views : 0,
            loginVisits: giorno ? giorno.loginVisits : 0,
            loginVisitors: giorno
              ? giorno.loginIds.length
              : 0,
            sessions: sessioniGiorno,
            newActive: 0,
            returningUsers: 0,
            newUsers: 0,
            mappaRegistratiSecondi,
            mappaRegistratiUtenti,
            mappaOspitiSecondi: giorno
              ? giorno.mappaOspitiSecondi
              : 0,
            mappaOspitiVisitatori: giorno
              ? giorno.mappaOspitiIds.length
              : 0,
            mappaOspitiSessioni: giorno
              ? giorno.mappaOspitiSessioni
              : 0,
            mappaOspitiVisite: giorno
              ? giorno.mappaOspitiVisite
              : 0,
            mappaOspitiIds: giorno
              ? giorno.mappaOspitiIds
              : [],
            _ids: idsFiltrati
          });
        }

        /*
         * Primi accessi e ritorni: chi compare per la prima volta nel
         * periodo e chi era gia' stato visto nei giorni precedenti.
         */
        const vistiPrima = new Set();

        elenco.forEach((voce) => {
          const ids = voce._ids || [];
          let nuoviAttivi = 0;

          ids.forEach((uid) => {
            if (!vistiPrima.has(uid)) nuoviAttivi += 1;
          });

          voce.newActive = nuoviAttivi;
          voce.returningUsers = ids.length - nuoviAttivi;

          ids.forEach((uid) => vistiPrima.add(uid));
        });

        const somma = (lista) =>
          lista.reduce(
            (totale, giorno) => ({
              activeUsers: Math.max(
                totale.activeUsers,
                giorno.activeUsers
              ),
              seconds:
                totale.seconds + giorno.seconds,
              views: totale.views + giorno.views,
              sessions:
                totale.sessions + giorno.sessions
            }),
            {
              activeUsers: 0,
              seconds: 0,
              views: 0,
              sessions: 0
            }
          );

        /*
         * Utenti diversi nel periodo: un utente che torna tre giorni
         * conta una volta sola.
         */
        const unici = (lista) => {
          const visti = new Set();

          lista.forEach((giorno) => {
            const documento = perGiorno.get(
              giorno.day
            );

            (documento?.userIds || []).forEach(
              (uid) => {
                if (escludiAdmin && adminUids.has(uid)) return;
                visti.add(uid);
              }
            );
          });

          return visti.size;
        };

        /* profili gia' caricati sopra. */

        /* Nuovi iscritti per giorno, dalla data di registrazione. */
        const nuoviPerGiorno = new Map();

        profili.forEach((utente) => {
          if (escludiAdmin && utente.role === "admin") return;
          if (!utente.createdAt) return;

          const data = new Date(utente.createdAt);

          if (Number.isNaN(data.getTime())) return;

          const chiave = dataChiaveItalia(data);

          nuoviPerGiorno.set(
            chiave,
            (nuoviPerGiorno.get(chiave) || 0) + 1
          );
        });

        elenco.forEach((voce) => {
          voce.newUsers = nuoviPerGiorno.get(voce.day) || 0;
        });

        /* Lista utenti che si collegano ogni giorno, con tempo e sessioni. */
        const profiloPerUid = new Map(
          (profili || []).map((utente) => [
            utente.uid,
            utente
          ])
        );

        elenco.forEach((voce) => {
          const documento = perGiorno.get(voce.day);
          const lista = (documento?.utenti || [])
            .filter((utente) =>
              !(escludiAdmin && adminUids.has(utente.uid))
            )
            .map((utente) => ({
              uid: utente.uid,
              nickname:
                profiloPerUid.get(utente.uid)?.nickname || "",
              seconds: utente.seconds || 0,
              sessions: utente.sessions || 0,
              mappaSeconds: utente.sezioni?.mappa || 0
            }))
            .sort(
              (primo, secondo) =>
                secondo.seconds - primo.seconds
            );

          voce.users = lista;
        });

        /* Tempo e persone per ogni parte dell'app nel periodo. */
        const secondiSezione = {};
        const utentiSezioneSet = {};

        SEZIONI_UTILIZZO.forEach((chiave) => {
          secondiSezione[chiave] = 0;
          utentiSezioneSet[chiave] = new Set();
        });

        const fasce = Array.from(
          { length: 7 },
          () => Array(24).fill(0)
        );

        elenco.forEach((voce) => {
          const documento = perGiorno.get(voce.day);

          if (!documento) return;

          SEZIONI_UTILIZZO.forEach((chiave) => {
            if (escludiAdmin) {
              (documento.utenti || []).forEach((utente) => {
                if (adminUids.has(utente.uid)) return;
                secondiSezione[chiave] +=
                  (utente.sezioni?.[chiave] || 0);
              });

              (documento.utentiSezione[chiave] || []).forEach(
                (uid) => {
                  if (adminUids.has(uid)) return;
                  utentiSezioneSet[chiave].add(uid);
                }
              );
            } else {
              secondiSezione[chiave] +=
                documento.sezioni[chiave];

              (documento.utentiSezione[chiave] || []).forEach(
                (uid) => utentiSezioneSet[chiave].add(uid)
              );
            }
          });

          if (escludiAdmin) {
            /*
             * Solo il dettaglio per utente permette di togliere gli
             * admin. I giorni vecchi senza slot per utente restano
             * fuori dalla mappa.
             */
            (documento.utenti || []).forEach((utente) => {
              if (adminUids.has(utente.uid)) return;
              if (!utente.fasce) return;

              for (let g = 0; g < 7; g += 1) {
                for (let h = 0; h < 24; h += 1) {
                  fasce[g][h] += utente.fasce[g][h] || 0;
                }
              }
            });
          } else {
            for (let g = 0; g < 7; g += 1) {
              for (let h = 0; h < 24; h += 1) {
                fasce[g][h] += documento.fasce[g][h];
              }
            }
          }
        });

        const sezioni = SEZIONI_UTILIZZO.map((chiave) => ({
          key: chiave,
          seconds: secondiSezione[chiave],
          users: utentiSezioneSet[chiave].size
        })).sort((a, b) => b.seconds - a.seconds);

        const ritornoUltimi7 = (() => {
          const inizio = Math.max(0, elenco.length - 7);
          const prima = new Set();
          const attivi = new Set();

          for (let i = 0; i < inizio; i += 1) {
            (perGiorno.get(elenco[i].day)?.userIds || []).forEach(
              (uid) => {
                if (escludiAdmin && adminUids.has(uid)) return;
                prima.add(uid);
              }
            );
          }

          for (let i = inizio; i < elenco.length; i += 1) {
            (perGiorno.get(elenco[i].day)?.userIds || []).forEach(
              (uid) => {
                if (escludiAdmin && adminUids.has(uid)) return;
                attivi.add(uid);
              }
            );
          }

          let ritorno = 0;

          attivi.forEach((uid) => {
            if (prima.has(uid)) ritorno += 1;
          });

          return {
            activeUsers: attivi.size,
            returningUsers: ritorno,
            nuoviAttivi: attivi.size - ritorno
          };
        })();

        const topUsers = profili
          .map((utente) => ({
            uid: utente.uid,
            nickname: utente.nickname || "",
            lastSeenAt: utente.lastSeenAt || "",
            lastSeenDay: utente.lastSeenDay || "",
            totalSeconds:
              Number(utente.usageSeconds) || 0,
            sessions:
              Number(utente.usageSessions) || 0
          }))
          .filter(
            (utente) =>
              !(escludiAdmin && adminUids.has(utente.uid)) &&
              (utente.totalSeconds > 0 ||
                utente.lastSeenAt)
          )
          .sort(
            (primo, secondo) =>
              secondo.totalSeconds - primo.totalSeconds
          )
          .slice(0, 100);

        /*
         * Visite alla pagina di login: aperture e browser diversi di
         * oggi e del mese in corso. Il mese si calcola su tutti i
         * documenti, anche se i giorni richiesti sono meno di 31.
         */
        const oggiChiave = dataChiaveItalia(new Date());
        const chiaveMese = oggiChiave.slice(0, 7);
        let visiteLoginMese = 0;
        const visitatoriLoginMese = new Set();

        perGiorno.forEach((documento, chiave) => {
          if (!chiave.startsWith(chiaveMese)) return;

          visiteLoginMese += documento.loginVisits || 0;
          (documento.loginIds || []).forEach((id) =>
            visitatoriLoginMese.add(id)
          );
        });

        const documentoOggi = perGiorno.get(oggiChiave);

        const logins = {
          today: {
            views: documentoOggi?.loginVisits || 0,
            visitors: (documentoOggi?.loginIds || []).length
          },
          month: {
            views: visiteLoginMese,
            visitors: visitatoriLoginMese.size
          }
        };

        return rispostaJson(
          {
            success: true,
            days: elenco.map(({ _ids, ...resto }) => resto),
            today: (() => {
              const { _ids, ...resto } =
                elenco[elenco.length - 1] || {};
              return resto;
            })(),
            week: {
              ...somma(elenco.slice(-7)),
              uniqueUsers: unici(elenco.slice(-7)),
              ...ritornoUltimi7
            },
            month: {
              ...somma(elenco),
              uniqueUsers: unici(elenco),
              newSignups: elenco.reduce(
                (totale, giorno) => totale + giorno.newUsers,
                0
              )
            },
            sezioni,
            fasce,
            topUsers,
            logins,
            generatedAt: new Date().toISOString()
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /usage-stats:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il calcolo dell'utilizzo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Prova manuale dei riepiloghi, riservata agli admin.
     * Con dryRun: true calcola testo e destinatari senza inviare nulla.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/digest"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono inviare i riepiloghi."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const risultato = await eseguiRiepilogo({
          env,
          period:
            corpo.period === "weekly"
              ? "weekly"
              : "daily",
          dryRun: corpo.dryRun === true
        });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /digest:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il riepilogo."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Analisi Instagram salvata: profilo, post, concorrenti e storico
     * giornaliero. Lettura da Firestore, senza chiamare Meta.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/instagram/analisi"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono vedere l'analisi Instagram."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const analisi =
          await leggiAnalisiInstagramSalvata({
            env,
            accessToken
          });

        return rispostaJson(
          {
            success: true,
            ...analisi
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/analisi:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore lettura analisi Instagram."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Aggiorna l'analisi adesso: profilo, reach, post e concorrenti
     * pubblici, piu' la fotografia del giorno.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/analisi/aggiorna"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono aggiornare l'analisi Instagram."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        await aggiornaAnalisiInstagram({
          env,
          accessToken
        });

        const analisi =
          await leggiAnalisiInstagramSalvata({
            env,
            accessToken
          });

        return rispostaJson(
          {
            success: true,
            ...analisi
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/analisi/aggiorna:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore aggiornamento analisi Instagram."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Integrazioni della sezione Instagram: Buffer (chiave presente,
     * canali collegati, canale scelto, interruttore) e Metricool
     * (profilo e concorrenti salvati per il cruscotto).
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/instagram/integrazioni"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono gestire le integrazioni social."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        const buffer = {
          configurato: Boolean(env.BUFFER_API_KEY),
          attivo:
            configurazione?.bufferAttivo === true,
          canaleId:
            configurazione?.bufferChannelId || "",
          canaleNome:
            configurazione?.bufferChannelNome || "",
          canali: [],
          errore: ""
        };

        if (buffer.configurato) {
          try {
            buffer.canali = await canaliBuffer({
              env
            });
          } catch (erroreBuffer) {
            buffer.errore =
              erroreBuffer.message ||
              "Buffer non ha risposto.";
          }
        }

        return rispostaJson(
          {
            success: true,
            buffer,
            metricool: {
              profilo:
                configurazione?.metricoolProfilo || "",
              concorrenti:
                configurazione?.metricoolConcorrenti ||
                []
            }
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/integrazioni:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore lettura integrazioni social."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Salva le integrazioni: canale Buffer (verificato nell'elenco
     * vero, non fidandosi del browser) e dati Metricool per il
     * cruscotto.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/instagram/integrazioni"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profiloUtente =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profiloUtente)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono gestire le integrazioni social."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const campi = {};

        if (corpo.buffer) {
          const canaleId = String(
            corpo.buffer.canaleId || ""
          ).trim();

          const attivo = corpo.buffer.attivo === true;

          let canaleNome = "";

          if (canaleId) {
            if (!/^[A-Za-z0-9_-]+$/.test(canaleId)) {
              return rispostaJson(
                {
                  success: false,
                  error: "Canale Buffer non valido."
                },
                400,
                origin,
                env
              );
            }

            const canali = await canaliBuffer({ env });

            const scelto = canali.find(
              (canale) => canale.id === canaleId
            );

            if (!scelto) {
              return rispostaJson(
                {
                  success: false,
                  error:
                    "Il canale scelto non è più collegato a Buffer."
                },
                400,
                origin,
                env
              );
            }

            canaleNome = scelto.nome || "";
          }

          campi.bufferChannelId = {
            stringValue: canaleId
          };

          campi.bufferChannelNome = {
            stringValue: canaleNome
          };

          campi.bufferAttivo = {
            booleanValue: Boolean(canaleId) && attivo
          };
        }

        if (corpo.metricool) {
          const profiloSocial = String(
            corpo.metricool.profilo || ""
          )
            .replace(/^@/, "")
            .replace(/[\s/]/g, "")
            .trim()
            .slice(0, 60);

          const concorrenti = (
            Array.isArray(corpo.metricool.concorrenti)
              ? corpo.metricool.concorrenti
              : []
          )
            .map((voce) =>
              String(voce || "")
                .replace(/^@/, "")
                .replace(/[\s/]/g, "")
                .trim()
                .slice(0, 60)
            )
            .filter(Boolean)
            .slice(0, 5);

          campi.metricoolProfilo = {
            stringValue: profiloSocial
          };

          campi.metricoolConcorrenti = {
            arrayValue: {
              values: concorrenti.map((voce) => ({
                stringValue: voce
              }))
            }
          };
        }

        if (Object.keys(campi).length === 0) {
          return rispostaJson(
            {
              success: false,
              error: "Nessuna impostazione da salvare."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: "config/instagram",
          campiAggiornati: Object.keys(campi),
          fields: campi
        });

        return rispostaJson(
          {
            success: true,
            salvati: Object.keys(campi)
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore salvataggio integrazioni social:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore salvataggio integrazioni social."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Mette in coda su Buffer lo spotted appena approvato. Se Buffer
     * non e' attivo risponde ok senza fare nulla: l'approvazione non
     * deve dipendere dallo stato dell'integrazione.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/buffer/queue"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono mettere in coda su Buffer."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId = String(
          corpo.postId || ""
        ).trim();

        const caption = String(
          corpo.caption || ""
        ).slice(0, 2200);

        const immagineBase64 = String(
          corpo.imageBase64 || ""
        )
          .replace(/^data:[^;]+;base64,/, "")
          .replace(/\s/g, "");

        if (!postId || !immagineBase64) {
          return rispostaJson(
            {
              success: false,
              error:
                "Post o immagine mancanti per la coda di Buffer."
            },
            400,
            origin,
            env
          );
        }

        if (!/^[A-Za-z0-9_-]+$/.test(postId)) {
          return rispostaJson(
            {
              success: false,
              error: "ID post non valido."
            },
            400,
            origin,
            env
          );
        }

        if (!immagineBase64.startsWith("/9j/")) {
          return rispostaJson(
            {
              success: false,
              error:
                "Buffer accetta solo immagini JPEG."
            },
            400,
            origin,
            env
          );
        }

        if (immagineBase64.length > 850000) {
          return rispostaJson(
            {
              success: false,
              error:
                "Immagine troppo pesante per la coda di Buffer."
            },
            413,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        const canaleId =
          configurazione?.bufferChannelId || "";

        if (
          configurazione?.bufferAttivo !== true ||
          !canaleId
        ) {
          return rispostaJson(
            {
              success: true,
              attivo: false
            },
            200,
            origin,
            env
          );
        }

        const documento =
          await leggiDocumentoConServiceAccount({
            env,
            accessToken,
            percorso: `posts/${encodeURIComponent(
              postId
            )}`
          });

        const giaInCoda = valoreFirestore(
          documento?.fields?.instagram?.mapValue
            ?.fields?.bufferPostId
        );

        if (giaInCoda) {
          return rispostaJson(
            {
              success: true,
              attivo: true,
              bufferPostId: giaInCoda,
              giaInCoda: true
            },
            200,
            origin,
            env
          );
        }

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `instagramMedia/${encodeURIComponent(
            postId
          )}`,
          campiAggiornati: [
            "postId",
            "jpegBase64",
            "createdAt"
          ],
          fields: {
            postId: { stringValue: postId },
            jpegBase64: {
              stringValue: immagineBase64
            },
            createdAt: {
              stringValue: new Date().toISOString()
            }
          }
        });

        const imageUrl =
          `${urlRichiesta.origin}/media/` +
          `${encodeURIComponent(postId)}.jpg`;

        const { bufferPostId, dovutoIl } =
          await pubblicaConBuffer({
            env,
            canaleId,
            caption,
            imageUrl
          });

        const publishedAt =
          new Date().toISOString();

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: `posts/${encodeURIComponent(
            postId
          )}`,
          campiAggiornati: ["instagram"],
          fields: {
            instagram: {
              mapValue: {
                fields: {
                  bufferPostId: {
                    stringValue: bufferPostId
                  },
                  bufferCanale: {
                    stringValue:
                      configurazione.bufferChannelNome ||
                      canaleId
                  },
                  bufferDovutoIl: {
                    stringValue: dovutoIl
                  },
                  caption: { stringValue: caption },
                  publishedAt: {
                    stringValue: publishedAt
                  }
                }
              }
            }
          }
        });

        return rispostaJson(
          {
            success: true,
            attivo: true,
            bufferPostId,
            dovutoIl,
            canale:
              configurazione.bufferChannelNome || "",
            publishedAt
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore coda Buffer:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la coda su Buffer."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Dice al pannello admin se il Worker ha un token Instagram
     * utilizzabile.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/instagram/config"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono pubblicare su Instagram."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        return rispostaJson(
          {
            success: true,
            configured: Boolean(
              configurazione?.token ||
                env.INSTAGRAM_ACCESS_TOKEN
            ),
            rinnovatoIl:
              configurazione?.rinnovatoIl || null,
            scadeIl:
              configurazione?.scadeIl || null
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/config:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore configurazione Instagram."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Dati del profilo Instagram collegato: username, tipo di account,
     * numero di post e scadenza del token. Serve al pannello della
     * dashboard per verificare il collegamento.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/instagram/account"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono vedere il collegamento Instagram."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        const token =
          configurazione?.token ||
          env.INSTAGRAM_ACCESS_TOKEN ||
          "";

        const datiConfigurazione = {
          rinnovatoIl:
            configurazione?.rinnovatoIl || null,
          scadeIl: configurazione?.scadeIl || null
        };

        /*
         * Il token rinnovato vive su Firestore e ha la precedenza sul
         * secret: sapere quale dei due viene letto evita di cercare a
         * lungo un errore che sta nel token piu' vecchio.
         */
        const origineToken = configurazione?.token
          ? "firestore"
          : "secret";

        /*
         * Un token Facebook (EAA...) incollato al posto di quello
         * Instagram (IGA...) fa fallire graph.instagram.com con
         * "Cannot parse access token": prefisso e lunghezza bastano a
         * riconoscere l'errore senza mostrare il token.
         */
        const tokenInfo = {
          prefisso: token.slice(0, 4),
          lunghezza: token.length
        };

        if (!token) {
          return rispostaJson(
            {
              success: true,
              configured: false,
              account: null,
              origineToken,
              tokenInfo,
              ...datiConfigurazione
            },
            200,
            origin,
            env
          );
        }

        try {
          const account =
            await informazioniAccountInstagram(
              token
            );

          return rispostaJson(
            {
              success: true,
              configured: true,
              account,
              origineToken,
              tokenInfo,
              ...datiConfigurazione
            },
            200,
            origin,
            env
          );
        } catch (erroreAccount) {
          console.error(
            "Profilo Instagram non leggibile:",
            erroreAccount
          );

          return rispostaJson(
            {
              success: true,
              configured: true,
              account: null,
              origineToken,
              tokenInfo,
              errore:
                erroreAccount.message ||
                "Instagram non ha risposto.",
              ...datiConfigurazione
            },
            200,
            origin,
            env
          );
        }
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/account:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore collegamento Instagram."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Rinnova subito il token Instagram: il cron lo fa gia' da solo
     * prima della scadenza, ma dal pannello si puo' forzare il
     * rinnovo quando Instagram segnala un problema.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/instagram/refresh"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono rinnovare il token Instagram."
            },
            403,
            origin,
            env
          );
        }

        const rinnovo =
          await rinnovaTokenInstagramSeNecessario(
            env,
            { forza: true }
          );

        if (!rinnovo?.token) {
          return rispostaJson(
            {
              success: false,
              error:
                rinnovo?.errore ||
                "Token Instagram non configurato."
            },
            503,
            origin,
            env
          );
        }

        if (rinnovo.errore) {
          return rispostaJson(
            {
              success: false,
              error: rinnovo.errore
            },
            502,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        return rispostaJson(
          {
            success: true,
            rinnovato: rinnovo.rinnovato,
            rinnovatoIl:
              configurazione?.rinnovatoIl || null,
            scadeIl:
              configurazione?.scadeIl || null
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/refresh:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante il rinnovo del token Instagram."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Pubblica su Instagram lo spotted appena approvato.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname === "/instagram/publish"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono pubblicare su Instagram."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const postId = String(
          corpo.postId || ""
        ).trim();

        const caption = String(
          corpo.caption || ""
        ).slice(0, 2200);

        const immagineBase64 = String(
          corpo.imageBase64 || ""
        )
          .replace(/^data:[^;]+;base64,/, "")
          .replace(/\s/g, "");

        if (!postId || !immagineBase64) {
          return rispostaJson(
            {
              success: false,
              error:
                "Post o immagine mancanti."
            },
            400,
            origin,
            env
          );
        }

        if (!/^[A-Za-z0-9_-]+$/.test(postId)) {
          return rispostaJson(
            {
              success: false,
              error: "ID post non valido."
            },
            400,
            origin,
            env
          );
        }

        if (!immagineBase64.startsWith("/9j/")) {
          return rispostaJson(
            {
              success: false,
              error:
                "Instagram accetta solo immagini JPEG."
            },
            400,
            origin,
            env
          );
        }

        if (immagineBase64.length > 850000) {
          return rispostaJson(
            {
              success: false,
              error:
                "Immagine troppo pesante per la pubblicazione."
            },
            413,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        const token =
          configurazione?.token ||
          env.INSTAGRAM_ACCESS_TOKEN ||
          "";

        const buffer = {
          attivo:
            configurazione?.bufferAttivo === true,
          canaleId:
            configurazione?.bufferChannelId || "",
          canaleNome:
            configurazione?.bufferChannelNome || ""
        };

        const usaBuffer = Boolean(
          buffer.attivo && buffer.canaleId
        );

        if (!token && !usaBuffer) {
          return rispostaJson(
            {
              success: false,
              error:
                "Instagram non è configurato: manca il token di accesso nel Worker. Puoi anche collegare Buffer dalla sezione Instagram della dashboard."
            },
            503,
            origin,
            env
          );
        }

        const risultato = await pubblicaSuInstagram({
          env,
          accessToken,
          origin: urlRichiesta.origin,
          postId,
          caption,
          immagineBase64,
          token,
          buffer
        });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/publish:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la pubblicazione su Instagram."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Stato dell'IA, catalogo delle skill e bozze in attesa.
     */
    if (
      request.method === "GET" &&
      urlRichiesta.pathname === "/instagram/ai"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono gestire l'IA di Instagram."
            },
            403,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const configurazione =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });
        const configurazioneIA =
          await leggiConfigurazioneModerazione({
            env,
            accessToken
          });
        const iaPronta = moderazioneDisponibile({
          env,
          configurazione: configurazioneIA
        });
        const fornitoriAttivi = [];

        if (configurazioneIA.chiave) fornitoriAttivi.push("Gemini");
        if (configurazioneIA.chiaveGroq) fornitoriAttivi.push("Groq");
        if (configurazioneIA.chiaveOpenrouter) {
          fornitoriAttivi.push("OpenRouter");
        }
        if (configurazioneIA.chiaveHuggingface) {
          fornitoriAttivi.push("Hugging Face");
        }
        if (workersAiPronto(env, configurazioneIA)) {
          fornitoriAttivi.push("Workers AI");
        }

        const attive =
          configurazione?.aiSkills?.length
            ? configurazione.aiSkills
            : SKILL_ATTIVE_PREDEFINITE;

        return rispostaJson(
          {
            success: true,
            configured: iaPronta,
            gratuito: iaPronta,
            fornitori: fornitoriAttivi,
            inPausa: configurazioneIA.fornitoriInPausa || {},
            modello:
              configurazioneIA.modello ||
              env.AI_MODEL ||
              MODELLO_GEMINI_PREDEFINITO,
            skills: SKILL_INSTAGRAM.map(
              (skill) => ({
                id: skill.id,
                nome: skill.nome,
                descrizione: skill.descrizione,
                istruzioni: skill.istruzioni,
                attiva: attive.includes(skill.id)
              })
            ),
            bozze: await elencaBozzeInstagram({
              env,
              accessToken
            })
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/ai:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore lettura IA Instagram."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Attiva o spegne le skill usate per generare i contenuti.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/ai/skills"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono cambiare le skill."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const richieste = Array.isArray(
          corpo.skills
        )
          ? corpo.skills
          : null;

        if (!richieste) {
          return rispostaJson(
            {
              success: false,
              error:
                "skills deve essere un elenco di identificativi."
            },
            400,
            origin,
            env
          );
        }

        const valide = new Set(
          SKILL_INSTAGRAM.map(
            (skill) => skill.id
          )
        );

        const scelte = Array.from(
          new Set(
            richieste
              .map((voce) => String(voce))
              .filter((voce) => valide.has(voce))
          )
        );

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso: "config/instagram",
          campiAggiornati: [
            "aiSkills",
            "aiSkillsUpdatedAt"
          ],
          fields: {
            aiSkills: {
              arrayValue: {
                values: scelte.map((id) => ({
                  stringValue: id
                }))
              }
            },
            aiSkillsUpdatedAt: {
              stringValue:
                new Date().toISOString()
            }
          }
        });

        return rispostaJson(
          {
            success: true,
            skills: SKILL_INSTAGRAM.map(
              (skill) => ({
                id: skill.id,
                nome: skill.nome,
                descrizione: skill.descrizione,
                istruzioni: skill.istruzioni,
                attiva: scelte.includes(skill.id)
              })
            )
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/ai/skills:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore salvataggio skill."
          },
          500,
          origin,
          env
        );
      }
    }

    /*
     * Genera nuove bozze con l'IA (solo admin).
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/ai/generate"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono generare contenuti."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const quantita = Math.min(
          MASSIMO_BOZZE_PER_RICHIESTA,
          Math.max(
            1,
            Number(corpo.quantita) || 3
          )
        );

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const risultato =
          await generaBozzeInstagram({
            env,
            accessToken,
            quantita
          });

        return rispostaJson(
          {
            success: true,
            ...risultato
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/ai/generate:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la generazione."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Approva una bozza: pubblica la card su Instagram e segna la
     * bozza come pubblicata.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/drafts/publish"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono pubblicare una bozza."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const draftId = String(
          corpo.draftId || ""
        ).trim();

        const caption = String(
          corpo.caption || ""
        ).slice(0, 2200);

        const immagineBase64 = String(
          corpo.imageBase64 || ""
        )
          .replace(/^data:[^;]+;base64,/, "")
          .replace(/\s/g, "");

        if (!draftId || !immagineBase64) {
          return rispostaJson(
            {
              success: false,
              error:
                "Bozza o immagine mancanti."
            },
            400,
            origin,
            env
          );
        }

        if (!/^[A-Za-z0-9_-]+$/.test(draftId)) {
          return rispostaJson(
            {
              success: false,
              error: "ID bozza non valido."
            },
            400,
            origin,
            env
          );
        }

        if (!immagineBase64.startsWith("/9j/")) {
          return rispostaJson(
            {
              success: false,
              error:
                "Instagram accetta solo immagini JPEG."
            },
            400,
            origin,
            env
          );
        }

        if (immagineBase64.length > 850000) {
          return rispostaJson(
            {
              success: false,
              error:
                "Immagine troppo pesante per la pubblicazione."
            },
            413,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        const bozza =
          await leggiDocumentoConServiceAccount(
            {
              env,
              accessToken,
              percorso:
                `instagramDrafts/${encodeURIComponent(
                  draftId
                )}`
            }
          );

        if (!bozza) {
          return rispostaJson(
            {
              success: false,
              error: "La bozza non esiste più."
            },
            404,
            origin,
            env
          );
        }

        const statoBozza = String(
          valoreFirestore(bozza.fields?.stato) ||
            ""
        );

        if (statoBozza === "pubblicata") {
          return rispostaJson(
            {
              success: true,
              giaPubblicato: true,
              mediaId:
                valoreFirestore(
                  bozza.fields?.mediaId
                ) || "",
              permalink:
                valoreFirestore(
                  bozza.fields?.permalink
                ) || ""
            },
            200,
            origin,
            env
          );
        }

        if (statoBozza === "in coda su Buffer") {
          return rispostaJson(
            {
              success: true,
              giaPubblicato: true,
              bufferPostId:
                valoreFirestore(
                  bozza.fields?.bufferPostId
                ) || "",
              mediaId: "",
              permalink: ""
            },
            200,
            origin,
            env
          );
        }

        if (statoBozza === "scartata") {
          return rispostaJson(
            {
              success: false,
              error:
                "Questa bozza è stata scartata: non si può pubblicare."
            },
            409,
            origin,
            env
          );
        }

        const configurazioneBozza =
          await leggiConfigurazioneInstagram({
            env,
            accessToken
          });

        const token =
          configurazioneBozza?.token ||
          env.INSTAGRAM_ACCESS_TOKEN ||
          "";

        const usaBuffer = Boolean(
          configurazioneBozza?.bufferAttivo === true &&
            configurazioneBozza?.bufferChannelId
        );

        if (!token && !usaBuffer) {
          return rispostaJson(
            {
              success: false,
              error:
                "Instagram non è configurato: manca il token di accesso nel Worker. Puoi anche collegare Buffer dalla sezione Instagram della dashboard."
            },
            503,
            origin,
            env
          );
        }

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso:
            `instagramMedia/${encodeURIComponent(
              draftId
            )}`,
          campiAggiornati: [
            "postId",
            "jpegBase64",
            "createdAt"
          ],
          fields: {
            postId: { stringValue: draftId },
            jpegBase64: {
              stringValue: immagineBase64
            },
            createdAt: {
              stringValue:
                new Date().toISOString()
            }
          }
        });

        const imageUrl =
          `${urlRichiesta.origin}/media/` +
          `${encodeURIComponent(draftId)}.jpg`;

        const publishedAt =
          new Date().toISOString();

        if (usaBuffer) {
          const { bufferPostId, dovutoIl } =
            await pubblicaConBuffer({
              env,
              canaleId:
                configurazioneBozza.bufferChannelId,
              caption,
              imageUrl
            });

          await scriviDocumentoConServiceAccount({
            env,
            accessToken,
            percorso:
              `instagramDrafts/${encodeURIComponent(
                draftId
              )}`,
            campiAggiornati: [
              "stato",
              "bufferPostId",
              "bufferCanale",
              "caption",
              "publishedAt"
            ],
            fields: {
              stato: {
                stringValue: "in coda su Buffer"
              },
              bufferPostId: {
                stringValue: bufferPostId
              },
              bufferCanale: {
                stringValue:
                  configurazioneBozza
                    .bufferChannelNome ||
                  configurazioneBozza
                    .bufferChannelId
              },
              caption: { stringValue: caption },
              publishedAt: {
                stringValue: publishedAt
              }
            }
          });

          return rispostaJson(
            {
              success: true,
              draftId,
              bufferPostId,
              dovutoIl,
              publishedAt
            },
            200,
            origin,
            env
          );
        }

        const pubblicato =
          await pubblicaImmagineSuInstagram({
            token,
            imageUrl,
            caption
          });

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso:
            `instagramDrafts/${encodeURIComponent(
              draftId
            )}`,
          campiAggiornati: [
            "stato",
            "mediaId",
            "permalink",
            "caption",
            "publishedAt"
          ],
          fields: {
            stato: { stringValue: "pubblicata" },
            mediaId: {
              stringValue: pubblicato.mediaId
            },
            permalink: {
              stringValue: pubblicato.permalink
            },
            caption: { stringValue: caption },
            publishedAt: {
              stringValue: publishedAt
            }
          }
        });

        return rispostaJson(
          {
            success: true,
            draftId,
            mediaId: pubblicato.mediaId,
            permalink: pubblicato.permalink,
            publishedAt
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/drafts/publish:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante la pubblicazione della bozza."
          },
          errore.status || 500,
          origin,
          env
        );
      }
    }

    /*
     * Scarta una bozza senza pubblicare nulla.
     */
    if (
      request.method === "POST" &&
      urlRichiesta.pathname ===
        "/instagram/drafts/discard"
    ) {
      try {
        const idToken =
          leggiBearerToken(request);

        if (!idToken) {
          return rispostaJson(
            {
              success: false,
              error:
                "Token Firebase Authentication mancante."
            },
            401,
            origin,
            env
          );
        }

        const identita =
          await verificaFirebaseIdToken(
            idToken,
            env
          );

        const profilo =
          await recuperaUtenteFirestore(
            identita.uid,
            idToken,
            env
          );

        if (!utenteAmministratore(profilo)) {
          return rispostaJson(
            {
              success: false,
              error:
                "Solo gli amministratori possono scartare una bozza."
            },
            403,
            origin,
            env
          );
        }

        const corpo = await request
          .json()
          .catch(() => ({}));

        const draftId = String(
          corpo.draftId || ""
        ).trim();

        if (!/^[A-Za-z0-9_-]+$/.test(draftId)) {
          return rispostaJson(
            {
              success: false,
              error: "ID bozza non valido."
            },
            400,
            origin,
            env
          );
        }

        const serviceAccount = JSON.parse(
          env.FIREBASE_SERVICE_ACCOUNT
        );

        const accessToken =
          await ottieniAccessToken(serviceAccount);

        await scriviDocumentoConServiceAccount({
          env,
          accessToken,
          percorso:
            `instagramDrafts/${encodeURIComponent(
              draftId
            )}`,
          campiAggiornati: [
            "stato",
            "scartataIl"
          ],
          fields: {
            stato: { stringValue: "scartata" },
            scartataIl: {
              stringValue:
                new Date().toISOString()
            }
          }
        });

        return rispostaJson(
          {
            success: true,
            draftId
          },
          200,
          origin,
          env
        );
      } catch (errore) {
        console.error(
          "Errore endpoint /instagram/drafts/discard:",
          errore
        );

        return rispostaJson(
          {
            success: false,
            error:
              errore.message ||
              "Errore durante lo scarto della bozza."
          },
          500,
          origin,
          env
        );
      }
    }

    return rispostaJson(
      {
        success: false,
        error: "Endpoint non trovato."
      },
      404,
      origin,
      env
    );
  }
};
