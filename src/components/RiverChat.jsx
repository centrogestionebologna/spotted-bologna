import { useEffect, useMemo, useRef, useState } from "react";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc
} from "../datiSql";

import { db } from "../firebase";
import { analizzaPubblicita } from "../utils/moderazione";
import { registraEvento } from "../utils/registro";
import {
  impostaCampanellaRiverChat,
  leggiCampanellaRiverChat,
  notificaNuovoPending,
  notificaRiverChat,
  notificaSpottedAnonimo
} from "../services/pushSender";

/*
 * Il Fiume: una chat effimera dove gli utenti registrati lasciano un
 * messaggio con il proprio nickname. I messaggi si accumulano
 * dall'alto verso il basso, come su WhatsApp, e restano visibili per
 * dieci minuti. Vivono in riverMessages e vengono cancellati appena
 * scade la loro durata.
 */
const COLLEZIONE = "riverMessages";
const DURATA = 10 * 60 * 1000;
const CARATTERI_MASSIMI = 80;
const RITMO_AGGIORNAMENTO = 1000;

/* Con quattro voci contemporanee il fiume entra in piena. */
const SOGLIA_PIENA = 4;

/*
 * La memoria del fiume vive in una collezione a parte, letta solo
 * dagli admin: ogni foglia scritta resta lì, anche dopo che è sparita
 * dalla corrente.
 */
const COLLEZIONE_MEMORIA = "riverMemory";

/* Come funziona: nel pop up sta dentro un riquadro che si apre. */
const TESTO_INTRO =
  "Una chat che non resta. Scrivi un messaggio con il tuo nickname: " +
  "compare in fondo alla chat e resta visibile per dieci minuti, poi " +
  "si cancella. I messaggi si leggono dall'alto verso il basso, come " +
  "su WhatsApp. Nessuno può rileggerli dopo, nemmeno tu. Puoi " +
  "scriverne quanti vuoi, uno dopo l'altro. I messaggi con link o " +
  "pubblicità vengono scartati. Con la campanella ricevi una notifica " +
  "per ogni nuovo messaggio. Se hai un'ora in mente, il 📅 programma " +
  "un avviso: resta in coda con giorno e ora finché non arriva quel " +
  "momento.";

/* Ogni voce ha un simbolo diverso: il glifo dipende dal client. */
const GLIFI = ["⚡", "🛰️", "💠", "🔹", "◈", "▮"];

