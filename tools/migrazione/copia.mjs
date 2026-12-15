/*
 * Copia le 9 collezioni pubbliche da Firestore a Supabase.
 * Uso: FIREBASE_SERVICE_ACCOUNT=... SUPABASE_PROJECT_ID=... supabase_api_key=... node tools/migrazione/copia.mjs
 * Nessun segreto vive in questo file.
 */
import crypto from "node:crypto";
import fs from "node:fs";

const PROGETTO_FIRESTORE = "spotted-bologna-official";
const BASE_FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROGETTO_FIRESTORE}/databases/(default)/documents`;
const SUPABASE_URL = `https://${process.env.SUPABASE_PROJECT_ID}.supabase.co`;
const SUPABASE_KEY = process.env.supabase_api_key;

const COLLEZIONI = [
  "posts",
  "comments",
  "likes",
  "postFollowers",
  "questions",
  "groups",
  "users",
  "bannedWords",
  "serviceNotices"
];

const CARTELLA_BACKUP = "artifacts/migrazione-backup";

const base64Url = (oggetto) =>
  Buffer.from(JSON.stringify(oggetto)).toString("base64url");

async function tokenGoogle() {
  const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const adesso = Math.floor(Date.now() / 1000);
  const header = base64Url({ alg: "RS256", typ: "JWT" });
  const claim = base64Url({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: adesso,
    exp: adesso + 3600
  });
  const firma = crypto.createSign("RSA-SHA256");
  firma.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${firma.sign(account.private_key, "base64url")}`;
  const risposta = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });
  const risultato = await risposta.json();
  if (!risultato.access_token) {
    throw new Error(`Token Google fallito: ${JSON.stringify(risultato).slice(0, 200)}`);
  }
  return risultato.access_token;
}

function valoreFirestore(campo) {
  if (!campo) return null;
  if ("stringValue" in campo) return campo.stringValue;
  if ("booleanValue" in campo) return campo.booleanValue;
  if ("integerValue" in campo) return Number(campo.integerValue);
  if ("doubleValue" in campo) return Number(campo.doubleValue);
  if ("timestampValue" in campo) return campo.timestampValue;
  if ("nullValue" in campo) return null;
  if ("mapValue" in campo) {
    return Object.fromEntries(
      Object.entries(campo.mapValue.fields || {}).map(([chiave, valore]) => [
        chiave,
        valoreFirestore(valore)
      ])
    );
  }
  if ("arrayValue" in campo) {
    return (campo.arrayValue.values || []).map(valoreFirestore);
  }
  if ("referenceValue" in campo) return campo.referenceValue;
  if ("geoPointValue" in campo) return campo.geoPointValue;
  if ("bytesValue" in campo) return campo.bytesValue;
  return null;
}

function documentoInRiga(documento) {
  const id = documento.name.split("/").pop();
  const campi = {};
  for (const [chiave, valore] of Object.entries(documento.fields || {})) {
    campi[chiave] = valoreFirestore(valore);
  }
  return { id, ...campi };
}

async function leggiCollezioneFirestore(collezione, token) {
  const righe = [];
  let pageToken = "";
  for (;;) {
    const url = new URL(`${BASE_FIRESTORE}/${collezione}`);
    url.searchParams.set("pageSize", "300");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    let risposta;
    for (let tentativo = 0; tentativo < 5; tentativo += 1) {
      risposta = await fetch(url, {
        headers: { authorization: `Bearer ${token}` }
      });
      if (risposta.status === 429) {
        await new Promise((r) => setTimeout(r, 4000 * (tentativo + 1)));
        continue;
      }
      break;
    }
    if (risposta.status === 404) break;
    const corpo = await risposta.json();
    if (!risposta.ok) {
      throw new Error(`${collezione}: HTTP ${risposta.status} ${JSON.stringify(corpo).slice(0, 200)}`);
    }
    righe.push(...(corpo.documents || []).map(documentoInRiga));
    pageToken = corpo.nextPageToken || "";
    if (!pageToken) break;
  }
  return righe;
}

async function scriviSupabase(collezione, righe) {
  const nome = encodeURIComponent(collezione);
  const dimensioneBlocco = 100;
  for (let inizio = 0; inizio < righe.length; inizio += dimensioneBlocco) {
    const blocco = righe.slice(inizio, inizio + dimensioneBlocco).map((riga) => {
      const { id, ...campi } = riga;
      return { id, data: campi };
    });
    const risposta = await fetch(`${SUPABASE_URL}/rest/v1/${nome}?on_conflict=id`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(blocco)
    });
    if (!risposta.ok) {
      throw new Error(
        `Supabase ${collezione}: HTTP ${risposta.status} ${(await risposta.text()).slice(0, 300)}`
      );
    }
  }
}

async function contaSupabase(collezione) {
  const nome = encodeURIComponent(collezione);
  const risposta = await fetch(`${SUPABASE_URL}/rest/v1/${nome}?select=id`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Prefer: "count=exact",
      Range: "0-0"
    }
  });
  const intervallo = risposta.headers.get("content-range") || "";
  const totale = Number(intervallo.split("/")[1]);
  if (!risposta.ok || !Number.isFinite(totale)) {
    throw new Error(`Conteggio ${collezione} fallito: HTTP ${risposta.status} ${intervallo}`);
  }
  return totale;
}

const token = await tokenGoogle();
fs.mkdirSync(CARTELLA_BACKUP, { recursive: true });

let totaleRighe = 0;
let totaleByte = 0;
const risultati = [];

for (const collezione of COLLEZIONI) {
  const righe = await leggiCollezioneFirestore(collezione, token);
  fs.writeFileSync(
    `${CARTELLA_BACKUP}/${collezione}.json`,
    JSON.stringify(righe, null, 1)
  );
  const byte = Buffer.byteLength(JSON.stringify(righe));
  if (righe.length > 0) {
    await scriviSupabase(collezione, righe);
  }
  const inSupabase = await contaSupabase(collezione);
  totaleRighe += righe.length;
  totaleByte += byte;
  risultati.push({
    tabella: collezione,
    righeFirestore: righe.length,
    righeSupabase: inSupabase,
    kb: Math.round((byte / 1024) * 10) / 10
  });
  await new Promise((r) => setTimeout(r, 200));
}

console.table(risultati);
console.log(
  `Totale: ${totaleRighe} righe, ${(totaleByte / 1024).toFixed(1)} KB (${(totaleByte / 1048576).toFixed(2)} MB)`
);
