import { lazy, Suspense, useEffect, useRef, useState } from "react";

import Header from "./components/Header";
import Logo from "./components/Logo";
import AdminPanel from "./components/AdminPanel";
import DaPubblicareInstagram from "./components/DaPubblicareInstagram";
import ManutenzionePage from "./components/ManutenzionePage";
import { analizzaPubblicita } from "./utils/moderazione";
import {
  controllaTestoModerazione,
  moderazioneSpottedInCoda
} from "./services/moderazioneAI";
import { registraEvento } from "./utils/registro";
import Post from "./components/Post";
import NicknameSettings from "./components/NicknameSettings";
import NotificationSettings from "./components/NotificationSettings";
import CommunityToolsBox from "./components/CommunityToolsBox";
import RiverChat from "./components/RiverChat";
import DirectChats from "./components/DirectChats";
import GroupChat from "./components/GroupChat";
import ChatTemporaneaFinestra from "./components/ChatTemporaneaFinestra";
import DesktopNav from "./components/DesktopNav";
import { creaImmagineSpotted } from "./utils/immagineSpotted";
import { GRUPPO_AFFITTO_ID } from "./utils/chatAffitto";
import { caricaVideo, eVideo } from "./utils/video";
import { esportaJpeg } from "./utils/esportaJpeg";
import { creaCaptionInstagram } from "./utils/captionInstagram";
import { accodaSpottedSuBuffer } from "./services/instagramPublisher";

import "./App.css";

import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut
} from "firebase/auth";

import {
  doc,
  getDoc,
  setDoc,
  getDocs,
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  orderBy,
  limit,
  startAfter,
  runTransaction,
  onVersioneCambiata
} from "./datiSql";

import { auth, provider, db } from "./firebase";

import {
  aggiornaConteggioIscrittiServer,
  notificaAttivitaPost,
  notificaAmministratoriServer,
  notificaNuovoPending,
  notificaPostSegnalato,
  notificaSpottedAnonimo,
  notificaComunicazioneServizio,
  notificaNuovoUtente,
  notificaMessaggioGruppo,
  entraGruppoChat,
  notificaModuloServizio,
  notificaSbloccoGruppo,
  notificaPropostaGruppo,
  approvaCambioNickname,
  inviaPushDiProva,
  verificaDisponibilitaUtente,
  salvaImpostazioneGenerale
} from "./services/pushSender";

import {
  ascoltaNotificheInPrimoPiano,
  mostraNotificaInPrimoPiano,
  sincronizzaTokenPush,
  attivaNotifichePush,
  infoSupportoPush,
  rilevaBrowserInApp,
  apriNelBrowserEsterno
} from "./services/pushNotifications";

import {
  avviaTracciamentoMappaOspite,
  avviaTracciamentoUtilizzo,
  impostaSezioneUtilizzo,
  registraVisitaLogin
} from "./services/usageTracker";

/* Sezioni pesanti caricate solo quando servono. */
const CommunityDashboard = lazy(() =>
  import("./components/CommunityDashboard")
);
const CentroEventi = lazy(() =>
  import("./components/CentroEventi")
);
const MuseEventi = lazy(() =>
  import("./components/MuseEventi")
);

/*
 * Chiave locale: pagine già raggiunte con lo swipe verso sinistra
 * su questo dispositivo (Direct e Centro eventi).
 */
const CHIAVE_SWIPE_PAGINE = "spotted-swipe-pagine";
const PAGINE_SWIPE = ["direct", "eventi"];

/*
 * Gruppi permanenti: durata di conservazione dei messaggi scelta
 * dagli admin. Senza valore vale 1 settimana; 0 significa mai.
 */
const retentionGruppo = (gruppo) => {
  const valore = gruppo?.retentionGiorni;

  if (valore === undefined || valore === null || valore === "") {
    return 7;
  }

  return Math.max(0, Number(valore) || 0);
};

const etichettaEliminazioneGruppo = (giorni) => {
  if (giorni === 7) return "1 settimana";
  if (giorni === 15) return "15 giorni";
  if (giorni === 30) return "30 giorni";
  if (giorni === 90) return "3 mesi";
  return `${giorni} giorni`;
};

/*
 * Etichette leggibili per le preferenze salvate sul profilo: nella
 * Dashboard Community i valori grezzi ("giornaliera", true, ...) non
 * dicono niente a chi legge.
 */
const descriviNewsletter = (valore) => {
  if (valore === "giornaliera") {
    return "Giornaliera — ogni giorno alle 14";
  }

  if (valore === "settimanale") {
    return "Settimanale — domenica alle 14";
  }

  if (valore === "immediata") {
    return "Immediata — push a ogni nuovo spotted";
  }

  return "Mai";
};

const descriviSiNo = (valore, predefinito = false) =>
  (valore === undefined ? predefinito : valore)
    ? "Sì"
    : "No";

/* Campi già mostrati con un'etichetta: il resto finisce in “Altri dati”. */
const CAMPI_UTENTE_MOSTRATI = [
  "id",
  "uid",
  "name",
  "email",
  "role",
  "nickname",
  "newsletter",
  "notifyPending",
  "notifyReports",
  "notifyNewUsers",
  "notifyNewPosts",
  "notifyServiceNotices",
  "notifyModules",
  "notifyAllComments",
  "notifyAllLikes",
  "notifyGroupMessages",
  "notifyGroupProposals",
  "notifyUsageAlerts",
  "adminNotificationsConfigured",
  "notificheImpostate",
  "pushEnabled",
  "pushDevices",
  "pushInAttesa",
  "pushUpdatedAt",
  "createdAt",
  "banned"
];

const altriDatiUtente = (utente) =>
  Object.entries(utente).filter(
    ([chiave]) =>
      !CAMPI_UTENTE_MOSTRATI.includes(chiave)
  );

// Ridimensiona e comprime l'immagine, restituisce una stringa base64
const comprimiImmagine = (
  file,
  larghezzaMax = 800,
  qualita = 0.75
) =>
  new Promise((resolve, reject) => {

    const reader = new FileReader();

    reader.onerror = () =>
      reject(new Error("Lettura file fallita"));

    reader.onload = () => {

      const img = new Image();

      img.onerror = () =>
        reject(new Error("Immagine non valida"));

      img.onload = () => {

        const scala = Math.min(
          1,
          larghezzaMax / img.width
        );

        const canvas =
          document.createElement("canvas");

        canvas.width =
          Math.round(img.width * scala);
        canvas.height =
          Math.round(img.height * scala);

        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(
          0, 0,
          canvas.width,
          canvas.height
        );
        ctx.drawImage(
          img, 0, 0,
          canvas.width,
          canvas.height
        );

        resolve(
          canvas.toDataURL("image/jpeg", qualita)
        );
      };

      img.src = reader.result;
    };

    reader.readAsDataURL(file);
  });

// Il documento publicStats/community e' scrivibile solo dal Worker con il
// service account (le regole Firestore bloccano i client e la collezione users
// non e' leggibile dagli utenti normali, quindi nemmeno un conteggio dal
// browser e' possibile). Il conteggio esatto lo calcola il Worker, che poi
// aggiorna il documento letto in tempo reale da tutti.
let ultimaRichiestaConteggio = 0;
const INTERVALLO_RICHIESTA_CONTEAGGIO = 5 * 60 * 1000;

const richiediConteggioIscrittiAggiornato = async (
  forza = false
) => {
  const adesso = Date.now();

  if (
    !forza &&
    adesso - ultimaRichiestaConteggio <
      INTERVALLO_RICHIESTA_CONTEAGGIO
  ) {
    return null;
  }

  ultimaRichiestaConteggio = adesso;

  try {
    const risultato =
      await aggiornaConteggioIscrittiServer(forza);

    const totale = Number(risultato?.numeroIscritti);

    return Number.isFinite(totale) ? totale : null;
  } catch (erroreConteggio) {
    ultimaRichiestaConteggio = 0;

    console.warn(
      "Conteggio iscritti non aggiornato dal Worker:",
      erroreConteggio
    );

    return null;
  }
};

const DESKTOP_MEDIA_QUERY =
  "(min-width: 769px) and (hover: hover) and (pointer: fine)";

const WORKER_URL_EVENTI =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

/*
 * Posizione facoltativa delle proposte gruppo: serve un punto preciso
 * per l'attivita', non il nome della citta' o una zona generica.
 */
const POSIZIONI_PROPOSTA_GENERICHE = new Set([
  "bologna",
  "bologna bo",
  "bologna italia",
  "bologna emilia romagna",
  "bologna e provincia",
  "comune di bologna",
  "provincia di bologna",
  "citta metropolitana di bologna",
  "centro",
  "centro storico",
  "centro storico bologna",
  "bologna centro",
  "bologna centro storico",
  "emilia romagna",
  "regione emilia romagna"
]);

const posizionePropostaNonSpecifica = (valore) => {
  const testo = String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return (
    !testo ||
    POSIZIONI_PROPOSTA_GENERICHE.has(testo) ||
    /^bologna(\s+(bo|italia|emilia romagna))?$/.test(testo)
  );
};

const geocodificaPosizioneProposta = async (luogo) => {
  const risposta = await fetch(
    `${WORKER_URL_EVENTI}/geocodifica?q=${encodeURIComponent(luogo)}`
  );
  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || !dati?.ok) return null;

  const lat = Number(dati.lat);
  const lon = Number(dati.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  return { lat, lon };
};

function App() {
  /*
   * Le notifiche per gli amministratori le manda il Worker.
   *
   * Le regole Firestore non permettono a un utente normale di leggere
   * la collezione users: da qui non era possibile sapere chi sono gli
   * amministratori ne' quali preferenze hanno attive, quindi quando a
   * pubblicare o a segnalare era un utente gli admin non ricevevano
   * nulla. Il Worker usa il service account e conosce entrambe le cose.
   */
  const notificaAmministratori = async ({
    type,
    title,
    body,
    postId = null,
    inviaPush = true,
    dedupKey = ""
  }) => {
    try {
      await notificaAmministratoriServer({
        type,
        title,
        body,
        postId,
        inviaPush,
        dedupKey
      });
    } catch (errore) {
      console.error(
        "Notifica agli amministratori non inviata:",
        errore
      );
    }
  };

  const [nickname, setNickname] = useState("");
  const [salvataggioNickname, setSalvataggioNickname] =
    useState(false);
  const [erroreNickname, setErroreNickname] = useState("");
  const [savedNickname, setSavedNickname] = useState("");
  const [gruppi, setGruppi] =
  useState([]);
  const [nomeGruppo, setNomeGruppo] =
  useState("");

  const [postFollowers, setPostFollowers] =
  useState([]);
const [followRequestInProgress, setFollowRequestInProgress] = useState({});
  const [
  descrizioneGruppo,
  setDescrizioneGruppo
  ] = useState("");

  const [fotoGruppo, setFotoGruppo] =
  useState("");

  const [linkGruppo, setLinkGruppo] =
  useState("");
  const [user, setUser] = useState(null);
  const [utenti, setUtenti] = useState([]);
  const [posts, setPosts] = useState([]);
  const [pendingPosts, setPendingPosts] = useState([]);
  const [pendingRifiutati, setPendingRifiutati] =
    useState([]);
  const [registro, setRegistro] = useState([]);
  const [comments, setComments] = useState([]);
  const [likes, setLikes] = useState([]);
  const [numeroIscritti, setNumeroIscritti] =
  useState(0);  const [postVisibili, setPostVisibili] =
  useState(10);
  const [eliminazioneTuttiSpotted, setEliminazioneTuttiSpotted] =
  useState(false);
  const [
  altriPostDisponibili,
  setAltriPostDisponibili
  ] = useState(false);
  const [
  caricandoAltriPost,
  setCaricandoAltriPost
  ] = useState(false);

  /* Ultimo documento letto e post caricati: servono a leggere una
     pagina alla volta invece di tutta la collezione. */
  const ultimoPostLettoRef = useRef(null);
  const postIdsCaricatiRef = useRef([]);
  const [postIdsCaricati, setPostIdsCaricati] = useState([]);
  /* Like partiti e annullati prima del salvataggio sul server. */
  const likeDaAnnullareRef = useRef(new Set());
  const [
  spottedVisitatoriVisibili,
  setSpottedVisitatoriVisibili
  ] = useState(5);

  const [paroleVietate, setParoleVietate] =
  useState([]);

  const [nuovaParola, setNuovaParola] =
  useState("");

/*
 * Pannello aperto dall'intestazione: "nickname" o "notifiche".
 * Null quando nessuno dei due e' aperto.
 */
const [pannelloProfilo, setPannelloProfilo] =
  useState(null);

/*
 * Finestra di accesso: prima si sceglie il metodo (Google o email),
 * poi eventualmente si compila il form email.
 */
const [mostraAccesso, setMostraAccesso] =
  useState(false);

const [metodoAccesso, setMetodoAccesso] =
  useState("scelta");

const [modalitaEmail, setModalitaEmail] =
  useState("login");

const [emailAccesso, setEmailAccesso] =
  useState("");

const [passwordAccesso, setPasswordAccesso] =
  useState("");

const [erroreAccesso, setErroreAccesso] =
  useState("");

const [avvisoAccesso, setAvvisoAccesso] =
  useState("");

const [accessoInCorso, setAccessoInCorso] =
  useState(false);

const [notifications, setNotifications] =
  useState([]);

const [
  unreadNotifications,
  setUnreadNotifications
] = useState(0);

const [
  comunicazioniServizio,
  setComunicazioniServizio
] = useState([]);

const [
  mostraComunicazioneServizio,
  setMostraComunicazioneServizio
] = useState(false);

const [
  testoComunicazione,
  setTestoComunicazione
] = useState("");

const [
  invioComunicazioneInCorso,
  setInvioComunicazioneInCorso
] = useState(false);

const [
  progressoComunicazione,
  setProgressoComunicazione
] = useState("");

/*
 * Sondaggi e feedback: moduli creati dagli admin che scorrono nel feed
 * insieme agli spotted, con la stessa evidenza delle comunicazioni di
 * servizio. Le risposte stanno in una collezione separata, un documento
 * per utente e modulo, cosi' i conteggi si calcolano senza toccare il
 * modulo pubblicato.
 */
const [moduliServizio, setModuliServizio] =
  useState([]);

const [risposteModuli, setRisposteModuli] =
  useState([]);

const [moduloAperto, setModuloAperto] =
  useState("");

const [testoModulo, setTestoModulo] =
  useState("");

const [domandeModulo, setDomandeModulo] =
  useState([]);

const [
  invioModuloInCorso,
  setInvioModuloInCorso
] = useState(false);

const [risposteBozza, setRisposteBozza] =
  useState({});

const [moduliInInvio, setModuliInInvio] =
  useState({});

/*
 * Spotted da aprire da una notifica (link ?spotted=<id> o messaggio del
 * service worker): serve a scorrere fino alla card giusta invece di
 * lasciare l'utente in cima alla home.
 */
const [spottedDaAprire, setSpottedDaAprire] =
  useState("");

/*
 * Gli scroll ripetuti verso lo spotted vivono in un ref: azzerando lo
 * stato l'effect viene rieseguito e i tentativi successivi verrebbero
 * annullati dalla pulizia.
 */
const scrollSpottedTimersRef = useRef([]);

/*
 * Cambio nickname: la richiesta in attesa dell'utente, l'elenco che vede
 * l'admin e lo stato del pulsante di invio.
 */
const [richiestaNickname, setRichiestaNickname] =
  useState(null);

const [richiesteNickname, setRichiesteNickname] =
  useState([]);

const [
  richiestaNicknameInCorso,
  setRichiestaNicknameInCorso
] = useState(false);

const conteggioUtentiSincronizzatoRef = useRef(null);
const sincronizzazioneConteggioUtentiRef = useRef(Promise.resolve());
const uidUtenteCaricatoRef = useRef(null);
const authValutataRef = useRef(false);
const [avvioConcluso, setAvvioConcluso] = useState(false);
const [ospiteConfermato, setOspiteConfermato] = useState(false);

/*
 * Secondo passo del primo accesso: dopo il nickname l'utente sceglie
 * la frequenza dei riepiloghi e puo' attivare le push. Serve perche'
 * quasi nessuno andava a cercare le impostazioni dentro il profilo.
 */
const [passoNotifiche, setPassoNotifiche] = useState(false);
const [salvataggioNotifiche, setSalvataggioNotifiche] =
  useState(false);
const [messaggioPushOnboarding, setMessaggioPushOnboarding] =
  useState("");
const [pushOnboardingFallita, setPushOnboardingFallita] =
  useState(false);

  const [newsletter, setNewsletter] =
  useState("mai");
const [notifyPending, setNotifyPending] =
  useState(true);

const [notifyReports, setNotifyReports] =
  useState(true);

const [notifyNewUsers, setNotifyNewUsers] =
  useState(true);

const [notifyNewPosts, setNotifyNewPosts] =
  useState(true);

const [notifyAllComments, setNotifyAllComments] =
  useState(false);

const [notifyAllLikes, setNotifyAllLikes] =
  useState(false);

const [notifyGroupMessages, setNotifyGroupMessages] =
  useState(true);

const [notifyGroupProposals, setNotifyGroupProposals] =
  useState(true);

const [notifyUsageAlerts, setNotifyUsageAlerts] =
  useState(true);

/* Valgono per tutti gli utenti, attive di base. */
const [notifyServiceNotices, setNotifyServiceNotices] =
  useState(true);

const [notifyModules, setNotifyModules] =
  useState(true);

  const [ultimoInvio, setUltimoInvio] =
  useState(0);

  const [spottedInInvio, setSpottedInInvio] =
  useState(false);

  const [
  controlloSpottedAperto,
  setControlloSpottedAperto
] = useState(false);

  /*
   * Il pop up del controllo si chiude da solo: serve solo a evitare
   * che chi scrive prema di nuovo Invia.
   */
  useEffect(() => {
    if (!controlloSpottedAperto) return undefined;

    const timer = setTimeout(
      () => setControlloSpottedAperto(false),
      6000
    );

    return () => clearTimeout(timer);
  }, [controlloSpottedAperto]);

const [gruppoInModifica, setGruppoInModifica] =
  useState(null);

const [nomeGruppoEdit, setNomeGruppoEdit] =
  useState("");

const [
  descrizioneGruppoEdit,
  setDescrizioneGruppoEdit
] = useState("");

const [fotoGruppoEdit, setFotoGruppoEdit] =
  useState("");

const [linkGruppoEdit, setLinkGruppoEdit] =
  useState("");

const [eliminazioneGruppo, setEliminazioneGruppo] =
  useState("7");

const [eliminazioneGruppoEdit, setEliminazioneGruppoEdit] =
  useState("7");

const [gruppiIscritti, setGruppiIscritti] = useState({});

const [gruppoChatAperto, setGruppoChatAperto] =
  useState(null);

/* Link diretto dalla chat di Affitto Bologna. */
const [chatDaLink, setChatDaLink] = useState(() => {
  try {
    return (
      new URLSearchParams(window.location.search).get("chat") ||
      ""
    );
  } catch (errore) {
    return "";
  }
});


  const [isAdmin, setIsAdmin] = useState(false);
  const [ruolo, setRuolo] = useState("user");
  const isModeratore = ruolo === "moderatore";
  const puoModerare = isAdmin || isModeratore;
  /* Il Centro eventi è aperto a tutti: ospiti e utenti connessi. */
  const puoAccedereEventi = true;

  /*
   * Pagina admin: si apre con uno swipe verso destra dal bordo
   * sinistro (o dal pulsante "Admin"). La Dashboard Community e' la
   * sezione principale; Pending e Spotted pubblicati sono sue schede.
   */
  const [adminHubAperto, setAdminHubAperto] =
    useState(false);
  const [adminHubSezione, setAdminHubSezione] =
    useState("community");
  const swipeAdminHub = useRef(null);

  /*
   * Direct: la pagina delle chat, come i messaggi di Instagram. Si
   * apre con uno swipe verso sinistra dal feed e si chiude con uno
   * swipe verso destra.
   */
  const [schermataDirect, setSchermataDirect] =
    useState(false);
  const [mostraAvvisoDirect, setMostraAvvisoDirect] =
    useState(false);
  const [secondiAvvisoDirect, setSecondiAvvisoDirect] =
    useState(0);
  const [swipeRiuscito, setSwipeRiuscito] = useState(false);
  const avvisoOspiteMostratoRef = useRef(false);
  const [chatTemporaneaAperta, setChatTemporaneaAperta] =
    useState(false);

  /*
   * Centro eventi: admin, moderatori e collaboratori. Si apre con
   * uno swipe verso sinistra ancora una volta dalla schermata Direct
   * (chat e gruppi) e si chiude con uno swipe verso destra.
   */
  const [paginaEventiAperta, setPaginaEventiAperta] =
    useState(false);
  const swipePagina = useRef(null);

  /*
   * Computer con mouse: gli swipe laterali sono sostituiti dai
   * pulsanti in alto. Su telefono e tablet resta il gesto col dito.
   */
  const [isDesktop, setIsDesktop] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }

    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return undefined;
    }

    const query = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const aggiorna = () => setIsDesktop(query.matches);

    aggiorna();

    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", aggiorna);
      return () =>
        query.removeEventListener("change", aggiorna);
    }

    if (typeof query.addListener === "function") {
      query.addListener(aggiorna);
      return () => query.removeListener(aggiorna);
    }

    return undefined;
  }, []);

  /*
   * Dopo uno swipe il browser puo' mandare un click sull'elemento
   * sotto il dito: per esempio la card della chat temporanea aprendo
   * il suo pop up sopra il Centro eventi. Per un attimo il click si
   * blocca.
   */
  const ignoraClickFinoA = useRef(0);

  const bloccaClickDopoGesto = (evento) => {
    if (Date.now() < ignoraClickFinoA.current) {
      evento.preventDefault();
      evento.stopPropagation();
    }
  };

  /* Il primo accesso (nickname e notifiche) viene prima di tutto. */
  const onboardingInCorso =
    Boolean(user) && (!savedNickname || passoNotifiche);

  const apriAdminHub = (sezione = "community") => {
    setAdminHubSezione(isAdmin ? sezione : "pending");
    setAdminHubAperto(true);
  };

  /* Pulsanti in alto per computer: stessa destinazione degli swipe. */
  const vaiAlFeed = () => {
    setPaginaEventiAperta(false);
    setSchermataDirect(false);
    setAdminHubAperto(false);
  };

  const vaiAlDirect = () => {
    if (!user || !savedNickname || onboardingInCorso) return;

    setAdminHubAperto(false);
    setPaginaEventiAperta(false);
    setSchermataDirect(true);
  };

  const vaiAgliEventi = () => {
    if (
      !puoAccedereEventi ||
      !user ||
      !savedNickname ||
      onboardingInCorso
    ) {
      return;
    }

    setAdminHubAperto(false);
    setSchermataDirect(true);
    setPaginaEventiAperta(true);
  };

  const vaiAllAdmin = () => {
    if (!puoModerare) return;

    setPaginaEventiAperta(false);
    setSchermataDirect(false);
    apriAdminHub(isAdmin ? "community" : "pending");
  };

  /*
   * Legge il punto di partenza e di arrivo del gesto, sia col dito
   * sia col mouse: sul computer basta premere e trascinare di lato.
   */
  const puntoDelGesto = (evento) => {
    const tocco =
      (evento.touches && evento.touches[0]) ||
      (evento.changedTouches &&
        evento.changedTouches[0]);

    if (tocco) {
      return { x: tocco.clientX, y: tocco.clientY };
    }

    if (
      typeof evento.clientX === "number" &&
      typeof evento.clientY === "number" &&
      typeof evento.button === "number"
    ) {
      return { x: evento.clientX, y: evento.clientY };
    }

    return null;
  };

  /*
   * Col mouse il gesto non parte da un campo di testo o da un menu:
   * li' il trascinamento serve a scrivere o a selezionare.
   */
  const mouseBloccato = (evento) => {
    if (evento.type !== "mousedown") return false;
    if (evento.button !== 0) return true;

    const elemento =
      evento.target instanceof Element ? evento.target : null;

    return Boolean(
      elemento &&
        elemento.closest(
          "input, textarea, select, [contenteditable='true']"
        )
    );
  };

  /*
   * Il gesto dello swipe vale per tutto il foglio: a sinistra apre il
   * Direct, a destra lo chiude (o apre la pagina admin, per gli admin).
   */
  const avviaSwipePagina = (evento) => {
    if (isDesktop) {
      swipePagina.current = null;
      return;
    }

    const punto = puntoDelGesto(evento);

    if (!punto || mouseBloccato(evento)) {
      swipePagina.current = null;
      return;
    }

    const elemento =
      evento.target instanceof Element ? evento.target : null;

    /*
     * Sopra la mappa il gesto serve a spostarsi sulla mappa: non
     * deve cambiare pagina.
     */
    if (
      elemento &&
      elemento.closest(
        ".maplibregl-map, .eventi-mappa-wrap, .eventi-mappa-sezione, .eventi-sovrapposta, .eventi-ruolo, .eventi-ruolo-pannello, .eventi-popup-accesso-sfondo, .eventi-popup-accesso"
      )
    ) {
      swipePagina.current = null;
      return;
    }

    /*
     * Nelle file che scorrono in orizzontale (per esempio categorie,
     * giorni ed eventi del Centro eventi) il gesto serve a scorrere:
     * non deve cambiare pagina.
     */
    if (
      elemento &&
      (elemento.closest(
        ".eventi-categorie, .eventi-lista, .eventi-fila-wrap"
      ) ||
        trovaFilaOrizzontale(elemento))
    ) {
      swipePagina.current = null;
      return;
    }

    swipePagina.current = {
      x: punto.x,
      y: punto.y,

      /* Sopra un pop up aperto il gesto non apre il Direct. */
      suFinestra: Boolean(
        elemento &&
          elemento.closest(
            ".pannello-sfondo, .chat-finestra, .chat-temporanea-popup, .admin-hub, .eventi-modale-sfondo"
          )
      )
    };
  };

  /*
   * Swipe riuscito: l'avviso sparisce e, per gli utenti connessi,
   * resta scritto sul dispositivo che il gesto è già stato imparato.
   */
  const segnaSwipeRiuscito = (pagina) => {
    if (!user) {
      setMostraAvvisoDirect(false);
      setSecondiAvvisoDirect(0);
      return;
    }

    let viste = [];

    try {
      viste = JSON.parse(
        window.localStorage.getItem(CHIAVE_SWIPE_PAGINE) || "[]"
      );
    } catch (errore) {
      viste = [];
    }

    if (!Array.isArray(viste)) viste = [];

    if (pagina && !viste.includes(pagina)) {
      viste = [...viste, pagina];
    }

    try {
      window.localStorage.setItem(
        CHIAVE_SWIPE_PAGINE,
        JSON.stringify(viste)
      );
    } catch (errore) {
      console.warn(
        "Preferenza dello swipe non salvata:",
        errore
      );
    }

    if (PAGINE_SWIPE.every((nome) => viste.includes(nome))) {
      setSwipeRiuscito(true);
      setMostraAvvisoDirect(false);
      setSecondiAvvisoDirect(0);
    }
  };

  const chiudiSwipePagina = (evento) => {
    if (isDesktop) {
      swipePagina.current = null;
      return;
    }

    const partenza = swipePagina.current;

    swipePagina.current = null;

    if (!partenza) return;

    /* Sopra un pop up aperto il gesto non apre il Direct. */
    if (partenza.suFinestra) return;

    const punto = puntoDelGesto(evento);

    if (!punto) return;

    const dx = punto.x - partenza.x;
    const dy = Math.abs(punto.y - partenza.y);

    /*
     * Conta solo il movimento: basta che vada di lato. Il gesto
     * funziona da qualunque punto parta il dito.
     */
    if (Math.abs(dx) < 60 || dy > 90) return;

    if (Math.abs(dx) <= dy) return;

    /* Uno swipe non e' un click: blocca quello che arriva subito dopo. */
    ignoraClickFinoA.current = Date.now() + 600;

    /*
     * Verso sinistra: per gli ospiti si apre subito il Centro eventi;
     * per chi è connesso si apre prima il Direct e, con un secondo
     * swipe a sinistra dal Direct, il Centro eventi.
     */
    if (dx < 0) {
      if (adminHubAperto || paginaEventiAperta) return;

      if (schermataDirect) {
        if (puoAccedereEventi) {
          setPaginaEventiAperta(true);
          segnaSwipeRiuscito("eventi");
        }

        return;
      }

      if (user && savedNickname && !onboardingInCorso) {
        setSchermataDirect(true);
        segnaSwipeRiuscito("direct");
        return;
      }

      if (!user) {
        setPaginaEventiAperta(true);
        segnaSwipeRiuscito();
      }

      return;
    }

    /* Verso destra: dal centro eventi si torna al Direct. */
    if (paginaEventiAperta) {
      setPaginaEventiAperta(false);
      return;
    }

    /* Verso destra: dal Direct si torna al feed. */
    if (schermataDirect) {
      setSchermataDirect(false);
      return;
    }

    if (adminHubAperto) return;

    /* Nel feed il centro di controllo si apre per admin e moderatori. */
    if (puoModerare) {
      apriAdminHub(isAdmin ? "community" : "pending");
    }
  };

  /*
   * Swipe verso sinistra dentro la pagina admin: torna al feed, come
   * si fa su Instagram. La striscia delle schede scorre da sola, quindi
   * il gesto li' non chiude la pagina.
   */
  /* Lo swipe verso destra apre il Direct: vedi chiudiSwipePagina. */
  /*
   * Cerca la fila che scorre in orizzontale sotto il dito: schede della
   * dashboard, tabella utenti, barra delle schede admin. Se il gesto
   * parte da li', lo swipe serve a scorrere e non deve chiudere nulla.
   */
  const trovaFilaOrizzontale = (elemento) => {
    let nodo = elemento;

    while (nodo && nodo !== document.body) {
      const stile = window.getComputedStyle(nodo);

      if (
        (stile.overflowX === "auto" ||
          stile.overflowX === "scroll") &&
        nodo.scrollWidth > nodo.clientWidth + 4
      ) {
        return nodo;
      }

      nodo = nodo.parentElement;
    }

    return null;
  };

  const avviaSwipeAdminHub = (evento) => {
    if (isDesktop) {
      swipeAdminHub.current = null;
      return;
    }

    const punto = puntoDelGesto(evento);

    if (!punto || mouseBloccato(evento)) {
      swipeAdminHub.current = null;
      return;
    }

    const elemento =
      evento.target instanceof Element ? evento.target : null;

    if (
      elemento &&
      elemento.closest(
        ".maplibregl-map, .eventi-mappa-wrap, .eventi-mappa-sezione"
      )
    ) {
      swipeAdminHub.current = null;
      return;
    }

    const fila = elemento
      ? trovaFilaOrizzontale(elemento)
      : null;

    swipeAdminHub.current = {
      x: punto.x,
      y: punto.y,
      fila,
      filaScorrimento: fila ? fila.scrollLeft : 0,
      nelContenuto: Boolean(
        elemento && elemento.closest(".admin-hub-body")
      )
    };
  };

  const chiudiSwipeAdminHub = (evento) => {
    if (isDesktop) {
      swipeAdminHub.current = null;
      return;
    }

    const partenza = swipeAdminHub.current;

    swipeAdminHub.current = null;

    if (!partenza) return;

    const punto = puntoDelGesto(evento);

    if (!punto) return;

    /* La fila ha scorso davvero: il gesto era suo, non della pagina. */
    if (
      partenza.fila &&
      partenza.fila.scrollLeft !== partenza.filaScorrimento
    ) {
      return;
    }

    const dx = punto.x - partenza.x;
    const dy = Math.abs(punto.y - partenza.y);

    /* Solo dal contenuto: la testa e le schede admin restano fuori. */
    if (partenza.nelContenuto && dx < -80 && dy < 70) {
      ignoraClickFinoA.current = Date.now() + 600;
      setAdminHubAperto(false);
    }
  };

  useEffect(() => {
    if (!adminHubAperto) return undefined;

    const precedente = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = precedente;
    };
  }, [adminHubAperto]);

  /*
   * Il Centro eventi vive dentro il Direct per chi è connesso, mentre
   * per gli ospiti si apre direttamente dal feed.
   */
  useEffect(() => {
    if (!puoAccedereEventi || (user && !schermataDirect)) {
      setPaginaEventiAperta(false);
    }
  }, [schermataDirect, puoAccedereEventi, user]);

  /* Il moderatore non ha la dashboard Community: resta su Pending. */
  useEffect(() => {
    if (!isAdmin && adminHubSezione === "community") {
      setAdminHubSezione("pending");
    }
  }, [isAdmin, adminHubSezione]);

  /*
   * Manutenzione: quando è attiva il sito risponde solo agli admin.
   * Lo stato vive in settings/manutenzione, così il blocco arriva a
   * tutte le schede aperte senza ricaricare.
   */
  const [manutenzioneAttiva, setManutenzioneAttiva] =
    useState(false);
  const [messaggioManutenzione, setMessaggioManutenzione] =
    useState("");
  const [manutenzioneInCorso, setManutenzioneInCorso] =
    useState(false);
  const [mostraAccessoManutenzione, setMostraAccessoManutenzione] =
    useState(false);

  /*
   * Finché non è arrivato il primo dato sullo stato del sito non si
   * mostra l'app: nessun ospite deve vedere il sito per un attimo
   * quando la manutenzione è attiva.
   */
  const [manutenzionePronta, setManutenzionePronta] =
    useState(false);

  const [ricercaSpotted, setRicercaSpotted] =
  useState("");
  const [spottedText, setSpottedText] = useState("");
  const [spottedFoto, setSpottedFoto] = useState("");
  const [spottedVideo, setSpottedVideo] = useState("");
  const [
  caricamentoFotoSpotted,
  setCaricamentoFotoSpotted
] = useState(false);
  const [commentInputs, setCommentInputs] =
  useState({});
  const [
  approvalEnabledPosts,
  setApprovalEnabledPosts
] = useState(true);