const nuovoIdFoglia = () =>
  `foglia-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const creaClientId = () => {
  if (typeof window === "undefined") {
    return "fiume";
  }

  try {
    const salvato = window.sessionStorage.getItem(
      "spotted-fiume-client"
    );

    if (salvato) {
      return salvato;
    }

    const nuovo = `f-${Math.random()
      .toString(36)
      .slice(2, 10)}`;

    window.sessionStorage.setItem(
      "spotted-fiume-client",
      nuovo
    );

    return nuovo;
  } catch (errore) {
    return "fiume";
  }
};

const hashTesto = (valore) => {
  let hash = 0;

  for (let i = 0; i < valore.length; i += 1) {
    hash = (hash * 31 + valore.charCodeAt(i)) % 100000;
  }

  return hash;
};

/*
 * Corsia, inclinazione e ritardo visivo: la corrente scende dall'alto
 * verso il basso e non è mai dritta.
 */
const stileFoglia = (id) => {
  const hash = hashTesto(id);
  const corsie = [26, 36, 46, 56, 66, 74];
  const corsia = corsie[hash % corsie.length];
  const scarto = (hash % 3) - 1;
  const rotazione = ((hash % 11) - 5) * 0.6;

  return {
    corsia: corsia + scarto,
    /* Uno scarto verticale evita che due foglie si accavallino. */
    salto: (hash % 7) * 10,
    rotazione,
    glifo: GLIFI[hash % GLIFI.length]
  };
};

/*
 * Appuntamenti: "ci vediamo alle 18:30". Il calendario mette in
 * acqua una barchetta che resta ormeggiata nella rada finché non
 * arriva l'ora scelta, poi salpa e sparisce.
 */
const BARCHETTE_IN_RADA = 3;
const PARTENZA_BARCHETTA = 2600;

const dueCifre = (numero) => String(numero).padStart(2, "0");

const valorePerInput = (ms) => {
  const quando = new Date(ms);

  return `${quando.getFullYear()}-${dueCifre(
    quando.getMonth() + 1
  )}-${dueCifre(quando.getDate())}T${dueCifre(
    quando.getHours()
  )}:${dueCifre(quando.getMinutes())}`;
};

/* Di default un'ora avanti, sullo scatto del quarto d'ora. */
const prossimoAppuntamento = () => {
  const quando = new Date(Date.now() + 60 * 60 * 1000);

  quando.setSeconds(0, 0);
  quando.setMinutes(Math.ceil(quando.getMinutes() / 15) * 15);

  return valorePerInput(quando.getTime());
};

const etichettaAppuntamento = (ms) => {
  const quando = new Date(ms);

  if (Number.isNaN(quando.getTime())) {
    return "";
  }

  const ora = `${dueCifre(quando.getHours())}:${dueCifre(
    quando.getMinutes()
  )}`;
  const oggi = new Date();
  const inizioOggi = new Date(
    oggi.getFullYear(),
    oggi.getMonth(),
    oggi.getDate()
  ).getTime();
  const inizioGiorno = new Date(
    quando.getFullYear(),
    quando.getMonth(),
    quando.getDate()
  ).getTime();
  const giorni = Math.round((inizioGiorno - inizioOggi) / 86400000);

  if (giorni === 0) {
    return `oggi ${ora}`;
  }

  if (giorni === 1) {
    return `domani ${ora}`;
  }

  if (giorni === -1) {
    return `ieri ${ora}`;
  }

  return `${quando.toLocaleDateString("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "short"
  })} ${ora}`;
};

const etaMessaggio = (messaggio, adesso) => {
  const istante = Number(messaggio.createdAtMs);

  if (Number.isFinite(istante) && istante > 0) {
    return adesso - istante;
  }

  const data = new Date(messaggio.createdAt || 0).getTime();

  return Number.isNaN(data) ? DURATA : adesso - data;
};

const formattaRestanti = (secondi) => {
  const totale = Math.max(0, Math.ceil(Number(secondi) || 0));
  const minuti = Math.floor(totale / 60);
  return `${minuti}:${dueCifre(totale % 60)}`;
};

const nomeAutore = (messaggio) => {
  const nome = String(messaggio?.nickname || "").trim();

  if (nome) {
    return nome.slice(0, 60);
  }

  return messaggio?.authorId && messaggio.authorId !== "anonimo"
    ? "Utente"
    : "Ospite";
};

const chiaveCampanella = (uid) =>
  `spotted-fiume-campanella-${uid || ""}`;

/*
 * La scelta della campanella resta anche nel browser: quando la chat
 * si riapre l'icona parte gia' nello stato giusto, senza cambiare
 * immagine mentre arriva la risposta del Worker.
 */
const leggiCampanellaLocale = (uid) => {
  if (!uid || typeof window === "undefined") {
    return null;
  }

  try {
    const valore = window.localStorage.getItem(
      chiaveCampanella(uid)
    );

    if (valore === "1") return true;
    if (valore === "0") return false;
    return null;
  } catch (errore) {
    return null;
  }
};

const salvaCampanellaLocale = (uid, attive) => {
  if (!uid || typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      chiaveCampanella(uid),
      attive ? "1" : "0"
    );
  } catch (errore) {
    /* Lo stato arriva comunque dal Worker. */
  }
};

function RiverChat({
  user,
  nickname = "",
  isAdmin = false,
  /* Nel pop up la chat e' gia' aperta: niente compressa. */
  espansa = false,
  onChiudi = null
}) {
  const nicknameUtente =
    String(
      nickname || user?.displayName || "Utente"
    )
      .trim()
      .slice(0, 60) || "Utente";
  const [messaggi, setMessaggi] = useState([]);
  const [ottimistici, setOttimistici] = useState([]);
  const [adesso, setAdesso] = useState(() => Date.now());
  const [testo, setTesto] = useState("");
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState("");
  const [avviso, setAvviso] = useState("");
  const [sassi, setSassi] = useState([]);
  const [barchette, setBarchette] = useState([]);
  const [suono, setSuono] = useState(false);
  const [memoria, setMemoria] = useState([]);
  const [memoriaAperta, setMemoriaAperta] = useState(false);
  const [memoriaLetta, setMemoriaLetta] = useState(false);
  const [svuotamentoMemoria, setSvuotamentoMemoria] =
    useState(false);
  const [inviate, setInviate] = useState({});
  const [scrivendo, setScrivendo] = useState(false);
  const [campanella, setCampanella] = useState(
    () => leggiCampanellaLocale(user?.uid) === true
  );
  const [campanellaPronta, setCampanellaPronta] = useState(false);
  const [campanellaInCorso, setCampanellaInCorso] = useState(false);
  const campanellaLocale = leggiCampanellaLocale(user?.uid);
  const campanellaAttiva = campanellaPronta
    ? campanella
    : campanellaLocale === true;

  /* La card parte compressa: il titolo apre il resto, il tocco sul
     titolo la richiude. */
  const [compressa, setCompressa] = useState(!espansa);
  const [appuntamentoAperto, setAppuntamentoAperto] = useState(false);
  const [appuntamentoQuando, setAppuntamentoQuando] = useState(
    prossimoAppuntamento
  );

  const clientIdRef = useRef(creaClientId());
  const pulizieRef = useRef(new Set());
  /* Le foglie già archiviate in questa sessione, per non riscriverle. */
  const archiviateRef = useRef(new Set());
  const inputRef = useRef(null);
  const chatCorpoRef = useRef(null);
  const audioRef = useRef(null);
  const appuntamentoRef = useRef(null);

  /* La corrente arriva in tempo reale: leggo solo l'ultimo tratto. */
  useEffect(() => {
    const messaggiQuery = query(
      collection(db, COLLEZIONE),
      orderBy("createdAtMs", "desc"),
      limit(200)
    );

    return onSnapshot(
      messaggiQuery,
      (snapshot) => {
        setMessaggi(
          snapshot.docs.map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
        );

        setErrore("");
      },
      (erroreFiume) => {
        console.error(
          "Errore nel caricamento del fiume:",
          erroreFiume
        );

        setErrore(
          `Nessuna connessione: ${erroreFiume.message}`
        );
      }
    );
  }, []);

  /*
   * La rada: solo i documenti con un'ora di appuntamento hanno
   * appuntamentoMs, quindi l'ordine su quel campo pesca soltanto
   * le barchette, senza filtri composti.
   */
  useEffect(() => {
    const barcheQuery = query(
      collection(db, COLLEZIONE),
      orderBy("appuntamentoMs", "asc"),
      limit(20)
    );

    return onSnapshot(
      barcheQuery,
      (snapshot) => {
        setBarchette(
          snapshot.docs.map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
        );
      },
      (erroreRada) => {
        console.warn(
          "La rada delle barchette non risponde:",
          erroreRada
        );
      }
    );
  }, []);

  /* Carica se l'utente vuole le notifiche della chat temporanea. */
  useEffect(() => {
    let vivo = true;

    if (!user?.uid) {
      setCampanella(false);
      setCampanellaPronta(true);
      return undefined;
    }

    const locale = leggiCampanellaLocale(user.uid);

    if (locale !== null) {
      setCampanella(locale);
    }

    setCampanellaPronta(false);

    leggiCampanellaRiverChat()
      .then((risposta) => {
        if (!vivo) return;

        const attive = risposta?.attive === true;
        setCampanella(attive);
        salvaCampanellaLocale(user.uid, attive);
      })
      .catch((erroreCampanella) => {
        console.warn(
          "Stato campanella chat temporanea non letto:",
          erroreCampanella
        );
      })
      .finally(() => {
        if (vivo) setCampanellaPronta(true);
      });

    return () => {
      vivo = false;
    };
  }, [user?.uid]);

  /* Un battito aggiorna il conto alla rovescia dei dieci minuti. */
  useEffect(() => {
    const battito = window.setInterval(
      () => setAdesso(Date.now()),
      RITMO_AGGIORNAMENTO
    );

    return () => window.clearInterval(battito);
  }, []);

  /*
   * Le foglie passate da un pezzo vengono tolte dal database.
   * Se le regole non lo permettono, il messaggio resta invisibile
   * lato client: nessun errore mostrato all'utente.
   */
  useEffect(() => {
    messaggi.forEach((messaggio) => {
      /* Le barchette aspettano l'ora: non sono foglie. */
      if (messaggio.tipo === "appuntamento") {
        return;
      }

      const eta = etaMessaggio(messaggio, Date.now());

      if (eta < DURATA + 4000) {
        return;
      }

      if (pulizieRef.current.has(messaggio.id)) {
        return;
      }

      pulizieRef.current.add(messaggio.id);

      deleteDoc(doc(db, COLLEZIONE, messaggio.id)).catch(
        () => {}
      );
    });
  }, [messaggi]);

  /*
   * Le foglie appena inviate entrano subito nella corrente, senza
   * aspettare il database, e restano finché non arriva quella vera.
   */
  const messaggiUniti = useMemo(() => {
    if (ottimistici.length === 0) return messaggi;

    const idPresenti = new Set(
      messaggi.map((messaggio) => messaggio.id)
    );
    const localePresenti = new Set(
      messaggi
        .map((messaggio) => messaggio.clientMsgId)
        .filter(Boolean)
    );
    const inAttesa = ottimistici.filter(
      (messaggio) =>
        !idPresenti.has(messaggio.id) &&
        !localePresenti.has(messaggio.clientMsgId)
    );

    return inAttesa.length === 0
      ? messaggi
      : [...messaggi, ...inAttesa];
  }, [messaggi, ottimistici]);

  const visibili = useMemo(
    () =>
      messaggiUniti
        .map((messaggio) => ({
          ...messaggio,
          eta: etaMessaggio(messaggio, adesso)
        }))
        /* Le barchette non scendono con la corrente: stanno in rada. */
        .filter(
          (messaggio) => messaggio.tipo !== "appuntamento"
        )
        .filter(
          (messaggio) =>
            messaggio.eta >= 0 && messaggio.eta < DURATA
        )
        .sort((prima, seconda) => seconda.eta - prima.eta),
    [messaggiUniti, adesso]
  );

  /* In chat i messaggi si leggono dal piu' vecchio al piu' recente. */
  const messaggiChat = visibili;

  const ultimoMessaggioChatId =
    visibili.length > 0
      ? visibili[visibili.length - 1].id
      : "";

  /* La chat resta in fondo, come su WhatsApp. */
  useEffect(() => {
    if (!espansa || !chatCorpoRef.current) return;

    chatCorpoRef.current.scrollTop =
      chatCorpoRef.current.scrollHeight;
  }, [
    espansa,
    ultimoMessaggioChatId,
    visibili.length,
    appuntamentoAperto
  ]);

  /*
   * Una barchetta resta in acqua fino all'ora scelta: poi salpa,
   * porta via la sua scia e viene tolta dal database.
   */
  const barchetteInAcqua = useMemo(
    () =>
      barchette
        .filter((barchetta) => {
          const quando = Number(barchetta.appuntamentoMs);

          return (
            Number.isFinite(quando) &&
            adesso < quando + PARTENZA_BARCHETTA
          );
        })
        .sort(
          (prima, seconda) =>
            Number(prima.appuntamentoMs) -
            Number(seconda.appuntamentoMs)
        ),
    [barchette, adesso]
  );

  /* Le barchette salpate non restano appese al database. */
  useEffect(() => {
    barchette.forEach((barchetta) => {
      const quando = Number(barchetta.appuntamentoMs);

      if (
        !Number.isFinite(quando) ||
        adesso < quando + PARTENZA_BARCHETTA + 1500 ||
        pulizieRef.current.has(barchetta.id)
      ) {
        return;
      }

      pulizieRef.current.add(barchetta.id);

      deleteDoc(
        doc(db, COLLEZIONE, barchetta.id)
      ).catch(() => {});
    });
  }, [barchette, adesso]);

  /*
   * Ogni foglia che passa di qui finisce nella memoria, anche quelle
   * scritte da altri o da chi non ha un account: l'id del documento è
   * quello del messaggio, così la stessa foglia viene archiviata una
   * volta sola e la memoria resta completa per gli admin.
   */
  useEffect(() => {
    messaggi.forEach((messaggio) => {
      if (archiviateRef.current.has(messaggio.id)) {
        return;
      }

      archiviateRef.current.add(messaggio.id);

      setDoc(
        doc(db, COLLEZIONE_MEMORIA, messaggio.id),
        {
          text: messaggio.text || "",
          tipo: messaggio.tipo || "foglia",
          createdAt:
            messaggio.createdAt ||
            new Date().toISOString(),
          createdAtMs:
            Number(messaggio.createdAtMs) || Date.now(),
          authorId: messaggio.authorId || "anonimo",
          nickname: messaggio.nickname || ""
        },
        { merge: true }
      ).catch((erroreMemoria) => {
        archiviateRef.current.delete(messaggio.id);

        console.warn(
          "Foglia non archiviata nella memoria del fiume:",
          erroreMemoria
        );
      });
    });
  }, [messaggi]);

  /*
   * La memoria del fiume si legge solo quando l'admin apre l'archivio:
   * così non consuma letture a ogni apertura della chat.
   */
  useEffect(() => {
    if (isAdmin && memoriaAperta && !memoriaLetta) {
      setMemoriaLetta(true);
    }
  }, [isAdmin, memoriaAperta, memoriaLetta]);

  /*
   * La memoria del fiume arriva dal database e la legge solo l'admin:
   * contiene tutto quello che è stato scritto nella corrente, anche
   * dopo che le foglie sono sparite. Da qui una foglia può diventare
   * uno spotted, sempre passando dall'approvazione.
   */
  useEffect(() => {
    if (!isAdmin) {
      setMemoria([]);
      return undefined;
    }

    if (!memoriaLetta) return undefined;

    const memoriaQuery = query(
      collection(db, COLLEZIONE_MEMORIA),
      orderBy("createdAtMs", "desc")
    );

    return onSnapshot(
      memoriaQuery,
      (snapshot) => {
        setMemoria(
          snapshot.docs.map((documento) => ({
            id: documento.id,
            ...documento.data()
          }))
        );
      },
      (erroreMemoria) => {
        console.warn(
          "La memoria del fiume non risponde:",
          erroreMemoria
        );
      }
    );
  }, [isAdmin, memoriaLetta]);

  /* Chiudo il fiume sonoro quando la card sparisce. */
  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      audioRef.current = null;

      if (!audio) {
        return;
      }

      try {
        audio.sorgente.stop();
        audio.respiro.stop();
        audio.ctx.close();
      } catch (erroreChiusura) {
        /* Il contesto era già chiuso: niente da fare. */
      }
    };
  }, []);

  /*
   * Sul telefono la tastiera si apre e sposta tutta la pagina. Torno
   * a incollare la riga di scrittura sopra la tastiera, così si
   * vedono insieme la tastiera e il fiume, senza vuoti in mezzo.
   */
  useEffect(() => {
    const input = inputRef.current;
    const vista = window.visualViewport;

    if (!input) {
      return;
    }

    const sopraLaTastiera = () => {
      if (document.activeElement !== input) {
        return;
      }

      const riga = input.closest(".river-composer");

      if (!riga) {
        return;
      }

      const fondo = vista
        ? vista.offsetTop + vista.height
        : window.innerHeight;

      /* Otto pixel di respiro tra la riga e la tastiera. */
      const scarto = riga.getBoundingClientRect().bottom - (fondo - 8);

      if (Math.abs(scarto) > 2) {
        window.scrollBy({ top: scarto, behavior: "auto" });
      }
    };

    let attesa = null;

    const accendi = () => {
      window.clearTimeout(attesa);
      setScrivendo(true);
      window.requestAnimationFrame(sopraLaTastiera);
    };

    /*
     * Tocco sul pulsante: la pagina si allarga un attimo dopo, così il
     * dito trova ancora il pulsante dove l'ha toccato.
     */
    const spegni = () => {
      attesa = window.setTimeout(() => setScrivendo(false), 220);
    };

    input.addEventListener("focus", accendi);
    input.addEventListener("blur", spegni);

    /* La tastiera impiega un attimo ad aprirsi: riallineo quando cambia. */
    if (vista) {
      vista.addEventListener("resize", sopraLaTastiera);
    }

    return () => {
      window.clearTimeout(attesa);
      input.removeEventListener("focus", accendi);
      input.removeEventListener("blur", spegni);

      if (vista) {
        vista.removeEventListener("resize", sopraLaTastiera);
      }
    };
  }, []);

  /*
   * Il riquadro si apre direttamente sul calendario di sistema:
   * si sceglie giorno e ora, nient'altro da scrivere.
   */
  useEffect(() => {
    if (!appuntamentoAperto) {
      return;
    }

    const campo = appuntamentoRef.current;

    if (!campo) {
      return;
    }

    campo.focus({ preventScroll: true });

    const attesa = window.setTimeout(() => {
      try {
        campo.showPicker?.();
      } catch (erroreCalendario) {
        /* Alcuni browser aprono il calendario solo al tocco. */
      }
    }, 80);

    return () => window.clearTimeout(attesa);
  }, [appuntamentoAperto]);

  const alternaSuono = () => {
    if (typeof window === "undefined") {
      return;
    }

    if (suono) {
      const audio = audioRef.current;
      audioRef.current = null;
      setSuono(false);

      if (!audio) {
        return;
      }

      try {
        audio.guadagno.gain.cancelScheduledValues(
          audio.ctx.currentTime
        );
        audio.guadagno.gain.setTargetAtTime(
          0,
          audio.ctx.currentTime,
          0.15
        );

        window.setTimeout(() => {
          try {
            audio.sorgente.stop();
            audio.respiro.stop();
            audio.ctx.close();
          } catch (erroreChiusura) {
            /* Già fermo. */
          }
        }, 700);
      } catch (erroreSuono) {
        console.warn(
          "Suono del fiume non fermato:",
          erroreSuono
        );
      }

      return;
    }

    const Contesto =
      window.AudioContext || window.webkitAudioContext;

    if (!Contesto) {
      setAvviso(
        "Questo browser non può riprodurre l'audio."
      );

      return;
    }

    try {
      const ctx = new Contesto();
      const buffer = ctx.createBuffer(
        1,
        ctx.sampleRate * 2,
        ctx.sampleRate
      );
      const dati = buffer.getChannelData(0);
      let precedente = 0;

      for (let i = 0; i < dati.length; i += 1) {
        const bianco = Math.random() * 2 - 1;
        precedente = (precedente + 0.02 * bianco) / 1.02;
        dati[i] = precedente * 3.4;
      }

      const sorgente = ctx.createBufferSource();
      sorgente.buffer = buffer;
      sorgente.loop = true;

      const filtro = ctx.createBiquadFilter();
      filtro.type = "lowpass";
      filtro.frequency.value = 1100;
      filtro.Q.value = 0.7;

      const guadagno = ctx.createGain();
      guadagno.gain.value = 0;

      /* Un respiro lento fa salire e scendere l'acqua. */
      const respiro = ctx.createOscillator();
      respiro.frequency.value = 0.09;

      const respiroGain = ctx.createGain();
      respiroGain.gain.value = 0.03;

      sorgente.connect(filtro);
      filtro.connect(guadagno);
      respiro.connect(respiroGain);
      respiroGain.connect(guadagno.gain);
      guadagno.connect(ctx.destination);

      sorgente.start();
      respiro.start();

      if (ctx.state === "suspended") {
        ctx.resume();
      }

      guadagno.gain.linearRampToValueAtTime(
        0.06,
        ctx.currentTime + 1.6
      );

      audioRef.current = {
        ctx,
        sorgente,
        respiro,
        guadagno
      };

      setSuono(true);
      setAvviso("");
    } catch (erroreSuono) {
      console.warn(
        "Suono del fiume non avviato:",
        erroreSuono
      );

      setAvviso(
        "L'audio non parte in questo momento."
      );
    }
  };

  const alternaCampanella = async () => {
    if (!user?.uid || campanellaInCorso || !campanellaPronta) {
      return;
    }

    const nuove = !campanellaAttiva;
    setCampanellaInCorso(true);
    setErrore("");
    setAvviso("");
    setCampanella(nuove);
    salvaCampanellaLocale(user.uid, nuove);

    try {
      const risposta = await impostaCampanellaRiverChat(
        nuove
      );
      const attive = risposta?.attive === true;
      setCampanella(attive);
      salvaCampanellaLocale(user.uid, attive);
      setAvviso(
        attive
          ? "🔔 Campanella accesa: ricevi le notifiche dalla chat temporanea."
          : "🔕 Campanella spenta: non ricevi notifiche dalla chat temporanea."
      );
    } catch (erroreCampanella) {
      console.error(
        "Campanella chat temporanea non cambiata:",
        erroreCampanella
      );
      setCampanella(!nuove);
      salvaCampanellaLocale(user.uid, !nuove);
      setErrore(
        "Non è stato possibile cambiare la campanella."
      );
    } finally {
      setCampanellaInCorso(false);
    }
  };

  const piena = visibili.length >= SOGLIA_PIENA;

  const inviaMessaggio = async (evento) => {
    evento.preventDefault();

    if (!user?.uid) {
      setErrore(
        "Accedi per scrivere nella chat temporanea."
      );
      return;
    }

    const pulito = testo.trim().slice(0, CARATTERI_MASSIMI);

    if (!pulito) {
      return;
    }

    /*
     * Link, contatti e linguaggio promozionale non scendono nel
     * fiume: la foglia diventa un sasso e affonda subito.
     */
    const analisi = analizzaPubblicita(pulito);

    if (analisi.rilevata) {
      const sasso = {
        id: `sasso-${Date.now()}`,
        text: pulito
      };

      setTesto("");
      setErrore("");
      setSassi((precedenti) => [...precedenti, sasso]);
      setAvviso(
        "Messaggio scartato: niente link, contatti o pubblicità. Riprova senza."
      );

      window.setTimeout(() => {
        setSassi((precedenti) =>
          precedenti.filter((voce) => voce.id !== sasso.id)
        );
      }, 3400);

      return;
    }

    const idLocale = nuovoIdFoglia();
    const adessoInvio = Date.now();
    const fogliaOttimistica = {
      id: `temp-${idLocale}`,
      clientId: clientIdRef.current,
      clientMsgId: idLocale,
      text: pulito,
      createdAt: new Date(adessoInvio).toISOString(),
      createdAtMs: adessoInvio,
      authorId: user.uid,
      nickname: nicknameUtente,
      _pending: true
    };

    /* La foglia entra subito in acqua e il campo si svuota: si può
       scrivere il messaggio successivo senza aspettare il database. */
    setTesto("");
    setErrore("");
    setAvviso("");
    setOttimistici((precedenti) => [
      ...precedenti,
      fogliaOttimistica
    ]);
    setAdesso(Date.now());
    /* Il cursore resta in acqua: la tastiera non si chiude. */
    inputRef.current?.focus({ preventScroll: true });

    try {
      const creato = await addDoc(
        collection(db, COLLEZIONE),
        {
          text: pulito,
          createdAt: new Date(adessoInvio).toISOString(),
          createdAtMs: adessoInvio,
          authorId: user.uid,
          nickname: nicknameUtente,
          clientId: clientIdRef.current,
          clientMsgId: idLocale
        }
      );

      setOttimistici((precedenti) =>
        precedenti.map((voce) =>
          voce.clientMsgId === idLocale
            ? { ...voce, id: creato.id }
            : voce
        )
      );

      registraEvento({
        azione: "Foglia nel fiume",
        dettaglio: pulito,
        autore: nicknameUtente,
        autoreId: user.uid,
        categoria: "fiume"
      });

      notificaRiverChat(creato.id).catch(
        (erroreNotifica) => {
          console.warn(
            "Notifica della chat temporanea non inviata:",
            erroreNotifica
          );
        }
      );

      /*
       * La foglia entra anche nell'archivio che legge solo l'admin:
       * non aspetto la scrittura, il fiume non deve rallentare.
       */
      archiviateRef.current.add(creato.id);

      setDoc(
        doc(db, COLLEZIONE_MEMORIA, creato.id),
        {
          text: pulito,
          tipo: "foglia",
          createdAt: new Date(adessoInvio).toISOString(),
          createdAtMs: adessoInvio,
          authorId: user.uid,
          nickname: nicknameUtente
        },
        { merge: true }
      ).catch((erroreMemoria) => {
        archiviateRef.current.delete(creato.id);

        console.warn(
          "Foglia non archiviata nella memoria del fiume:",
          erroreMemoria
        );
      });

      /* Se l'aggiornamento in diretta tarda, la foglia resta
         visibile lo stesso e non viene mostrata due volte. */
      window.setTimeout(() => {
        setOttimistici((precedenti) =>
          precedenti.filter(
            (voce) => voce.clientMsgId !== idLocale
          )
        );
      }, DURATA + 5000);

      /* La foglia si toglie dal fiume appena supera la foce. */
      window.setTimeout(() => {
        deleteDoc(doc(db, COLLEZIONE, creato.id)).catch(
          () => {}
        );
      }, DURATA + 2500);
    } catch (erroreInvio) {
      console.error(
        "Messaggio non affidato alla corrente:",
        erroreInvio
      );

      setOttimistici((precedenti) =>
        precedenti.filter(
          (voce) => voce.clientMsgId !== idLocale
        )
      );
      setTesto((corrente) => corrente || pulito);
      setErrore(
        `Messaggio non inviato: ${erroreInvio.message}`
      );
    }
  };

  /*
   * L'appuntamento è una foglia speciale: porta l'ora in chiaro,
   * così chi è nel fiume in quel momento sa quando trovarsi.
   */
  const inviaAppuntamento = async (evento) => {
    evento.preventDefault();

    if (!user?.uid) {
      setErrore(
        "Accedi per usare la chat temporanea."
      );
      return;
    }

    if (invio) {
      return;
    }

    const quando = new Date(appuntamentoQuando).getTime();

    if (!Number.isFinite(quando)) {
      setAvviso("Scegli il giorno e l'ora del timer.");
      return;
    }

    if (quando < Date.now() + 60000) {
      setAvviso(
        "Scegli un'ora futura: il timer deve avere il tempo di arrivare."
      );
      return;
    }

    const etichetta = etichettaAppuntamento(quando);

    setInvio(true);
    setErrore("");
    setAvviso("");

    const adessoInvio = Date.now();

    try {
      await addDoc(
        collection(db, COLLEZIONE),
        {
          text: etichetta,
          tipo: "appuntamento",
          appuntamentoMs: quando,
          appuntamento: new Date(quando).toISOString(),
          createdAt: new Date(adessoInvio).toISOString(),
          createdAtMs: adessoInvio,
          authorId: user.uid,
          nickname: nicknameUtente,
          clientId: clientIdRef.current
        }
      );

      registraEvento({
        azione: "Appuntamento nel fiume",
        dettaglio: etichetta,
        autore: nicknameUtente,
        autoreId: user.uid,
        categoria: "fiume"
      });

      setAdesso(Date.now());
      setAppuntamentoQuando(prossimoAppuntamento());
      setAppuntamentoAperto(false);
      setAvviso(
        `⏱️ Timer in coda: ${etichetta}. Resta in attesa fino a quell'ora.`
      );
    } catch (erroreInvio) {
      console.error(
        "Appuntamento non affidato alla corrente:",
        erroreInvio
      );

      setErrore(
        `Timer non inviato: ${erroreInvio.message}`
      );
    } finally {
      setInvio(false);
    }
  };

  /*
   * Dalla memoria del fiume allo spotted: si passa sempre dal
   * pending, nessuna foglia viene pubblicata da sola.
   */
  const mandaInPending = async (voce) => {
    if (!isAdmin) {
      return;
    }

    if (
      inviate[voce.id] === "invio" ||
      inviate[voce.id] === "fatto"
    ) {
      return;
    }

    setInviate((precedenti) => ({
      ...precedenti,
      [voce.id]: "invio"
    }));
    setAvviso("");
    setErrore("");

    try {
      const creato = await addDoc(
        collection(db, "pendingPosts"),
        {
          text: voce.text,
          authorId: user?.uid || "anonimo",
          createdAt: new Date().toISOString(),
          status: "pending",
          reports: 0,
          reportedBy: [],
          flagReason: null,
          origine: "fiume"
        }
      );

      const notifica = user
        ? notificaNuovoPending(creato.id)
        : notificaSpottedAnonimo({
            pendingPostId: creato.id
          });

      notifica.catch((erroreNotifica) => {
        console.warn(
          "Spotted dalla memoria del fiume, notifica non inviata:",
          erroreNotifica
        );
      });

      setInviate((precedenti) => ({
        ...precedenti,
        [voce.id]: "fatto"
      }));
      setAvviso(
        "Messaggio salvato: è in approvazione, nessuno lo vede prima di un admin."
      );
    } catch (errorePending) {
      console.error(
        "Foglia non salvata dalla memoria del fiume:",
        errorePending
      );

      setInviate((precedenti) => ({
        ...precedenti,
        [voce.id]: "errore"
      }));
      setAvviso(
        `Non è stato possibile salvare il messaggio: ${errorePending.message}`
      );
    }
  };

  /* Svuotare la memoria cancella l'archivio per tutti gli admin. */
  const svuotaMemoria = async () => {
    if (
      !isAdmin ||
      memoria.length === 0 ||
      svuotamentoMemoria
    ) {
      return;
    }

    const conferma = window.confirm(
      "Eliminare tutta la memoria del fiume? L'operazione non si può annullare."
    );

    if (!conferma) {
      return;
    }

    setSvuotamentoMemoria(true);
    setAvviso("");
    setErrore("");

    try {
      await Promise.all(
        memoria.map((voce) =>
          deleteDoc(
            doc(db, COLLEZIONE_MEMORIA, voce.id)
          )
        )
      );

      setMemoria([]);
      setInviate({});
      setAvviso("Archivio svuotato.");
    } catch (erroreSvuotamento) {
      console.error(
        "Archivio non svuotato:",
        erroreSvuotamento
      );

      setErrore(
        `Non è stato possibile svuotare l'archivio: ${erroreSvuotamento.message}`
      );
    } finally {
      setSvuotamentoMemoria(false);
    }
  };

  if (espansa) {
    return (
      <section className="chat-wa" aria-label="Chat temporanea">
        <header className="chat-wa-testa">
          <div className="chat-wa-avatar" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="2.1" />
              <path d="M12 3.6a8.4 8.4 0 0 1 8.4 8.4" />
              <path d="M12 7.3a4.7 4.7 0 0 1 4.7 4.7" />
              <path d="M12 12 5.6 18.4" />
              <circle cx="4.8" cy="19.2" r="1.7" />
            </svg>
          </div>

          <div className="chat-wa-titolo">
            <strong>Chat temporanea</strong>
            <span>
              {visibili.length === 0
                ? "Nessun messaggio attivo"
                : `${visibili.length} ${
                    visibili.length === 1
                      ? "messaggio attivo"
                      : "messaggi attivi"
                  }`}{" "}
              · durano 10 minuti
            </span>
          </div>

          <button
            type="button"
            className={`chat-wa-icona chat-wa-campanella${
              campanellaAttiva ? " is-attiva" : ""
            }${
              !campanellaPronta && campanellaLocale === null
                ? " is-caricamento"
                : ""
            }`}
            aria-label={
              !campanellaPronta && campanellaLocale === null
                ? "Caricamento delle notifiche della chat temporanea"
                : campanellaAttiva
                ? "Spegni le notifiche della chat temporanea"
                : "Accendi le notifiche della chat temporanea"
            }
            aria-pressed={campanellaAttiva}
            title={
              !campanellaPronta && campanellaLocale === null
                ? "Controllo delle notifiche…"
                : campanellaAttiva
                ? "Notifiche accese"
                : "Ricevi le notifiche"
            }
            disabled={
              campanellaInCorso || !campanellaPronta || !user
            }
            onClick={alternaCampanella}
          >
            {!campanellaPronta && campanellaLocale === null ? (
              <span
                className="chat-wa-campanella-attesa"
                aria-hidden="true"
              />
            ) : campanellaAttiva ? (
              "🔔"
            ) : (
              "🔕"
            )}
          </button>

          {isAdmin && (
            <button
              type="button"
              className={`chat-wa-icona${
                memoriaAperta ? " is-attivo" : ""
              }`}
              aria-label="Apri l'archivio della chat temporanea"
              aria-expanded={memoriaAperta}
              onClick={() =>
                setMemoriaAperta((aperta) => !aperta)
              }
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5" />
                <path d="M5.5 9v8.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9" />
                <path d="M10 13.5h4" />
              </svg>
            </button>
          )}

          <button
            type="button"
            className="chat-wa-chiudi"
            aria-label="Chiudi la chat temporanea"
            onClick={() => {
              if (typeof onChiudi === "function") {
                onChiudi();
              }
            }}
          >
            ×
          </button>
        </header>

        <div
          ref={chatCorpoRef}
          className="chat-wa-corpo"
          role="log"
          aria-live="polite"
          aria-label="Messaggi temporanei"
        >
          {barchetteInAcqua.length > 0 && (
            <div
              className="chat-wa-sistema-lista"
              aria-label="Timer in attesa"
            >
              {barchetteInAcqua
                .slice(0, BARCHETTE_IN_RADA)
                .map((barchetta) => {
                  const quando = Number(
                    barchetta.appuntamentoMs
                  );
                  const partita = adesso >= quando;

                  return (
                    <div
                      key={barchetta.id}
                      className={`chat-wa-sistema${
                        partita ? " is-partenza" : ""
                      }`}
                    >
                      ⏱️ {etichettaAppuntamento(quando)}
                    </div>
                  );
                })}

              {barchetteInAcqua.length > BARCHETTE_IN_RADA && (
                <div className="chat-wa-sistema">
                  +{barchetteInAcqua.length - BARCHETTE_IN_RADA}{" "}
                  in coda
                </div>
              )}
            </div>
          )}

          {messaggiChat.map((messaggio) => {
            const mio =
              (messaggio.clientId &&
                messaggio.clientId === clientIdRef.current) ||
              Boolean(
                user?.uid && messaggio.authorId === user.uid
              );
            const restanoSecondi = Math.max(
              0,
              (DURATA - messaggio.eta) / 1000
            );
            const restano = formattaRestanti(
              restanoSecondi
            );
            const frazione = Math.max(
              0,
              Math.min(1, restanoSecondi / (DURATA / 1000))
            );
            const istante = Number(messaggio.createdAtMs);
            const ora = new Date(
              Number.isFinite(istante)
                ? istante
                : messaggio.createdAt || Date.now()
            ).toLocaleTimeString("it-IT", {
              hour: "2-digit",
              minute: "2-digit"
            });

            return (
              <div
                key={messaggio.id}
                className={`chat-wa-riga${
                  mio ? " is-mia" : ""
                }`}
              >
                <div className="chat-wa-bolla">
                  <strong className="chat-wa-autore">
                    {nomeAutore(messaggio)}
                  </strong>
                  <span className="chat-wa-testo">
                    {messaggio.text}
                  </span>

                  <span className="chat-wa-meta">
                    <span>{ora}</span>
                    <span className="chat-wa-countdown">
                      {restano}s
                    </span>
                    {mio && (
                      <span
                        className="chat-wa-spunte"
                        aria-hidden="true"
                      >
                        ✓✓
                      </span>
                    )}
                  </span>

                  <span
                    className="chat-wa-progress"
                    aria-hidden="true"
                  >
                    <span
                      style={{
                        width: `${frazione * 100}%`
                      }}
                    />
                  </span>
                </div>
              </div>
            );
          })}

          {messaggiChat.length === 0 &&
            sassi.length === 0 && (
              <p className="chat-wa-vuoto">
                Nessun messaggio in transito.
                <br />
                Scrivi il primo messaggio ⚡
              </p>
            )}

          {sassi.map((sasso) => (
            <div key={sasso.id} className="chat-wa-riga">
              <div className="chat-wa-bolla chat-wa-bolla-scartata">
                ⚠️ {sasso.text}
              </div>
            </div>
          ))}
        </div>

        {appuntamentoAperto && (
          <form
            className="river-appuntamento chat-wa-appuntamento"
            onSubmit={inviaAppuntamento}
          >
            <div>
              <span className="river-appuntamento-titolo">
                ⏱️ Un timer
              </span>
              <p className="river-appuntamento-nota">
                Scegli giorno e ora: il timer resta in coda finché
                non arriva quel momento.
              </p>
            </div>

            <label className="river-appuntamento-campo">
              <span>Giorno e ora</span>
              <input
                ref={appuntamentoRef}
                type="datetime-local"
                value={appuntamentoQuando}
                onChange={(evento) =>
                  setAppuntamentoQuando(evento.target.value)
                }
                required
              />
            </label>

            {etichettaAppuntamento(
              new Date(appuntamentoQuando).getTime()
            ) && (
              <p className="river-appuntamento-anteprima">
                In coda: ⏱️{" "}
                {etichettaAppuntamento(
                  new Date(appuntamentoQuando).getTime()
                )}
              </p>
            )}

            <div className="river-appuntamento-azioni">
              <button
                type="submit"
                className="river-appuntamento-invia"
                disabled={invio}
              >
                Programma ⏱️
              </button>

              <button
                type="button"
                className="river-appuntamento-annulla"
                onClick={() => setAppuntamentoAperto(false)}
              >
                Annulla
              </button>
            </div>
          </form>
        )}

        {avviso && (
          <p className="chat-wa-avviso" role="status">
            {avviso}
          </p>
        )}

        {errore && (
          <p className="chat-wa-errore" role="alert">
            {errore}
          </p>
        )}

        <form
          className="chat-wa-composer"
          onSubmit={inviaMessaggio}
        >
          <button
            type="button"
            className={`chat-wa-calendario${
              appuntamentoAperto ? " is-on" : ""
            }`}
            aria-expanded={appuntamentoAperto}
            aria-label="Programma un avviso nella chat temporanea"
            title="Dai un'ora: ci si trova"
            onClick={() =>
              setAppuntamentoAperto((aperto) => !aperto)
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3.5" y="5" width="17" height="15" rx="3" />
              <path d="M8 3.5v3M16 3.5v3M3.5 10h17" />
              <circle cx="12" cy="14.6" r="1.3" fill="currentColor" stroke="none" />
            </svg>
          </button>

          <input
            ref={inputRef}
            type="text"
            className="chat-wa-input"
            value={testo}
            maxLength={CARATTERI_MASSIMI}
            placeholder="Scrivi un messaggio…"
            aria-label="Messaggio per la chat temporanea"
            onChange={(evento) =>
              setTesto(evento.target.value)
            }
          />

          <button
            type="submit"
            className="chat-wa-invia"
            aria-label="Invia il messaggio temporaneo"
            disabled={!testo.trim()}
            onPointerDown={(evento) =>
              evento.preventDefault()
            }
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="currentColor"
            >
              <path d="M3.4 20.4 21.2 12 3.4 3.6l2.5 6.8 9.1.9-9.1.9-2.5 8.2Z" />
            </svg>
          </button>
        </form>

        {isAdmin && memoriaAperta && (
          <div
            className="chat-wa-archivio"
            role="dialog"
            aria-label="Archivio chat temporanea"
          >
            <div className="chat-wa-archivio-testa">
              <strong>
                🗄️ Archivio ({memoria.length})
              </strong>

              <div className="chat-wa-archivio-azioni">
                {memoria.length > 0 && (
                  <button
                    type="button"
                    onClick={svuotaMemoria}
                    disabled={svuotamentoMemoria}
                  >
                    {svuotamentoMemoria
                      ? "Svuoto…"
                      : "🗑 Svuota"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMemoriaAperta(false)}
                  aria-label="Chiudi l'archivio"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="chat-wa-archivio-corpo">
              <p className="river-memoria-nota">
                Solo gli admin vedono l'archivio: qui resta tutto
                quello che viene scritto, anche dopo che il
                messaggio è sparito. Da qui si manda quello che
                merita come spotted, sempre in approvazione e mai
                online da solo.
              </p>

              {memoria.length === 0 ? (
                <p className="river-memoria-vuoto">
                  L'archivio è vuoto.
                </p>
              ) : (
                <ul className="river-memoria-lista">
                  {memoria.map((voce) => {
                    const stato = inviate[voce.id] || "";

                    return (
                      <li
                        key={voce.id}
                        className="river-memoria-voce"
                      >
                        <p className="river-memoria-testo">
                          {voce.text}
                        </p>

                        <span className="river-memoria-autore">
                          {voce.authorId &&
                          voce.authorId !== "anonimo"
                            ? `👤 ${nomeAutore(voce)}`
                            : "🕶️ Ospite"}
                          {voce.tipo === "appuntamento"
                            ? " · ⏱️ timer"
                            : ""}
                        </span>

                        <button
                          type="button"
                          className={`river-memoria-azione${
                            stato === "fatto"
                              ? " is-fatto"
                              : ""
                          }${
                            stato === "errore"
                              ? " is-errore"
                              : ""
                          }`}
                          disabled={
                            stato === "invio" ||
                            stato === "fatto"
                          }
                          onClick={() =>
                            mandaInPending(voce)
                          }
                        >
                          {stato === "fatto"
                            ? "In approvazione ✓"
                            : stato === "invio"
                            ? "Invio…"
                            : stato === "errore"
                            ? "Riprova"
                            : "📩 Spotted"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      className={`section-card river-card${
        scrivendo ? " is-scrivendo" : ""
      }${compressa ? " is-compressa" : ""}`}
      onClick={() => setCompressa(false)}
    >
      <div className="river-head">
        <div
          className="river-titolo"
          role="button"
          tabIndex={0}
          aria-expanded={!compressa}
          aria-label={
            compressa
              ? "Apri la chat temporanea"
              : "Comprimi la chat temporanea"
          }
          onClick={(evento) => {
            evento.stopPropagation();

            if (espansa) return;

            setCompressa((corrente) => !corrente);
          }}
          onKeyDown={(evento) => {
            if (
              evento.key === "Enter" ||
              evento.key === " "
            ) {
              evento.preventDefault();

              if (espansa) return;

              setCompressa(
                (corrente) => !corrente
              );
            }
          }}
        >
          <span className="river-eyebrow">
            Messaggi effimeri · 10 minuti
          </span>
          <h2>🛰️ Chat temporanea</h2>
        </div>

        <div className="river-head-azioni">
          {user && (
            <button
              type="button"
              className={`river-suono river-campanella${
                campanellaAttiva ? " is-on" : ""
              }`}
              onClick={(evento) => {
                evento.stopPropagation();
                setCompressa(false);
                alternaCampanella();
              }}
              aria-pressed={campanellaAttiva}
              disabled={!campanellaPronta}
              title={
                campanellaAttiva
                  ? "Spegni le notifiche della chat temporanea"
                  : "Ricevi le notifiche della chat temporanea"
              }
            >
              {!campanellaPronta && campanellaLocale === null
                ? "…"
                : campanellaAttiva
                ? "🔔"
                : "🔕"}
              <span className="river-suono-testo">
                {campanellaAttiva ? "Avvisi on" : "Avvisi"}
              </span>
            </button>
          )}

          <button
            type="button"
            className={`river-suono${suono ? " is-on" : ""}`}
            onClick={(evento) => {
              evento.stopPropagation();
              setCompressa(false);
              alternaSuono();
            }}
            aria-pressed={suono}
            title={
              suono
                ? "Spegni l'audio"
                : "Ascolta l'audio"
            }
          >
            {suono ? "🔊" : "🔈"}
            <span className="river-suono-testo">
              {suono ? "Zitto" : "Ascolta"}
            </span>
          </button>

          <span
            className={`river-badge${
              piena ? " is-piena" : ""
            }`}
          >
            {piena ? "⚡ Carico" : "⏳ 10m"}
          </span>

          {!espansa && (
            <span className="card-testa-apri">
              {compressa
                ? "Tocca per aprire ▾"
                : "Tocca il titolo per chiudere ▴"}
            </span>
          )}
        </div>
      </div>

      {espansa ? (
        <details className="river-intro river-intro-chiuso">
          <summary>Come funziona</summary>
          <p>{TESTO_INTRO}</p>
        </details>
      ) : (
        <p className="river-intro">{TESTO_INTRO}</p>
      )}

      <div
        className={`river-scena${piena ? " is-piena" : ""}`}
        role="log"
        aria-live="polite"
        aria-label="Messaggi temporanei"
      >
        <div className="river-cielo" aria-hidden="true">
          <span className="river-lucciola river-lucciola-a" />
          <span className="river-lucciola river-lucciola-b" />
          <span className="river-lucciola river-lucciola-c" />
        </div>

        <div className="river-acqua" aria-hidden="true">
          <span className="river-riflesso" />
          <span className="river-onda river-onda-a" />
          <span className="river-onda river-onda-b" />
          <span className="river-onda river-onda-c" />
          {/* Si accende solo in piena: le ondate che sbattono. */}
          <span className="river-onda river-onda-piena" />
        </div>

        <div className="river-brume" aria-hidden="true" />

        {/*
         * La rada: le barchette degli appuntamenti restano qui,
         * ormeggiate, finché non arriva la loro ora.
         */}
        {barchetteInAcqua.length > 0 && (
          <div
            className="river-rada"
            aria-label="Timer in attesa"
          >
            {barchetteInAcqua
              .slice(0, BARCHETTE_IN_RADA)
              .map((barchetta) => {
                const quando = Number(barchetta.appuntamentoMs);
                const partita = adesso >= quando;

                return (
                  <div
                    key={barchetta.id}
                    className={`river-barchetta${
                      partita ? " is-partenza" : ""
                    }`}
                    title={
                      partita
                        ? "È l'ora: il timer è scattato"
                        : "Timer in attesa"
                    }
                  >
                    <span
                      className="river-barchetta-glifo"
                      aria-hidden="true"
                    >
                      ⏱️
                    </span>
                    <span className="river-barchetta-ora">
                      {etichettaAppuntamento(quando)}
                    </span>
                  </div>
                );
              })}

            {barchetteInAcqua.length > BARCHETTE_IN_RADA && (
              <span className="river-rada-altre">
                +{barchetteInAcqua.length - BARCHETTE_IN_RADA} in
                coda
              </span>
            )}
          </div>
        )}

        {visibili.map((messaggio) => {
          const stile = stileFoglia(messaggio.id);
          const secondi = Math.min(
            DURATA,
            Math.max(0, messaggio.eta)
          ) / 1000;
          return (
            <div
              key={messaggio.id}
              className="river-foglia"
              style={{
                left: `${stile.corsia}%`,
                /*
                 * La foglia non esce mai dalla corrente: la sua
                 * larghezza tiene conto della corsia, così il testo
                 * si legge tutto senza finire tagliato sul bordo.
                 */
                maxWidth: `min(340px, 66vw, ${
                  Math.min(stile.corsia, 100 - stile.corsia) * 2
                }%)`,
                "--river-salto": `${stile.salto}px`,
                animationDelay: `-${secondi}s`
              }}
            >
              <div
                className="river-foglia-corpo"
                style={{
                  "--river-rot": `${stile.rotazione}deg`
                }}
              >
                <span
                  className="river-foglia-glifo"
                  aria-hidden="true"
                >
                  {stile.glifo}
                </span>
                <span className="river-foglia-testo">
                  {messaggio.text}
                </span>
              </div>
            </div>
          );
        })}

        {sassi.map((sasso) => (
          <div
            key={sasso.id}
            className="river-sasso"
            aria-hidden="true"
          >
            <span className="river-sasso-glifo">⚠️</span>
            <span className="river-sasso-testo">
              {sasso.text}
            </span>
          </div>
        ))}

        {visibili.length === 0 &&
          sassi.length === 0 &&
          barchetteInAcqua.length === 0 &&
          !errore && (
            <p className="river-vuoto">
              Nessun dato in transito.
              <br />
              Invia il primo messaggio ⚡
            </p>
          )}
      </div>

      {appuntamentoAperto && (
        <form
          className="river-appuntamento"
          onSubmit={inviaAppuntamento}
        >
          <div>
            <span className="river-appuntamento-titolo">
              ⏱️ Un timer
            </span>
            <p className="river-appuntamento-nota">
              Scegli giorno e ora: il timer resta in coda finché
              non arriva quel momento.
            </p>
          </div>

          <label className="river-appuntamento-campo">
            <span>Giorno e ora</span>
            <input
              ref={appuntamentoRef}
              type="datetime-local"
              value={appuntamentoQuando}
              onChange={(evento) =>
                setAppuntamentoQuando(evento.target.value)
              }
              required
            />
          </label>

          {etichettaAppuntamento(
            new Date(appuntamentoQuando).getTime()
          ) && (
            <p className="river-appuntamento-anteprima">
              In coda: ⏱️{" "}
              {etichettaAppuntamento(
                new Date(appuntamentoQuando).getTime()
              )}
            </p>
          )}

          <div className="river-appuntamento-azioni">
            <button
              type="submit"
              className="river-appuntamento-invia"
              disabled={invio}
            >
              Programma ⏱️
            </button>

            <button
              type="button"
              className="river-appuntamento-annulla"
              onClick={() => setAppuntamentoAperto(false)}
            >
              Annulla
            </button>
          </div>
        </form>
      )}

      <form
        className="river-composer"
        onSubmit={inviaMessaggio}
      >
        <button
          type="button"
          className={`river-calendario${
            appuntamentoAperto ? " is-on" : ""
          }`}
          aria-expanded={appuntamentoAperto}
          aria-label="Programma un avviso nella chat temporanea"
          title="Dai un'ora: ci si trova"
          onClick={() =>
            setAppuntamentoAperto((aperto) => !aperto)
          }
        >
          📅
        </button>

        <input
          ref={inputRef}
          type="text"
          className="river-input"
          value={testo}
          maxLength={CARATTERI_MASSIMI}
          placeholder="Scrivi un messaggio…"
          aria-label="Messaggio per la chat temporanea"
          onChange={(evento) =>
            setTesto(evento.target.value)
          }
        />

        {/*
         * Il tocco non deve togliere il fuoco all'input: senza il
         * preventDefault la tastiera si chiuderebbe a ogni invio.
         */}
        <button
          type="submit"
          className="river-invia"
          aria-label="Invia il messaggio temporaneo"
          disabled={!testo.trim()}
          onPointerDown={(evento) => evento.preventDefault()}
        >
          <>
            <span className="river-invia-parola">
              Invia
            </span>
            <span className="river-invia-glifo">⚡</span>
          </>
        </button>
      </form>

      <div className="river-piede">
        <span className="river-conteggio">
          {visibili.length === 0
            ? "Nessun messaggio attivo"
            : `${visibili.length} ${
                visibili.length === 1
                  ? "messaggio attivo"
                  : "messaggi attivi"
              }`}
        </span>

        <span className="river-nota">
          Nickname · dieci minuti online
        </span>
      </div>

      {isAdmin && (
        <div className="river-memoria">
          <div className="river-memoria-testa">
          <button
            type="button"
            className="river-memoria-toggle"
            aria-expanded={memoriaAperta}
            onClick={() =>
              setMemoriaAperta((aperta) => !aperta)
            }
          >
            🗄️ Archivio
            {memoria.length > 0 && (
              <span className="river-memoria-conteggio">
                {memoria.length}
              </span>
            )}
            <span className="river-memoria-freccia">
              {memoriaAperta ? "▾" : "▸"}
            </span>
          </button>

          {memoria.length > 0 && (
            <button
              type="button"
              className="river-memoria-svuota"
              onClick={svuotaMemoria}
              disabled={svuotamentoMemoria}
            >
              {svuotamentoMemoria
                ? "Svuoto…"
                : "🗑 Svuota memoria"}
            </button>
          )}
          </div>

          {memoriaAperta && (
            <div className="river-memoria-corpo">
              <p className="river-memoria-nota">
                Solo gli admin vedono l'archivio: qui resta tutto
                quello che viene scritto, anche dopo che il
                messaggio è sparito. Da qui si manda quello che
                merita come spotted, sempre in approvazione e mai
                online da solo.
              </p>

              {memoria.length === 0 ? (
                <p className="river-memoria-vuoto">
                  L'archivio è vuoto.
                </p>
              ) : (
                <ul className="river-memoria-lista">
                  {memoria.map((voce) => {
                    const stato = inviate[voce.id] || "";

                    return (
                      <li
                        key={voce.id}
                        className="river-memoria-voce"
                      >
                        <p className="river-memoria-testo">
                          {voce.text}
                        </p>

                        <span className="river-memoria-autore">
                          {voce.authorId &&
                          voce.authorId !== "anonimo"
                            ? `👤 ${nomeAutore(voce)}`
                            : "🕶️ Ospite"}
                          {voce.tipo === "appuntamento"
                            ? " · ⏱️ timer"
                            : ""}
                        </span>

                        <button
                          type="button"
                          className={`river-memoria-azione${
                            stato === "fatto"
                              ? " is-fatto"
                              : ""
                          }${
                            stato === "errore"
                              ? " is-errore"
                              : ""
                          }`}
                          disabled={
                            stato === "invio" ||
                            stato === "fatto"
                          }
                          onClick={() =>
                            mandaInPending(voce)
                          }
                        >
                          {stato === "fatto"
                            ? "In approvazione ✓"
                            : stato === "invio"
                            ? "Invio…"
                            : stato === "errore"
                            ? "Riprova"
                            : "📩 Spotted"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {avviso && (
        <p className="river-avviso" role="status">
          {avviso}
        </p>
      )}

      {errore && (
        <p className="river-errore" role="alert">
          {errore}
        </p>
      )}
    </section>
  );
}

export default RiverChat;
