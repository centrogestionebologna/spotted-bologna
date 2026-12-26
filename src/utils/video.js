import { auth } from "../firebase";

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

export const VIDEO_MAX_MB = 25;

const TIPI_VIDEO = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg"
];

const TIPI_PER_ESTENSIONE = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  ogv: "video/ogg",
  ogg: "video/ogg"
};

export const tipoVideoDi = (file) => {
  const tipo = String(file?.type || "")
    .toLowerCase()
    .split(";")[0]
    .trim();

  if (tipo.startsWith("video/")) return tipo;
  if (tipo && tipo !== "application/octet-stream") return tipo;

  const nome = String(file?.name || "").toLowerCase();
  const estensione = nome.includes(".")
    ? nome.split(".").pop()
    : "";

  return TIPI_PER_ESTENSIONE[estensione] || tipo;
};

export const eVideo = (file) =>
  tipoVideoDi(file).startsWith("video/");

/*
 * Carica un video nello spazio media del Worker. Il Worker controlla
 * tipo e peso e lo salva su Supabase Storage, poi restituisce l'URL
 * pubblico da mettere nel post. Le regole sono le stesse delle foto:
 * niente account obbligatorio, stesso controllo della moderazione.
 */
export const caricaVideo = async (file) => {
  if (!file) {
    throw new Error("Scegli un video.");
  }

  const tipo = tipoVideoDi(file);

  if (!TIPI_VIDEO.includes(tipo)) {
    throw new Error(
      "Formato video non supportato. Usa MP4, MOV, WebM o OGG."
    );
  }

  if (file.size > VIDEO_MAX_MB * 1024 * 1024) {
    throw new Error(
      `Video troppo pesante: massimo ${VIDEO_MAX_MB} MB.`
    );
  }

  let token = "";

  try {
    token = (await auth.currentUser?.getIdToken()) || "";
  } catch (erroreToken) {
    token = "";
  }

  let risposta;

  try {
    risposta = await fetch(`${WORKER_URL}/media/video`, {
      method: "POST",
      headers: {
        "Content-Type": tipo,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: file
    });
  } catch (erroreRete) {
    throw new Error(
      "Worker non raggiungibile. Controlla la connessione e riprova."
    );
  }

  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || !dati?.success || !dati?.url) {
    throw new Error(
      dati?.error || "Non riesco a caricare il video: riprova."
    );
  }

  return String(dati.url);
};