const [
  approvalEnabledGroups,
  setApprovalEnabledGroups
] = useState(true);

/*
 * Instagram: la pubblicazione automatica mette spotted ed eventi
 * nella lista «📸 Instagram» senza approvazione. Con quella manuale
 * admin e moderatori approvano o rifiutano in «📷 Da pubblicare su
 * Instagram». Gli hashtag si uniscono a quelli fissi.
 */
const [
  instagramAutoSpotted,
  setInstagramAutoSpotted
] = useState(true);

const [
  instagramAutoEventi,
  setInstagramAutoEventi
] = useState(true);

const [
  instagramHashtags,
  setInstagramHashtags
] = useState("");

const [
  approvalEnabledPhotos,
  setApprovalEnabledPhotos
] = useState(true);

/* Approvazione automatica eventi: Google Drive e collaboratori. */
const [
  approvazioneEventiDrive,
  setApprovazioneEventiDrive
] = useState(false);

const [
  approvazioneEventiCollaboratori,
  setApprovazioneEventiCollaboratori
] = useState(false);

const [
  mostraPropostaGruppo,
  setMostraPropostaGruppo
] = useState(false);

const [
  propostaDescrizione,
  setPropostaDescrizione
] = useState("");

const [
  propostaLink,
  setPropostaLink
] = useState("");

/*
 * Le proposte gruppo possono avere un link esterno oppure essere
 * gruppi interni, con la chat che si apre in un popup.
 */
const [
  propostaTipo,
  setPropostaTipo
] = useState("link");

const [
  propostaNomeGruppo,
  setPropostaNomeGruppo
] = useState("");

const [
  propostaLuogo,
  setPropostaLuogo
] = useState("");

const [
  propostaTargetLike,
  setPropostaTargetLike
] = useState(10);

/*
 * Email e nickname unici: l'email si confronta senza spazi e
 * maiuscole. I domini scritti male (per esempio gmai.com) si
 * bloccano subito, perche' non riceverebbero nessuna email.
 */
const normalizzaEmail = (valore) =>
  String(valore || "").trim().toLowerCase();

const DOMINI_EMAIL_COMUNI = [
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "libero.it",
  "virgilio.it",
  "yahoo.it",
  "yahoo.com",
  "alice.it",
  "tiscali.it",
  "fastwebnet.it"
];

const DOMINI_EMAIL_TYPO = {
  "gmai.com": "gmail.com",
  "gmai.co": "gmail.com",
  "gmal.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmil.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.comm": "gmail.com",
  "gmailcom": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "outlook.co": "outlook.com",
  "iclod.com": "icloud.com",
  "icluod.com": "icloud.com",
  "icloud.co": "icloud.com",
  "virgilo.it": "virgilio.it",
  "yaho.it": "yahoo.it"
};

const distanzaLettere = (prima, seconda) => {
  const a = String(prima || "");
  const b = String(seconda || "");
  const riga = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i += 1) {
    let precedente = riga[0];
    riga[0] = i;

    for (let j = 1; j <= b.length; j += 1) {
      const attuale = riga[j];
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      riga[j] = Math.min(
        riga[j] + 1,
        riga[j - 1] + 1,
        precedente + costo
      );
      precedente = attuale;
    }
  }

  return riga[b.length];
};

const suggerisciDominioEmail = (email) => {
  const parti = String(email || "").split("@");
  if (parti.length !== 2) return "";
  const dominio = parti[1].toLowerCase();
  if (!dominio || DOMINI_EMAIL_COMUNI.includes(dominio)) return "";
  if (DOMINI_EMAIL_TYPO[dominio]) return DOMINI_EMAIL_TYPO[dominio];

  for (const comune of DOMINI_EMAIL_COMUNI) {
    if (
      Math.abs(comune.length - dominio.length) <= 1 &&
      distanzaLettere(dominio, comune) === 1
    ) {
      return comune;
    }
  }

  return "";
};

const assicuraProfiloUtente = async (currentUser) => {
  const userRef = doc(db, "users", currentUser.uid);
  const creato = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(userRef);

    if (snap.exists()) {
      return false;
    }

    transaction.set(userRef, {
      uid: currentUser.uid,
      name: currentUser.displayName || "",
      email: normalizzaEmail(currentUser.email || ""),
      role: "user",
      nickname: "",

      newsletter: "mai",

      pushEnabled: false,

      notifyPending: true,
      notifyReports: true,
      notifyNewUsers: true,
      notifyNewPosts: true,
      notifyUsageAlerts: true,
      notifyServiceNotices: true,
      notifyModules: true,
      adminNotificationsConfigured: false,
      notifyAllComments: false,
      notifyAllLikes: false,

      createdAt: new Date().toISOString()
    });
    return true;
  });

  if (creato) {
    await richiediConteggioIscrittiAggiornato(true);

    /*
     * Un'unica chiamata al Worker: benvenuto al nuovo utente, avviso
     * con i dati di contatto del nuovo iscritto agli admin e solo
     * “Un nuovo utente si è registrato/a” agli altri utenti che non
     * hanno spento la preferenza. L'invio va a lotti e
     * notificaNuovoUtente ripete la chiamata finche' serve.
     */
    try {
      await notificaNuovoUtente();
    } catch (erroreNotifica) {
      console.error(
        "Utente creato, ma notifica nuovo iscritto non inviata:",
        erroreNotifica
      );
    }

  }

  return { userRef, creato };
};

/*
 * Tracciamento dell'utilizzo per la Dashboard Community: una nuova
 * sessione a ogni apertura e i secondi passati nell'app.
 */
useEffect(() => {
  if (!user) return undefined;

  return avviaTracciamentoUtilizzo();
}, [user]);

/*
 * Visita alla pagina di login: si conta solo se, al primo controllo di
 * Firebase Authentication, non c'e' nessun account connesso. Cosi'
 * chi ha un account non viene contato e un logout non conta come
 * nuova visita.
 */
useEffect(() => {
  if (!ospiteConfermato || user) return;

  registraVisitaLogin();
}, [ospiteConfermato, user]);

/*
 * Mappa per gli ospiti: anche senza account si conta il tempo passato
 * sulla mappa del Centro eventi, con un identificativo anonimo.
 */
useEffect(() => {
  if (user || !paginaEventiAperta) return undefined;

  return avviaTracciamentoMappaOspite();
}, [user, paginaEventiAperta]);

/*
 * Ritorno dal link di recupero password: il link riporta al sito con
 * ?reset=1. Si apre l'accesso con il messaggio di conferma.
 */
useEffect(() => {
  let parametri;

  try {
    parametri = new URLSearchParams(window.location.search);
  } catch (errore) {
    return;
  }

  if (parametri.get("reset") !== "1") return;

  window.history.replaceState(
    {},
    "",
    window.location.pathname + window.location.hash
  );

  setMetodoAccesso("email");
  setModalitaEmail("login");
  setErroreAccesso("");
  setAvvisoAccesso(
    "Password aggiornata. Ora accedi con la nuova password."
  );
  setMostraAccesso(true);
}, []);

/*
 * Misura in quale parte dell'app passa il tempo chi è connesso:
 * Direct, admin e profilo sono pagine intere; nel feed si guarda quale
 * blocco è più visibile (spotted, domande, chat temporanea, gruppi).
 */
useEffect(() => {
  if (!user) return undefined;

  if (adminHubAperto && isAdmin) {
    impostaSezioneUtilizzo("admin");
    return undefined;
  }

  /* La pagina del Centro eventi è la mappa: conta come tempo sulla mappa. */
  if (paginaEventiAperta) {
    impostaSezioneUtilizzo("mappa");
    return undefined;
  }

  if (schermataDirect) {
    impostaSezioneUtilizzo("direct");
    return undefined;
  }

  if (pannelloProfilo) {
    impostaSezioneUtilizzo("profilo");
    return undefined;
  }

  if (typeof IntersectionObserver === "undefined") {
    impostaSezioneUtilizzo("spotted");
    return undefined;
  }

  const visibilita = new Map();
  let ultima = "spotted";

  const observer = new IntersectionObserver(
    (voci) => {
      voci.forEach((voce) => {
        visibilita.set(
          voce.target,
          voce.isIntersecting ? voce.intersectionRatio : 0
        );
      });

      let migliore = "spotted";
      let massimo = 0;

      visibilita.forEach((rapporto, elemento) => {
        const chiave = elemento.getAttribute(
          "data-usage-sezione"
        );

        if (chiave && rapporto > massimo) {
          massimo = rapporto;
          migliore = chiave;
        }
      });

      if (migliore !== ultima) {
        ultima = migliore;
        impostaSezioneUtilizzo(migliore);
      }
    },
    { threshold: [0, 0.15, 0.35, 0.6, 0.85] }
  );

  const osserva = () => {
    document
      .querySelectorAll("[data-usage-sezione]")
      .forEach((elemento) => observer.observe(elemento));
  };

  osserva();

  const controllo = window.setInterval(osserva, 4000);

  return () => {
    window.clearInterval(controllo);
    observer.disconnect();
  };
}, [
  user,
  adminHubAperto,
  isAdmin,
  schermataDirect,
  paginaEventiAperta,
  pannelloProfilo,
  onboardingInCorso
]);

// eslint-disable-next-line react-hooks/exhaustive-deps
useEffect(() => {

  caricaPost();
  caricaCommenti();
  caricaLike();
  caricaImpostazioni();
  onAuthStateChanged(
    auth,
    async (currentUser) => {
      const primaValutazioneAuth = !authValutataRef.current;
      authValutataRef.current = true;

      if (!currentUser) {
        uidUtenteCaricatoRef.current = null;
        setIsAdmin(false);
        setRuolo("user");
        setAvvioConcluso(true);
        if (primaValutazioneAuth) setOspiteConfermato(true);
        return;
      }

      // Cambio account (o primo accesso): mostra la schermata di
      // caricamento invece di far vedere il passaggio da "Accedi con
      // Google" a "Scegli nickname" fino al profilo vero e proprio.
      const utenteCambiato =
        uidUtenteCaricatoRef.current !== currentUser.uid;

      uidUtenteCaricatoRef.current = currentUser.uid;

      if (utenteCambiato) {
        setAvvioConcluso(false);
        setSavedNickname("");
        setIsAdmin(false);
        setRuolo("user");
      }

      const timeoutProfilo = utenteCambiato
        ? setTimeout(() => {
            setAvvioConcluso(true);
          }, 12000)
        : null;

      try {

      setUser(currentUser);
      await caricaFollowers(currentUser.uid);
      caricaGruppi();
      const userRef = doc(
        db,
        "users",
        currentUser.uid
      );

      let userSnap =
        await getDoc(userRef);

      if (!userSnap.exists()) {
        try {
          await assicuraProfiloUtente(currentUser);
          userSnap = await getDoc(userRef);
        } catch (erroreProfilo) {
          console.error(
            "Impossibile creare il profilo utente:",
            erroreProfilo
          );

          if (erroreProfilo?.code === "already-exists") {
            await signOut(auth);
            setUser(null);
            setErroreAccesso(
              erroreProfilo.message ||
                "Esiste già un account con questa email. Prova ad accedere."
            );
            setMetodoAccesso("email");
            setModalitaEmail("login");
            setAvvisoAccesso("");
            setMostraAccesso(true);
            return;
          }
        }
      }

if (userSnap.exists()) {

  if (userSnap.data().banned) {

    await signOut(auth);

    alert(
      "Il tuo account è stato sospeso."
    );

    return;
  }

  const ruoloProfilo = userSnap.data().role || "user";
  setRuolo(ruoloProfilo);

  if (ruoloProfilo === "admin") {
    setIsAdmin(true);
    caricaPendingPosts();
    caricaParoleVietate();
  } else {
    setIsAdmin(false);
    if (ruoloProfilo === "moderatore") {
      caricaPendingPosts();
    }
  }

  if (
    userSnap.data().nickname
  ) {
    setSavedNickname(
      userSnap.data().nickname
    );
  }

const datiUtente = userSnap.data();

setNotifyPending(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyPending !== false
);

setNotifyReports(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyReports !== false
);

setNotifyNewUsers(
  datiUtente.notifyNewUsers !== false
);

setNotifyNewPosts(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyNewPosts !== false
);

setNotifyAllComments(
  datiUtente.notifyAllComments === true
);

setNotifyAllLikes(
  datiUtente.notifyAllLikes === true
);

setNotifyGroupMessages(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyGroupMessages !== false
);

setNotifyGroupProposals(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyGroupProposals !== false
);

setNotifyUsageAlerts(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyUsageAlerts !== false
);

setNotifyServiceNotices(
  datiUtente.notifyServiceNotices !== false
);

setNotifyModules(
  datiUtente.notifyModules !== false
);

if (datiUtente.newsletter) {
  setNewsletter(
    datiUtente.newsletter
  );
}

/*
 * Primo accesso non concluso: chi ha gia' il nickname ma non ha
 * ancora scelto le notifiche, o le ha lasciate in attesa dal browser
 * di Instagram, ritrova il passo delle notifiche al rientro.
 */
if (
  datiUtente.nickname &&
  (datiUtente.notificheImpostate !== true ||
    (datiUtente.pushInAttesa === true &&
      datiUtente.pushEnabled !== true &&
      !rilevaBrowserInApp().inApp))
) {
  setPassoNotifiche(true);
}

}

      } catch (erroreAvvio) {
        console.error(
          "Errore durante il caricamento del profilo:",
          erroreAvvio
        );
      } finally {
        if (timeoutProfilo) {
          clearTimeout(timeoutProfilo);
        }

        setAvvioConcluso(true);
      }
    }
  );

  // Rete lenta o Firestore bloccato: non lasciare l'app sulla schermata
  // di avvio all'infinito.
  const timeoutAvvio = setTimeout(() => {
    setAvvioConcluso(true);
  }, 12000);

  return () => clearTimeout(timeoutAvvio);

// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

  /*
   * Commenti e like si leggono solo per i post caricati. Il filtro
   * "in" accetta al massimo 10 valori, quindi si fanno blocchi.
   */
  const PASSO_FILTRO_POST = 10;

  const caricaCommentiLike = async () => {
    const ids = postIdsCaricatiRef.current;

    if (ids.length === 0) {
      setComments([]);
      setLikes([]);
      return;
    }

    const blocchi = [];

    for (
      let inizio = 0;
      inizio < ids.length;
      inizio += PASSO_FILTRO_POST
    ) {
      blocchi.push(
        ids.slice(inizio, inizio + PASSO_FILTRO_POST)
      );
    }

    const leggi = (nomeCollezione) =>
      Promise.all(
        blocchi.map((blocco) =>
          getDocs(
            query(
              collection(db, nomeCollezione),
              where("postId", "in", blocco)
            )
          )
        )
      );

    const [commenti, like] = await Promise.all([
      leggi("comments"),
      leggi("likes")
    ]);

    const raccogli = (risultati) => {
      const lista = [];

      risultati.forEach((snapshot) => {
        snapshot.forEach((docu) => {
          lista.push({
            id: docu.id,
            ...docu.data()
          });
        });
      });

      return lista;
    };

    setComments(raccogli(commenti));
    setLikes(raccogli(like));
  };

  const caricaCommenti = () => caricaCommentiLike();
  const caricaLike = () => caricaCommentiLike();

  /*
   * I like degli spotted caricati si seguono in tempo reale: prima si
   * leggevano solo all'avvio, quindi un like nuovo compariva nella
   * notifica ma non nel feed fino al ricaricamento della pagina.
   */
  useEffect(() => {
    if (postIdsCaricati.length === 0) return undefined;

    const ids = postIdsCaricati.slice();
    const setId = new Set(ids);
    const blocchi = [];

    for (
      let inizio = 0;
      inizio < ids.length;
      inizio += PASSO_FILTRO_POST
    ) {
      blocchi.push(
        ids.slice(inizio, inizio + PASSO_FILTRO_POST)
      );
    }

    const risultati = new Map();

    const applica = () => {
      const daServer = [];

      risultati.forEach((lista) => {
        lista.forEach((like) => daServer.push(like));
      });

      setLikes((correnti) => {
        const uniti = new Map();

        correnti.forEach((like) => {
          if (!setId.has(like.postId)) {
            uniti.set(like.id, like);
            return;
          }

          /* Il like ottimistico resta finché il server non lo conferma. */
          if (
            String(like.id).startsWith("temp-like-") &&
            !likeDaAnnullareRef.current.has(like.id)
          ) {
            uniti.set(like.id, like);
          }
        });

        daServer.forEach((like) => {
          uniti.set(like.id, like);
        });

        return Array.from(uniti.values());
      });
    };

    const sottoscrizioni = blocchi.map((blocco, indice) =>
      onSnapshot(
        query(
          collection(db, "likes"),
          where("postId", "in", blocco)
        ),
        (snapshot) => {
          risultati.set(
            indice,
            snapshot.docs.map((docu) => ({
              id: docu.id,
              ...docu.data()
            }))
          );
          applica();
        },
        (errore) => {
          console.error(
            "Like in tempo reale non aggiornati:",
            errore
          );
        }
      )
    );

    return () => {
      sottoscrizioni.forEach((sottoscrizione) =>
        sottoscrizione()
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postIdsCaricati]);

/*
 * I follow servono al singolo utente per sapere se segue un post. Il
 * pannello admin li conta tutti: legge tutta la collezione solo lui.
 */
const caricaFollowers = async (uidPersonale = "") => {
  const base = collection(db, "postFollowers");

  const origine = uidPersonale
    ? query(base, where("userId", "==", uidPersonale))
    : base;

  const snapshot = await getDocs(origine);

  const lista = [];

  snapshot.forEach((docu) => {
    lista.push({
      id: docu.id,
      ...docu.data()
    });
  });

  setPostFollowers(lista);
};

/*
 * I dispositivi con le push attive non stanno nel documento utente ma
 * nella sottocollezione users/{uid}/pushTokens: si contano solo quando
 * l'admin lo chiede, per non fare una lettura per ogni utente.
 */
const [dispositiviPush, setDispositiviPush] = useState({});

const [conteggioPushInCorso, setConteggioPushInCorso] =
  useState({});

const caricaDispositiviPush = async (uid) => {
  if (!uid || conteggioPushInCorso[uid]) return;

  setConteggioPushInCorso((correnti) => ({
    ...correnti,
    [uid]: true
  }));

  try {
    const snapshot = await getDocs(
      collection(db, "users", uid, "pushTokens")
    );

    const attivi = snapshot.docs.filter(
      (documento) =>
        documento.data().enabled !== false
    ).length;

    setDispositiviPush((correnti) => ({
      ...correnti,
      [uid]: attivi
    }));
  } catch (errore) {
    console.warn(
      "Impossibile contare i dispositivi push:",
      errore
    );

    setDispositiviPush((correnti) => ({
      ...correnti,
      [uid]: null
    }));
  } finally {
    setConteggioPushInCorso((correnti) => ({
      ...correnti,
      [uid]: false
    }));
  }
};

const aggiornaUtenti = (snapshot) => {
  const lista = snapshot.docs.map((docu) => ({
    id: docu.id,
    ...docu.data()
  }));

  lista.sort(
    (a, b) =>
      new Date(b.createdAt || 0) -
      new Date(a.createdAt || 0)
  );

  setUtenti(lista);
};

// eslint-disable-next-line react-hooks/exhaustive-deps
useEffect(() => {
  if (!isAdmin) return undefined;

  conteggioUtentiSincronizzatoRef.current = null;
  const unsubscribe = onSnapshot(
    collection(db, "users"),
    { includeMetadataChanges: true },
    (snapshot) => {
      aggiornaUtenti(snapshot);
      if (snapshot.metadata.fromCache) return;

      const conteggioReale = snapshot.size;
      setNumeroIscritti(conteggioReale);
      if (conteggioUtentiSincronizzatoRef.current === conteggioReale) return;

      conteggioUtentiSincronizzatoRef.current = conteggioReale;
      sincronizzazioneConteggioUtentiRef.current =
        sincronizzazioneConteggioUtentiRef.current
          .catch(() => {})
          .then(() =>
            richiediConteggioIscrittiAggiornato(true)
          )
          .catch((error) => {
            if (conteggioUtentiSincronizzatoRef.current === conteggioReale) {
              conteggioUtentiSincronizzatoRef.current = null;
            }
            console.error(
              "Impossibile sincronizzare il conteggio iscritti:",
              error
            );
          });
    },
    (error) => {
      console.error(
        "Errore aggiornamento dashboard utenti:",
        error
      );
    }
  );

  return () => unsubscribe();
}, [isAdmin]);

/*
 * Al moderatore serve l'elenco utenti per i nomi negli spotted
 * pending: lo legge una volta dal Worker.
 */
useEffect(() => {
  if (!isModeratore) return undefined;

  let attivo = true;

  getDocs(collection(db, "users"))
    .then((snapshot) => {
      if (!attivo) return;

      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      setUtenti(lista);
    })
    .catch((errore) => {
      console.warn(
        "Utenti non caricati per il moderatore:",
        errore
      );
    });

  return () => {
    attivo = false;
  };
}, [isModeratore]);

/*
 * La dashboard conta i follow di tutti gli utenti: la collezione
 * intera si legge solo quando serve, cioe' per un admin.
 */
/*
 * La dashboard conta tutti i post: la collezione intera si legge solo
 * quando l'admin apre la sezione community, non a ogni apertura.
 */
useEffect(() => {
  if (!isAdmin || adminHubSezione !== "community") {
    return undefined;
  }

  let attivo = true;

  getDocs(collection(db, "posts"))
    .then((snapshot) => {
      if (!attivo) return undefined;

      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      const idsCaricati = lista.map(
        (post) => post.id
      );

      postIdsCaricatiRef.current = idsCaricati;
      setPostIdsCaricati(idsCaricati);

      setAltriPostDisponibili(false);
      setPosts(lista);

      return caricaCommentiLike();
    })
    .catch((errore) => {
      console.error(
        "Post della dashboard non caricati:",
        errore
      );
    });

  return () => {
    attivo = false;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [isAdmin, adminHubSezione]);

useEffect(() => {
  if (!isAdmin) return;

  caricaFollowers().catch((errore) => {
    console.warn(
      "Follow non caricati per la dashboard:",
      errore
    );
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [isAdmin]);

/*
 * Le parole vietate cambiano di rado: la lista resta nel browser per
 * sei ore, cosi' non si rilegge tutta la collezione a ogni apertura.
 * Il Worker le rilegge per conto suo quando controlla uno spotted.
 */
const CHIAVE_PAROLE_VIETATE = "spotted:paroleVietate";
const DURATA_PAROLE_VIETATE = 6 * 60 * 60 * 1000;

const caricaParoleVietate = async (forza = false) => {
  if (!forza) {
    try {
      const salvate = JSON.parse(
        window.localStorage.getItem(
          CHIAVE_PAROLE_VIETATE
        ) || "null"
      );

      if (
        Array.isArray(salvate?.lista) &&
        Date.now() - Number(salvate.lettoIl || 0) <
          DURATA_PAROLE_VIETATE
      ) {
        setParoleVietate(salvate.lista);
        return;
      }
    } catch (erroreCache) {
      console.warn(
        "Cache delle parole vietate non leggibile:",
        erroreCache
      );
    }
  }

  const snapshot = await getDocs(
    collection(db, "bannedWords")
  );

  const lista = [];

  snapshot.forEach((docu) => {
    lista.push({
      id: docu.id,
      ...docu.data()
    });
  });

  setParoleVietate(lista);

  try {
    window.localStorage.setItem(
      CHIAVE_PAROLE_VIETATE,
      JSON.stringify({
        lista,
        lettoIl: Date.now()
      })
    );
  } catch (erroreCache) {
    console.warn(
      "Cache delle parole vietate non salvata:",
      erroreCache
    );
  }
};

const caricaImpostazioni = async () => {

  const snap = await getDoc(
    doc(db, "settings", "general")
  );

 if (snap.exists()) {

  setApprovalEnabledPosts(
    snap.data().approvalEnabledPosts ?? true
  );

  setApprovalEnabledGroups(
    snap.data().approvalEnabledGroups ?? true
  );

  setApprovalEnabledPhotos(
    snap.data().approvalEnabledPhotos ?? true
  );

  setApprovazioneEventiDrive(
    snap.data().approvazioneAutomaticaEventiDrive ?? false
  );

  setApprovazioneEventiCollaboratori(
    snap.data().approvazioneAutomaticaEventiCollaboratori ?? false
  );

  setInstagramAutoSpotted(
    snap.data().instagramAutoSpotted ??
      snap.data().instagramAutoPublish ??
      true
  );

  setInstagramAutoEventi(
    snap.data().instagramAutoEventi ?? true
  );

  setInstagramHashtags(
    snap.data().instagramHashtags || ""
  );

}

};

/*
 * Il feed legge i 30 post più recenti. Leggere tutta la collezione a
 * ogni apertura consumava la quota gratuita di Firestore.
 */
const LIMITE_POST = 30;

const caricaPost = async () => {
    const snapshot = await getDocs(
      query(
        collection(db, "posts"),
        where("status", "==", "published"),
        orderBy("createdAt", "desc"),
        limit(LIMITE_POST)
      )
    );

    const lista = snapshot.docs.map((docu) => ({
      id: docu.id,
      ...docu.data()
    }));

    ultimoPostLettoRef.current =
      snapshot.docs[snapshot.docs.length - 1] || null;

    const idsCaricati = lista.map(
      (post) => post.id
    );

    postIdsCaricatiRef.current = idsCaricati;
    setPostIdsCaricati(idsCaricati);

    setAltriPostDisponibili(
      snapshot.docs.length === LIMITE_POST
    );

    setPosts(lista);

    await caricaCommentiLike();
  };

  /*
   * "Mostra altri spotted": prima allarga la lista già in memoria, poi
   * chiede al server i 30 post successivi.
   */
  const caricaAltriPost = async () => {
    if (postVisibili < posts.length) {
      setPostVisibili(postVisibili + 10);
      return;
    }

    if (
      !altriPostDisponibili ||
      caricandoAltriPost ||
      !ultimoPostLettoRef.current
    ) {
      return;
    }

    setCaricandoAltriPost(true);

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "posts"),
          where("status", "==", "published"),
          orderBy("createdAt", "desc"),
          startAfter(ultimoPostLettoRef.current),
          limit(LIMITE_POST)
        )
      );

      const nuovi = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      if (nuovi.length === 0) {
        setAltriPostDisponibili(false);
        return;
      }

      ultimoPostLettoRef.current =
        snapshot.docs[snapshot.docs.length - 1] ||
        ultimoPostLettoRef.current;

      postIdsCaricatiRef.current = [
        ...postIdsCaricatiRef.current,
        ...nuovi.map((post) => post.id)
      ];
      setPostIdsCaricati(postIdsCaricatiRef.current);

      setAltriPostDisponibili(
        snapshot.docs.length === LIMITE_POST
      );

      setPosts((correnti) => [
        ...correnti,
        ...nuovi
      ]);

      setPostVisibili(postVisibili + 10);

      await caricaCommentiLike();
    } catch (errore) {
      console.error(
        "Post successivi non caricati:",
        errore
      );
    } finally {
      setCaricandoAltriPost(false);
    }
  };

  const caricaPendingPosts = async () => {
    const snapshot = await getDocs(
      collection(db, "pendingPosts")
    );

    const lista = [];

    snapshot.forEach((docu) => {
      const dati = docu.data();

      /* Gli spotted in controllo compaiono solo quando è deciso. */
      if (dati.moderationState === "verifica") return;

      /* Le segnalazioni private restano visibili solo agli admin. */
      if (
        !isAdmin &&
        (dati.tipo === "segnalazione-admin" ||
          dati.type === "moderatorRequest")
      ) {
        return;
      }

      lista.push({
        id: docu.id,
        ...dati
      });
    });

    setPendingPosts(lista);
  };

  useEffect(() => {
    if (!puoModerare || !user) return undefined;

    /*
     * Le notifiche dei pending le manda solo il Worker (/notify-pending):
     * crea la notifica interna e la push per ogni admin. Crearle anche
     * qui dal browser faceva arrivare due avvisi per lo stesso spotted.
     */
    const unsubscribe = onSnapshot(
      collection(db, "pendingPosts"),
      (snapshot) => {
        if (snapshot.metadata.fromCache) return;
        setPendingPosts(
          snapshot.docs
            .filter((postDoc) => {
              const dati = postDoc.data();

              if (dati.moderationState === "verifica") {
                return false;
              }

              if (
                !isAdmin &&
                (dati.tipo === "segnalazione-admin" ||
                  dati.type === "moderatorRequest")
              ) {
                return false;
              }

              return true;
            })
            .map((postDoc) => ({
              id: postDoc.id,
              ...postDoc.data()
            }))
        );
      },
      (error) => {
        console.error(
          "Errore aggiornamento pending in tempo reale:",
          error
        );
      }
    );

    return () => unsubscribe();
  }, [puoModerare, user, isAdmin]);

  /*
   * Memoria dei pending rifiutati: resta agli admin come promemoria di
   * cosa è stato scartato e perché.
   */
  useEffect(() => {
    if (
      !puoModerare ||
      !user ||
      !adminHubAperto ||
      adminHubSezione !== "community"
    ) {
      return undefined;
    }

    const rifiutatiQuery = query(
      collection(db, "pendingRifiutati"),
      orderBy("rifiutatoMs", "desc"),
      limit(300)
    );

    return onSnapshot(
      rifiutatiQuery,
      (snapshot) => {
        setPendingRifiutati(
          snapshot.docs.map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
        );
      },
      (erroreRifiutati) => {
        console.warn(
          "Memoria dei pending rifiutati non disponibile:",
          erroreRifiutati
        );
      }
    );
  }, [puoModerare, user, adminHubAperto, adminHubSezione]);

  /* Il registro generale: solo gli admin lo leggono, quando serve. */
  useEffect(() => {
    if (
      !isAdmin ||
      !user ||
      !adminHubAperto ||
      adminHubSezione !== "community"
    ) {
      return undefined;
    }

    const registroQuery = query(
      collection(db, "registro"),
      orderBy("createdAtMs", "desc"),
      limit(300)
    );

    return onSnapshot(
      registroQuery,
      (snapshot) => {
        setRegistro(
          snapshot.docs.map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
        );
      },
      (erroreRegistro) => {
        console.warn(
          "Registro non disponibile:",
          erroreRegistro
        );
      }
    );
  }, [isAdmin, user, adminHubAperto, adminHubSezione]);

  /*
   * Quando cambia la versione dei dati (per esempio dopo una modifica
   * admin o un nuovo spotted) il feed con commenti e like si rilegge
   * subito, cosi' chi ha la pagina aperta non deve ricaricare.
   */
  useEffect(() => {
    return onVersioneCambiata(() => {
      if (
        isAdmin &&
        adminHubAperto &&
        adminHubSezione === "community"
      ) {
        return;
      }

      caricaPost().catch((errore) => {
        console.warn(
          "Feed non aggiornato dopo una modifica:",
          errore
        );
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, adminHubAperto, adminHubSezione]);


  const messaggioErroreAccesso = (errore) => {
    const codice = errore?.code || "";

    switch (codice) {
      case "auth/invalid-email":
        return "Inserisci un indirizzo email valido.";
      case "auth/missing-email":
        return "Inserisci la tua email.";
      case "auth/missing-password":
        return "Inserisci la password.";
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "Email o password non corretti.";
      case "auth/email-already-in-use":
        return "Esiste già un account con questa email. Prova ad accedere.";
      case "auth/account-exists-with-different-credential":
        return "Questa email è già collegata a un altro metodo di accesso. Prova con Google o con la password.";
      case "auth/weak-password":
        return "La password deve contenere almeno 6 caratteri.";
      case "auth/too-many-requests":
        return "Troppi tentativi. Riprova tra qualche minuto.";
      case "auth/network-request-failed":
        return "Connessione assente o instabile. Controlla la rete e riprova.";
      case "auth/operation-not-allowed":
        return "L'accesso con email non è ancora attivo. Riprova più tardi.";
      case "auth/popup-blocked":
        return "Il browser ha bloccato la finestra di Google. Consentila e riprova.";
      default:
        return "Non è stato possibile completare l'accesso. Riprova.";
    }
  };

  const apriAccesso = () => {
    setMetodoAccesso("scelta");
    setModalitaEmail("login");
    setEmailAccesso("");
    setPasswordAccesso("");
    setErroreAccesso("");
    setAvvisoAccesso("");
    setMostraAccesso(true);
  };

  const chiudiAccesso = () => {
    setMostraAccesso(false);
    setMetodoAccesso("scelta");
    setPasswordAccesso("");
    setErroreAccesso("");
    setAvvisoAccesso("");

    /*
     * Chiusa la finestra di accesso durante la manutenzione si torna
     * alla pagina di avviso, non al sito.
     */
    if (manutenzioneAttiva && !isAdmin) {
      setMostraAccessoManutenzione(false);
    }
  };

  const accediConEmail = async (evento) => {
    evento.preventDefault();

    if (accessoInCorso) return;

    const email = normalizzaEmail(emailAccesso);

    setErroreAccesso("");
    setAvvisoAccesso("");

    if (!email) {
      setErroreAccesso("Inserisci la tua email.");
      return;
    }

    const dominioSuggerito = suggerisciDominioEmail(email);

    if (dominioSuggerito) {
      setErroreAccesso(
        `Il dominio «${email.split("@")[1]}» sembra un errore di battitura. Intendevi «${dominioSuggerito}»? Correggi l'email e riprova.`
      );
      return;
    }

    if (!passwordAccesso) {
      setErroreAccesso("Inserisci la password.");
      return;
    }

    setAccessoInCorso(true);

    try {
      await signInWithEmailAndPassword(auth, email, passwordAccesso);

      registraEvento({
        azione: "Accesso con email",
        dettaglio: email,
        autore: email,
        autoreId: "",
        categoria: "accesso"
      });
      setPasswordAccesso("");
      setMostraAccesso(false);
    } catch (errore) {
      console.error(errore);
      setErroreAccesso(messaggioErroreAccesso(errore));
    } finally {
      setAccessoInCorso(false);
    }
  };

  const registratiConEmail = async (evento) => {
    evento.preventDefault();

    if (accessoInCorso) return;

    const email = normalizzaEmail(emailAccesso);

    setErroreAccesso("");
    setAvvisoAccesso("");

    if (!email) {
      setErroreAccesso("Inserisci la tua email.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setErroreAccesso("Inserisci un indirizzo email valido.");
      return;
    }

    const dominioSuggerito = suggerisciDominioEmail(email);

    if (dominioSuggerito) {
      setErroreAccesso(
        `Il dominio «${email.split("@")[1]}» sembra un errore di battitura. Intendevi «${dominioSuggerito}»? Correggi l'email e riprova.`
      );
      return;
    }

    if (passwordAccesso.length < 6) {
      setErroreAccesso(
        "La password deve contenere almeno 6 caratteri."
      );
      return;
    }

    setAccessoInCorso(true);

    try {
      /*
       * Controllo prima se l'email e' gia' usata da un altro account:
       * cosi' non nascono due profili con la stessa email (per esempio
       * uno con Google e uno con password).
       */
      try {
        const disponibilita =
          await verificaDisponibilitaUtente({ email });

        if (disponibilita.emailDisponibile === false) {
          setErroreAccesso(
            "Esiste già un account con questa email. Prova ad accedere o recupera la password."
          );
          return;
        }
      } catch (erroreControllo) {
        console.warn(
          "Controllo email non riuscito:",
          erroreControllo
        );
      }

      await createUserWithEmailAndPassword(
        auth,
        email,
        passwordAccesso
      );

      registraEvento({
        azione: "Registrazione con email",
        dettaglio: email,
        autore: email,
        autoreId: "",
        categoria: "accesso"
      });
      setPasswordAccesso("");
      setMostraAccesso(false);
    } catch (errore) {
      console.error(errore);
      setErroreAccesso(messaggioErroreAccesso(errore));
    } finally {
      setAccessoInCorso(false);
    }
  };

  const recuperaPassword = async (evento) => {
    evento.preventDefault();

    if (accessoInCorso) return;

    const email = normalizzaEmail(emailAccesso);

    setErroreAccesso("");
    setAvvisoAccesso("");

    if (!email) {
      setErroreAccesso("Inserisci la tua email.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setErroreAccesso("Inserisci un indirizzo email valido.");
      return;
    }

    const dominioSuggerito = suggerisciDominioEmail(email);

    if (dominioSuggerito) {
      setErroreAccesso(
        `Il dominio «${email.split("@")[1]}» sembra un errore di battitura: nessuna email può arrivare a questo indirizzo. Intendevi «${dominioSuggerito}»? Correggi l'email e riprova.`
      );
      return;
    }

    setAccessoInCorso(true);

    try {
      /*
       * Dopo il cambio password il link riporta sul sito, dove compare
       * il messaggio di conferma e l'accesso con la nuova password.
       */
      await sendPasswordResetEmail(auth, email, {
        url: `${window.location.origin}/?reset=1`
      });
      setAvvisoAccesso(
        "Se l'indirizzo è registrato con email e password, riceverai a breve un'email con il link per reimpostare la password. Controlla anche lo spam. Se entri con Google, non ti serve una password: usa «Continua con Google»."
      );
    } catch (errore) {
      console.error(errore);

      if (errore?.code === "auth/user-not-found") {
        // Non riveliamo se l'indirizzo esiste o meno.
        setAvvisoAccesso(
          "Se l'indirizzo è registrato con email e password, riceverai a breve un'email con il link per reimpostare la password. Controlla anche lo spam. Se entri con Google, non ti serve una password: usa «Continua con Google»."
        );
      } else {
        setErroreAccesso(messaggioErroreAccesso(errore));
      }
    } finally {
      setAccessoInCorso(false);
    }
  };

  const loginGoogle = async () => {
    setErroreAccesso("");
    setAvvisoAccesso("");
    setAccessoInCorso(true);

    try {
      const result = await signInWithPopup(auth, provider);

      registraEvento({
        azione: "Accesso con Google",
        dettaglio:
          result?.user?.email || "",
        autore:
          result?.user?.displayName ||
          result?.user?.email ||
          "Utente",
        autoreId: result?.user?.uid || "",
        categoria: "accesso"
      });

      const currentUser = result.user;

      const userRef = doc(db, "users", currentUser.uid);

      let userSnap = await getDoc(userRef);

      if (!userSnap.exists()) {
        try {
          await assicuraProfiloUtente(currentUser);
          userSnap = await getDoc(userRef);
        } catch (erroreProfilo) {
          console.error(
            "Profilo Google non creato:",
            erroreProfilo
          );

          if (erroreProfilo?.code === "already-exists") {
            await signOut(auth);
            setErroreAccesso(
              erroreProfilo.message ||
                "Esiste già un account con questa email. Prova ad accedere con email e password."
            );
            return false;
          }

          throw erroreProfilo;
        }
      }

      if (userSnap.exists()) {

      
      if (userSnap.data().banned) {

  alert(
    "Il tuo account è stato sospeso."
  );

  await signOut(auth);

  return false;
}
const ruoloProfilo = userSnap.data().role || "user";
setRuolo(ruoloProfilo);

if (ruoloProfilo === "admin") {
  setIsAdmin(true);
  caricaPendingPosts();
  caricaParoleVietate();
} else {
  setIsAdmin(false);
  if (ruoloProfilo === "moderatore") {
    caricaPendingPosts();
  }
}

const datiUtente = userSnap.data();

/*
 * Chi ha scelto le notifiche dal browser di Instagram non ha potuto
 * attivare le push. Riaprendo il sito nel browser vero il passo
 * ricompare, con il pulsante che funziona.
 */
if (
  datiUtente.nickname &&
  (datiUtente.notificheImpostate !== true ||
    (datiUtente.pushInAttesa === true &&
      datiUtente.pushEnabled !== true &&
      !rilevaBrowserInApp().inApp))
) {
  setPassoNotifiche(true);
}

if (datiUtente.nickname) {
  setSavedNickname(
    datiUtente.nickname
  );
}

if (datiUtente.newsletter) {
  setNewsletter(
    datiUtente.newsletter
  );
}

setNotifyPending(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyPending !== false
);

setNotifyReports(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyReports !== false
);

setNotifyNewUsers(
  datiUtente.notifyNewUsers !== false
);

setNotifyNewPosts(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyNewPosts !== false
);

setNotifyAllComments(
  datiUtente.notifyAllComments === true
);

setNotifyAllLikes(
  datiUtente.notifyAllLikes === true
);

setNotifyGroupMessages(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyGroupMessages !== false
);

setNotifyGroupProposals(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyGroupProposals !== false
);

setNotifyUsageAlerts(
  !datiUtente.adminNotificationsConfigured ||
  datiUtente.notifyUsageAlerts !== false
);

setNotifyServiceNotices(
  datiUtente.notifyServiceNotices !== false
);

setNotifyModules(
  datiUtente.notifyModules !== false
);

      }


      setUser(currentUser);
      setMostraAccesso(false);
      return true;

    } catch (error) {
      console.error(error);

      if (
        error?.code !== "auth/popup-closed-by-user" &&
        error?.code !== "auth/cancelled-popup-request"
      ) {
        setErroreAccesso(messaggioErroreAccesso(error));
      }

      return false;
    } finally {
      setAccessoInCorso(false);
    }
  };

const salvaNickname = async () => {
  if (salvataggioNickname) return;

  setErroreNickname("");

  const utenteCorrente = auth.currentUser;

  if (!utenteCorrente?.uid) {
    setErroreNickname(
      "Sessione non valida. Esci e accedi di nuovo."
    );
    return;
  }

  const nicknamePulito = nickname.trim();

  if (nicknamePulito.length < 3) {
    setErroreNickname(
      "Il nickname deve contenere almeno 3 caratteri."
    );
    return;
  }

  if (nicknamePulito.length > 30) {
    setErroreNickname(
      "Il nickname può contenere massimo 30 caratteri."
    );
    return;
  }

  setSalvataggioNickname(true);

  try {
    /*
     * Il nickname deve essere unico: si controlla prima di salvare.
     * Il Worker ripete il controllo anche al salvataggio.
     */
    try {
      const disponibilita =
        await verificaDisponibilitaUtente({
          nickname: nicknamePulito
        });

      if (disponibilita.nicknameDisponibile === false) {
        setErroreNickname(
          "Questo nickname è già in uso. Scegline un altro."
        );
        return;
      }
    } catch (erroreControllo) {
      console.warn(
        "Controllo nickname non riuscito:",
        erroreControllo
      );
    }

    // Crea il profilo se manca e salva il nickname. Tutto il blocco e'
    // sotto timeout: se Firestore e' bloccato (adblock, rete, regole)
    // le operazioni non terminano mai e il bottone sembrerebbe morto.
    await Promise.race([
      (async () => {
        await assicuraProfiloUtente(utenteCorrente);

        await setDoc(
          doc(db, "users", utenteCorrente.uid),
          { nickname: nicknamePulito },
          { merge: true }
        );
      })(),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("timeout-salvataggio")),
          15000
        )
      )
    ]);

    setNickname(nicknamePulito);
    setSavedNickname(nicknamePulito);

    /* Nickname salvato: si passa alla scelta delle notifiche. */
    setPassoNotifiche(true);
  } catch (error) {
    console.error(
      "Errore durante il salvataggio del nickname:",
      error
    );

    if (error?.code === "permission-denied") {
      setErroreNickname(
        "Permesso negato da Firestore (controlla le regole su users/{uid})."
      );
    } else if (error?.code === "already-exists") {
      setErroreNickname(
        error.message ||
          "Questo nickname è già in uso. Scegline un altro."
      );
    } else if (error?.message === "timeout-salvataggio") {
      setErroreNickname(
        "Nessuna risposta dal server. Controlla la connessione o disattiva eventuali blocchi pubblicità e riprova."
      );
    } else {
      setErroreNickname(
        "Non è stato possibile salvare il nickname. Riprova."
      );
    }
  } finally {
    setSalvataggioNickname(false);
  }
};

/*
 * Salva la scelta del riepilogo e lo stato delle push. pushInAttesa
 * resta true quando il passo non e' ancora concluso (browser di
 * Instagram): cosi' riappare nel browser vero.
 */
const salvaPreferenzeOnboarding = async (pushInAttesa) => {
  try {
    if (user) {
      await setDoc(
        doc(db, "users", user.uid),
        {
          newsletter,
          notificheImpostate: true,
          pushInAttesa
        },
        { merge: true }
      );
    }
  } catch (errore) {
    console.warn(
      "Preferenze notifiche non salvate:",
      errore
    );
  }
};

/*
 * Dal browser di Instagram/Facebook/TikTok le push non possono
 * partire: si salva la scelta e si apre il sito nel browser vero,
 * dove il passo ricompare e “Continua” attiva davvero le notifiche.
 */
const apriBrowserPerPush = async () => {
  if (salvataggioNotifiche) return;

  setSalvataggioNotifiche(true);
  setMessaggioPushOnboarding("");

  await salvaPreferenzeOnboarding(true);

  setSalvataggioNotifiche(false);

  const aperto = apriNelBrowserEsterno();

  if (!aperto) {
    setMessaggioPushOnboarding(
      "Apri Spotted Bologna nel browser (tocca ⋯ in alto a destra e scegli «Apri nel browser»), poi tocca di nuovo Continua."
    );
  }
};

/*
 * Chiude il passo delle notifiche. Nel browser vero “Continua” chiede
 * subito il permesso e attiva le push; dal browser di Instagram apre
 * invece il browser esterno, dove il passo ricompare. La notifica di
 * prova non blocca l'ingresso se non parte.
 */
const confermaOnboardingNotifiche = async () => {
  if (salvataggioNotifiche) return;

  setMessaggioPushOnboarding("");

  if (rilevaBrowserInApp().inApp) {
    await apriBrowserPerPush();
    return;
  }

  setSalvataggioNotifiche(true);
  setMessaggioPushOnboarding(
    "🔔 Consenti le notifiche nel messaggio del browser."
  );

  try {
    await attivaNotifichePush();
  } catch (errore) {
    console.warn(
      "Push dal primo accesso non attivate:",
      errore
    );

    /* La frequenza scelta non va persa anche se le push falliscono. */
    await salvaPreferenzeOnboarding(false);

    setPushOnboardingFallita(true);
    setSalvataggioNotifiche(false);
    setMessaggioPushOnboarding(
      `${errore.message} Puoi attivarle quando vuoi dal profilo.`
    );

    return;
  }

  try {
    await inviaPushDiProva();
  } catch (erroreProva) {
    console.warn(
      "Notifica di prova non inviata:",
      erroreProva
    );
  }

  await salvaPreferenzeOnboarding(false);

  setPushOnboardingFallita(false);
  setSalvataggioNotifiche(false);
  setPassoNotifiche(false);
};

/*
 * Chi non puo' ricevere le push (per esempio ha bloccato le
 * notifiche nel browser) puo' comunque entrare: le push restano
 * attivabili dal profilo.
 */
const continuaSenzaPush = async () => {
  if (salvataggioNotifiche) return;

  setSalvataggioNotifiche(true);
  await salvaPreferenzeOnboarding(false);
  setSalvataggioNotifiche(false);
  setPassoNotifiche(false);
};

const pubblicaRispostaDomanda = async (
  domanda,
  contenuto
) => {
  /*
   * Il formato lo decide chi ha creato la domanda. Con «Testo e/o
   * immagine» vanno bene il solo testo, la sola foto o video oppure
   * entrambi. Il video segue le stesse regole della foto.
   */
  const tipo =
    domanda?.answerType === "immagine" ||
    domanda?.answerType === "testo-immagine"
      ? domanda.answerType
      : "testo";
  const soloTesto = tipo === "testo";
  const soloImmagine = tipo === "immagine";
  const testo = soloImmagine
    ? ""
    : String(contenuto?.testo || "").trim();
  const immagine = soloTesto
    ? ""
    : String(contenuto?.immagine || "").trim();
  const video = soloTesto
    ? ""
    : String(contenuto?.video || "").trim();
  const haMedia = Boolean(immagine || video);

  if (!domanda?.id) {
    throw new Error("Scegli una domanda.");
  }

  if (soloTesto && !testo) {
    throw new Error(
      "Scegli una domanda e scrivi una risposta."
    );
  }

  if (tipo === "testo-immagine" && !testo && !haMedia) {
    throw new Error(
      "Scrivi una risposta o aggiungi una foto o un video."
    );
  }

  if (soloImmagine && !haMedia) {
    throw new Error(
      "Aggiungi una foto o un video alla risposta."
    );
  }

  if (
    immagine &&
    !immagine.startsWith("data:image/")
  ) {
    throw new Error(
      "Aggiungi una foto valida alla risposta."
    );
  }

  if (video && !/^https:\/\//i.test(video)) {
    throw new Error(
      "Aggiungi un video valido alla risposta."
    );
  }

  if (testo.length > 500) {
    throw new Error("Massimo 500 caratteri.");
  }

  /*
   * La risposta è uno spotted a tutti gli effetti: finisce nella
   * stessa collezione del feed, senza autore e con la domanda allegata.
   */
  /*
   * Anche le risposte passano dalla moderazione: parole vietate,
   * pubblicità e controllo Gemini.
   */
  const analisiRisposta = analizzaPubblicita(testo);
  const controlloRisposta =
    await controllaTestoModerazione(testo);

  const motiviRisposta = [];

  if (analisiRisposta.rilevata) {
    motiviRisposta.push(analisiRisposta.flagReason);
  }

  if (controlloRisposta.flagged) {
    motiviRisposta.push(
      controlloRisposta.motivo
        ? `IA: ${controlloRisposta.motivo}`
        : "IA: contenuto da approvare"
    );
  }

  const flagReasonRisposta =
    motiviRisposta.length > 0
      ? motiviRisposta.join(" · ")
      : null;

  const nuovoPost = {
    text: testo,
    ...(immagine
      ? { photo: immagine, hasPhoto: true }
      : {}),
    ...(video ? { video, hasVideo: true } : {}),
    answerType: tipo,
    questionId: domanda.id,
    questionText: String(domanda.text || "").slice(
      0,
      200
    ),
    type: "questionAnswer",
    authorId: "anonimo",
    createdAt: new Date().toISOString(),
    status: flagReasonRisposta
      ? "pending"
      : "published",
    reports: 0,
    reportedBy: [],
    flagReason: flagReasonRisposta
  };

  /*
   * Una risposta da approvare finisce in pending, come gli spotted.
   * La notifica la manda il Worker, cosi' arriva anche ad app chiusa.
   */
  if (flagReasonRisposta) {
    const pendingRef = await addDoc(
      collection(db, "pendingPosts"),
      nuovoPost
    );

    notificaSpottedAnonimo({
      pendingPostId: pendingRef.id
    }).catch((erroreNotifica) => {
      console.warn(
        "Risposta in moderazione, notifica non inviata:",
        erroreNotifica
      );
    });

    if (isAdmin) {
      caricaPendingPosts();
    }

    return pendingRef.id;
  }

  const postRef = await addDoc(
    collection(db, "posts"),
    nuovoPost
  );

  notificaSpottedAnonimo({
    postId: postRef.id
  }).catch((erroreNotifica) => {
    console.warn(
      "Risposta pubblicata, notifica non inviata:",
      erroreNotifica
    );
  });

  caricaPost().catch((erroreRicaricamento) => {
    console.warn(
      "Risposta pubblicata, feed non ricaricato:",
      erroreRicaricamento
    );
  });

  return postRef.id;
};

/*
 * Segnalazioni, collab e oggetti smarriti. La segnalazione di
 * pubblica utilità e gli oggetti smarriti seguono le regole degli
 * spotted (parole vietate, pubblicità, foto o video, controllo IA).
 * La segnalazione privata finisce in pending ed è visibile solo agli
 * admin; le proposte Collab arrivano solo come notifiche agli admin.
 */
const pubblicaSegnalazione = async ({
  tipo,
  sottoTipo = "",
  testo: testoGrezzo,
  foto: fotoGrezza,
  video: videoGrezzo
}) => {
  const tipi = {
    segnalazione: {
      etichetta: "Segnalazione di pubblica utilità"
    },
    collab: {
      etichetta: "Collab"
    },
    "oggetti-smarriti": {
      etichetta: "Oggetto smarrito"
    }
  };
  const voce = tipi[tipo];

  if (!voce) {
    throw new Error("Scegli il tipo di messaggio.");
  }

  const soloAdmin =
    tipo === "segnalazione" &&
    String(sottoTipo || "").trim() === "solo-admin";

  if (tipo === "collab" && !user) {
    throw new Error(
      "Accedi o registrati per inviare una proposta Collab."
    );
  }

  const pulito = String(testoGrezzo || "").trim();
  const fotoPulita = String(fotoGrezza || "").trim();
  const videoPulito = String(videoGrezzo || "").trim();
  const haMedia = Boolean(fotoPulita || videoPulito);

  if (!pulito && !haMedia) {
    throw new Error(
      "Scrivi un messaggio o aggiungi una foto o un video."
    );
  }

  if (!haMedia && pulito.length < 10) {
    throw new Error(
      "Il messaggio deve contenere almeno 10 caratteri."
    );
  }

  if (pulito.length > 1000) {
    throw new Error("Massimo 1000 caratteri.");
  }

  if (
    fotoPulita &&
    !fotoPulita.startsWith("data:image/")
  ) {
    throw new Error("Aggiungi una foto valida.");
  }

  if (videoPulito && !/^https:\/\//i.test(videoPulito)) {
    throw new Error("Aggiungi un video valido.");
  }

  /*
   * Collab: nessun documento nel feed o nei pending. Arriva solo come
   * notifica interna (e push) agli amministratori.
   */
  if (tipo === "collab") {
    const dedupKey =
      `collab_${user.uid}_${Date.now()}_` +
      Math.random().toString(36).slice(2, 8);
    const allegato = fotoPulita
      ? " · con foto"
      : videoPulito
      ? " · con video"
      : "";

    await notificaAmministratoriServer({
      type: "pending",
      title: "🤝 Proposta Collab",
      body: `${savedNickname || "Utente"}: ${
        pulito || "(senza testo)"
      }${allegato}`.slice(0, 280),
      postId: null,
      dedupKey,
      inviaPush: true
    });

    registraEvento({
      azione: "Proposta Collab inviata agli admin",
      dettaglio: pulito.slice(0, 200),
      autore: savedNickname || "Utente",
      autoreId: user.uid,
      categoria: "community"
    });

    return { notificatoAdmin: true };
  }

  const base = {
    text: pulito,
    authorId: user?.uid || "anonimo",
    createdAt: new Date().toISOString(),
    status: "pending",
    reports: 0,
    reportedBy: [],
    ...(fotoPulita
      ? { photo: fotoPulita, hasPhoto: true }
      : {}),
    ...(videoPulito ? { video: videoPulito, hasVideo: true } : {}),
    type: "communityCard",
    tipo: soloAdmin ? "segnalazione-admin" : tipo,
    tipoLabel: soloAdmin
      ? "Segnalazione per gli amministratori"
      : voce.etichetta
  };

  const avvisaPending = async (pendingId) => {
    const avviso = user
      ? notificaNuovoPending(pendingId)
      : notificaSpottedAnonimo({
          pendingPostId: pendingId
        });

    await avviso.catch((erroreNotifica) => {
      console.warn(
        "Messaggio in moderazione, notifica non inviata:",
        erroreNotifica
      );
    });
  };

  /* Segnalazione privata: solo pending per gli amministratori. */
  if (soloAdmin) {
    const nuovoPost = {
      ...base,
      approvalRequired: true,
      flagReason:
        "Segnalazione privata per gli amministratori",
      moderationState: "pending"
    };
    const pendingRef = await addDoc(
      collection(db, "pendingPosts"),
      nuovoPost
    );

    registraEvento({
      azione:
        "Segnalazione privata inviata agli admin",
      dettaglio: pulito.slice(0, 200),
      autore: savedNickname || "Ospite",
      autoreId: user?.uid || "anonimo",
      categoria: "pending"
    });

    await avvisaPending(pendingRef.id);

    if (isAdmin) {
      caricaPendingPosts();
    }

    return {
      pubblicato: false,
      inControllo: false,
      soloAdmin: true
    };
  }

  /*
   * Segnalazione di pubblica utilità e oggetti smarriti: stessa logica
   * degli altri spotted. Parole vietate, pubblicità, approvazione o
   * foto/video vanno in pending; un testo pulito passa dal controllo
   * automatico IA.
   */
  const testoMinuscolo = pulito.toLowerCase();
  const contieneParolaVietata = paroleVietate.some(
    (parola) => {
      const parolaVietata = String(parola.word || "")
        .trim()
        .toLowerCase();

      return (
        parolaVietata &&
        testoMinuscolo.includes(parolaVietata)
      );
    }
  );
  const analisiAnnuncio = analizzaPubblicita(pulito);
  const motiviModerazione = [];

  if (analisiAnnuncio.rilevata) {
    motiviModerazione.push(analisiAnnuncio.flagReason);
  }

  if (contieneParolaVietata) {
    motiviModerazione.push("Parola vietata");
  }

  const mediaDaApprovare =
    (Boolean(fotoPulita) || Boolean(videoPulito)) &&
    approvalEnabledPhotos;
  const decisioneLocale =
    contieneParolaVietata ||
    analisiAnnuncio.rilevata ||
    approvalEnabledPosts ||
    !instagramAutoSpotted ||
    mediaDaApprovare;
  const daControllareConIA =
    !decisioneLocale && Boolean(pulito);
  const nuovoPost = {
    ...base,
    approvalRequired: decisioneLocale,
    flagReason:
      motiviModerazione.length > 0
        ? motiviModerazione.join(" · ")
        : null,
    moderationState: daControllareConIA
      ? "verifica"
      : "pending"
  };
  const pendingRef = await addDoc(
    collection(db, "pendingPosts"),
    nuovoPost
  );

  if (daControllareConIA) {
    setControlloSpottedAperto(true);

    await moderazioneSpottedInCoda(pendingRef.id).catch(
      async (erroreControllo) => {
        console.warn(
          "Controllo automatico non avviato:",
          erroreControllo
        );

        await updateDoc(
          doc(db, "pendingPosts", pendingRef.id),
          {
            moderationState: "pending",
            flagReason:
              "Controllo automatico non disponibile"
          }
        ).catch(() => {});
      }
    );

    registraEvento({
      azione: `${voce.etichetta} inviato in controllo`,
      dettaglio: pulito.slice(0, 200),
      autore: savedNickname || "Ospite",
      autoreId: user?.uid || "anonimo",
      categoria: "pending"
    });

    if (isAdmin) {
      caricaPendingPosts();
    }

    return { pubblicato: false, inControllo: true };
  }

  /* Solo foto o video, senza approvazione richiesta: pubblica subito. */
  if (!decisioneLocale) {
    const postRef = await addDoc(
      collection(db, "posts"),
      {
        ...nuovoPost,
        status: "published",
        approvalRequired: false,
        moderationState: null,
        flagReason: null
      }
    );

    if (user) {
      notificaAmministratori({
        type: "new-post",
        title: "📝 Nuovo spotted pubblicato",
        body: (
          pulito ||
          (videoPulito
            ? "🎥 Spotted con video pubblicato."
            : "📷 Spotted con foto pubblicato.")
        ).slice(0, 240),
        postId: postRef.id,
        inviaPush: true
      }).catch((erroreNotifica) => {
        console.warn(
          "Spotted pubblicato, notifica non inviata:",
          erroreNotifica
        );
      });
    } else {
      await notificaSpottedAnonimo({
        postId: postRef.id
      }).catch((erroreNotifica) => {
        console.warn(
          "Spotted anonimo pubblicato, notifica non inviata:",
          erroreNotifica
        );
      });
    }

    caricaPost();

    return { pubblicato: true, inControllo: false };
  }

  registraEvento({
    azione: `${voce.etichetta} inviato in pending`,
    dettaglio: pulito.slice(0, 200),
    autore: savedNickname || "Ospite",
    autoreId: user?.uid || "anonimo",
    categoria: "pending"
  });

  await avvisaPending(pendingRef.id);

  if (isAdmin) {
    caricaPendingPosts();
  }

  return { pubblicato: false, inControllo: false };
};

const inviaSpotted = async () => {
  const adesso = Date.now();

  /* Un clic solo: il secondo non deve creare un altro spotted. */
  if (spottedInInvio) {
    return;
  }

  if (adesso - ultimoInvio < 30000) {
    alert(
      "Attendi 30 secondi prima di inviare un altro spotted."
    );
    return;
  }

  const testoPulito = spottedText.trim();
  const fotoPulita = spottedFoto;
  const videoPulito = spottedVideo;
  const haMedia = Boolean(fotoPulita || videoPulito);

  if (!testoPulito && !haMedia) {
    alert("Scrivi un messaggio o aggiungi una foto o un video");
    return;
  }

  if (!haMedia && testoPulito.length < 10) {
    alert(
      "Lo spotted deve contenere almeno 10 caratteri."
    );
    return;
  }

  if (testoPulito.length > 1000) {
    alert("Massimo 1000 caratteri.");
    return;
  }

  const testoMinuscolo = testoPulito.toLowerCase();

  const contieneParolaVietata = paroleVietate.some(
    (parola) => {
      const parolaVietata = String(parola.word || "")
        .trim()
        .toLowerCase();

      return (
        parolaVietata &&
        testoMinuscolo.includes(parolaVietata)
      );
    }
  );

  /*
   * La pubblicità viene sempre messa in moderazione, anche quando la
   * pubblicazione automatica è attiva.
   */
  const analisiAnnuncio = analizzaPubblicita(testoPulito);

  const motiviModerazione = [];

  if (analisiAnnuncio.rilevata) {
    motiviModerazione.push(analisiAnnuncio.flagReason);
  }

  if (contieneParolaVietata) {
    motiviModerazione.push("Parola vietata");
  }

  /*
   * Foto e video vanno sempre in moderazione: le parole vietate non
   * controllano un'immagine o un video.
   */
  const mediaDaApprovare =
    haMedia && approvalEnabledPhotos;

  /* Questi casi non hanno bisogno dell'IA: pending subito. */
  const decisioneLocale =
    contieneParolaVietata ||
    analisiAnnuncio.rilevata ||
    approvalEnabledPosts ||
    !instagramAutoSpotted ||
    mediaDaApprovare;

  /* Testo senza regole locali: lo controlla Gemini dopo. */
  const daControllareConIA =
    !decisioneLocale && Boolean(testoPulito);

  const nuovoPost = {
    text: testoPulito,
    authorId: user?.uid || "anonimo",
    createdAt: new Date().toISOString(),
    status: "pending",
    reports: 0,
    reportedBy: [],
    ...(fotoPulita
      ? { photo: fotoPulita, hasPhoto: true }
      : {}),
    ...(videoPulito ? { video: videoPulito, hasVideo: true } : {}),
    approvalRequired: decisioneLocale,
    flagReason:
      motiviModerazione.length > 0
        ? motiviModerazione.join(" · ")
        : null,
    moderationState: daControllareConIA
      ? "verifica"
      : "pending"
  };

  /*
   * Il campo si svuota subito: chi scrive non aspetta né il server né
   * la moderazione.
   */
  setUltimoInvio(Date.now());
  setSpottedText("");
  setSpottedFoto("");
  setSpottedVideo("");
  setSpottedInInvio(true);

  try {
    /*
     * Lo spotted da controllare entra nella lista interna:
     * pendingPosts con moderationState "verifica". Nel feed non
     * compare finché il controllo non è finito.
     */
    const pendingRef = await addDoc(
      collection(db, "pendingPosts"),
      nuovoPost
    );

    if (daControllareConIA) {
      setControlloSpottedAperto(true);

      /*
       * Il Worker risponde subito e controlla dopo: se Gemini mette
       * molto tempo, chi scrive non resta fermo. Se il Worker non
       * risponde, lo spotted resta in pending per gli admin.
       */
      await moderazioneSpottedInCoda(pendingRef.id).catch(
        async (erroreControllo) => {
          console.warn(
            "Controllo automatico non avviato:",
            erroreControllo
          );

          await updateDoc(
            doc(db, "pendingPosts", pendingRef.id),
            {
              moderationState: "pending",
              flagReason:
                "Controllo automatico non disponibile"
            }
          ).catch(() => {});
        }
      );

      registraEvento({
        azione: "Spotted inviato in controllo",
        dettaglio: (nuovoPost.text || "").slice(0, 200),
        autore: savedNickname || "Ospite",
        autoreId: user?.uid || "anonimo",
        categoria: "pending"
      });

      if (isAdmin) {
        caricaPendingPosts();
      }

      return;
    }

    /* Solo foto o video, senza approvazione richiesta: pubblica subito. */
    if (!decisioneLocale) {
      const postRef = await addDoc(
        collection(db, "posts"),
        {
          ...nuovoPost,
          status: "published",
          approvalRequired: false,
          moderationState: null,
          flagReason: null
        }
      );

      if (user) {
        notificaAmministratori({
          type: "new-post",
          title: "📝 Nuovo spotted pubblicato",
          body: (
            nuovoPost.text ||
            (videoPulito
              ? "🎥 Spotted con video pubblicato."
              : "📷 Spotted con foto pubblicato.")
          ).slice(0, 240),
          postId: postRef.id,
          inviaPush: true
        }).catch((erroreNotifica) => {
          console.warn(
            "Spotted pubblicato, notifica non inviata:",
            erroreNotifica
          );
        });
      } else {
        await notificaSpottedAnonimo({
          postId: postRef.id
        }).catch((erroreNotifica) => {
          console.warn(
            "Spotted anonimo pubblicato, notifica non inviata:",
            erroreNotifica
          );
        });
      }

      caricaPost();

      alert("Il tuo spotted è stato pubblicato.");

      return;
    }

    registraEvento({
      azione: "Spotted inviato in pending",
      dettaglio: (nuovoPost.text || "").slice(0, 200),
      autore: savedNickname || "Ospite",
      autoreId: user?.uid || "anonimo",
      categoria: "pending"
    });

    /*
     * La notifica agli amministratori la manda il Worker: cosi'
     * arriva anche se in quel momento nessun admin ha l'app aperta.
     */
    const avvisoPending = user
      ? notificaNuovoPending(pendingRef.id)
      : notificaSpottedAnonimo({
          pendingPostId: pendingRef.id
        });

    await avvisoPending.catch((erroreNotifica) => {
      console.warn(
        "Spotted in moderazione, notifica non inviata:",
        erroreNotifica
      );
    });

    if (isAdmin) {
      caricaPendingPosts();
    }

    alert(
      "Il tuo spotted è stato inviato per l'approvazione."
    );
  } catch (erroreSalvataggio) {
    console.error(
      "Errore durante l'invio dello spotted:",
      erroreSalvataggio
    );

    /* Niente cooldown e testo recuperato: il tentativo non è costato nulla. */
    setUltimoInvio(0);
    setSpottedText(testoPulito);
    setSpottedFoto(fotoPulita);
    setSpottedVideo(videoPulito);

    alert(
      "Non è stato possibile inviare lo spotted. Riprova."
    );
  } finally {
    setSpottedInInvio(false);
  }
};

/*
 * Pubblica una comunicazione di servizio e la notifica subito a tutti
 * gli iscritti. Le notifiche le crea il Worker (service account),
 * perche' le regole Firestore impediscono al browser di scrivere
 * quelle degli altri utenti.
 */
const inviaComunicazioneServizio = async () => {
  if (!isAdmin) {
    alert(
      "Solo gli amministratori possono pubblicare una comunicazione di servizio."
    );
    return;
  }

  const testo =
    testoComunicazione.trim();

  if (!testo) {
    alert("Scrivi il testo della comunicazione.");
    return;
  }

  if (testo.length > 500) {
    alert("Massimo 500 caratteri.");
    return;
  }

  setInvioComunicazioneInCorso(true);
  setProgressoComunicazione("");

  try {
    const comunicazioneRef = await addDoc(
      collection(db, "serviceNotices"),
      {
        text: testo,
        authorId: user?.uid || "",
        authorName: savedNickname || "",
        createdAt: new Date().toISOString()
      }
    );

    setTestoComunicazione("");
    setMostraComunicazioneServizio(false);

    /*
     * Normalmente l'elenco arriva dal listener degli utenti; se non e'
     * ancora stato caricato lo leggiamo adesso, altrimenti la
     * comunicazione resterebbe pubblicata ma senza notifiche.
     */
    let elencoIscritti = utenti;

    if (elencoIscritti.length === 0) {
      const snapshotIscritti =
        await getDocs(
          collection(db, "users")
        );

      elencoIscritti =
        snapshotIscritti.docs.map(
          (docu) => ({
            id: docu.id,
            ...docu.data()
          })
        );
    }

    /*
     * La comunicazione arriva a tutti, tranne a chi la scrive. Chi ha
     * spento la voce dalle impostazioni non la riceve.
     */
    const destinatari = elencoIscritti.filter(
      (iscritto) =>
        iscritto?.id &&
        iscritto.id !== user?.uid &&
        !iscritto.banned &&
        iscritto.notifyServiceNotices !== false
    );

    let notificati = 0;
    let falliti = 0;
    let dispositivi = 0;

    const coda = [...destinatari];

    /*
     * Quattro invii in parallelo: abbastanza per finire presto senza
     * aprire decine di richieste contemporanee al Worker.
     */
    const inviaSuccessivo = async () => {
      while (coda.length > 0) {
        const destinatario = coda.shift();

        try {
          const risultato =
            await notificaComunicazioneServizio({
              noticeId: comunicazioneRef.id,
              text: testo,
              recipientUserId: destinatario.id
            });

          notificati += 1;
          dispositivi +=
            Number(risultato?.sent) || 0;
        } catch (errore) {
          falliti += 1;

          console.warn(
            "Comunicazione non inviata a:",
            destinatario.id,
            errore
          );
        }

        setProgressoComunicazione(
          `Invio ${notificati + falliti}/${destinatari.length}`
        );
      }
    };

    await Promise.all(
      Array.from(
        {
          length: Math.min(4, coda.length)
        },
        inviaSuccessivo
      )
    );

    if (destinatari.length === 0) {
      alert(
        "Comunicazione pubblicata. Nessun iscritto da notificare al momento."
      );
    } else if (falliti > 0) {
      alert(
        `Comunicazione pubblicata. Notificata a ${notificati} iscritti su ${destinatari.length}: ${falliti} non raggiunti.`
      );
    } else {
      alert(
        `Comunicazione pubblicata e notificata a tutti (${notificati} iscritti, ${dispositivi} dispositivi).`
      );
    }
  } catch (errore) {
    console.error(
      "Errore durante la comunicazione di servizio:",
      errore
    );

    alert(
      "Non è stato possibile pubblicare la comunicazione. Riprova."
    );
  } finally {
    setInvioComunicazioneInCorso(false);
    setProgressoComunicazione("");
  }
};

const eliminaComunicazioneServizio = async (
  id
) => {
  if (!isAdmin) return;

  if (
    !window.confirm(
      "Eliminare questa comunicazione di servizio?"
    )
  ) {
    return;
  }

  try {
    await deleteDoc(
      doc(db, "serviceNotices", id)
    );
  } catch (errore) {
    console.error(
      "Errore eliminazione comunicazione di servizio:",
      errore
    );

    alert(
      "Non è stato possibile eliminare la comunicazione."
    );
  }
};

/*
 * Sondaggi e feedback. Un modulo ha un messaggio e una o piu' domande,
 * ognuna a scelta multipla (una sola opzione) o a risposta libera.
 */
const nuovaDomandaModulo = (tipo) => ({
  chiave: `domanda-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`,
  tipo,
  testo: "",
  opzioni: tipo === "scelta" ? ["", ""] : []
});

const apriModuloServizio = (tipo) => {
  if (moduloAperto === tipo) {
    setModuloAperto("");
    return;
  }

  setModuloAperto(tipo);
  setTestoModulo("");
  setDomandeModulo([
    nuovaDomandaModulo(
      tipo === "sondaggio" ? "scelta" : "testo"
    )
  ]);
};

const cambiaDomandaModulo = (
  chiave,
  modifiche
) => {
  setDomandeModulo((domande) =>
    domande.map((domanda) =>
      domanda.chiave === chiave
        ? { ...domanda, ...modifiche }
        : domanda
    )
  );
};

const aggiungiOpzioneModulo = (chiave) => {
  setDomandeModulo((domande) =>
    domande.map((domanda) =>
      domanda.chiave === chiave &&
      domanda.opzioni.length < 6
        ? {
            ...domanda,
            opzioni: [...domanda.opzioni, ""]
          }
        : domanda
    )
  );
};

const rimuoviOpzioneModulo = (
  chiave,
  indice
) => {
  setDomandeModulo((domande) =>
    domande.map((domanda) =>
      domanda.chiave === chiave
        ? {
            ...domanda,
            opzioni: domanda.opzioni.filter(
              (_, posizione) =>
                posizione !== indice
            )
          }
        : domanda
    )
  );
};

const pubblicaModuloServizio = async () => {
  if (!isAdmin) {
    alert(
      "Solo gli amministratori possono pubblicare sondaggi e feedback."
    );
    return;
  }

  const testo = testoModulo.trim();

  if (!testo) {
    alert("Scrivi il messaggio del modulo.");
    return;
  }

  if (testo.length > 500) {
    alert("Massimo 500 caratteri.");
    return;
  }

  if (domandeModulo.length === 0) {
    alert("Aggiungi almeno una domanda.");
    return;
  }

  const domande = domandeModulo.map(
    (domanda, indice) => ({
      id: `q${indice + 1}`,
      tipo: domanda.tipo,
      testo: domanda.testo.trim(),
      opzioni:
        domanda.tipo === "scelta"
          ? [
              ...new Set(
                domanda.opzioni
                  .map((opzione) =>
                    opzione.trim()
                  )
                  .filter(Boolean)
              )
            ]
          : []
    })
  );

  const incompleta = domande.find(
    (domanda) =>
      !domanda.testo ||
      (domanda.tipo === "scelta" &&
        domanda.opzioni.length < 2)
  );

  if (incompleta) {
    alert(
      "Completa ogni domanda: serve il testo e, per la scelta multipla, almeno due opzioni."
    );
    return;
  }

  setInvioModuloInCorso(true);

  const kindModulo = moduloAperto;

  try {
    const moduloRef = await addDoc(
      collection(db, "serviceForms"),
      {
        kind: moduloAperto,
        text: testo,
        questions: domande,
        authorId: user?.uid || "",
        authorName: savedNickname || "",
        createdAt: new Date().toISOString()
      }
    );

    registraEvento({
      azione:
        moduloAperto === "sondaggio"
          ? "Sondaggio pubblicato"
          : "Feedback pubblicato",
      dettaglio: testo.slice(0, 200),
      autore: savedNickname || "Admin",
      autoreId: user?.uid || "",
      categoria: "admin"
    });

    setModuloAperto("");
    setTestoModulo("");
    setDomandeModulo([]);

    /*
     * Notifica immediata a chi non ha spento “Sondaggi e feedback”:
     * un destinatario per chiamata (come le comunicazioni di
     * servizio), quattro in parallelo. Il modulo e' gia' pubblico,
     * quindi un errore qui non deve far fallire la pubblicazione.
     */
    try {
      let elencoIscrittiModulo = utenti;

      if (elencoIscrittiModulo.length === 0) {
        const snapshotIscritti = await getDocs(
          collection(db, "users")
        );

        elencoIscrittiModulo =
          snapshotIscritti.docs.map((docu) => ({
            id: docu.id,
            ...docu.data()
          }));
      }

      const destinatariModulo =
        elencoIscrittiModulo.filter(
          (iscritto) =>
            iscritto?.id &&
            !iscritto.banned &&
            iscritto.notifyModules !== false &&
            iscritto.id !== user?.uid
        );

      let notificatiModulo = 0;
      let fallitiModulo = 0;
      let dispositiviModulo = 0;

      const codaModulo = [...destinatariModulo];

      const inviaSuccessivoModulo = async () => {
        while (codaModulo.length > 0) {
          const destinatario = codaModulo.shift();

          try {
            const risultato =
              await notificaModuloServizio({
                formId: moduloRef.id,
                kind: kindModulo,
                text: testo,
                recipientUserId: destinatario.id
              });

            notificatiModulo += 1;
            dispositiviModulo +=
              Number(risultato?.sent) || 0;
          } catch (erroreInvio) {
            fallitiModulo += 1;

            console.warn(
              "Modulo non notificato a:",
              destinatario.id,
              erroreInvio
            );
          }
        }
      };

      await Promise.all(
        Array.from(
          {
            length: Math.min(4, codaModulo.length)
          },
          inviaSuccessivoModulo
        )
      );

      if (destinatariModulo.length > 0 && fallitiModulo > 0) {
        alert(
          `Modulo pubblicato. Notificato a ${notificatiModulo} iscritti su ${destinatariModulo.length}.`
        );
      } else if (destinatariModulo.length > 0) {
        alert(
          `Modulo pubblicato e notificato a tutti (${notificatiModulo} iscritti, ${dispositiviModulo} dispositivi).`
        );
      }
    } catch (erroreNotifiche) {
      console.warn(
        "Modulo pubblicato, ma notifiche non inviate:",
        erroreNotifiche
      );
    }
  } catch (errore) {
    console.error(
      "Errore pubblicazione sondaggio/feedback:",
      errore
    );

    alert(
      "Non è stato possibile pubblicare il modulo. Riprova."
    );
  } finally {
    setInvioModuloInCorso(false);
  }
};

const eliminaModuloServizio = async (id) => {
  if (!isAdmin) return;

  if (
    !window.confirm(
      "Eliminare questo modulo e tutte le risposte ricevute?"
    )
  ) {
    return;
  }

  try {
    const risposte = await getDocs(
      query(
        collection(db, "formAnswers"),
        where("formId", "==", id)
      )
    );

    await Promise.all(
      risposte.docs.map((documento) =>
        deleteDoc(documento.ref).catch(
          (errore) => {
            console.warn(
              "Risposta non eliminata:",
              documento.id,
              errore
            );
          }
        )
      )
    );

    await deleteDoc(
      doc(db, "serviceForms", id)
    );
  } catch (errore) {
    console.error(
      "Errore eliminazione modulo:",
      errore
    );

    alert(
      "Non è stato possibile eliminare il modulo."
    );
  }
};

const inviaRisposteModulo = async (
  modulo
) => {
  if (!user) {
    alert("Accedi per rispondere.");
    return;
  }

  const bozza = risposteBozza[modulo.id] || {};

  const domande = Array.isArray(
    modulo.questions
  )
    ? modulo.questions
    : [];

  if (domande.length === 0) return;

  const risposte = [];

  for (const domanda of domande) {
    const valore = String(
      bozza[domanda.id] ?? ""
    ).trim();

    if (!valore) {
      alert("Rispondi a tutte le domande.");
      return;
    }

    if (domanda.tipo === "scelta") {
      if (
        !(domanda.opzioni || []).includes(
          valore
        )
      ) {
        alert(
          "Scegli una delle opzioni proposte."
        );
        return;
      }

      risposte.push({
        questionId: domanda.id,
        option: valore,
        text: ""
      });
    } else {
      if (valore.length > 500) {
        alert("Massimo 500 caratteri.");
        return;
      }

      risposte.push({
        questionId: domanda.id,
        option: "",
        text: valore
      });
    }
  }

  setModuliInInvio((stato) => ({
    ...stato,
    [modulo.id]: true
  }));

  try {
    await setDoc(
      doc(
        db,
        "formAnswers",
        `${modulo.id}_${user.uid}`
      ),
      {
        formId: modulo.id,
        formKind: modulo.kind || "",
        userId: user.uid,
        nickname: savedNickname || "",
        answers: risposte,
        createdAt: new Date().toISOString()
      }
    );
  } catch (errore) {
    console.error(
      "Errore invio risposte modulo:",
      errore
    );

    alert(
      "Non è stato possibile inviare le risposte. Riprova."
    );
  } finally {
    setModuliInInvio((stato) => ({
      ...stato,
      [modulo.id]: false
    }));
  }
};

const inviaPropostaGruppo = async () => {
  if (!user) {
    alert("Devi essere registrato.");
    return;
  }

  const descrizionePulita =
    propostaDescrizione.trim();

  const linkPulito =
    propostaLink.trim();

  const vuoleChatInterna =
    propostaTipo === "interno";

  const nomePulito =
    propostaNomeGruppo.trim();

  const luogoPulito =
    propostaLuogo.trim();

  if (!descrizionePulita) {
    alert("Inserisci una descrizione.");
    return;
  }

  if (vuoleChatInterna && !nomePulito) {
    alert("Inserisci il nome del gruppo.");
    return;
  }

  if (!vuoleChatInterna && !linkPulito) {
    alert("Inserisci un link.");
    return;
  }

  if (
    !vuoleChatInterna &&
    !/^https?:\/\/.+/i.test(linkPulito)
  ) {
    alert(
      "Inserisci un link completo che inizi con http:// oppure https://"
    );
    return;
  }

  if (Number(propostaTargetLike) < 3) {
    alert("Servono almeno 3 utenti per creare un gruppo.");
    return;
  }

  const contieneParolaVietata =
    paroleVietate.some((parola) => {
      const parolaVietata =
        String(parola.word || "")
          .trim()
          .toLowerCase();

      return (
        parolaVietata &&
        descrizionePulita
          .toLowerCase()
          .includes(parolaVietata)
      );
    });

  const vaInModerazione =
    contieneParolaVietata ||
    approvalEnabledGroups;

  let posizioneProposta = null;

  if (luogoPulito) {
    if (posizionePropostaNonSpecifica(luogoPulito)) {
      alert(
        "Scrivi un punto più specifico per la posizione (per esempio il nome di un locale, una piazza o una via), oppure lascia il campo vuoto. «Bologna» o una zona generica non vanno bene: il segnaposto sulla mappa deve indicare dove si svolge l'attività."
      );
      return;
    }

    try {
      posizioneProposta =
        await geocodificaPosizioneProposta(luogoPulito);
    } catch (errorePosizione) {
      console.warn(
        "Posizione proposta gruppo non cercata:",
        errorePosizione
      );
      posizioneProposta = null;
    }

    if (!posizioneProposta) {
      alert(
        "Posizione non trovata vicino a Bologna. Scrivi un indirizzo o il nome di un posto più preciso, oppure lascia il campo vuoto."
      );
      return;
    }
  }

  const nuovaProposta = {
    type: "groupProposal",
    groupKind: vuoleChatInterna
      ? "interno"
      : "link",
    groupName: vuoleChatInterna
      ? nomePulito
      : "",
    text: descrizionePulita,
    groupLink: vuoleChatInterna
      ? ""
      : linkPulito,
    ...(posizioneProposta
      ? {
          luogo: luogoPulito,
          luogoLat: posizioneProposta.lat,
          luogoLon: posizioneProposta.lon
        }
      : {}),
    /* Un gruppo nasce con almeno 3 utenti. */
    requiredLikes: Math.max(
      3,
      Number(propostaTargetLike) || 10
    ),
    authorId: user.uid,
    createdAt: new Date().toISOString(),
    status: vaInModerazione
      ? "pending"
      : "published",
    reports: 0,
    reportedBy: [],
    unlockedAt: null,
    flagReason: contieneParolaVietata
      ? "Parola vietata"
      : null
  };

  try {
    if (vaInModerazione) {
      const pendingRef = await addDoc(
        collection(db, "pendingPosts"),
        nuovaProposta
      );
      console.log(
        "Proposta pending creata:",
        pendingRef.id
      );

      /* La proposta gruppo ha solo la sua notifica dedicata. */
      notificaPropostaGruppo(pendingRef.id).catch(
        (erroreProposta) => {
          console.warn(
            "Proposta gruppo, notifica admin non inviata:",
            erroreProposta
          );
        }
      );

      if (isAdmin) {
        await caricaPendingPosts();
      }

      alert(
        "Proposta inviata per l'approvazione."
      );
    } else {
      const postRef = await addDoc(
        collection(db, "posts"),
        nuovaProposta
      );

      await notificaAmministratori({
        type: "new-post",
        title: "📝 Nuovo spotted pubblicato",
        body: (nuovaProposta.text || "È stato pubblicato un nuovo spotted.").slice(0, 240),
        postId: postRef.id,
        inviaPush: true
      });

      notificaPropostaGruppo(postRef.id).catch(
        (erroreProposta) => {
          console.warn(
            "Proposta gruppo pubblicata, notifica admin non inviata:",
            erroreProposta
          );
        }
      );

      await caricaPost();

      alert("Proposta pubblicata.");
    }

    setPropostaDescrizione("");
    setPropostaLink("");
    setPropostaTipo("link");
    setPropostaNomeGruppo("");
    setPropostaLuogo("");
    setPropostaTargetLike(10);
    setMostraPropostaGruppo(false);
  } catch (errore) {
    console.error(
      "Errore durante l'invio della proposta:",
      errore
    );

    alert(
      "Non è stato possibile inviare la proposta."
    );
  }
};

const inviaRichiestaModeratore = async ({ testo } = {}) => {
  if (!user) {
    return {
      error: "Devi accedere o registrarti per proporti come moderatore."
    };
  }

  if (puoModerare) {
    return {
      error: "Fai già parte dello staff di moderazione."
    };
  }

  const pulito = String(testo || "").trim();

  if (pulito.length < 10) {
    return {
      error: "Scrivi almeno 10 caratteri sulla tua proposta."
    };
  }

  if (pulito.length > 600) {
    return { error: "Massimo 600 caratteri." };
  }

  try {
    const dedupKey =
      `moderatore_${user.uid}_${Date.now()}_` +
      Math.random().toString(36).slice(2, 8);
    const contatto = user.email
      ? ` (${user.email})`
      : "";

    await notificaAmministratoriServer({
      type: "pending",
      title: "🛡️ Proposta moderatore",
      body: `${
        savedNickname || "Utente"
      }${contatto}: ${pulito}`.slice(0, 280),
      postId: null,
      dedupKey,
      inviaPush: true
    });

    registraEvento({
      azione: "Proposta moderatore inviata",
      dettaglio: pulito.slice(0, 200),
      autore: savedNickname || "Utente",
      autoreId: user.uid,
      categoria: "community"
    });

    return { ok: true };
  } catch (errore) {
    console.error(
      "Proposta moderatore non inviata:",
      errore
    );

    return {
      error:
        "Non è stato possibile inviare la proposta. Riprova."
    };
  }
};

const approvaPost = async (post) => {
  if (post?.tipo === "segnalazione-admin") {
    alert(
      "Questa segnalazione è solo per gli amministratori e non viene pubblicata."
    );
    return;
  }

  if (post?.type === "moderatorRequest") {
    if (!isAdmin) {
      alert("Solo un admin può nominare moderatori.");
      return;
    }

    const utenteRichiesto = utenti.find(
      (voce) => (voce.id || voce.uid) === post.authorId
    );

    if (
      ["admin", "moderatore"].includes(
        utenteRichiesto?.role
      )
    ) {
      alert("Questo utente è già admin o moderatore.");
      await deleteDoc(
        doc(db, "pendingPosts", post.id)
      );
      caricaPendingPosts();
      return;
    }

    const nominato = await cambiaRuolo(
      post.authorId,
      "moderatore"
    );

    if (!nominato) return;

    await deleteDoc(
      doc(db, "pendingPosts", post.id)
    );

    await salvaLog(
      "Nomina moderatore",
      `${post.authorId} · ${post.nickname || ""}`.trim()
    );

    caricaPendingPosts();
    alert("Utente nominato moderatore.");
    return;
  }

  // tolgo i campi tecnici che non devono finire in "posts"
  const { id, originalId, ...postData } = post;

  /* Il motivo di moderazione serve solo agli admin. */
  delete postData.flagReason;

  const approvatoDa =
    savedNickname || user?.displayName || "Staff";
  const datiDaPubblicare = {
    ...postData,
    status: "published",
    approvatoManualmente: true,
    approvatoDa,
    approvatoIl: new Date().toISOString(),
    reports: 0,
    reportedBy: []
  };

  /*
   * Serve al pannello admin per pubblicare su Instagram lo spotted
   * appena creato: quando non c'e' un originalId l'ID lo assegna
   * Firestore.
   */
  let postIdPubblicato = originalId || "";

  if (originalId) {

    // spotted rimosso dalla community: riuso il suo id originale,
    // così commenti e like collegati tornano visibili
    await setDoc(
      doc(db, "posts", originalId),
      datiDaPubblicare
    );

    await notificaAmministratori({
      type: "new-post",
      title: "📝 Nuovo spotted pubblicato",
      body: (datiDaPubblicare.text || "È stato pubblicato un nuovo spotted.").slice(0, 240),
      postId: originalId,
      inviaPush: true
    });

  } else {

    const postRef = await addDoc(
      collection(db, "posts"),
      datiDaPubblicare
    );

    postIdPubblicato = postRef.id;

    await notificaAmministratori({
      type: "new-post",
      title: "📝 Nuovo spotted pubblicato",
      body: (datiDaPubblicare.text || "È stato pubblicato un nuovo spotted.").slice(0, 240),
      postId: postRef.id,
      inviaPush: true
    });

  }

  await deleteDoc(
    doc(db, "pendingPosts", post.id)
  );

  await salvaLog(
    "Approva spotted",
    post.id
  );

  caricaPost();
  caricaPendingPosts();

  /*
   * Con Buffer attivo lo spotted approvato va anche in coda al canale
   * Instagram: la card viene disegnata qui, il Worker la passa a
   * Buffer. Se Buffer non è collegato la chiamata non fa nulla, quindi
   * un errore non deve bloccare l'approvazione.
   */
  try {
    const { canvas } = await creaImmagineSpotted(
      { text: datiDaPubblicare.text },
      0,
      "instagram"
    );

    await accodaSpottedSuBuffer({
      postId: postIdPubblicato,
      caption: creaCaptionInstagram(
        datiDaPubblicare.text,
        instagramHashtags
      ),
      immagineBase64: esportaJpeg(canvas)
    });
  } catch (erroreBuffer) {
    console.warn(
      "Spotted non messo in coda su Buffer:",
      erroreBuffer
    );
  }

  return { postId: postIdPubblicato };
};

/*
 * Approva o rifiuta uno spotted per la lista «📸 Instagram».
 * L'approvazione lo rende visibile anche nella pagina di Muse.
 * Possono farlo admin e moderatori.
 */
const aggiornaSpottedInstagram = async (post, azione) => {
  if (!puoModerare || !post?.id) return;

  const adesso = new Date().toISOString();
  const da = savedNickname || user?.displayName || "Staff";
  const approvato = azione === "approva";

  const campi = {
    instagramStato: approvato ? "approvato" : "rifiutato",
    instagramApprovatoIl: approvato ? adesso : "",
    instagramApprovatoDa: approvato ? da : "",
    instagramRifiutatoIl: approvato ? "" : adesso,
    instagramRifiutatoDa: approvato ? "" : da,
    museApprovato: approvato,
    museApprovatoIl: approvato ? adesso : "",
    museApprovatoDa: approvato ? da : ""
  };

  await updateDoc(doc(db, "posts", post.id), campi);

  setPosts((correnti) =>
    correnti.map((voce) =>
      voce.id === post.id ? { ...voce, ...campi } : voce
    )
  );
};

const approvaPostInstagram = async (post) => {
  try {
    await aggiornaSpottedInstagram(post, "approva");
  } catch (erroreInstagram) {
    console.error(
      "Approvazione spotted per Instagram non riuscita:",
      erroreInstagram
    );
    throw new Error(
      "Non è stato possibile approvare lo spotted. Riprova."
    );
  }
};

const rifiutaPostInstagram = async (post) => {
  try {
    await aggiornaSpottedInstagram(post, "rifiuta");
  } catch (erroreInstagram) {
    console.error(
      "Rifiuto spotted per Instagram non riuscito:",
      erroreInstagram
    );
    throw new Error(
      "Non è stato possibile rifiutare lo spotted. Riprova."
    );
  }
};

const rifiutaPost = async (id) => {

  const postDaRifiutare = pendingPosts.find(
    (p) => p.id === id
  );

  // Se è uno spotted rimosso dalla community, cancello anche
  // commenti e like collegati al post originale
  if (postDaRifiutare?.originalId) {

    const idOriginale = postDaRifiutare.originalId;

    const commentiSnapshot = await getDocs(
      collection(db, "comments")
    );

    for (const commento of commentiSnapshot.docs) {

      if (commento.data().postId === idOriginale) {

        await deleteDoc(
          doc(db, "comments", commento.id)
        );

      }

    }

    const likeSnapshot = await getDocs(
      collection(db, "likes")
    );

    for (const like of likeSnapshot.docs) {

      if (like.data().postId === idOriginale) {

        await deleteDoc(
          doc(db, "likes", like.id)
        );

      }

    }

  }

  if (
    postDaRifiutare &&
    postDaRifiutare.type !== "moderatorRequest"
  ) {

    try {
      await addDoc(
        collection(db, "pendingRifiutati"),
        {
          ...postDaRifiutare,
          rifiutatoIl: new Date().toISOString(),
          rifiutatoMs: Date.now(),
          rifiutatoDa: savedNickname || ""
        }
      );
    } catch (erroreMemoria) {
      console.warn(
        "Pending rifiutato non archiviato:",
        erroreMemoria
      );
    }

  }

  await deleteDoc(
    doc(db, "pendingPosts", id)
  );

  await salvaLog(
    postDaRifiutare?.type === "moderatorRequest"
      ? "Rifiuta proposta moderatore"
      : postDaRifiutare?.tipo === "segnalazione-admin"
      ? "Archivia segnalazione amministratori"
      : "Rifiuta spotted",
    id
  );

  caricaPendingPosts();
  caricaCommenti();
  caricaLike();

};/*
 * Il commento compare subito nella lista, il campo si svuota e il
 * salvataggio parte in background: niente attese prima di scrivere
 * il commento successivo e niente ricaricamento di tutti i commenti.
 */
const inviaCommento = async (postId) => {

  const testo =
    commentInputs[postId] || "";

  if (!testo.trim()) {
    return;
  }

  const idTemporaneo = `temp-comment-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 9)}`;
  const commentoOttimistico = {
    id: idTemporaneo,
    postId: postId,
    userId: user.uid,
    nickname: savedNickname || user?.displayName || "Utente",
    text: testo,
    createdAt: new Date().toISOString()
  };

  setCommentInputs((correnti) => ({
    ...correnti,
    [postId]: ""
  }));
  setComments((correnti) => [
    ...correnti,
    commentoOttimistico
  ]);

  try {
    let nicknameUtente = savedNickname;

    if (!nicknameUtente) {
      const userDoc = await getDoc(
        doc(db, "users", user.uid)
      );

      nicknameUtente =
        userDoc.data()?.nickname || "";
    }

    const commentoRef = await addDoc(
      collection(db, "comments"),
      {

        postId: postId,
        userId: user.uid,
        nickname: nicknameUtente,
        text: testo,
        createdAt: new Date().toISOString()
      }
    );

    setComments((correnti) =>
      correnti.map((commento) =>
        commento.id === idTemporaneo
          ? {
              ...commento,
              id: commentoRef.id,
              nickname:
                nicknameUtente || commento.nickname
            }
          : commento
      )
    );

    registraEvento({
      azione: "Nuovo commento",
      dettaglio: testo.slice(0, 200),
      autore: nicknameUtente || "Utente",
      autoreId: user.uid,
      categoria: "community"
    });

    /*
     * Le notifiche le manda il Worker: il browser di chi commenta non
     * puo' leggere i profili degli altri utenti (le regole Firestore lo
     * vietano) e quindi non sa chi segue lo spotted ne' chi ha attivo
     * l'avviso per i commenti. L'ID del commento rende la notifica unica.
     */
    notificaAttivitaPost({
      type: "comment",
      postId,
      eventId: commentoRef.id,
      testo
    }).catch((erroreNotifica) => {
      console.warn(
        "Commento salvato, notifica non inviata:",
        erroreNotifica
      );
    });
  } catch (errore) {
    console.error(
      "Commento non inviato:",
      errore
    );

    setComments((correnti) =>
      correnti.filter(
        (commento) => commento.id !== idTemporaneo
      )
    );

    setCommentInputs((correnti) => ({
      ...correnti,
      [postId]: correnti[postId] || testo
    }));

    alert(
      "Non è stato possibile inviare il commento. Riprova."
    );
  }
};

/*
 * Like immediato: lo stato locale cambia subito (il cuore si accende
 * senza aspettare il server), poi il salvataggio, la notifica e
 * l'eventuale sblocco della proposta gruppo avvengono in background.
 * Se il salvataggio fallisce lo stato locale torna indietro.
 */
const toggleLike = async (postId) => {

  if (!user) return;

  const likeEsistente = likes.find(
    (like) =>
      like.postId === postId &&
      like.userId === user.uid
  );

  if (likeEsistente) {

    setLikes((correnti) =>
      correnti.filter(
        (like) => like.id !== likeEsistente.id
      )
    );

    /*
     * Like ancora in salvataggio: si segna come annullato e, quando
     * addDoc finisce, il documento viene tolto senza mandare notifiche.
     */
    if (String(likeEsistente.id).startsWith("temp-like-")) {
      likeDaAnnullareRef.current.add(likeEsistente.id);
      return;
    }

    deleteDoc(
      doc(db, "likes", likeEsistente.id)
    ).catch((errore) => {
        console.error(
          "Like non rimosso:",
          errore
        );

        setLikes((correnti) =>
          correnti.some(
            (like) => like.id === likeEsistente.id
          )
            ? correnti
            : [...correnti, likeEsistente]
        );
      });

    return;
  }

  const likeTemporaneo = {
    id: `temp-like-${user.uid}-${postId}-${Date.now()}`,
    postId,
    userId: user.uid,
    nickname: savedNickname || ""
  };

  setLikes((correnti) => [
    ...correnti,
    likeTemporaneo
  ]);

  try {
    const likeRef = await addDoc(
      collection(db, "likes"),
      {
        postId: postId,
        userId: user.uid,
        nickname: savedNickname || ""
      }
    );

    /*
     * Il like è stato annullato mentre si salvava: si elimina il
     * documento appena creato e non si manda nessuna notifica.
     */
    if (likeDaAnnullareRef.current.has(likeTemporaneo.id)) {
      likeDaAnnullareRef.current.delete(likeTemporaneo.id);

      await deleteDoc(
        doc(db, "likes", likeRef.id)
      ).catch((errore) => {
        console.error("Like annullato non rimosso:", errore);
      });

      setLikes((correnti) =>
        correnti.filter(
          (like) => like.id !== likeRef.id
        )
      );

      return;
    }

    registraEvento({
      azione: "Like a uno spotted",
      dettaglio: posts.find((p) => p.id === postId)?.text?.slice(0, 120) || "",
      autore: savedNickname || "Utente",
      autoreId: user.uid,
      categoria: "community"
    });

    setLikes((correnti) => {
      const giaPresente = correnti.some(
        (like) => like.id === likeRef.id
      );

      if (giaPresente) {
        return correnti.filter(
          (like) => like.id !== likeTemporaneo.id
        );
      }

      return correnti.map((like) =>
        like.id === likeTemporaneo.id
          ? { ...like, id: likeRef.id }
          : like
      );
    });

    /*
     * Nessuna rilettura della collezione qui: il like locale è già
     * quello giusto, e un getDocs lento poteva sovrascriverlo con uno
     * snapshot precedente facendo tornare il cuore bianco un istante.
     */

    /*
     * Come per i commenti: seguaci e preferenze le legge il Worker, e
     * l'ID del like impedisce che la stessa notifica parta due volte.
     */
    notificaAttivitaPost({
      type: "like",
      postId,
      eventId: likeRef.id
    }).catch((erroreNotifica) => {
      console.warn(
        "Like salvato, notifica non inviata:",
        erroreNotifica
      );
    });

    const postDaControllare = posts.find(
      (p) => p.id === postId
    );

    if (
      postDaControllare &&
      postDaControllare.type ===
        "groupProposal" &&
      !postDaControllare.unlockedAt
    ) {
      const totaleLike =
        likes.filter(
          (like) => like.postId === postId
        ).length + 1;

      const obiettivo = Math.max(
        3,
        Number(
          postDaControllare.requiredLikes
        ) || 10
      );

      if (totaleLike >= obiettivo) {
        sbloccaPropostaGruppo(postId);
      }
    }
  } catch (errore) {
    console.error(
      "Like non salvato:",
      errore
    );

    setLikes((correnti) =>
      correnti.filter(
        (like) => like.id !== likeTemporaneo.id
      )
    );

    alert(
      "Non è stato possibile registrare il like. Riprova."
    );
  }

};

/*
 * Come per il like: il campanello cambia subito e il salvataggio avviene
 * dopo, con ripristino dello stato se Firestore rifiuta.
 */
const toggleFollowPost = async (
  postId
) => {
  if (!user || followRequestInProgress[postId]) return;

  setFollowRequestInProgress((current) => ({
    ...current,
    [postId]: true
  }));

  const esistente = postFollowers.find(
    (follower) =>
      follower.postId === postId &&
      follower.userId === user.uid
  );

  if (esistente) {
    setPostFollowers((current) =>
      current.filter(
        (follower) => follower.id !== esistente.id
      )
    );

    deleteDoc(
      doc(db, "postFollowers", esistente.id)
    ).catch((errore) => {
      console.error(
        "Follow non rimosso:",
        errore
      );

      setPostFollowers((current) =>
        current.some(
          (follower) => follower.id === esistente.id
        )
          ? current
          : [...current, esistente]
      );
    });
  } else {
    const followerTemporaneo = {
      id: `temp-follow-${user.uid}-${postId}-${Date.now()}`,
      postId,
      userId: user.uid
    };

    setPostFollowers((current) => [
      ...current,
      followerTemporaneo
    ]);

    addDoc(
      collection(db, "postFollowers"),
      {
        postId,
        userId: user.uid,
        createdAt: new Date().toISOString()
      }
    )
      .then((followerRef) => {
        setPostFollowers((current) =>
          current.map((follower) =>
            follower.id === followerTemporaneo.id
              ? {
                  id: followerRef.id,
                  postId,
                  userId: user.uid
                }
              : follower
          )
        );
      })
      .catch((errore) => {
        console.error(
          "Follow non salvato:",
          errore
        );

        setPostFollowers((current) =>
          current.filter(
            (follower) =>
              follower.id !== followerTemporaneo.id
          )
        );
      });
  }

  setFollowRequestInProgress((current) => ({
    ...current,
    [postId]: false
  }));
};

const segnalaPost = async (postId) => {
  if (!user) {
    alert("Devi essere registrato.");
    return;
  }

  try {
    const postRef = doc(
      db,
      "posts",
      postId
    );

    const postSnap =
      await getDoc(postRef);

    if (!postSnap.exists()) {
      alert(
        "Questo spotted non è più disponibile."
      );
      return;
    }

    const dati = postSnap.data();

    const segnalatoriAttuali =
      Array.isArray(dati.reportedBy)
        ? dati.reportedBy
        : [];

    const giaSegnalato =
      segnalatoriAttuali.includes(
        user.uid
      );

    /*
     * Se l'utente aveva già segnalato il post,
     * una seconda pressione rimuove la segnalazione.
     */
    if (giaSegnalato) {
      const nuoviSegnalatori =
        segnalatoriAttuali.filter(
          (uid) => uid !== user.uid
        );

      await updateDoc(postRef, {
        reports:
          nuoviSegnalatori.length,
        reportedBy:
          nuoviSegnalatori
      });

      await caricaPost();

      return;
    }

    const conferma =
      window.confirm(
        "Vuoi davvero segnalare questo spotted?"
      );

    if (!conferma) {
      return;
    }

    const nuoviSegnalatori = [
      ...segnalatoriAttuali,
      user.uid
    ];

    const nuoviReport =
      nuoviSegnalatori.length;

    /*
     * Finché non si raggiungono 3 segnalazioni,
     * aggiorniamo soltanto il documento pubblico.
     */
    if (nuoviReport < 3) {
      await updateDoc(postRef, {
        reports: nuoviReport,
        reportedBy:
          nuoviSegnalatori
      });

      await notificaAmministratori({
        type: "report",
        title: "🚩 Nuova segnalazione",
        body: (dati.text || "Uno spotted è stato segnalato.").slice(0, 240),
        postId,
        inviaPush: true
      });

      await caricaPost();

      alert(
        "Segnalazione registrata."
      );

      return;
    }

    /*
     * Alla terza segnalazione, lo spotted viene
     * prima copiato in pendingPosts.
     *
     * Il contatore pubblico va portato a 3 prima della cancellazione:
     * la regola Firestore permette il delete solo se
     * resource.data.reports >= 3, e con il documento ancora a 2 la
     * rimozione veniva rifiutata lasciando online uno spotted che era
     * gia' finito in moderazione.
     */
    await updateDoc(postRef, {
      reports: nuoviReport,
      reportedBy:
        nuoviSegnalatori
    });

    const pendingRef = await addDoc(
      collection(db, "pendingPosts"),
      {
        ...dati,
        status: "pending",
        reports: nuoviReport,
        reportedBy:
          nuoviSegnalatori,
        flagReason:
          "Segnalato dalla community",
        originalId: postId,
        movedToModerationAt:
          new Date().toISOString()
      }
    );

    console.log(
      "Post segnalato spostato in pending:",
      pendingRef.id
    );

    /*
     * Eliminiamo il post pubblico soltanto dopo
     * averlo copiato correttamente in pendingPosts.
     */
    await deleteDoc(postRef);

    /*
     * La notifica della rimozione la manda il Worker: ha il lucchetto
     * anti-duplicati su pushDispatches e conosce le preferenze degli
     * admin. Lo spotted pubblico non esiste piu', quindi la notifica
     * resta un avviso di moderazione senza collegamento a una card.
     */
    notificaPostSegnalato(pendingRef.id).catch(
      (erroreNotifica) => {
        console.warn(
          "Spotted rimosso, notifica agli admin non inviata:",
          erroreNotifica
        );
      }
    );

    await caricaPost();

    if (isAdmin) {
      await caricaPendingPosts();
    }

    alert(
      "Lo spotted ha raggiunto 3 segnalazioni ed è stato inviato alla moderazione."
    );
  } catch (errore) {
    console.error(
      "Errore durante la segnalazione:",
      errore
    );

    alert(
      "Non è stato possibile registrare la segnalazione."
    );
  }
};


const eliminaPost = async (postId) => {

  const conferma = window.confirm(
    "Vuoi davvero eliminare questo spotted?"
  );

  if (!conferma) return;

  const commentiSnapshot = await getDocs(
    collection(db, "comments")
  );

  for (const commento of commentiSnapshot.docs) {

    const dati = commento.data();

    if (dati.postId === postId) {

      await deleteDoc(
        doc(
          db,
          "comments",
          commento.id
        )
      );

    }

  }

  const likeSnapshot = await getDocs(
    collection(db, "likes")
  );

  for (const like of likeSnapshot.docs) {

    const dati = like.data();

    if (dati.postId === postId) {

      await deleteDoc(
        doc(
          db,
          "likes",
          like.id
        )
      );

    }

  }

  await deleteDoc(
    doc(db, "posts", postId)
  );

  caricaPost();
  caricaCommenti();
  caricaLike();
};

const eliminaTuttiPost = async () => {
  if (!isAdmin || eliminazioneTuttiSpotted) return;

  const conferma = window.confirm(
    "Vuoi davvero eliminare tutti gli spotted pubblicati? L'operazione non si può annullare."
  );

  if (!conferma) return;

  setEliminazioneTuttiSpotted(true);

  try {
    const postsSnapshot = await getDocs(
      query(
        collection(db, "posts"),
        where("status", "==", "published")
      )
    );
    const ids = new Set(
      postsSnapshot.docs.map((documento) => documento.id)
    );

    const [commentiSnapshot, likeSnapshot] =
      await Promise.all([
        getDocs(collection(db, "comments")),
        getDocs(collection(db, "likes"))
      ]);

    const operazioni = [];

    commentiSnapshot.forEach((commento) => {
      if (ids.has(commento.data().postId)) {
        operazioni.push(
          deleteDoc(doc(db, "comments", commento.id))
        );
      }
    });

    likeSnapshot.forEach((like) => {
      if (ids.has(like.data().postId)) {
        operazioni.push(
          deleteDoc(doc(db, "likes", like.id))
        );
      }
    });

    postsSnapshot.forEach((documento) => {
      operazioni.push(
        deleteDoc(doc(db, "posts", documento.id))
      );
    });

    await Promise.all(operazioni);

    setPosts([]);
    setPostVisibili(10);
    setAltriPostDisponibili(false);
    ultimoPostLettoRef.current = null;
    postIdsCaricatiRef.current = [];
    setPostIdsCaricati([]);

    await salvaLog(
      "Elimina tutti gli spotted",
      `${ids.size} spotted pubblicati`
    );

    await caricaPost();
    caricaCommenti();
    caricaLike();

    alert(`Eliminati ${ids.size} spotted pubblicati.`);
  } catch (errore) {
    console.error(
      "Eliminazione di tutti gli spotted non riuscita:",
      errore
    );
    alert(
      "Non è stato possibile eliminare tutti gli spotted. Riprova."
    );
  } finally {
    setEliminazioneTuttiSpotted(false);
  }
};
const logout = async () => {

  await signOut(auth);

  setUser(null);

  setSavedNickname("");

  setIsAdmin(false);
  setRuolo("user");

  setPassoNotifiche(false);
  setMessaggioPushOnboarding("");
  setPushOnboardingFallita(false);

};
const cambiaRuolo = async (uid, nuovoRuolo) => {
  if (!isAdmin || !uid) return false;

  const ruoliConsentiti = [
    "user",
    "collaboratore",
    "moderatore",
    "muse"
  ];

  if (!ruoliConsentiti.includes(nuovoRuolo)) {
    return false;
  }

  try {
    await updateDoc(doc(db, "users", uid), {
      role: nuovoRuolo
    });

    setUtenti((correnti) =>
      correnti.map((utente) =>
        (utente.id || utente.uid) === uid
          ? { ...utente, role: nuovoRuolo }
          : utente
      )
    );

    registraEvento({
      azione: "Cambio ruolo",
      dettaglio: `${uid} → ${nuovoRuolo}`,
      autore: savedNickname || "Admin",
      autoreId: user?.uid || "",
      categoria: "admin"
    });

    return true;
  } catch (errore) {
    console.error("Cambio ruolo non riuscito:", errore);
    alert("Non è stato possibile cambiare il ruolo.");
    return false;
  }
};
const toggleBan = async (
  uid,
  statoAttuale
) => {

  await updateDoc(
    doc(db, "users", uid),
    {
      banned: !statoAttuale
    }
  );
await salvaLog(
  statoAttuale
    ? "Sblocco utente"
    : "Ban utente",
  uid
);
};

const toggleApprovalPosts =
async () => {

  await salvaImpostazioneGenerale({
    approvalEnabledPosts: !approvalEnabledPosts
  });

  setApprovalEnabledPosts(
    !approvalEnabledPosts
  );

};

const toggleApprovalGroups =
async () => {

  await salvaImpostazioneGenerale({
    approvalEnabledGroups: !approvalEnabledGroups
  });

  setApprovalEnabledGroups(
    !approvalEnabledGroups
  );

};

const toggleApprovalPhotos =
async () => {

  await salvaImpostazioneGenerale({
    approvalEnabledPhotos: !approvalEnabledPhotos
  });

  setApprovalEnabledPhotos(
    !approvalEnabledPhotos
  );

};

const toggleApprovazioneEventiDrive = async () => {

  await salvaImpostazioneGenerale({
    approvazioneAutomaticaEventiDrive:
      !approvazioneEventiDrive
  });

  setApprovazioneEventiDrive(!approvazioneEventiDrive);

};

const toggleApprovazioneEventiCollaboratori = async () => {

  await salvaImpostazioneGenerale({
    approvazioneAutomaticaEventiCollaboratori:
      !approvazioneEventiCollaboratori
  });

  setApprovazioneEventiCollaboratori(
    !approvazioneEventiCollaboratori
  );

};

const toggleInstagramAutoSpotted =
async () => {
  if (!isAdmin) return;

  try {
    await salvaImpostazioneGenerale({
      instagramAutoSpotted: !instagramAutoSpotted
    });

    setInstagramAutoSpotted((valore) => !valore);
  } catch (erroreToggle) {
    console.error(
      "Impostazione Instagram degli spotted non salvata:",
      erroreToggle
    );
    alert(
      "Non è stato possibile salvare l'impostazione. Riprova."
    );
  }
};

const toggleInstagramAutoEventi =
async () => {
  if (!isAdmin) return;

  try {
    await salvaImpostazioneGenerale({
      instagramAutoEventi: !instagramAutoEventi
    });

    setInstagramAutoEventi((valore) => !valore);
  } catch (erroreToggle) {
    console.error(
      "Impostazione Instagram degli eventi non salvata:",
      erroreToggle
    );
    alert(
      "Non è stato possibile salvare l'impostazione. Riprova."
    );
  }
};

const salvaInstagramHashtags = async (
  valore
) => {

  const hashtags = String(
    valore || ""
  ).trim();

  await salvaImpostazioneGenerale({
    instagramHashtags: hashtags
  });

  setInstagramHashtags(hashtags);

};

/*
 * Blocca o riapre il sito. La conferma evita di chiudere fuori tutti
 * per un tocco sbagliato; gli admin restano dentro comunque.
 */
const toggleManutenzione = async () => {
  if (manutenzioneInCorso) return;

  const nuovo = !manutenzioneAttiva;

  if (
    nuovo &&
    !window.confirm(
      "Bloccare ora l'accesso al sito? Solo gli admin potranno entrare."
    )
  ) {
    return;
  }

  setManutenzioneInCorso(true);

  try {
    await setDoc(
      doc(db, "settings", "manutenzione"),
      {
        attivo: nuovo,
        messaggio: messaggioManutenzione || "",
        aggiornatoIl: new Date().toISOString(),
        aggiornatoDa: user?.uid || null
      },
      { merge: true }
    );

    setManutenzioneAttiva(nuovo);

    registraEvento({
      azione: nuovo
        ? "Manutenzione attivata"
        : "Manutenzione disattivata",
      dettaglio: messaggioManutenzione || "",
      autore: savedNickname || "Admin",
      autoreId: user?.uid || "",
      categoria: "admin"
    });
  } catch (erroreManutenzione) {
    console.error(
      "Manutenzione non aggiornata:",
      erroreManutenzione
    );

    window.alert(
      "Non è stato possibile cambiare lo stato del sito. Riprova."
    );
  } finally {
    setManutenzioneInCorso(false);
  }
};

/*
 * Salvataggio automatico: ogni interruttore e ogni scelta del
 * riepilogo scrivono subito il proprio campo sul profilo. Niente
 * pulsante "Salva preferenze".
 */
const salvaPreferenzeNotifiche = async (cambiamenti) => {
  if (!user) return;

  try {
    await setDoc(
      doc(db, "users", user.uid),
      {
        ...cambiamenti,
        notificheImpostate: true,

        ...(isAdmin && {
          adminNotificationsConfigured: true
        })
      },
      { merge: true }
    );
  } catch (erroreSalvataggio) {
    console.error(
      "Preferenze notifiche non salvate:",
      erroreSalvataggio
    );
  }
};

const cambiaNewsletter = (valore) => {
  setNewsletter(valore);
  salvaPreferenzeNotifiche({ newsletter: valore });
};

const cambiaNotifyNewUsers = (valore) => {
  setNotifyNewUsers(valore);
  salvaPreferenzeNotifiche({ notifyNewUsers: valore });
};

const cambiaNotifyServiceNotices = (valore) => {
  setNotifyServiceNotices(valore);
  salvaPreferenzeNotifiche({ notifyServiceNotices: valore });
};

const cambiaNotifyModules = (valore) => {
  setNotifyModules(valore);
  salvaPreferenzeNotifiche({ notifyModules: valore });
};

const cambiaNotifyPending = (valore) => {
  setNotifyPending(valore);
  salvaPreferenzeNotifiche({ notifyPending: valore });
};

const cambiaNotifyReports = (valore) => {
  setNotifyReports(valore);
  salvaPreferenzeNotifiche({ notifyReports: valore });
};

const cambiaNotifyNewPosts = (valore) => {
  setNotifyNewPosts(valore);
  salvaPreferenzeNotifiche({ notifyNewPosts: valore });
};

const cambiaNotifyAllComments = (valore) => {
  setNotifyAllComments(valore);
  salvaPreferenzeNotifiche({ notifyAllComments: valore });
};

const cambiaNotifyAllLikes = (valore) => {
  setNotifyAllLikes(valore);
  salvaPreferenzeNotifiche({ notifyAllLikes: valore });
};

const cambiaNotifyGroupMessages = (valore) => {
  setNotifyGroupMessages(valore);
  salvaPreferenzeNotifiche({ notifyGroupMessages: valore });
};

const cambiaNotifyGroupProposals = (valore) => {
  setNotifyGroupProposals(valore);
  salvaPreferenzeNotifiche({ notifyGroupProposals: valore });
};

const cambiaNotifyUsageAlerts = (valore) => {
  setNotifyUsageAlerts(valore);
  salvaPreferenzeNotifiche({ notifyUsageAlerts: valore });
};

/* Vecchio "Salva preferenze" rimosso: ogni scelta salva da sola. */

const aggiungiParolaVietata =
async () => {

  if (!nuovaParola.trim()) {
    return;
  }

const esisteGia =
  paroleVietate.some(
    (parola) =>
      parola.word.toLowerCase() ===
      nuovaParola.toLowerCase()
  );

if (esisteGia) {

  alert(
    "Questa parola è già presente."
  );

  return;
}

  await addDoc(
    collection(db, "bannedWords"),
    {
      word:
        nuovaParola.toLowerCase()
    }
  );

  registraEvento({
    azione: "Parola vietata aggiunta",
    dettaglio: nuovaParola.toLowerCase(),
    autore: savedNickname || "Admin",
    autoreId: user?.uid || "",
    categoria: "admin"
  });

  setNuovaParola("");

  caricaParoleVietate(true);

};

const eliminaParolaVietata =
async (id) => {

  await deleteDoc(
    doc(
      db,
      "bannedWords",
      id
    )
  );

  registraEvento({
    azione: "Parola vietata eliminata",
    dettaglio: id,
    autore: savedNickname || "Admin",
    autoreId: user?.uid || "",
    categoria: "admin"
  });

  caricaParoleVietate(true);

};
const salvaLog = async (
  azione,
  target
) => {

  await addDoc(
    collection(db, "adminLogs"),
    {
      action: azione,
      target: target,
      admin: savedNickname,
      createdAt:
        new Date().toISOString()
    }
  );

  /* Ogni azione admin finisce anche nel registro generale. */
  registraEvento({
    azione,
    dettaglio: target || "",
    autore: savedNickname || "Admin",
    autoreId: user?.uid || "",
    categoria: "admin"
  });

};
const eliminaUtente = async (uid) => {

  const conferma = window.confirm(
    "Eliminare questo utente?"
  );

  if (!conferma) return;

  const eliminato = await runTransaction(db, async (transaction) => {
    const userRef = doc(db, "users", uid);
    const userSnap = await transaction.get(userRef);

    if (!userSnap.exists()) return false;

    transaction.delete(userRef);
    return true;
  });

  if (eliminato) {
    await richiediConteggioIscrittiAggiornato(true);
  }

  await salvaLog(
    "Elimina utente",
    uid
  );
};

const selezionaFoto = async (
  e,
  setFoto,
  limiteCaratteri = 900000,
  larghezzaMax = 800,
  qualita = 0.75
) => {

  const file = e.target.files[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("Seleziona un file immagine");
    return;
  }

  try {

    const base64 = await comprimiImmagine(
      file,
      larghezzaMax,
      qualita
    );

    if (base64.length > limiteCaratteri) {
      alert("Immagine troppo pesante, scegline un'altra");
      return;
    }

    setFoto(base64);

  } catch (error) {
    console.error(error);
    alert("Impossibile caricare l'immagine");
  }
};

/*
 * Foto o video dello spotted: la foto resta leggera dentro il documento
 * del post; il video va su Supabase Storage tramite il Worker. Stesse
 * regole della foto: funziona anche senza account.
 */
const selezionaMediaSpotted = async (evento) => {
  const file = evento.target.files?.[0];

  if (!file) return;

  setCaricamentoFotoSpotted(true);

  try {
    if (eVideo(file)) {
      const url = await caricaVideo(file);
      setSpottedVideo(url);
      setSpottedFoto("");
      return;
    }

    if (!String(file.type || "").startsWith("image/")) {
      alert("Scegli una foto o un video");
      return;
    }

    const base64 = await comprimiImmagine(file, 900, 0.7);

    if (base64.length > 600000) {
      alert("Immagine troppo pesante, scegline un'altra");
      return;
    }

    setSpottedFoto(base64);
    setSpottedVideo("");
  } catch (erroreMedia) {
    console.error(
      "Errore caricamento media spotted:",
      erroreMedia
    );
    alert(
      erroreMedia?.message || "Impossibile caricare il file"
    );
  } finally {
    setCaricamentoFotoSpotted(false);
    evento.target.value = "";
  }
};

const aggiungiGruppo = async () => {

  if (!nomeGruppo.trim()) return;

  await addDoc(
    collection(db, "groups"),
    {
      name: nomeGruppo,
      description: descrizioneGruppo,
      photo: fotoGruppo,
      links: linkGruppo
        .split(",")
        .map((l) => l.trim()),
      retentionGiorni:
        Number(eliminazioneGruppo) || 0,
      createdAt:
        new Date().toISOString()
    }
  );

  setNomeGruppo("");
  setDescrizioneGruppo("");
  setFotoGruppo("");
  setLinkGruppo("");
  setEliminazioneGruppo("7");

  caricaGruppi();

  alert("Gruppo aggiunto");
};

const eliminaGruppo = async (id) => {

  const conferma = window.confirm(
    "Vuoi eliminare questo gruppo?"
  );

  if (!conferma) return;

  await deleteDoc(
    doc(db, "groups", id)
  );

  setGruppoChatAperto((corrente) =>
    corrente && corrente.id === id ? null : corrente
  );

  caricaGruppi();

};

const salvaModificaGruppo = async () => {

  if (!gruppoInModifica) return;

  await updateDoc(
    doc(db, "groups", gruppoInModifica),
    {
      name: nomeGruppoEdit,
      description: descrizioneGruppoEdit,
      photo: fotoGruppoEdit,
      links: linkGruppoEdit
        .split(",")
        .map((l) => l.trim()),
      retentionGiorni:
        Number(eliminazioneGruppoEdit) || 0
    }
  );

  setGruppoInModifica(null);

  caricaGruppi();

  alert("Gruppo aggiornato");

};

const caricaGruppi = async () => {

  const snapshot = await getDocs(
    collection(db, "groups")
  );

  const lista = [];

  snapshot.forEach((docu) => {
    lista.push({
      id: docu.id,
      ...docu.data()
    });
  });

  setGruppi(lista);
};

/*
 * Entrare in un gruppo permanente: crea il documento da membro, scrive
 * il messaggio di ingresso e apre la chat. Da quel momento il gruppo
 * compare nella lista «Chat dei gruppi» del Direct.
 */
const entraNelGruppoPermanente = async (gruppo) => {
  if (!user) {
    alert("Accedi per entrare nel gruppo.");
    return;
  }

  if (gruppiIscritti[gruppo.id]) {
    setGruppoChatAperto(gruppo);
    return;
  }

  const nome =
    savedNickname || user.displayName || "Utente";

  try {
    const ingresso = await entraGruppoChat({
      groupId: gruppo.id
    });

    setGruppiIscritti((correnti) => ({
      ...correnti,
      [gruppo.id]: true
    }));

    if (ingresso?.nuovo && ingresso.eventId) {
      notificaMessaggioGruppo({
        postId: gruppo.id,
        eventId: ingresso.eventId,
        tipo: "ingresso",
        nome
      }).catch((erroreNotifica) => {
        console.warn(
          "Ingresso nel gruppo, notifica non inviata:",
          erroreNotifica
        );
      });
    }

    setGruppoChatAperto(gruppo);
  } catch (errore) {
    console.error(
      "Ingresso nel gruppo non riuscito:",
      errore
    );
    alert("Non è stato possibile entrare nel gruppo. Riprova.");
  }
};

/*
 * Quando l'admin salva le impostazioni di un gruppo dalla chat,
 * rilegge gruppi e post per aggiornare nomi e foto in tutta l'app.
 */
useEffect(() => {
  const aggiornaGruppi = () => {
    caricaGruppi();
    caricaPost();
  };

  window.addEventListener(
    "spotted-gruppi-aggiornati",
    aggiornaGruppi
  );

  return () =>
    window.removeEventListener(
      "spotted-gruppi-aggiornati",
      aggiornaGruppi
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

/*
 * Iscrizioni ai gruppi permanenti: tengono aggiornati il pulsante
 * «Entra nel gruppo» e la lista delle chat del Direct.
 */
useEffect(() => {
  if (!user || gruppi.length === 0) {
    setGruppiIscritti({});
    return undefined;
  }

  let attivo = true;

  const ascolti = gruppi.map((gruppo) =>
    onSnapshot(
      doc(db, "groupChats", gruppo.id, "members", user.uid),
      (snapshot) => {
        if (!attivo) return;

        const dentro = snapshot.exists();

        setGruppiIscritti((correnti) => {
          if (Boolean(correnti[gruppo.id]) === dentro) {
            return correnti;
          }

          return { ...correnti, [gruppo.id]: dentro };
        });
      },
      (erroreGruppo) => {
        console.warn(
          "Stato del gruppo non leggibile:",
          gruppo.id,
          erroreGruppo
        );
      }
    )
  );

  return () => {
    attivo = false;
    ascolti.forEach((annulla) => annulla());
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [gruppi, user?.uid]);

/*
 * Chi arriva da Affitto Bologna con ?chat=affitto-bologna apre
 * direttamente il gruppo AFFITTO BOLOGNA (o la sua schermata di
 * ingresso, se non è ancora membro).
 */
useEffect(() => {
  if (!chatDaLink || !user || !savedNickname || onboardingInCorso) {
    return;
  }

  const gruppo = gruppi.find(
    (voce) =>
      String(voce.id) === GRUPPO_AFFITTO_ID ||
      /^affitto\s+bologna$/i.test(String(voce.name || "").trim())
  );

  if (!gruppo) return;

  setGruppoChatAperto(gruppo);
  setChatDaLink("");

  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("chat");
    window.history.replaceState(
      {},
      "",
      url.pathname + url.search + url.hash
    );
  } catch (errore) {
    console.warn("Indirizzo chat non aggiornato:", errore);
  }
}, [
  chatDaLink,
  user,
  savedNickname,
  onboardingInCorso,
  gruppi
]);

useEffect(() => {

  if (!user) return;const notificheQuery = query(
  collection(db, "notifications"),
  where("userId", "==", user.uid)
);

const unsubscribe = onSnapshot(
  notificheQuery,
  (snapshot) => {

      const lista = [];

      snapshot.forEach((docu) => {

        const dati = docu.data();

        if (
          dati.userId === user.uid &&
          (!dati.adminOnly || isAdmin)
        ) {

          lista.push({
            id: docu.id,
            ...dati
          });

        }

      });

      lista.sort(
        (a, b) =>
          new Date(b.createdAt) -
          new Date(a.createdAt)
      );

      setNotifications(lista);

      setUnreadNotifications(
        lista.filter((n) => !n.read).length
      );
    },
    (error) => {
      console.error(
        "Errore listener notifiche:",
        error
      );
    }
  );

  return () => unsubscribe();

}, [user, isAdmin]);

/*
 * Comunicazioni di servizio: sono pubbliche, quindi il listener non
 * dipende dall'utente e la card compare anche a chi non ha fatto
 * l'accesso.
 */
useEffect(() => {
  const unsubscribe = onSnapshot(
    collection(db, "serviceNotices"),
    (snapshot) => {
      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      setComunicazioniServizio(lista);
    },
    (errore) => {
      console.error(
        "Errore listener comunicazioni di servizio:",
        errore
      );
    }
  );

  return () => unsubscribe();
}, []);

/*
 * Sondaggi, feedback e risposte: anche questi sono pubblici, cosi' la
 * card e i risultati si vedono senza accesso (le risposte no).
 */
useEffect(() => {
  const unsubscribeModuli = onSnapshot(
    collection(db, "serviceForms"),
    (snapshot) => {
      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      setModuliServizio(lista);
    },
    (errore) => {
      console.error(
        "Errore listener sondaggi/feedback:",
        errore
      );
    }
  );

  return () => unsubscribeModuli();
}, []);

/*
 * Le risposte ai moduli servono solo a chi ha fatto l'accesso (per i
 * risultati) e agli admin: chi non ha un account non le legge.
 */
useEffect(() => {
  if (!user || moduliServizio.length === 0) {
    setRisposteModuli([]);
    return undefined;
  }

  const unsubscribeRisposte = onSnapshot(
    collection(db, "formAnswers"),
    (snapshot) => {
      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      setRisposteModuli(lista);
    },
    (errore) => {
      console.error(
        "Errore listener risposte moduli:",
        errore
      );
    }
  );

  return () => unsubscribeRisposte();
}, [user, moduliServizio.length]);

/*
 * Richiesta di cambio nickname dell'utente collegato.
 *
 * Quando l'admin l'approva il Worker rinomina anche commenti e like: qui
 * basta allineare il nickname mostrato, così l'utente lo vede subito
 * senza dover uscire e rientrare.
 */
useEffect(() => {
  if (!user) {
    setRichiestaNickname(null);
    return undefined;
  }

  const richiesteQuery = query(
    collection(db, "nicknameRequests"),
    where("userId", "==", user.uid)
  );

  const unsubscribe = onSnapshot(
    richiesteQuery,
    (snapshot) => {
      const lista = snapshot.docs.map((docu) => ({
        id: docu.id,
        ...docu.data()
      }));

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      setRichiestaNickname(
        lista.find(
          (richiesta) =>
            richiesta.status === "pending"
        ) || null
      );

      const approvata = lista.find(
        (richiesta) =>
          richiesta.status === "approved"
      );

      if (
        approvata?.newNickname &&
        approvata.newNickname !==
          approvata.oldNickname
      ) {
        setSavedNickname((corrente) =>
          corrente === approvata.newNickname
            ? corrente
            : approvata.newNickname
        );
        setNickname((corrente) =>
          corrente === approvata.newNickname
            ? corrente
            : approvata.newNickname
        );
      }
    },
    (errore) => {
      console.error(
        "Errore listener richieste nickname:",
        errore
      );
    }
  );

  return () => unsubscribe();
}, [user]);

/*
 * Elenco delle richieste da approvare: lo vede solo l'admin.
 */
useEffect(() => {
  if (!puoModerare) {
    setRichiesteNickname([]);
    return undefined;
  }

  const unsubscribe = onSnapshot(
    collection(db, "nicknameRequests"),
    (snapshot) => {
      const lista = snapshot.docs
        .map((docu) => ({
          id: docu.id,
          ...docu.data()
        }))
        .filter(
          (richiesta) =>
            richiesta.status === "pending"
        );

      lista.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      setRichiesteNickname(lista);
    },
    (errore) => {
      console.error(
        "Errore listener richieste nickname admin:",
        errore
      );
    }
  );

  return () => unsubscribe();
}, [puoModerare]);

/*
 * Il feed e' una lista sola: comunicazioni di servizio e spotted stanno
 * insieme, ordinati per data. Cosi' una comunicazione non resta ancorata
 * in cima ma scende quando viene pubblicato uno spotted piu' recente, e
 * segue la stessa paginazione di “Mostra altri spotted”.
 */
const testoRicerca = ricercaSpotted.toLowerCase();

/*
 * Chi non ha fatto accesso vede al massimo gli ultimi 15 spotted: la
 * paginazione parte da 5 e si allarga di 5 alla volta, poi al posto di
 * “Mostra altri spotted” compare l'invito ad accedere.
 */
const LIMITE_SPOTTED_VISITATORI = 15;
const PASSO_SPOTTED_VISITATORI = 5;

const limiteSpotted = user
  ? postVisibili
  : Math.min(
      spottedVisitatoriVisibili,
      LIMITE_SPOTTED_VISITATORI
    );

const feed = [
  ...posts
    .filter((post) =>
      String(post.text || "")
        .toLowerCase()
        .includes(testoRicerca)
    )
    .map((post) => ({
      chiave: `post-${post.id}`,
      tipo: "post",
      createdAt: post.createdAt,
      post
    })),
  ...comunicazioniServizio.map(
    (comunicazione) => ({
      chiave: `comunicazione-${comunicazione.id}`,
      tipo: "comunicazione",
      createdAt: comunicazione.createdAt,
      comunicazione
    })
  ),
  ...moduliServizio.map((modulo) => ({
    chiave: `modulo-${modulo.id}`,
    tipo: "modulo",
    createdAt: modulo.createdAt,
    modulo
  }))
].sort(
  (a, b) =>
    new Date(b.createdAt || 0) -
    new Date(a.createdAt || 0)
);

const rispostaModuloUtente = (
  moduloId
) =>
  risposteModuli.find(
    (risposta) =>
      risposta.formId === moduloId &&
      user &&
      risposta.userId === user.uid
  ) || null;

const risposteDelModulo = (moduloId) =>
  risposteModuli.filter(
    (risposta) =>
      risposta.formId === moduloId
  );

const nonLette =
  notifications.filter(
    (n) => !n.read
  ).length;

const markAllNotificationsRead =
async () => {

  const daSegnare = notifications.filter(
    (n) => !n.read
  );

  await Promise.all(
    daSegnare.map((n) =>
      updateDoc(
        doc(
          db,
          "notifications",
          n.id
        ),
        {
          read: true
        }
      ).catch((errore) => {
        console.error(
          "Notifica non segnata come letta:",
          n.id,
          errore
        );
      })
    )
  );
};

/*
 * Apre uno spotted chiesto da una notifica: toglie la ricerca admin (che
 * altrimenti filtrerebbe la card), poi l'effect qui sotto scorre fino
 * ad essa e la evidenzia.
 */
const apriSpotted = (postId) => {
  if (!postId) return;

  setRicercaSpotted("");
  setSpottedDaAprire(String(postId));
};

/*
 * Link ?spotted=<id>: le push lo mettono nell'URL, cosi' il clic sulla
 * notifica apre l'app gia' sullo spotted giusto.
 */
useEffect(() => {
  const parametri = new URLSearchParams(
    window.location.search
  );

  const spottedDaUrl = parametri.get("spotted");

  if (spottedDaUrl) {
    setSpottedDaAprire(spottedDaUrl);
  }
}, []);

/*
 * Scorre fino allo spotted richiesto. Se e' oltre “Mostra altri spotted”
 * allarga prima l'elenco, altrimenti la card non esisterebbe nel DOM.
 */
useEffect(() => {
  if (!spottedDaAprire || feed.length === 0) {
    return;
  }

  const indice = feed.findIndex(
    (elemento) =>
      elemento.tipo === "post" &&
      elemento.post.id === spottedDaAprire
  );

  if (indice === -1) {
    return;
  }

  if (indice + 1 > postVisibili) {
    setPostVisibili(indice + 1);
    return;
  }

  /*
   * Il profilo sta sopra al feed e si allunga mentre arrivano notifiche
   * e iscritti: aspettare un solo istante farebbe perdere lo scroll,
   * perche' la card scende mentre la pagina si carica. Si ripete quindi
   * lo scroll per qualche secondo e si disattiva il ripristino
   * automatico della posizione fatto dal browser.
   */
  if ("scrollRestoration" in window.history) {
    window.history.scrollRestoration = "manual";
  }

  const identificatore = `post-${spottedDaAprire}`;

  scrollSpottedTimersRef.current.forEach(
    clearTimeout
  );
  scrollSpottedTimersRef.current = [];

  const vaiAllaCard = () => {
    const card = document.getElementById(
      identificatore
    );

    if (!card) return;

    const alto =
      card.getBoundingClientRect().top +
      window.scrollY -
      90;

    window.scrollTo({
      top: Math.max(alto, 0),
      behavior: "smooth"
    });

    card.classList.add("post-evidenziato");
  };

  [150, 500, 1000, 1700, 2600].forEach(
    (ritardo) => {
      scrollSpottedTimersRef.current.push(
        setTimeout(vaiAllaCard, ritardo)
      );
    }
  );

  scrollSpottedTimersRef.current.push(
    setTimeout(() => {
      document
        .getElementById(identificatore)
        ?.classList.remove(
          "post-evidenziato"
        );
    }, 8000)
  );

  setSpottedDaAprire("");

  if (window.history.replaceState) {
    window.history.replaceState(
      {},
      "",
      window.location.pathname
    );
  }
}, [feed, spottedDaAprire, postVisibili]);

/*
 * Sblocco di una proposta gruppo: segna lo sblocco e chiede al Worker di
 * avvisare tutti quelli che avevano messo like. Gli invii vanno a lotti,
 * quindi si ripete finche' il Worker dice che ce ne sono altri.
 */
const sbloccaPropostaGruppo = async (postId) => {
  try {
    await updateDoc(
      doc(db, "posts", postId),
      {
        unlockedAt: new Date().toISOString()
      }
    );

    caricaPost();
  } catch (errore) {
    console.error(
      "Sblocco del gruppo non salvato:",
      errore
    );

    return;
  }

  let cursore = "";

  for (let giro = 0; giro < 40; giro += 1) {
    let risultato = null;

    try {
      risultato = await notificaSbloccoGruppo({
        postId,
        cursor: cursore
      });
    } catch (errore) {
      console.warn(
        "Notifica di sblocco non inviata:",
        errore
      );

      return;
    }

    if (!risultato?.hasMore) return;

    cursore = risultato.nextCursor || "";

    if (!cursore) return;
  }
};

/*
 * L'utente chiede il cambio nickname: non viene applicato subito, deve
 * approvarlo un admin.
 */
const richiediCambioNickname = async (
  nuovoNickname
) => {
  if (!user) {
    return {
      error: "Devi effettuare l'accesso."
    };
  }

  if (richiestaNickname) {
    return {
      error:
        "Hai già una richiesta in attesa di approvazione."
    };
  }

  const pulito = String(
    nuovoNickname || ""
  ).trim();

  if (pulito.length < 3) {
    return {
      error:
        "Il nickname deve contenere almeno 3 caratteri."
    };
  }

  if (pulito.length > 30) {
    return {
      error:
        "Il nickname può contenere massimo 30 caratteri."
    };
  }

  if (pulito === savedNickname) {
    return {
      error: "È già il tuo nickname."
    };
  }

  try {
    const disponibilita =
      await verificaDisponibilitaUtente({
        nickname: pulito
      });

    if (disponibilita.nicknameDisponibile === false) {
      return {
        error:
          "Questo nickname è già in uso. Scegline un altro."
      };
    }
  } catch (erroreControllo) {
    console.warn(
      "Controllo nickname non riuscito:",
      erroreControllo
    );
  }

  setRichiestaNicknameInCorso(true);

  try {
    await addDoc(
      collection(db, "nicknameRequests"),
      {
        userId: user.uid,
        oldNickname: savedNickname || "",
        newNickname: pulito,
        status: "pending",
        createdAt: new Date().toISOString(),
        reviewedAt: null,
        reviewedBy: null
      }
    );

    registraEvento({
      azione: "Richiesta cambio nickname",
      dettaglio: `${savedNickname || "(vuoto)"} → ${pulito}`,
      autore: savedNickname || "Utente",
      autoreId: user.uid,
      categoria: "profilo"
    });

    return { success: true };
  } catch (errore) {
    console.error(
      "Richiesta cambio nickname non inviata:",
      errore
    );

    return {
      error:
        "Non è stato possibile inviare la richiesta. Riprova."
    };
  } finally {
    setRichiestaNicknameInCorso(false);
  }
};

const approvaRichiestaNickname = async (
  richiesta
) => {
  if (!puoModerare || !richiesta) return;

  if (
    !window.confirm(
      `Approvare il cambio da «${richiesta.oldNickname}» a «${richiesta.newNickname}»?`
    )
  ) {
    return;
  }

  try {
    const risultato = await approvaCambioNickname({
      requestId: richiesta.id
    });

    if (
      richiesta.userId === user?.uid &&
      risultato?.nickname
    ) {
      setNickname(risultato.nickname);
      setSavedNickname(risultato.nickname);
    }

    registraEvento({
      azione: "Cambio nickname approvato",
      dettaglio: `${richiesta.oldNickname || "(vuoto)"} → ${richiesta.newNickname}`,
      autore: savedNickname || "Admin",
      autoreId: user?.uid || "",
      categoria: "admin"
    });

    alert(
      `Nickname aggiornato. Attività rinominate: ${risultato?.attivitaAggiornate || 0}.`
    );
  } catch (errore) {
    console.error(
      "Cambio nickname non approvato:",
      errore
    );

    alert(
      errore.message ||
        "Non è stato possibile approvare il cambio nickname."
    );
  }
};

const rifiutaRichiestaNickname = async (
  richiesta
) => {
  if (!puoModerare || !richiesta) return;

  try {
    await updateDoc(
      doc(db, "nicknameRequests", richiesta.id),
      {
        status: "rejected",
        reviewedAt: new Date().toISOString(),
        reviewedBy: user?.uid || null
      }
    );

    registraEvento({
      azione: "Cambio nickname rifiutato",
      dettaglio: `${richiesta.oldNickname || "(vuoto)"} → ${richiesta.newNickname}`,
      autore: savedNickname || "Admin",
      autoreId: user?.uid || "",
      categoria: "admin"
    });
  } catch (errore) {
    console.error(
      "Richiesta nickname non rifiutata:",
      errore
    );

    alert(
      "Non è stato possibile rifiutare la richiesta."
    );
  }
};

/*
 * Chi non ha ancora fatto l'accesso vede comunque quanti iscritti ci
 * sono: si legge il documento pubblico in sola lettura, senza chiamare
 * il Worker. Se le regole Firestore non lo permettono il badge resta
 * nascosto.
 */
useEffect(() => {
  if (user) return undefined;

  const unsubscribe = onSnapshot(
    doc(db, "publicStats", "community"),
    (snapshot) => {
      setNumeroIscritti(
        snapshot.exists()
          ? Number(snapshot.data().numeroIscritti) || 0
          : 0
      );
    },
    (errore) => {
      console.warn(
        "Numero iscritti non disponibile:",
        errore
      );
    }
  );

  return () => unsubscribe();
}, [user]);

/* Il pannello aperto si chiude con Esc, come una finestra vera. */
useEffect(() => {
  if (!pannelloProfilo) return undefined;

  const suTasto = (evento) => {
    if (evento.key === "Escape") {
      setPannelloProfilo(null);
    }
  };

  window.addEventListener("keydown", suTasto);

  return () => {
    window.removeEventListener("keydown", suTasto);
  };
}, [pannelloProfilo]);

// Conteggio iscritti per chi non e' admin: il documento pubblico resta la
// sorgente in tempo reale, mentre il Worker (che ha il service account) viene
// invitato a ricalcolare il numero esatto e a riscriverlo. Ogni errore di rete
// lascia comunque attivo il listener.
useEffect(() => {
  if (!user || isAdmin) return undefined;

  const statsRef = doc(
    db,
    "publicStats",
    "community"
  );

  let attivo = true;

  const unsubscribe = onSnapshot(
    statsRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) return;

      const valore = snapshot.exists()
        ? Number(snapshot.data().numeroIscritti) || 0
        : 0;

      setNumeroIscritti(valore);
    },
    (error) => {
      console.error(
        "Errore listener numero iscritti:",
        error
      );
    }
  );

  const allineaConteggioEsatto = async () => {
    const totale =
      await richiediConteggioIscrittiAggiornato();

    if (!attivo || totale === null) return;

    setNumeroIscritti(totale);
  };

  allineaConteggioEsatto();

  const intervallo = window.setInterval(
    allineaConteggioEsatto,
    10 * 60 * 1000
  );

  const suFocus = () => {
    allineaConteggioEsatto();
  };

  window.addEventListener("focus", suFocus);

  return () => {
    attivo = false;
    window.clearInterval(intervallo);
    window.removeEventListener("focus", suFocus);
    unsubscribe();
  };
}, [user, isAdmin]);

/*
 * Rinnova il token push a ogni avvio. FCM puo' ruotarlo o invalidarlo
 * (aggiornamento del browser, dati del sito ripuliti): senza questo
 * riallineamento il dispositivo smette di ricevere notifiche, come
 * succedeva al telefono, senza mostrare nessun errore.
 */
useEffect(() => {
  if (!user) return undefined;

  sincronizzaTokenPush();

  /*
   * Il telefono puo' tornare in primo piano dopo che l'utente ha
   * concesso il permesso o dopo che FCM ha ruotato il token: un
   * riallineamento anche su focus/visibility evita di restare con un
   * token vecchio fino al riavvio dell'app.
   */
  const riallineaToken = () => {
    if (document.visibilityState === "visible") {
      sincronizzaTokenPush();
    }
  };

  document.addEventListener(
    "visibilitychange",
    riallineaToken
  );
  window.addEventListener("focus", riallineaToken);

  return () => {
    document.removeEventListener(
      "visibilitychange",
      riallineaToken
    );
    window.removeEventListener("focus", riallineaToken);
  };
}, [user]);

/*
 * Il browser di Instagram non puo' attivare le push: appena compare
 * il passo delle notifiche si segna sul profilo che l'attivazione
 * resta da fare. Al primo avvio nel browser vero il passo ricompare.
 */
useEffect(() => {
  if (!user || !passoNotifiche) return;

  if (!rilevaBrowserInApp().inApp) return;

  setDoc(
    doc(db, "users", user.uid),
    { pushInAttesa: true },
    { merge: true }
  ).catch((errore) => {
    console.warn(
      "Stato push in attesa non salvato:",
      errore
    );
  });
}, [user, passoNotifiche]);

/*
 * Il suggerimento dello swipe verso sinistra:
 * - per gli utenti connessi resta finché non fanno uno swipe riuscito;
 * - per gli ospiti sulla pagina di login si vede 6 secondi con il
 *   conto alla rovescia e poi sparisce da solo.
 */
useEffect(() => {
  if (
    isDesktop ||
    onboardingInCorso ||
    schermataDirect ||
    paginaEventiAperta
  ) {
    return undefined;
  }

  if (!user) {
    if (!ospiteConfermato || avvisoOspiteMostratoRef.current) {
      return undefined;
    }

    avvisoOspiteMostratoRef.current = true;
    setSecondiAvvisoDirect(6);
    setMostraAvvisoDirect(true);
    return undefined;
  }

  if (!savedNickname || swipeRiuscito) {
    setMostraAvvisoDirect(false);
    setSecondiAvvisoDirect(0);
    return undefined;
  }

  let fatto = false;

  try {
    const viste = JSON.parse(
      window.localStorage.getItem(CHIAVE_SWIPE_PAGINE) || "[]"
    );

    fatto =
      Array.isArray(viste) &&
      PAGINE_SWIPE.every((nome) => viste.includes(nome));
  } catch (errore) {
    fatto = false;
  }

  if (fatto) {
    setMostraAvvisoDirect(false);
    setSecondiAvvisoDirect(0);
    return undefined;
  }

  const timer = setTimeout(
    () => setMostraAvvisoDirect(true),
    1500
  );

  return () => clearTimeout(timer);
}, [
  isDesktop,
  user,
  ospiteConfermato,
  savedNickname,
  onboardingInCorso,
  schermataDirect,
  paginaEventiAperta,
  swipeRiuscito
]);

/*
 * Conto alla rovescia dell'avviso per gli ospiti: 6, 5, 4, 3, 2, 1
 * e poi il pop up sparisce.
 */
useEffect(() => {
  if (!mostraAvvisoDirect || user || secondiAvvisoDirect <= 0) {
    return undefined;
  }

  const timer = setTimeout(() => {
    setSecondiAvvisoDirect((corrente) =>
      Math.max(0, corrente - 1)
    );
  }, 1000);

  return () => clearTimeout(timer);
}, [mostraAvvisoDirect, user, secondiAvvisoDirect]);

useEffect(() => {
  if (!mostraAvvisoDirect || user) return;
  if (secondiAvvisoDirect === 0) {
    setMostraAvvisoDirect(false);
  }
}, [mostraAvvisoDirect, user, secondiAvvisoDirect]);

/* Chiudendo il Direct si chiude anche il pop up della chat. */
useEffect(() => {
  if (!schermataDirect) {
    setChatTemporaneaAperta(false);
  }
}, [schermataDirect]);

/*
 * Con l'app aperta il browser non visualizza la notifica da solo
 * (su Android non compare proprio nulla): la mostriamo qui, con lo
 * stesso tag dell'evento, cosi' non si sovrappone a quella in background.
 */
useEffect(() => {
  if (!user) return undefined;

  let attivo = true;
  let annulla = () => {};

  ascoltaNotificheInPrimoPiano((payload) => {
    if (!attivo) return;

    mostraNotificaInPrimoPiano(payload);
  }).then((unsubscribe) => {
    if (typeof unsubscribe === "function") {
      annulla = unsubscribe;
    }
  });

  return () => {
    attivo = false;

    annulla();
  };
}, [user]);

/* Lo stato del sito arriva in tempo reale a tutte le schede aperte. */
useEffect(() => {
  const unsubscribe = onSnapshot(
    doc(db, "settings", "manutenzione"),
    (snapshot) => {
      const dati = snapshot.data() || {};

      setManutenzioneAttiva(Boolean(dati.attivo));
      setMessaggioManutenzione(
        typeof dati.messaggio === "string"
          ? dati.messaggio
          : ""
      );
      setManutenzionePronta(true);
    },
    (erroreManutenzione) => {
      console.warn(
        "Stato manutenzione non disponibile:",
        erroreManutenzione
      );

      /*
       * Se lo stato non è leggibile il sito resta raggiungibile:
       * meglio aperto che bloccato per un errore di rete.
       */
      setManutenzionePronta(true);
    }
  );

  return unsubscribe;
}, []);

if (!avvioConcluso || !manutenzionePronta) {
  return (
    <div className="splash-screen">
      <Logo variant="splash" />
      <div className="splash-bar">
        <span />
      </div>
      <p className="splash-caption">Caricamento del tuo profilo…</p>
    </div>
  );
}

/*
 * Primo accesso: finche' l'utente non ha scelto il nickname e poi le
 * preferenze di notifica si mostra solo il passaggio di onboarding,
 * senza gruppi ne' feed degli spotted.
 */
const supportoPushOnboarding = infoSupportoPush();

/*
 * Dall'Instagram del profilo il link si apre nel suo browser: qui le
 * push non possono partire. L'avviso si vede subito, prima di
 * “Continua”, cosi' l'utente puo' passare al browser vero.
 */
const browserInAppOnboarding = rilevaBrowserInApp();

const analisiPubblicitaSpotted =
  analizzaPubblicita(spottedText);

/*
 * Manutenzione: chi non è admin vede solo la pagina di avviso. La
 * schermata di accesso compare solo se un ospite la chiede da "Area
 * admin": chi entra da lì passa se è admin, altrimenti torna qui.
 */
if (
  manutenzioneAttiva &&
  !isAdmin &&
  !(mostraAccessoManutenzione && !user)
) {
  return (
    <ManutenzionePage
      messaggio={messaggioManutenzione}
      utenteConnesso={Boolean(user)}
      onAccediAdmin={() => {
        setMostraAccessoManutenzione(true);
        apriAccesso();
      }}
      onEsci={() => {
        setMostraAccessoManutenzione(false);
        logout();
      }}
    />
  );
}

/*
 * Accesso personalizzato per muse@gmail.com: vede solo la lista
 * degli eventi e gli strumenti per creare le immagini. Vale anche se
 * il ruolo nel profilo e' "muse".
 */
const accessoEventiPersonalizzato =
  Boolean(user) &&
  (ruolo === "muse" ||
    normalizzaEmail(user.email) === "muse@gmail.com");

if (accessoEventiPersonalizzato) {
  return (
    <Suspense
      fallback={
        <div className="splash-caption">Caricamento…</div>
      }
    >
      <MuseEventi user={user} logout={logout} />
    </Suspense>
  );
}

const vociNavDesktop = [
  { id: "feed", label: "🏠 Feed", onClick: vaiAlFeed },
  ...(user && savedNickname && !onboardingInCorso
    ? [
        {
          id: "direct",
          label: "💬 Direct",
          onClick: vaiAlDirect
        }
      ]
    : []),
  ...(puoAccedereEventi &&
  user &&
  savedNickname &&
  !onboardingInCorso
    ? [
        {
          id: "eventi",
          label: "📅 Eventi",
          onClick: vaiAgliEventi
        }
      ]
    : []),
  ...(puoModerare
    ? [
        {
          id: "admin",
          label: "🛡️ Admin",
          onClick: vaiAllAdmin
        }
      ]
    : [])
];

return (
  <div
    className={`app-container${
      manutenzioneAttiva &&
      mostraAccessoManutenzione &&
      !user
        ? " is-manutenzione-accesso"
        : ""
    }`}
    onClickCapture={bloccaClickDopoGesto}
    onTouchStart={avviaSwipePagina}
    onTouchEnd={chiudiSwipePagina}
    onMouseDown={avviaSwipePagina}
    onMouseUp={chiudiSwipePagina}
  >

    {user && (
    <Header
  nickname={savedNickname}
  logout={logout}
  unreadNotifications={
    unreadNotifications
  }
  onNicknameClick={() =>
    setPannelloProfilo("nickname")
  }
  onNotificationsClick={() =>
    setPannelloProfilo("notifiche")
  }
    />
    )}

{isDesktop &&
  user &&
  !schermataDirect &&
  !adminHubAperto &&
  !onboardingInCorso && (
    <DesktopNav pagina="feed" voci={vociNavDesktop} />
  )}

{user && savedNickname && pannelloProfilo && (
  <div
    className="pannello-sfondo"
    role="presentation"
    onClick={() => setPannelloProfilo(null)}
  >
    <div
      className="pannello"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pannello-titolo"
      onClick={(evento) => evento.stopPropagation()}
    >

      <div className="pannello-testa">

        <h2 id="pannello-titolo">
          {pannelloProfilo === "nickname"
            ? "✏️ Il tuo nickname"
            : "🔔 Notifiche"}
        </h2>

        <button
          type="button"
          className="pannello-chiudi"
          aria-label="Chiudi"
          onClick={() => setPannelloProfilo(null)}
        >
          ×
        </button>

      </div>

      <div className="pannello-corpo">

        {pannelloProfilo === "nickname" ? (
          <NicknameSettings
            nickname={savedNickname}
            richiestaNickname={richiestaNickname}
            richiediCambioNickname={
              richiediCambioNickname
            }
            richiestaNicknameInCorso={
              richiestaNicknameInCorso
            }
          />
        ) : (
          <NotificationSettings
            newsletter={newsletter}
            setNewsletter={cambiaNewsletter}
            notifyAllComments={notifyAllComments}
            setNotifyAllComments={cambiaNotifyAllComments}
            notifyAllLikes={notifyAllLikes}
            setNotifyAllLikes={cambiaNotifyAllLikes}
            notifyGroupMessages={notifyGroupMessages}
            setNotifyGroupMessages={cambiaNotifyGroupMessages}
            notifyServiceNotices={notifyServiceNotices}
            setNotifyServiceNotices={cambiaNotifyServiceNotices}
            notifyModules={notifyModules}
            setNotifyModules={cambiaNotifyModules}
            notifyGroupProposals={notifyGroupProposals}
            setNotifyGroupProposals={
              cambiaNotifyGroupProposals
            }
            notifyUsageAlerts={notifyUsageAlerts}
            setNotifyUsageAlerts={cambiaNotifyUsageAlerts}
            notifyPending={notifyPending}
            setNotifyPending={cambiaNotifyPending}
            notifyReports={notifyReports}
            setNotifyReports={cambiaNotifyReports}
            notifyNewUsers={notifyNewUsers}
            setNotifyNewUsers={cambiaNotifyNewUsers}
            notifyNewPosts={notifyNewPosts}
            setNotifyNewPosts={cambiaNotifyNewPosts}
            isAdmin={isAdmin}
            notifications={notifications}
            nonLette={nonLette}
            markAllNotificationsRead={
              markAllNotificationsRead
            }
            apriSpotted={(postId) => {
              setPannelloProfilo(null);

              if (typeof apriSpotted === "function") {
                apriSpotted(postId);
              }
            }}
          />
        )}

      </div>

    </div>
  </div>
)}

    {!user && mostraAccesso && (
  <div
    className="pannello-sfondo"
    role="presentation"
    onClick={chiudiAccesso}
  >
    <div
      className="pannello accesso-pannello"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accesso-titolo"
      onClick={(evento) => evento.stopPropagation()}
    >

      <div className="pannello-testa">

        <h2 id="accesso-titolo">🔐 Accedi</h2>

        <button
          type="button"
          className="pannello-chiudi"
          aria-label="Chiudi"
          onClick={chiudiAccesso}
        >
          ×
        </button>

      </div>

      <div className="pannello-corpo accesso-corpo">

        {metodoAccesso === "scelta" ? (
          <>
            <p className="accesso-intro">
              Scegli come entrare su Spotted Bologna.
            </p>

            <div className="accesso-opzioni">

              <button
                type="button"
                className="accesso-opzione"
                onClick={loginGoogle}
                disabled={accessoInCorso}
              >
                <span
                  className="accesso-opzione-icona is-google"
                  aria-hidden="true"
                >
                  G
                </span>

                <span className="accesso-opzione-testo">
                  <strong>Continua con Google</strong>
                  <small>Usa il tuo account Google</small>
                </span>
              </button>

              <button
                type="button"
                className="accesso-opzione"
                onClick={() => {
                  setMetodoAccesso("email");
                  setErroreAccesso("");
                  setAvvisoAccesso("");
                }}
              >
                <span
                  className="accesso-opzione-icona is-email"
                  aria-hidden="true"
                >
                  ✉️
                </span>

                <span className="accesso-opzione-testo">
                  <strong>Continua con email</strong>
                  <small>
                    Accedi o crea un account con email e password
                  </small>
                </span>
              </button>

            </div>

            {erroreAccesso && (
              <p className="accesso-errore" role="alert">
                {erroreAccesso}
              </p>
            )}
          </>
        ) : (
          <form
            className="accesso-form"
            onSubmit={
              modalitaEmail === "login"
                ? accediConEmail
                : modalitaEmail === "registrazione"
                  ? registratiConEmail
                  : recuperaPassword
            }
          >

            <button
              type="button"
              className="accesso-indietro"
              onClick={() => {
                setMetodoAccesso("scelta");
                setErroreAccesso("");
                setAvvisoAccesso("");
              }}
            >
              ← Altri metodi di accesso
            </button>

            <h3 className="accesso-titolo-form">
              {modalitaEmail === "login"
                ? "Accedi con email"
                : modalitaEmail === "registrazione"
                  ? "Crea un account"
                  : "Recupera la password"}
            </h3>

            <label className="accesso-campo">
              <span>Email</span>
              <input
                type="email"
                value={emailAccesso}
                onChange={(evento) =>
                  setEmailAccesso(evento.target.value)
                }
                placeholder="nome@esempio.it"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck="false"
                required
              />
            </label>

            {modalitaEmail !== "recupero" && (
              <label className="accesso-campo">
                <span>Password</span>
                <input
                  type="password"
                  value={passwordAccesso}
                  onChange={(evento) =>
                    setPasswordAccesso(evento.target.value)
                  }
                  placeholder={
                    modalitaEmail === "registrazione"
                      ? "Almeno 6 caratteri"
                      : "La tua password"
                  }
                  autoComplete={
                    modalitaEmail === "registrazione"
                      ? "new-password"
                      : "current-password"
                  }
                  required
                />
              </label>
            )}

            {modalitaEmail === "registrazione" && (
              <p className="accesso-nota">
                Il nickname lo scegli subito dopo il primo accesso.
              </p>
            )}

            {erroreAccesso && (
              <p className="accesso-errore" role="alert">
                {erroreAccesso}
              </p>
            )}

            {avvisoAccesso && (
              <p className="accesso-avviso" role="status">
                {avvisoAccesso}
              </p>
            )}

            <button
              type="submit"
              className="accesso-invia"
              disabled={accessoInCorso}
            >
              {accessoInCorso
                ? "Attendi…"
                : modalitaEmail === "login"
                  ? "Accedi"
                  : modalitaEmail === "registrazione"
                    ? "Crea account"
                    : "Invia link"}
            </button>

            <div className="accesso-collegamenti">

              {modalitaEmail === "login" && (
                <>
                  <button
                    type="button"
                    className="accesso-link"
                    onClick={() => {
                      setModalitaEmail("recupero");
                      setErroreAccesso("");
                      setAvvisoAccesso("");
                    }}
                  >
                    Password dimenticata?
                  </button>

                  <button
                    type="button"
                    className="accesso-link"
                    onClick={() => {
                      setModalitaEmail("registrazione");
                      setErroreAccesso("");
                      setAvvisoAccesso("");
                    }}
                  >
                    Non hai un account? Registrati
                  </button>
                </>
              )}

              {modalitaEmail === "registrazione" && (
                <button
                  type="button"
                  className="accesso-link"
                  onClick={() => {
                    setModalitaEmail("login");
                    setErroreAccesso("");
                    setAvvisoAccesso("");
                  }}
                >
                  Hai già un account? Accedi
                </button>
              )}

              {modalitaEmail === "recupero" && (
                <button
                  type="button"
                  className="accesso-link"
                  onClick={() => {
                    setModalitaEmail("login");
                    setErroreAccesso("");
                    setAvvisoAccesso("");
                  }}
                >
                  Torna all'accesso
                </button>
              )}

            </div>

          </form>
        )}

      </div>

    </div>
  </div>
)}

    {!user && (
  <div className="login-card">

    <Logo variant="login" />

    <p className="login-tagline">
      Gli spotted di Bologna, in forma anonima.
    </p>

    {numeroIscritti > 0 && (
      <div className="login-iscritti">
        <strong>{numeroIscritti}</strong>
        <span>
          {numeroIscritti === 1
            ? "persona già dentro"
            : "persone già dentro"}
        </span>
      </div>
    )}

    <button
      type="button"
      className="login-google"
      onClick={apriAccesso}
    >
      Accedi
    </button>

    <p className="login-note">
      Accedi per commentare, mettere like
      e sbloccare le funzioni social e di
      gruppo.
    </p>

  </div>
    )}

{user && !savedNickname && (
  <div className="section-card">

    <h2>Scegli nickname</h2>

    <input
      value={nickname}
      maxLength={30}
      onChange={(e) =>
        setNickname(e.target.value)
      }
      onKeyDown={(e) => {
        if (e.key === "Enter") salvaNickname();
      }}
      placeholder="Nickname (3-30 caratteri)"
      disabled={salvataggioNickname}
    />

    {erroreNickname && (
      <p style={{ color: "#c0392b", margin: "8px 0" }}>
        {erroreNickname}
      </p>
    )}

    <button
      onClick={salvaNickname}
      disabled={salvataggioNickname}
    >
      {salvataggioNickname
        ? "Salvataggio..."
        : "Salva nickname"}
    </button>

  </div>
)}

{user && savedNickname && passoNotifiche && (
  <div className="section-card onboarding-notifiche">

    <h2>🔔 Come vuoi essere avvisato?</h2>

    <p className="onboarding-notifiche-intro">
      Scegli ogni quanto ricevere il riepilogo di Spotted Bologna.
      Puoi cambiarlo quando vuoi dal tuo profilo.
    </p>

    <div className="newsletter-options">

      <label className="newsletter-option">
        <input
          type="radio"
          name="onboarding-newsletter"
          checked={newsletter === "giornaliera"}
          onChange={() =>
            setNewsletter("giornaliera")
          }
        />
        <span>
          Giornaliera — un riepilogo ogni giorno alle 14
        </span>
      </label>

      <label className="newsletter-option">
        <input
          type="radio"
          name="onboarding-newsletter"
          checked={newsletter === "settimanale"}
          onChange={() =>
            setNewsletter("settimanale")
          }
        />
        <span>
          Settimanale — un riepilogo la domenica alle 14
        </span>
      </label>

      <label className="newsletter-option">
        <input
          type="radio"
          name="onboarding-newsletter"
          checked={newsletter === "mai"}
          onChange={() => setNewsletter("mai")}
        />
        <span>Mai — nessun riepilogo</span>
      </label>

    </div>

    <hr />

    <h3>Notifiche push</h3>

    <p>
      Le push arrivano subito, anche a sito chiuso: nuovi commenti e
      like sugli spotted che segui, più le novità importanti.
    </p>

    <p>
      “Continua” attiva le notifiche su questo dispositivo e ti invia
      subito una notifica di prova, qualunque riepilogo tu scelga: cosi'
      ricevi commenti e like sugli spotted che segui anche scegliendo
      “Mai”.
    </p>

    {browserInAppOnboarding.inApp && (
      <div className="push-inapp-notice">
        <p>
          <strong>
            Stai usando il browser di{" "}
            {browserInAppOnboarding.nome}.
          </strong>{" "}
          Qui le notifiche push non funzionano.
        </p>

        <p className="push-notifications-message">
          Tocca “Continua”: ti apriamo Spotted Bologna nel browser
          vero, dove potrai attivare le notifiche push.
        </p>

        <button
          type="button"
          onClick={apriBrowserPerPush}
          disabled={salvataggioNotifiche}
        >
          🌐 Apri nel browser
        </button>

        {!browserInAppOnboarding.android && (
          <p className="push-notifications-message">
            Se il pulsante non apre il browser, tocca ⋯ in alto a
            destra e scegli “Apri nel browser”.
          </p>
        )}

        <p className="push-notifications-message">
          Nel browser scegli di nuovo il riepilogo e tocca Continua:
          la notifica di prova arriva subito.
        </p>
      </div>
    )}

    {supportoPushOnboarding.iOS &&
      !supportoPushOnboarding.standalone && (
        <p className="push-notifications-message">
          📱 Su iPhone le notifiche funzionano solo dall'app
          installata: tocca Condividi, scegli “Aggiungi alla
          schermata Home” e riapri Spotted Bologna dall'icona.
        </p>
      )}

    {messaggioPushOnboarding && (
      <p className="push-notifications-message">
        {messaggioPushOnboarding}
      </p>
    )}

    <div className="onboarding-notifiche-actions">
      <button
        type="button"
        onClick={
          pushOnboardingFallita
            ? continuaSenzaPush
            : confermaOnboardingNotifiche
        }
        disabled={salvataggioNotifiche}
      >
        {salvataggioNotifiche
          ? browserInAppOnboarding.inApp
            ? "Apertura del browser..."
            : "Attivazione notifiche..."
          : browserInAppOnboarding.inApp
          ? "🌐 Continua nel browser"
          : "Continua"}
      </button>

      {pushOnboardingFallita &&
        !browserInAppOnboarding.inApp && (
          <button
            type="button"
            className="accesso-link"
            onClick={confermaOnboardingNotifiche}
            disabled={salvataggioNotifiche}
          >
            Riprova ad attivare le notifiche
          </button>
        )}
    </div>

  </div>
)}

{onboardingInCorso || schermataDirect ? null : (
<>

<div
  className="section-card spotted-composer"
  data-usage-sezione="spotted"
>

  <div className="composer-head">
    <div>
      <span className="composer-eyebrow">
        Community anonima
      </span>
      <h2>📩 Invia uno Spotted</h2>
    </div>

    <div className="card-testa-extra">
      <span className="composer-anon-badge">
        🕶️ Anonimo
      </span>
    </div>
  </div>

  <p className="composer-intro">
    Scrivi liberamente: il tuo nome non viene mostrato.
    Puoi anche allegare una foto o un video con il tasto 📷.
    Se lo spotted contiene link, contatti o promozioni,
    passerà prima dalla moderazione.
  </p>

  <div className="composer-editor">
    <textarea
      className="composer-textarea"
      rows="5"
      value={spottedText}
      maxLength={1000}
      onChange={(e) =>
        setSpottedText(e.target.value)
      }
      placeholder="Scrivi il tuo spotted anonimo..."
    />

    <span className="composer-count">
      {spottedText.length}/1000
    </span>
  </div>

  {(spottedFoto || spottedVideo) && (
    <div className="composer-photo-preview">
      {spottedVideo ? (
        <video
          src={spottedVideo}
          controls
          playsInline
          preload="metadata"
          aria-label="Video scelto per lo spotted"
        />
      ) : (
        <img
          src={spottedFoto}
          alt="Foto scelta per lo spotted"
        />
      )}

      <button
        type="button"
        className="composer-photo-remove"
        aria-label="Rimuovi il file"
        onClick={() => {
          setSpottedFoto("");
          setSpottedVideo("");
        }}
      >
        ✕
      </button>
    </div>
  )}

  {(spottedFoto || spottedVideo) && approvalEnabledPhotos && (
    <p className="composer-photo-note" role="status">
      📷 Con una foto o un video lo spotted passa sempre dalla
      moderazione, anche con la pubblicazione automatica attiva.
    </p>
  )}

  {analisiPubblicitaSpotted.rilevata && (
    <p className="spotted-ad-warning" role="status">
      🛡️ Contiene link, contatti o linguaggio promozionale:
      lo spotted verrà inviato in moderazione.
    </p>
  )}

  <div className="composer-actions">
    <div className="composer-send-group">
      <button
        type="button"
        className="composer-submit"
        onClick={inviaSpotted}
        disabled={spottedInInvio}
      >
        {spottedInInvio ? "⏳ Invio…" : "🚀 Invia"}
      </button>

      <label
        className="composer-photo-btn"
        title="Aggiungi una foto o un video"
      >
        <input
          type="file"
          accept="image/*,video/*"
          aria-label="Aggiungi una foto o un video allo spotted"
          className="composer-photo-input"
          disabled={caricamentoFotoSpotted}
          onChange={selezionaMediaSpotted}
        />

        {caricamentoFotoSpotted ? (
          <span className="composer-photo-loading">…</span>
        ) : (
          <svg
            className="composer-photo-icon"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="3"
              y="7"
              width="18"
              height="13"
              rx="2.6"
            />
            <path d="M8.5 7 10 4.9h4L15.5 7" />
            <circle cx="12" cy="13.2" r="3.4" />
          </svg>
        )}
      </label>
    </div>

    <div className="composer-links">
      {user && (
        <button
          type="button"
          className="composer-link"
          onClick={() =>
            setMostraPropostaGruppo(
              !mostraPropostaGruppo
            )
          }
        >
          + Proponi gruppo
        </button>
      )}

      {isAdmin && (
        <button
          type="button"
          className="composer-link composer-link-admin"
          onClick={() =>
            setMostraComunicazioneServizio(
              !mostraComunicazioneServizio
            )
          }
        >
          + Comunicazione di servizio
        </button>
      )}

      {isAdmin && (
        <button
          type="button"
          className="composer-link composer-link-admin"
          onClick={() =>
            apriModuloServizio("sondaggio")
          }
        >
          + Sondaggio
        </button>
      )}

      {isAdmin && (
        <button
          type="button"
          className="composer-link composer-link-admin"
          onClick={() =>
            apriModuloServizio("feedback")
          }
        >
          + Feedback
        </button>
      )}
    </div>
  </div>

</div>

<div data-usage-sezione="domande">
  <CommunityToolsBox
    user={user}
    isAdmin={isAdmin}
    nickname={savedNickname}
    pubblicaRisposta={pubblicaRispostaDomanda}
    pubblicaSegnalazione={pubblicaSegnalazione}
    inviaRichiestaModeratore={inviaRichiestaModeratore}
    onRichiediAccesso={apriAccesso}
    comprimiImmagine={comprimiImmagine}
    puoModerare={puoModerare}
    onApriModerazione={() =>
      apriAdminHub(isAdmin ? "community" : "pending")
    }
  />
</div>

{user && mostraPropostaGruppo && (
<div
  className="pannello-sfondo"
  role="presentation"
  onClick={() => setMostraPropostaGruppo(false)}
>
  <div
    className="pannello"
    role="dialog"
    aria-modal="true"
    aria-labelledby="proposta-gruppo-titolo"
    onClick={(evento) => evento.stopPropagation()}
  >

    <div className="pannello-testa">

      <h2 id="proposta-gruppo-titolo">
        📚 Proponi un gruppo
      </h2>

      <button
        type="button"
        className="pannello-chiudi"
        aria-label="Chiudi"
        onClick={() => setMostraPropostaGruppo(false)}
      >
        ×
      </button>

    </div>

    <div className="pannello-corpo">

  <p>
    Puoi proporre un gruppo con un link esterno oppure
    un gruppo interno a Spotted Bologna, con la chat che
    si apre in un popup. Non saranno disponibili commenti.
  </p>

  <p className="proposta-deadline">
    ⏳ Deadline: 7 giorni per raggiungere i like e 7 giorni
    per usare il gruppo. Servono almeno 3 utenti.
  </p>

  <div className="proposta-tipo">
    <button
      type="button"
      className={
        propostaTipo === "link" ? "attivo" : ""
      }
      onClick={() => setPropostaTipo("link")}
    >
      🔗 Link esterno
    </button>

    <button
      type="button"
      className={
        propostaTipo === "interno" ? "attivo" : ""
      }
      onClick={() => setPropostaTipo("interno")}
    >
      💬 Gruppo interno
    </button>
  </div>

  {propostaTipo === "interno" && (
    <input
      type="text"
      maxLength={60}
      value={propostaNomeGruppo}
      onChange={(e) =>
        setPropostaNomeGruppo(
          e.target.value
        )
      }
      placeholder="Nome del gruppo"
    />
  )}

  <textarea
    rows="5"
    value={propostaDescrizione}
    onChange={(e) =>
      setPropostaDescrizione(
        e.target.value
      )
    }
    placeholder="Descrivi il gruppo..."
  />

  {propostaTipo === "link" && (
    <input
      type="text"
      value={propostaLink}
      onChange={(e) =>
        setPropostaLink(
          e.target.value
        )
      }
      placeholder="Link WhatsApp, Telegram o Instagram"
    />
  )}

  {propostaTipo === "interno" && (
    <p style={{ color: "#999", fontSize: "14px" }}>
      Il gruppo avrà una chat interna, solo testo ed emoji,
      che si apre dopo il numero di like scelto.
    </p>
  )}

<label
  style={{
    display: "block",
    marginTop: "15px",
    marginBottom: "8px",
    color: "#fff",
    fontWeight: "bold"
  }}
>
  📍 Posizione sulla mappa (facoltativa)
</label>

<input
  type="text"
  maxLength={140}
  value={propostaLuogo}
  onChange={(e) =>
    setPropostaLuogo(
      e.target.value
    )
  }
  placeholder="Es. Parco della Montagnola oppure Via del Pratello 12 (facoltativo)"
/>

<p
  style={{
    color: "#999",
    fontSize: "14px",
    marginTop: "6px"
  }}
>
  Facoltativa. Serve solo se il gruppo si trova in un punto
  preciso: scrivi il nome di un locale, una piazza o una via
  (per esempio «Parco della Montagnola» o «Via del Pratello
  12»). Non scrivere «Bologna» o zone generiche: la posizione
  compare sulla mappa insieme agli eventi, con l'etichetta
  «Dalla community Spotted». Lascia vuoto se il gruppo non è
  legato a un luogo specifico.
</p>

<label
  style={{
    display: "block",
    marginTop: "15px",
    marginBottom: "8px",
    color: "#fff",
    fontWeight: "bold"
  }}
>
  ❤️ Numero di like necessari per{" "}
  {propostaTipo === "interno"
    ? "aprire la chat"
    : "rendere disponibile il link"}
</label>

<p
  style={{
    color: "#999",
    fontSize: "14px"
  }}
>
  {propostaTipo === "interno"
    ? "Il gruppo resterà nascosto"
    : "Il link resterà nascosto"}{" "}
  fino al raggiungimento di questo numero di like. Minimo 3 utenti.
</p>

<input
  type="number"
  min="3"
  value={propostaTargetLike}
  onChange={(e) =>
    setPropostaTargetLike(
      Number(e.target.value)
    )
  }
/>

<button
  onClick={inviaPropostaGruppo}
>
  📩 Invia proposta
</button>

    </div>

  </div>
</div>

)}

{isAdmin && mostraComunicazioneServizio && (
<div
  className="pannello-sfondo"
  role="presentation"
  onClick={() => setMostraComunicazioneServizio(false)}
>
  <div
    className="pannello"
    role="dialog"
    aria-modal="true"
    aria-labelledby="comunicazione-servizio-titolo"
    onClick={(evento) => evento.stopPropagation()}
  >

    <div className="pannello-testa">

      <h2 id="comunicazione-servizio-titolo">
        🔧 Comunicazione di servizio
      </h2>

      <button
        type="button"
        className="pannello-chiudi"
        aria-label="Chiudi"
        onClick={() =>
          setMostraComunicazioneServizio(false)
        }
      >
        ×
      </button>

    </div>

    <div className="pannello-corpo">

  <p>
    Compare tra gli spotted con il bordo dorato e arriva subito come
    notifica e push a tutti gli iscritti. Non serve alcuna
    approvazione.
  </p>

  <textarea
    rows="4"
    value={testoComunicazione}
    maxLength={500}
    onChange={(e) =>
      setTestoComunicazione(
        e.target.value
      )
    }
    placeholder="Es. Sabato 8 novembre il servizio resterà chiuso per manutenzione."
  />

  <p
    style={{
      fontSize: "12px",
      color: "#999"
    }}
  >
    {testoComunicazione.length}/500
  </p>

  {progressoComunicazione && (
    <p
      style={{
        color: "#f4c542",
        fontSize: "13px"
      }}
    >
      {progressoComunicazione}
    </p>
  )}

  <button
    onClick={inviaComunicazioneServizio}
    disabled={invioComunicazioneInCorso}
  >
    {invioComunicazioneInCorso
      ? "Invio in corso..."
      : "📣 Pubblica e notifica tutti"}
  </button>

    </div>

  </div>
</div>
)}

{isAdmin && moduloAperto && (
<div
  className="pannello-sfondo"
  role="presentation"
  onClick={() => setModuloAperto("")}
>
  <div
    className="pannello pannello-modulo"
    role="dialog"
    aria-modal="true"
    aria-labelledby="modulo-servizio-titolo"
    onClick={(evento) => evento.stopPropagation()}
  >

    <div className="pannello-testa">

      <h2 id="modulo-servizio-titolo">
        {moduloAperto === "sondaggio"
          ? "📊 Nuovo sondaggio"
          : "📝 Nuovo feedback"}
      </h2>

      <button
        type="button"
        className="pannello-chiudi"
        aria-label="Chiudi"
        onClick={() => setModuloAperto("")}
      >
        ×
      </button>

    </div>

    <div className="pannello-corpo">

      <p>
        Compare tra gli spotted con il bordo dorato. Ogni
        utente risponde una volta sola e vede i risultati
        dopo l'invio.
      </p>

      <div className="question-field">
        <span className="question-field-label">
          Messaggio
        </span>

        <textarea
          rows="3"
          maxLength={500}
          value={testoModulo}
          onChange={(e) =>
            setTestoModulo(e.target.value)
          }
          placeholder={
            moduloAperto === "sondaggio"
              ? "Es. Quale evento vorresti il prossimo mese?"
              : "Es. Com'è andata la serata di sabato?"
          }
        />

        <span className="question-field-hint">
          {testoModulo.length}/500
        </span>
      </div>

      <div className="form-builder">

        {domandeModulo.map((domanda, indice) => (
          <div
            key={domanda.chiave}
            className="form-builder-question"
          >

            <div className="form-builder-question-top">
              <strong>Domanda {indice + 1}</strong>

              {domandeModulo.length > 1 && (
                <button
                  type="button"
                  className="form-builder-remove"
                  aria-label="Rimuovi domanda"
                  onClick={() =>
                    setDomandeModulo((domande) =>
                      domande.filter(
                        (altra) =>
                          altra.chiave !==
                          domanda.chiave
                      )
                    )
                  }
                >
                  ✕
                </button>
              )}
            </div>

            <input
              type="text"
              maxLength={200}
              value={domanda.testo}
              placeholder="Testo della domanda"
              onChange={(e) =>
                cambiaDomandaModulo(
                  domanda.chiave,
                  { testo: e.target.value }
                )
              }
            />

            <select
              value={domanda.tipo}
              aria-label="Tipo di risposta"
              onChange={(e) => {
                const tipo = e.target.value;

                cambiaDomandaModulo(
                  domanda.chiave,
                  {
                    tipo,
                    opzioni:
                      tipo === "scelta"
                        ? domanda.opzioni.length >=
                          2
                          ? domanda.opzioni
                          : ["", ""]
                        : []
                  }
                );
              }}
            >
              <option value="scelta">
                Scelta multipla
              </option>
              <option value="testo">
                Risposta libera
              </option>
            </select>

            {domanda.tipo === "scelta" && (
              <div className="form-builder-options">

                {domanda.opzioni.map(
                  (opzione, posizione) => (
                    <div
                      key={posizione}
                      className="form-builder-option"
                    >
                      <input
                        type="text"
                        maxLength={120}
                        value={opzione}
                        placeholder={`Opzione ${
                          posizione + 1
                        }`}
                        onChange={(e) => {
                          const opzioni = [
                            ...domanda.opzioni
                          ];

                          opzioni[posizione] =
                            e.target.value;

                          cambiaDomandaModulo(
                            domanda.chiave,
                            { opzioni }
                          );
                        }}
                      />

                      {domanda.opzioni.length >
                        2 && (
                        <button
                          type="button"
                          className="form-builder-remove"
                          aria-label="Rimuovi opzione"
                          onClick={() =>
                            rimuoviOpzioneModulo(
                              domanda.chiave,
                              posizione
                            )
                          }
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  )
                )}

                {domanda.opzioni.length < 6 && (
                  <button
                    type="button"
                    className="form-builder-add-option"
                    onClick={() =>
                      aggiungiOpzioneModulo(
                        domanda.chiave
                      )
                    }
                  >
                    + Opzione
                  </button>
                )}

              </div>
            )}

          </div>
        ))}

      </div>

      <div className="form-builder-actions">

        <button
          type="button"
          onClick={() =>
            setDomandeModulo((domande) => [
              ...domande,
              nuovaDomandaModulo(
                moduloAperto === "sondaggio"
                  ? "scelta"
                  : "testo"
              )
            ])
          }
          disabled={domandeModulo.length >= 6}
        >
          + Domanda
        </button>

        <button
          type="button"
          className="form-builder-publish"
          onClick={pubblicaModuloServizio}
          disabled={invioModuloInCorso}
        >
          {invioModuloInCorso
            ? "Pubblicazione..."
            : moduloAperto === "sondaggio"
            ? "📊 Pubblica sondaggio"
            : "📝 Pubblica feedback"}
        </button>

      </div>

    </div>

  </div>
</div>
)}

  </>
)}

{puoModerare && adminHubAperto && (
  <div
    className="admin-hub"
    role="dialog"
    aria-modal="true"
    aria-labelledby="admin-hub-titolo"
    onTouchStart={avviaSwipeAdminHub}
    onTouchEnd={chiudiSwipeAdminHub}
    onMouseDown={avviaSwipeAdminHub}
    onMouseUp={chiudiSwipeAdminHub}
  >
    <div className="admin-hub-head">
      <div>
        <span className="admin-hub-eyebrow">
          Area riservata
        </span>

        <h2 id="admin-hub-titolo">
          Centro di controllo
        </h2>

        <p className="admin-hub-suggerimento solo-touch">
          Swipe a sinistra per tornare al feed
        </p>
      </div>

      {isDesktop && (
        <DesktopNav pagina="admin" voci={vociNavDesktop} />
      )}
    </div>

    <div
      className="admin-hub-tabs"
      role="tablist"
      aria-label="Sezioni admin"
    >
      {isAdmin && (
        <button
          type="button"
          role="tab"
          aria-selected={adminHubSezione === "community"}
          className={`admin-hub-tab ${
            adminHubSezione === "community" ? "is-active" : ""
          }`}
          onClick={() => setAdminHubSezione("community")}
        >
          <span aria-hidden="true">📊</span>
          Community
        </button>
      )}

      <button
        type="button"
        role="tab"
        aria-selected={adminHubSezione === "pending"}
        className={`admin-hub-tab ${
          adminHubSezione === "pending" ? "is-active" : ""
        }`}
        onClick={() => setAdminHubSezione("pending")}
      >
        <span aria-hidden="true">📩</span>
        Pending

        <span className="admin-hub-badge">
          {pendingPosts.length + richiesteNickname.length}
        </span>
      </button>

      {puoModerare && (
        <button
          type="button"
          role="tab"
          aria-selected={adminHubSezione === "pubblicati"}
          className={`admin-hub-tab ${
            adminHubSezione === "pubblicati" ? "is-active" : ""
          }`}
          onClick={() =>
            setAdminHubSezione("pubblicati")
          }
        >
          <span aria-hidden="true">📷</span>
          Da pubblicare su Instagram

          <span className="admin-hub-badge">
            {posts.length}
          </span>
        </button>
      )}
    </div>

    <div className="admin-hub-body">

      {adminHubSezione === "community" && isAdmin && (
        <Suspense
          fallback={
            <div className="splash-caption">Caricamento…</div>
          }
        >
        <CommunityDashboard
          utenti={utenti}
          posts={posts}
          comments={comments}
          likes={likes}
          postFollowers={postFollowers}
          pendingPosts={pendingPosts}
          pendingRifiutati={pendingRifiutati}
          registro={registro}
          richiesteNickname={richiesteNickname}
          approvalEnabledPosts={approvalEnabledPosts}
          approvalEnabledGroups={approvalEnabledGroups}
          toggleApprovalPosts={toggleApprovalPosts}
          toggleApprovalGroups={toggleApprovalGroups}
          approvalEnabledPhotos={approvalEnabledPhotos}
          toggleApprovalPhotos={toggleApprovalPhotos}
          approvazioneEventiDrive={approvazioneEventiDrive}
          approvazioneEventiCollaboratori={
            approvazioneEventiCollaboratori
          }
          toggleApprovazioneEventiDrive={
            toggleApprovazioneEventiDrive
          }
          toggleApprovazioneEventiCollaboratori={
            toggleApprovazioneEventiCollaboratori
          }
          manutenzioneAttiva={manutenzioneAttiva}
          manutenzioneInCorso={manutenzioneInCorso}
          toggleManutenzione={toggleManutenzione}
          paroleVietate={paroleVietate}
          nuovaParola={nuovaParola}
          setNuovaParola={setNuovaParola}
          aggiungiParolaVietata={aggiungiParolaVietata}
          eliminaParolaVietata={eliminaParolaVietata}
          dispositiviPush={dispositiviPush}
          conteggioPushInCorso={conteggioPushInCorso}
          caricaDispositiviPush={caricaDispositiviPush}
          toggleBan={toggleBan}
          eliminaUtente={eliminaUtente}
          descriviNewsletter={descriviNewsletter}
          descriviSiNo={descriviSiNo}
          altriDatiUtente={altriDatiUtente}
          instagramAutoSpotted={instagramAutoSpotted}
          instagramAutoEventi={instagramAutoEventi}
          instagramHashtags={instagramHashtags}
          salvaInstagramHashtags={
            salvaInstagramHashtags
          }
          cambiaRuolo={cambiaRuolo}
          onVaiModerazione={() =>
            setAdminHubSezione("pending")
          }
          onApriSpotted={(postId) => {
            setAdminHubAperto(false);
            apriSpotted(postId);
          }}
        />
        </Suspense>
      )}

      {adminHubSezione === "pending" && (
        <>
          <section className="admin-hub-card">
            <h3>
              ✏️ Cambi nickname ({richiesteNickname.length})
            </h3>

            {richiesteNickname.length === 0 && (
              <p>Nessuna richiesta di cambio nickname.</p>
            )}

            {richiesteNickname.map((richiesta) => (
              <div
                key={richiesta.id}
                className="user-card nickname-request"
              >
                <p>
                  <strong>Da:</strong>{" "}
                  {richiesta.oldNickname || "(vuoto)"}
                </p>

                <p>
                  <strong>A:</strong>{" "}
                  {richiesta.newNickname}
                </p>

                <p>
                  <strong>Richiesta il:</strong>{" "}
                  {richiesta.createdAt
                    ? new Date(
                        richiesta.createdAt
                      ).toLocaleString("it-IT")
                    : "-"}
                </p>

                <button
                  onClick={() =>
                    approvaRichiestaNickname(richiesta)
                  }
                >
                  ✅ Approva
                </button>

                <button
                  onClick={() =>
                    rifiutaRichiestaNickname(richiesta)
                  }
                  style={{ marginLeft: "10px" }}
                >
                  ❌ Rifiuta
                </button>
              </div>
            ))}
          </section>

          <section className="admin-hub-card">
            <h3>
              📝 Spotted da approvare ({pendingPosts.length})
            </h3>

            {pendingPosts.length === 0 && (
              <p>Nessuno spotted in attesa.</p>
            )}

            <AdminPanel
              pendingPosts={pendingPosts}
              approvaPost={approvaPost}
              rifiutaPost={rifiutaPost}
              utenti={utenti}
              isAdmin={isAdmin}
            />
          </section>
        </>
      )}

      {adminHubSezione === "pubblicati" && puoModerare && (
        <DaPubblicareInstagram
          posts={posts}
          comments={comments}
          likes={likes}
          isAdmin={isAdmin}
          approvaPostInstagram={approvaPostInstagram}
          rifiutaPostInstagram={rifiutaPostInstagram}
          instagramAutoSpotted={instagramAutoSpotted}
          instagramAutoEventi={instagramAutoEventi}
          toggleInstagramAutoSpotted={toggleInstagramAutoSpotted}
          toggleInstagramAutoEventi={toggleInstagramAutoEventi}
        />
      )}

    </div>
  </div>
)}


{!onboardingInCorso && (
<div data-usage-sezione="spotted">

<div className="spotted-testa-riga">
<h2>Spotted pubblicati</h2>
{isAdmin && (
<div className="spotted-testa-strumenti">
<input
type="text"
placeholder="Cerca negli spotted..."
value={ricercaSpotted}
onChange={(e) =>
setRicercaSpotted(e.target.value)
}
/>
<button
type="button"
className="spotted-elimina-tutti"
onClick={eliminaTuttiPost}
disabled={eliminazioneTuttiSpotted || posts.length === 0}
title="Elimina tutti gli spotted pubblicati"
>
{eliminazioneTuttiSpotted
  ? "Eliminazione…"
  : "🗑️ Elimina tutti"}
</button>
</div>
)}
</div>
{feed
  .slice(0, limiteSpotted)
  .map((elemento) =>
  elemento.tipo === "comunicazione" ? (
  <article
    key={elemento.chiave}
    className="service-notice"
  >
    <div className="service-notice-top">
      <span className="service-notice-label">
        🔧 COMUNICAZIONE DI SERVIZIO
      </span>

      {isAdmin && (
        <button
          className="service-notice-delete"
          onClick={() =>
            eliminaComunicazioneServizio(
              elemento.comunicazione.id
            )
          }
          aria-label="Elimina comunicazione di servizio"
          title="Elimina comunicazione"
        >
          ✕
        </button>
      )}
    </div>

    <p className="service-notice-text">
      {elemento.comunicazione.text}
    </p>

    <small className="service-notice-date">
      {new Date(
        elemento.comunicazione.createdAt
      ).toLocaleString("it-IT", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      })}
    </small>
  </article>
  ) : elemento.tipo === "modulo" ? (
  (() => {
    const modulo = elemento.modulo;

    const rispostaUtente =
      rispostaModuloUtente(modulo.id);

    const risposte =
      risposteDelModulo(modulo.id);

    const domande = Array.isArray(
      modulo.questions
    )
      ? modulo.questions
      : [];

    const bozza =
      risposteBozza[modulo.id] || {};

    return (
  <article
    key={elemento.chiave}
    className={`service-notice form-notice form-notice-${
      modulo.kind === "sondaggio"
        ? "sondaggio"
        : "feedback"
    }`}
  >
    <div className="service-notice-top">
      <span className="service-notice-label">
        {modulo.kind === "sondaggio"
          ? "📊 SONDAGGIO"
          : "📝 FEEDBACK"}
      </span>

      {isAdmin && (
        <button
          className="service-notice-delete"
          onClick={() =>
            eliminaModuloServizio(modulo.id)
          }
          aria-label="Elimina modulo"
          title="Elimina modulo"
        >
          ✕
        </button>
      )}
    </div>

    <p className="service-notice-text">
      {modulo.text}
    </p>

    <div className="form-notice-questions">
      {domande.map((domanda, indice) => {
        const rispostaData = (
          rispostaUtente?.answers || []
        ).find(
          (risposta) =>
            risposta.questionId === domanda.id
        );

        const opzioni = Array.isArray(
          domanda.opzioni
        )
          ? domanda.opzioni
          : [];

        const mostraRisultati =
          Boolean(rispostaUtente) || isAdmin;

        return (
          <div
            key={domanda.id}
            className="form-notice-question"
          >
            <p className="form-notice-question-text">
              {indice + 1}. {domanda.testo}
            </p>

            {!user && (
              <p className="form-notice-locked">
                🔒 Accedi per rispondere
              </p>
            )}

            {user &&
              !rispostaUtente &&
              domanda.tipo === "scelta" && (
              <div
                className="form-notice-options"
                role="radiogroup"
                aria-label={domanda.testo}
              >
                {opzioni.map((opzione) => {
                  const scelta =
                    bozza[domanda.id] ===
                    opzione;

                  return (
                    <label
                      key={opzione}
                      className={`form-notice-option${
                        scelta
                          ? " is-scelta"
                          : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${modulo.id}-${domanda.id}`}
                        checked={scelta}
                        onChange={() =>
                          setRisposteBozza(
                            (stato) => ({
                              ...stato,
                              [modulo.id]: {
                                ...(stato[
                                  modulo.id
                                ] || {}),
                                [domanda.id]:
                                  opzione
                              }
                            })
                          )
                        }
                      />

                      <span>{opzione}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {user &&
              !rispostaUtente &&
              domanda.tipo === "testo" && (
              <textarea
                className="form-notice-textarea"
                rows="3"
                maxLength={500}
                value={
                  bozza[domanda.id] || ""
                }
                placeholder="Scrivi la tua risposta..."
                onChange={(e) =>
                  setRisposteBozza(
                    (stato) => ({
                      ...stato,
                      [modulo.id]: {
                        ...(stato[
                          modulo.id
                        ] || {}),
                        [domanda.id]:
                          e.target.value
                      }
                    })
                  )
                }
              />
            )}

            {mostraRisultati &&
              domanda.tipo === "scelta" && (
              <ul className="form-notice-results">
                {opzioni.map((opzione) => {
                  const totale = risposte.length;

                  const voti = risposte.filter(
                    (risposta) =>
                      (
                        risposta.answers || []
                      ).some(
                        (rispostaDomanda) =>
                          rispostaDomanda.questionId ===
                            domanda.id &&
                          rispostaDomanda.option ===
                            opzione
                      )
                  ).length;

                  const percentuale = totale
                    ? Math.round(
                        (voti / totale) * 100
                      )
                    : 0;

                  return (
                    <li
                      key={opzione}
                      className={`form-notice-result${
                        rispostaData?.option ===
                        opzione
                          ? " is-scelta"
                          : ""
                      }`}
                    >
                      <div className="form-notice-result-row">
                        <span>{opzione}</span>
                        <span>
                          {voti} · {percentuale}%
                        </span>
                      </div>

                      <div className="form-notice-bar">
                        <span
                          style={{
                            width: `${percentuale}%`
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {mostraRisultati &&
              domanda.tipo === "testo" &&
              rispostaData?.text && (
              <p className="form-notice-own-answer">
                La tua risposta: “
                {rispostaData.text}”
              </p>
            )}
          </div>
        );
      })}
    </div>

    {user && !rispostaUtente && (
      <button
        type="button"
        className="form-notice-submit"
        onClick={() =>
          inviaRisposteModulo(modulo)
        }
        disabled={Boolean(
          moduliInInvio[modulo.id]
        )}
      >
        {moduliInInvio[modulo.id]
          ? "Invio..."
          : "Invia risposte"}
      </button>
    )}

    {rispostaUtente && (
      <p className="form-notice-thanks">
        ✅ Risposta inviata · {risposte.length}{" "}
        {risposte.length === 1
          ? "partecipante"
          : "partecipanti"}
      </p>
    )}

    {isAdmin && risposte.length > 0 && (
      <details className="form-notice-admin">
        <summary>
          Risposte ricevute ({risposte.length})
        </summary>

        <ul>
          {risposte.slice(0, 50).map((risposta) => (
            <li key={risposta.id}>
              <strong>
                {risposta.nickname || "Anonimo"}
              </strong>

              {domande.map((domanda) => {
                const rispostaData = (
                  risposta.answers || []
                ).find(
                  (rispostaDomanda) =>
                    rispostaDomanda.questionId ===
                    domanda.id
                );

                if (!rispostaData) return null;

                return (
                  <span
                    key={domanda.id}
                    className="form-notice-admin-answer"
                  >
                    {domanda.testo}:{" "}
                    {rispostaData.option ||
                      rispostaData.text}
                  </span>
                );
              })}
            </li>
          ))}
        </ul>
      </details>
    )}

    <small className="service-notice-date">
      {new Date(
        modulo.createdAt
      ).toLocaleString("it-IT", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      })}
    </small>
  </article>
    );
  })()
  ) : (
  <Post
    key={elemento.chiave}
    post={elemento.post}
    comments={comments}
    user={user}
    commentInputs={commentInputs}
    setCommentInputs={setCommentInputs}
    inviaCommento={inviaCommento}
    likes={likes}
    toggleLike={toggleLike}
    isAdmin={isAdmin}
    caricaCommenti={caricaCommenti}
    eliminaPost={eliminaPost}
    segnalaPost={segnalaPost}
    postFollowers={postFollowers}
    toggleFollowPost={toggleFollowPost}
    followRequestInProgress={followRequestInProgress}
    utenti={utenti}
    nickname={savedNickname}
    puoModerare={puoModerare}
  />
  )
)}

{user &&
  (feed.length > postVisibili ||
    altriPostDisponibili) && (
  <button
    onClick={caricaAltriPost}
    disabled={caricandoAltriPost}
  >
    {caricandoAltriPost
      ? "Carico…"
      : "Mostra altri spotted"}
  </button>
)}

{!user &&
  limiteSpotted <
    Math.min(
      feed.length,
      LIMITE_SPOTTED_VISITATORI
    ) && (
    <button
      onClick={() =>
        setSpottedVisitatoriVisibili(
          spottedVisitatoriVisibili +
            PASSO_SPOTTED_VISITATORI
        )
      }
    >
      Mostra altri spotted
    </button>
  )}

{!user &&
  limiteSpotted >=
    LIMITE_SPOTTED_VISITATORI &&
  feed.length > LIMITE_SPOTTED_VISITATORI && (
    <p className="spotted-visitors-lock">
      🔒 Accedi per visualizzare gli altri
      spotted
    </p>
  )}

</div>
)}

{/*
  Direct: la pagina delle chat. Sta sopra al feed e si apre con uno
  swipe verso sinistra. Il Fiume e' la prima card, poi le chat dei
  gruppi e la card dei gruppi.
*/}
{user && savedNickname && !onboardingInCorso && schermataDirect && (
  <div className="direct-pagina">

    <div className="direct-testa">

      <div className="direct-testa-testi">
        <h1>Direct</h1>
        <p>
          Chat dei gruppi e chat temporanea
          <span className="solo-touch">
            {" "}· swipe a sinistra per il centro eventi
          </span>
        </p>
      </div>

      {isDesktop && (
        <DesktopNav pagina="direct" voci={vociNavDesktop} />
      )}

    </div>

    <ChatTemporaneaFinestra
      onApri={() => setChatTemporaneaAperta(true)}
    />

    <DirectChats
      user={user}
      nickname={savedNickname}
      isAdmin={isAdmin}
      puoModerare={puoModerare}
      posts={posts}
      likes={likes}
      gruppi={gruppi}
      gruppiIscritti={gruppiIscritti}
      onMettiLike={toggleLike}
    />

    {user && !onboardingInCorso && (
  <details
    className="admin-dashboard"
    data-usage-sezione="gruppi"
  >

<summary className="admin-dashboard-head">
  <span className="admin-dashboard-titolo">
    📚 Gruppi ({gruppi.length})
  </span>

  <span className="card-testa-apri admin-dashboard-apri">
    <span className="admin-dashboard-apri-chiuso">
      Tocca per aprire ▾
    </span>
    <span className="admin-dashboard-apri-aperto">
      Tocca il titolo per chiudere ▴
    </span>
  </span>
</summary>

{isAdmin && (

  <div className="section-card">

<h2>➕ Nuovo gruppo</h2>
    <input
      type="text"
      placeholder="Nome gruppo"
      value={nomeGruppo}
      onChange={(e) =>
        setNomeGruppo(e.target.value)
      }
    />

    <textarea
      placeholder="Descrizione"
      value={descrizioneGruppo}
      onChange={(e) =>
        setDescrizioneGruppo(
          e.target.value
        )
      }
    />

      <label
      style={{
        display: "block",
        marginTop: "10px",
        color: "#ccc",
        fontSize: "14px"
      }}
    >
      📷 Foto del gruppo
    </label>

    <input
      key={fotoGruppo ? "con-foto" : "senza-foto"}
      type="file"
      accept="image/*"
      onChange={(e) =>
        selezionaFoto(e, setFotoGruppo)
      }
    />

    {fotoGruppo && (
      <div>
        <img
          src={fotoGruppo}
          alt="Anteprima"
          className="group-photo-preview"
        />
        <button
          onClick={() => setFotoGruppo("")}
        >
          Rimuovi foto
        </button>
      </div>
    )}

    <input
      type="text"
      placeholder="Link separati da virgola"
      value={linkGruppo}
      onChange={(e) =>
        setLinkGruppo(
          e.target.value
        )
      }
    />

    <label className="group-retention-label">
      🗑 Eliminazione automatica dei messaggi
    </label>

    <select
      className="group-retention-select"
      value={eliminazioneGruppo}
      onChange={(e) =>
        setEliminazioneGruppo(e.target.value)
      }
    >
      <option value="7">1 settimana (predefinito)</option>
      <option value="15">15 giorni</option>
      <option value="30">30 giorni</option>
      <option value="90">3 mesi</option>
      <option value="0">Mai</option>
    </select>

    <button
      onClick={aggiungiGruppo}
    >
      ➕ Aggiungi gruppo
    </button>

  </div>

)}

{gruppi.map((gruppo) => (
  <div key={gruppo.id} className="group-card">

    {gruppo.photo && (
      <img
        className="group-photo"
        src={gruppo.photo}
        alt={gruppo.name}
      />
    )}

    <div className="group-info">

      <h3 className="group-title">
        {gruppo.name}
      </h3>

      {gruppo.description && (
        <p className="group-description">
          {gruppo.description}
        </p>
      )}

      <p className="group-chat-info">
        💬 Chat del gruppo ·{" "}
        {retentionGruppo(gruppo) > 0
          ? `messaggi eliminati dopo ${etichettaEliminazioneGruppo(
              retentionGruppo(gruppo)
            )}`
          : "messaggi sempre visibili"}
      </p>

      <div className="group-links">
        {gruppo.links
          ?.filter((link) => link)
          .map((link, index) => (
            <a
              key={index}
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="group-link-btn"
            >
              🔗 Apri gruppo
            </a>
          ))}
      </div>

      {user ? (
        <button
          type="button"
          className="group-chat-open group-chat-entra"
          onClick={() => entraNelGruppoPermanente(gruppo)}
        >
          {gruppiIscritti[gruppo.id]
            ? "💬 Apri chat del gruppo"
            : "💬 Entra nel gruppo"}
        </button>
      ) : (
        <p className="group-chat-accesso">
          🔒 Accedi per entrare nel gruppo
        </p>
      )}

      {isAdmin && (
        <div className="group-admin-actions">

          <button
            onClick={() => {
              setGruppoInModifica(gruppo.id);
              setNomeGruppoEdit(gruppo.name || "");
              setDescrizioneGruppoEdit(
                gruppo.description || ""
              );
              setFotoGruppoEdit(gruppo.photo || "");
              setLinkGruppoEdit(
                gruppo.links?.join(", ") || ""
              );
              setEliminazioneGruppoEdit(
                String(retentionGruppo(gruppo))
              );
            }}
          >
            ✏️ Modifica
          </button>

          <button
            onClick={() =>
              eliminaGruppo(gruppo.id)
            }
          >
            🗑 Elimina
          </button>

        </div>
      )}

    </div>
  </div>
))}

{isAdmin && gruppoInModifica && (

  <div className="section-card">

    <h3>✏️ Modifica gruppo</h3>

    <input
      type="text"
      value={nomeGruppoEdit}
      onChange={(e) =>
        setNomeGruppoEdit(
          e.target.value
        )
      }
      placeholder="Nome gruppo"
    />

    <textarea
      value={descrizioneGruppoEdit}
      onChange={(e) =>
        setDescrizioneGruppoEdit(
          e.target.value
        )
      }
      placeholder="Descrizione"
    />

      <label
      style={{
        display: "block",
        marginTop: "10px",
        color: "#ccc",
        fontSize: "14px"
      }}
    >
      📷 Foto del gruppo
    </label>

    <input
      key={fotoGruppoEdit ? "con-foto" : "senza-foto"}
      type="file"
      accept="image/*"
      onChange={(e) =>
        selezionaFoto(e, setFotoGruppoEdit)
      }
    />

    {fotoGruppoEdit && (
      <div>
        <img
          src={fotoGruppoEdit}
          alt="Anteprima"
          className="group-photo-preview"
        />
        <button
          onClick={() => setFotoGruppoEdit("")}
        >
          Rimuovi foto
        </button>
      </div>
    )}

    <input
      type="text"
      value={linkGruppoEdit}
      onChange={(e) =>
        setLinkGruppoEdit(
          e.target.value
        )
      }
      placeholder="Link separati da virgola"
    />

    <label className="group-retention-label">
      🗑 Eliminazione automatica dei messaggi
    </label>

    <select
      className="group-retention-select"
      value={eliminazioneGruppoEdit}
      onChange={(e) =>
        setEliminazioneGruppoEdit(e.target.value)
      }
    >
      <option value="7">1 settimana (predefinito)</option>
      <option value="15">15 giorni</option>
      <option value="30">30 giorni</option>
      <option value="90">3 mesi</option>
      <option value="0">Mai</option>
    </select>

    <button
      onClick={salvaModificaGruppo}
    >
      💾 Salva modifiche
    </button>

    <button
      onClick={() =>
        setGruppoInModifica(null)
      }
      style={{
        marginLeft: "10px"
      }}
    >
      ❌ Annulla
    </button>

  </div>

)}
  </details>
)}

  </div>
)}

{/* Centro eventi: aperto a tutti, sopra il Direct o il feed ospiti. */}
{puoAccedereEventi &&
  paginaEventiAperta &&
  (schermataDirect || !user) && (
  <Suspense
    fallback={
      <div className="splash-caption">Caricamento…</div>
    }
  >
  <CentroEventi
    ruolo={ruolo}
    utente={{
      uid: user?.uid || "",
      nickname: savedNickname || ""
    }}
    onRichiediAccesso={apriAccesso}
    onPropostaCreata={caricaPost}
    navDesktop={
      isDesktop ? (
        <DesktopNav pagina="eventi" voci={vociNavDesktop} />
      ) : null
    }
  />
  </Suspense>
)}

{/* Controllo dello spotted in corso: evita invii ripetuti. */}
{controlloSpottedAperto && (
  <div
    className="pannello-sfondo spotted-check-sfondo"
    role="presentation"
  >
    <div
      className="spotted-check-popup"
      role="status"
      aria-live="polite"
    >
      <span
        className="spotted-check-giro"
        aria-hidden="true"
      />

      <strong>
        Stiamo controllando il tuo spotted
      </strong>

      <p>
        Ci vuole qualche secondo. Non premere di nuovo
        Invia: appena è pronto lo trovi nel feed.
      </p>
    </div>
  </div>
)}

{/* Chat di un gruppo permanente aperta dai dettagli del gruppo. */}
{gruppoChatAperto && (
  <GroupChat
    group={{
      id: gruppoChatAperto.id,
      name: gruppoChatAperto.name || "Gruppo",
      photo: gruppoChatAperto.photo || ""
    }}
    user={user}
    nickname={savedNickname}
    onClose={() => setGruppoChatAperto(null)}
    puoEntrare
    isAdmin={isAdmin}
    puoModerare={puoModerare}
    permanente
    retentionGiorni={retentionGruppo(gruppoChatAperto)}
  />
)}

{/* La chat temporanea completa, a tutto schermo sopra il Direct. */}
{chatTemporaneaAperta && schermataDirect && (
  <div
    className="chat-temporanea-sfondo"
    role="presentation"
  >
    <div
      className="chat-temporanea-popup"
      role="dialog"
      aria-modal="true"
      aria-label="Chat temporanea"
    >
      <div className="chat-temporanea-popup-corpo">
        <RiverChat
          user={user}
          nickname={savedNickname}
          isAdmin={isAdmin}
          espansa
          onChiudi={() => setChatTemporaneaAperta(false)}
        />
      </div>
    </div>
  </div>
)}

{mostraAvvisoDirect && !schermataDirect && !paginaEventiAperta && (
  <div
    className={`direct-avviso${user ? "" : " is-ospite"}`}
    role="dialog"
    aria-label={
      user
        ? "Suggerimento per lo swipe"
        : "Swipe per aprire gli eventi"
    }
  >
    <img
      className="direct-avviso-immagine"
      src={`${process.env.PUBLIC_URL || ""}/swipe-sinistra.svg`}
      alt="Mano che scorre verso sinistra"
    />

    <div className="direct-avviso-contenuto">
      <div className="direct-avviso-testi">
        <div className="direct-avviso-titolo-riga">
          <strong>
            {user
              ? "Fai lo swipe a sinistra"
              : "Swipe a sinistra per gli eventi"}
          </strong>

          {!user && (
            <span
              className="direct-avviso-countdown"
              aria-label={`Scompare tra ${secondiAvvisoDirect} secondi`}
            >
              {secondiAvvisoDirect}s
            </span>
          )}
        </div>

        <p>
          {user
            ? "Apri il Direct. Dal Direct, fai un altro swipe a sinistra per il Centro eventi."
            : "Apri il Centro eventi: tra pochi secondi questo avviso sparisce."}
        </p>
      </div>
    </div>
  </div>
)}

    </div>
  );
}

export default App;