import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  updateDoc
} from "../datiSql";

import ProfiloUtenteChat from "./ProfiloUtenteChat";
import { AFFITTO_CHAT_URL } from "../utils/chatAffitto";
import { comprimiImmagine } from "../utils/comprimiImmagine";
import {
  TEMA_CHAT_DEFAULT,
  temaChatDaImmagine
} from "../utils/temaChat";
import { db } from "../firebase";
import {
  eliminaMessaggioGruppoChat,
  entraGruppoChat,
  fissaMessaggioGruppoChat,
  inviaMessaggioGruppoChat,
  notificaMessaggioGruppo,
  segnaFotoVistaGruppoChat,
  segnalaMessaggioGruppoChat
} from "../services/pushSender";

/* Le foto in chat si eliminano da sole dopo 7 giorni. */
const GIORNI_FOTO_CHAT = 7;
const MS_GIORNO = 24 * 60 * 60 * 1000;

const fotoScaduta = (messaggio) => {
  if (!messaggio?.photo) return false;

  const scadenza = messaggio.photoExpiresAt
    ? new Date(messaggio.photoExpiresAt).getTime()
    : NaN;
  const creato = new Date(
    messaggio.createdAt || 0
  ).getTime();
  const adesso = Date.now();

  return (
    (Number.isFinite(scadenza) && scadenza <= adesso) ||
    (Number.isFinite(creato) &&
      adesso - creato > GIORNI_FOTO_CHAT * MS_GIORNO)
  );
};

/*
 * Chat dei gruppi creati dentro Spotted Bologna: solo testo ed emoji,
 * con i messaggi salvati in groupChats/{postId}/messages e aggiornati
 * in tempo reale. Si apre in un popup e si ispira a WhatsApp.
 */
const EMOJI = [
  "😀", "😂", "🥰", "😎", "😅", "🤩", "😭", "😡",
  "👍", "👎", "❤️", "🔥", "🎉", "🙌", "👏", "💚",
  "🤔", "😴", "🙃", "😇", "🥳", "😱", "🤯", "💪"
];

const nuovoIdInvio = () =>
  `m-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/*
 * Solo gli annunci inseriti dal sistema hanno il tasto CONTATTA.
 * I messaggi normali degli utenti di Affitto Bologna no.
 */
const eAnnuncioAffitto = (messaggio) =>
  messaggio?.origin === "affitto" &&
  (messaggio.type === "listing" ||
    Boolean(messaggio.listingId) ||
    (messaggio.nickname === "Affitto Bologna" &&
      messaggio.userId === "affitto:ospite"));

const oraMessaggio = (valore) => {
  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) {
    return "";
  }

  return data.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit"
  });
};

const etichettaRetention = (giorni) => {
  if (giorni === 7) return "1 settimana";
  if (giorni === 15) return "15 giorni";
  if (giorni === 30) return "30 giorni";
  if (giorni === 90) return "3 mesi";
  return `${giorni} giorni`;
};

const formattaSospensione = (valore) => {
  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) {
    return "";
  }

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

function GroupChat({
  group,
  user,
  nickname,
  onClose,
  puoEntrare = false,
  onMettiLike,
  giorniRimanenti = null,
  dataScadenza = "",
  isAdmin = false,
  puoModerare = false,
  permanente = false,
  retentionGiorni = 7
}) {
  const [messaggi, setMessaggi] = useState([]);
  const [ottimistici, setOttimistici] = useState([]);
  const [testo, setTesto] = useState("");
  const [errore, setErrore] = useState("");
  const [emojiAperte, setEmojiAperte] = useState(false);
  const [profiloAperto, setProfiloAperto] = useState(null);
  const [adesso, setAdesso] = useState(() => Date.now());
  const [tema, setTema] = useState(TEMA_CHAT_DEFAULT);
  const [fotoDaInviare, setFotoDaInviare] = useState(null);
  const [fotoInInvio, setFotoInInvio] = useState(false);
  const [fotoAperta, setFotoAperta] = useState(null);
  const [pinInCorso, setPinInCorso] = useState("");
  const [pinIndice, setPinIndice] = useState(0);
  const fotoInputRef = useRef(null);
  const righeRef = useRef({});

  /*
   * Impostazioni del gruppo: le vede e le modifica solo l'admin.
   * Nome, descrizione, foto, link ed eliminazione automatica valgono
   * per i gruppi permanenti; per i gruppi interni nome e foto.
   */
  const [gruppoCorrente, setGruppoCorrente] = useState({
    name: group.name || "Gruppo",
    photo: group.photo || ""
  });
  const [impostazioniAperte, setImpostazioniAperte] =
    useState(false);
  const [impCaricamento, setImpCaricamento] = useState(false);
  const [impSalvataggio, setImpSalvataggio] = useState(false);
  const [impNome, setImpNome] = useState("");
  const [impDescrizione, setImpDescrizione] = useState("");
  const [impFoto, setImpFoto] = useState("");
  const [impLink, setImpLink] = useState("");
  const [impRetention, setImpRetention] = useState("7");
  const impFotoInputRef = useRef(null);

  useEffect(() => {
    setGruppoCorrente({
      name: group.name || "Gruppo",
      photo: group.photo || ""
    });
  }, [group.name, group.photo]);

  /*
   * Le azioni di WhatsApp: si aprono con un clic sul messaggio.
   * Sono solo emoji: rispondi, modifica, segnala, elimina.
   */
  const [azioneId, setAzioneId] = useState(null);
  const [rispostaA, setRispostaA] = useState(null);
  const [modifica, setModifica] = useState(null);

  /*
   * La chat è privata: il like alla proposta è la chiave d'ingresso e
   * senza documento da membro non arriva nessun messaggio. Così non
   * esistono anteprime della chat prima di «Entra nel gruppo».
   */
  const [membroCaricato, setMembroCaricato] = useState(false);

  /*
   * La campanella: come negli spotted. Accesa significa che il membro
   * riceve una notifica per ogni messaggio del gruppo.
   */
  const [membro, setMembro] = useState(null);
  const [campanellaInCorso, setCampanellaInCorso] =
    useState(false);
  const [uscitaInCorso, setUscitaInCorso] =
    useState(false);

  const fondoRef = useRef(null);
  const inputRef = useRef(null);
  const notificaRef = useRef({
    timer: null,
    eventId: "",
    count: 0
  });

  /*
   * Più messaggi inviati di seguito in pochi secondi diventano una
   * sola notifica con il conteggio, invece di tante notifiche.
   */
  const programmaNotificaGruppo = (eventId) => {
    const buffer = notificaRef.current;

    buffer.count += 1;
    buffer.eventId = eventId;

    if (buffer.timer) return;

    buffer.timer = setTimeout(() => {
      const { count, eventId: ultimoEvento } =
        notificaRef.current;

      notificaRef.current = {
        timer: null,
        eventId: "",
        count: 0
      };

      notificaMessaggioGruppo({
        postId: group.id,
        eventId: ultimoEvento,
        tipo: "messaggio",
        nome:
          nickname || user?.displayName || "Utente",
        conteggio: count
      }).catch((erroreNotifica) => {
        console.warn(
          "Messaggio inviato, notifica non partita:",
          erroreNotifica
        );
      });
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (notificaRef.current.timer) {
        clearTimeout(notificaRef.current.timer);
      }
    };
  }, []);

  /*
   * I colori della chat vengono dall'immagine del gruppo: testata,
   * sfondo, bolle e composer usano la stessa tavolozza.
   */
  useEffect(() => {
    let attivo = true;

    if (!group.photo) {
      setTema(TEMA_CHAT_DEFAULT);
      return undefined;
    }

    temaChatDaImmagine(group.photo).then((nuovoTema) => {
      if (attivo) setTema(nuovoTema);
    });

    return () => {
      attivo = false;
    };
  }, [group.photo]);

  /* Apre il pannello delle impostazioni: solo per gli admin. */
  const apriImpostazioni = async () => {
    if (!isAdmin) return;

    setErrore("");
    setImpostazioniAperte(true);
    setImpCaricamento(true);

    try {
      if (permanente) {
        const snapshot = await getDoc(
          doc(db, "groups", group.id)
        );
        const dati = snapshot.exists()
          ? snapshot.data()
          : {};

        setImpNome(dati.name || group.name || "");
        setImpDescrizione(dati.description || "");
        setImpFoto(dati.photo || group.photo || "");
        setImpLink(
          Array.isArray(dati.links)
            ? dati.links.filter(Boolean).join(", ")
            : ""
        );
        setImpRetention(
          String(dati.retentionGiorni ?? retentionGiorni ?? 7)
        );
      } else {
        const snapshot = await getDoc(
          doc(db, "posts", group.id)
        );
        const dati = snapshot.exists()
          ? snapshot.data()
          : {};

        setImpNome(dati.groupName || group.name || "");
        setImpFoto(dati.groupPhoto || group.photo || "");
        setImpDescrizione("");
        setImpLink("");
        setImpRetention("");
      }
    } catch (erroreImpostazioni) {
      console.error(
        "Impostazioni gruppo non lette:",
        erroreImpostazioni
      );
      setErrore("Impostazioni del gruppo non caricate.");
    } finally {
      setImpCaricamento(false);
    }
  };

  const scegliFotoImpostazioni = async (evento) => {
    const file = evento.target.files?.[0];

    evento.target.value = "";

    if (!file) return;

    if (file.type && !file.type.startsWith("image/")) {
      setErrore("Scegli una foto valida.");
      return;
    }

    try {
      const base64 = await comprimiImmagine(file, 700, 0.7);

      if (base64.length > 600000) {
        setErrore("Foto troppo grande. Scegline una più piccola.");
        return;
      }

      setImpFoto(base64);
    } catch (erroreFoto) {
      setErrore("Foto non valida.");
    }
  };

  const salvaImpostazioni = async (evento) => {
    evento.preventDefault();

    if (!isAdmin || impSalvataggio) return;

    if (!impNome.trim()) {
      setErrore("Il nome del gruppo è obbligatorio.");
      return;
    }

    setImpSalvataggio(true);
    setErrore("");

    try {
      if (permanente) {
        await updateDoc(doc(db, "groups", group.id), {
          name: impNome.trim(),
          description: impDescrizione.trim(),
          photo: impFoto,
          links: impLink
            .split(",")
            .map((link) => link.trim())
            .filter(Boolean),
          retentionGiorni: Number(impRetention) || 0
        });
      } else {
        await updateDoc(doc(db, "posts", group.id), {
          groupName: impNome.trim(),
          groupPhoto: impFoto
        });
      }

      setGruppoCorrente({
        name: impNome.trim(),
        photo: impFoto
      });
      setImpostazioniAperte(false);

      window.dispatchEvent(
        new Event("spotted-gruppi-aggiornati")
      );
    } catch (erroreSalvataggio) {
      console.error(
        "Impostazioni gruppo non salvate:",
        erroreSalvataggio
      );
      setErrore(
        erroreSalvataggio?.message ||
          "Impostazioni del gruppo non salvate."
      );
    } finally {
      setImpSalvataggio(false);
    }
  };

  /*
   * Chiude la foto a schermo intero. Se è a visualizzazione singola,
   * il Worker la cancella per tutti appena finisce la visualizzazione.
   */
  const chiudiFotoAperta = () => {
    const foto = fotoAperta;

    setFotoAperta(null);

    if (foto?.viewOnce && foto.messageId) {
      segnaFotoVistaGruppoChat({
        groupId: group.id,
        messageId: foto.messageId
      }).catch((erroreFoto) => {
        console.warn(
          "Foto a visualizzazione singola non eliminata:",
          erroreFoto
        );
        setErrore(
          "La foto non è stata eliminata. Riprova."
        );
      });
    }
  };

  const nomeMostrato =
    nickname || user?.displayName || "Utente";

  /* Le notifiche sono attive di base: conta solo lo spegnimento. */
  const campanella =
    Boolean(membro) && membro.notifications !== false;

  /* Admin e moderatori possono moderare i messaggi del gruppo. */
  const staff = isAdmin || puoModerare;

  /*
   * Gruppi permanenti: i messaggi più vecchi della durata scelta
   * dagli admin spariscono. 0 significa mai.
   */
  const giorniConservati = permanente
    ? retentionGiorni === null ||
      retentionGiorni === undefined ||
      retentionGiorni === ""
      ? 7
      : Math.max(0, Number(retentionGiorni) || 0)
    : 0;

  const sospesoFinoAl = membro?.sospesoFinoA
    ? new Date(membro.sospesoFinoA).getTime()
    : 0;
  const sospeso =
    Boolean(membro) &&
    Number.isFinite(sospesoFinoAl) &&
    sospesoFinoAl > adesso;

  const messaggiRef = collection(
    db,
    "groupChats",
    group.id,
    "messages"
  );

  const membroRef = user
    ? doc(db, "groupChats", group.id, "members", user.uid)
    : null;

  /* Il membro del gruppo: da qui si sa se la campanella è accesa. */
  useEffect(() => {
    if (!membroRef) {
      setMembro(null);
      setMembroCaricato(false);
      return undefined;
    }

    return onSnapshot(
      membroRef,
      (snapshot) => {
        setMembro(
          snapshot.exists() ? snapshot.data() : null
        );
        setMembroCaricato(true);
      },
      (erroreMembro) => {
        console.warn(
          "Stato del gruppo non leggibile:",
          erroreMembro
        );
        setMembroCaricato(true);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id, user?.uid]);

  /* Dentro la chat c'è solo chi ha messo like ed è membro del gruppo. */
  const dentro = Boolean(membro) && membroCaricato && puoEntrare;

  /*
   * Messaggi ancora visibili secondo la durata scelta dagli admin.
   * I messaggi appena inviati compaiono subito, prima della risposta
   * del Worker, e spariscono da qui quando arrivano quelli veri.
   */
  const messaggiVisibili = useMemo(() => {
    const base =
      giorniConservati > 0
        ? messaggi.filter((messaggio) => {
            const quando = new Date(
              messaggio.createdAt
            ).getTime();

            return (
              !Number.isFinite(quando) ||
              quando >=
                Date.now() -
                  giorniConservati * 24 * 60 * 60 * 1000
            );
          })
        : messaggi;

    if (ottimistici.length === 0) return base;

    const idPresenti = new Set(
      messaggi.map((messaggio) => messaggio.id)
    );
    const clientPresenti = new Set(
      messaggi
        .map((messaggio) => messaggio.clientId)
        .filter(Boolean)
    );
    const inAttesa = ottimistici.filter(
      (messaggio) =>
        !idPresenti.has(messaggio.id) &&
        !clientPresenti.has(messaggio.clientId)
    );

    if (inAttesa.length === 0) return base;

    return [...base, ...inAttesa].sort(
      (prima, seconda) =>
        new Date(prima.createdAt || 0).getTime() -
        new Date(seconda.createdAt || 0).getTime()
    );
  }, [messaggi, ottimistici, giorniConservati]);

  /* Messaggi fissati dagli admin, dal più recente. */
  const messaggiFissati = useMemo(
    () =>
      messaggiVisibili
        .filter(
          (messaggio) =>
            Boolean(messaggio.pinnedAt) &&
            messaggio.type !== "system"
        )
        .sort(
          (prima, seconda) =>
            new Date(seconda.pinnedAt || 0).getTime() -
            new Date(prima.pinnedAt || 0).getTime()
        ),
    [messaggiVisibili]
  );
  const indicePinSicuro = Math.min(
    pinIndice,
    Math.max(0, messaggiFissati.length - 1)
  );
  const pinMostrato = messaggiFissati[indicePinSicuro] || null;

  useEffect(() => {
    setPinIndice(0);
    setAzioneId(null);
  }, [group.id]);

  /* Appena scade la sospensione, il composer torna attivo. */
  useEffect(() => {
    const quando = membro?.sospesoFinoA
      ? new Date(membro.sospesoFinoA).getTime()
      : 0;

    if (!Number.isFinite(quando) || quando <= Date.now()) {
      return undefined;
    }

    const timer = setTimeout(
      () => setAdesso(Date.now()),
      Math.min(quando - Date.now() + 1000, 2147483000)
    );

    return () => clearTimeout(timer);
  }, [membro?.sospesoFinoA]);

  /* I messaggi arrivano in diretta, ma solo dopo «Entra nel gruppo». */
  useEffect(() => {
    if (!dentro) {
      setMessaggi([]);
      setErrore("");
      return undefined;
    }

    const messaggiQuery = query(
      messaggiRef,
      orderBy("createdAt", "asc"),
      limitToLast(200)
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
      (erroreChat) => {
        console.error(
          "Errore nel caricamento della chat:",
          erroreChat
        );

        setErrore(
          `Non è possibile caricare la chat: ${erroreChat.message}`
        );
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id, dentro]);

  /*
   * Ogni nuovo messaggio porta la chat in fondo, come su WhatsApp.
   * Anche appena la chat si apre, dopo che il browser ha disegnato
   * lo schermo intero.
   */
  useEffect(() => {
    const fondo = fondoRef.current;

    if (!fondo) return undefined;

    const portaInFondo = () => {
      fondo.scrollTop = fondo.scrollHeight;
    };

    portaInFondo();

    const id = requestAnimationFrame(portaInFondo);
    const timer = setTimeout(portaInFondo, 120);

    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer);
    };
  }, [messaggiVisibili.length, dentro]);

  /*
   * Mentre la chat è aperta la pagina sotto non scorre: così la chat
   * resta sempre a tutto schermo, anche se si era scorso in basso.
   */
  useEffect(() => {
    const overflowPrecedente = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = overflowPrecedente;
    };
  }, []);

  /* La chat si chiude anche con Esc. */
  useEffect(() => {
    const gestisciTasto = (evento) => {
      if (evento.key !== "Escape") return;

      if (fotoAperta) {
        chiudiFotoAperta();
        return;
      }

      if (impostazioniAperte) {
        if (!impSalvataggio) setImpostazioniAperte(false);
        return;
      }

      if (!profiloAperto) {
        onClose();
      }
    };

    window.addEventListener("keydown", gestisciTasto);

    return () =>
      window.removeEventListener("keydown", gestisciTasto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    onClose,
    profiloAperto,
    fotoAperta,
    impostazioniAperte,
    impSalvataggio
  ]);

  /*
   * Entrare nel gruppo: si crea il documento del membro e, la prima
   * volta, il messaggio di sistema come su WhatsApp. L'avviso parte a
   * tutti i membri e agli admin con la preferenza attiva.
   */
  const entraNelGruppo = async () => {
    if (!user || !membroRef) {
      return false;
    }

    if (!puoEntrare) {
      setErrore(
        "Per entrare nel gruppo devi prima mettere like alla proposta."
      );
      return false;
    }

    try {
      const ingresso = await entraGruppoChat({
        groupId: group.id
      });

      if (ingresso?.nuovo && ingresso.eventId) {
        notificaMessaggioGruppo({
          postId: group.id,
          eventId: ingresso.eventId,
          tipo: "ingresso",
          nome: ingresso.nickname || nomeMostrato
        }).catch((erroreNotifica) => {
          console.warn(
            "Ingresso nel gruppo, notifica non inviata:",
            erroreNotifica
          );
        });
      }

      return Boolean(ingresso?.nuovo);
    } catch (erroreIngresso) {
      setErrore(
        erroreIngresso?.message ||
          "Non è stato possibile entrare nel gruppo."
      );
      return false;
    }
  };

  const alternaCampanella = async () => {
    if (!user || campanellaInCorso || !membroRef) {
      return;
    }

    setCampanellaInCorso(true);
    setErrore("");

    try {
      if (campanella) {
        await updateDoc(membroRef, {
          notifications: false
        });
      } else {
        await entraNelGruppo();
      }
    } catch (erroreCampanella) {
      console.error(
        "Campanella del gruppo non aggiornata:",
        erroreCampanella
      );

      setErrore(
        "Non è stato possibile cambiare le notifiche del gruppo."
      );
    } finally {
      setCampanellaInCorso(false);
    }
  };

  /*
   * Uscire dal gruppo: si cancella il documento da membro, quindi non
   * arrivano piu' messaggi ne' notifiche. Il like alla proposta resta,
   * percio' si puo' rientrare con «Entra nel gruppo».
   */
  const esciDalGruppo = async () => {
    if (!user || !membroRef || uscitaInCorso) {
      return;
    }

    if (
      !window.confirm(
        "Uscire dal gruppo? Non riceverai più i suoi messaggi."
      )
    ) {
      return;
    }

    setUscitaInCorso(true);
    setErrore("");

    try {
      /*
       * Prima si cancella il membro: la regola Firestore permette a
       * ognuno di cancellare soltanto il proprio documento. Il
       * messaggio di sistema viene dopo, cosi' un errore sul messaggio
       * non impedisce di uscire davvero.
       */
      await deleteDoc(membroRef);

      setMembro(null);
      onClose();

      try {
        await inviaMessaggioGruppoChat({
          groupId: group.id,
          tipo: "uscita"
        });
      } catch (erroreMessaggio) {
        console.warn(
          "Uscita fatta, messaggio di sistema non scritto:",
          erroreMessaggio
        );
      }
    } catch (erroreUscita) {
      console.error(
        "Uscita dal gruppo non riuscita:",
        erroreUscita
      );

      setErrore(
        "Non è stato possibile uscire dal gruppo. Riprova."
      );
    } finally {
      setUscitaInCorso(false);
    }
  };

  const eMio = (messaggio) =>
    messaggio.userId === user?.uid;

  /*
   * Ognuno elimina i propri messaggi. Admin e moderatori eliminano
   * anche quelli degli altri.
   */
  const possoEliminare = (messaggio) =>
    eMio(messaggio) || staff;

  const possoModificare = (messaggio) => eMio(messaggio);

  const segnalatoDaMe = (messaggio) =>
    (Array.isArray(messaggio.reportedBy)
      ? messaggio.reportedBy
      : []
    ).includes(user?.uid);

  const alternaAzioni = (id) => {
    setAzioneId((corrente) =>
      corrente === id ? null : id
    );
  };

  const avviaRisposta = (messaggio) => {
    setRispostaA({
      id: messaggio.id,
      nickname: messaggio.nickname || "Messaggio",
      text: (messaggio.text || "").slice(0, 120)
    });
    setAzioneId(null);
    inputRef.current?.focus();
  };

  const avviaModifica = (messaggio) => {
    setModifica({
      id: messaggio.id,
      testo: messaggio.text || ""
    });
    setAzioneId(null);
  };

  const salvaModifica = async (evento) => {
    evento.preventDefault();

    const testoPulito = modifica?.testo.trim();

    if (!modifica || !testoPulito) {
      return;
    }

    setErrore("");

    try {
      await updateDoc(
        doc(
          db,
          "groupChats",
          group.id,
          "messages",
          modifica.id
        ),
        {
          text: testoPulito.slice(0, 500),
          editedAt: new Date().toISOString()
        }
      );

      setModifica(null);
    } catch (erroreModifica) {
      console.error(
        "Messaggio non modificato:",
        erroreModifica
      );

      setErrore(
        "Non è stato possibile modificare il messaggio."
      );
    }
  };

  const eliminaMessaggio = async (messaggio) => {
    if (!possoEliminare(messaggio)) {
      return;
    }

    const avviso = eMio(messaggio)
      ? "Eliminare questo messaggio per tutti?"
      : `Eliminare il messaggio di ${messaggio.nickname} per tutti?`;

    if (!window.confirm(avviso)) {
      return;
    }

    setErrore("");

    try {
      /*
       * Il Worker cancella il messaggio (controllando autore o ruolo)
       * e, nel gruppo AFFITTO BOLOGNA, copia l'eliminazione anche
       * nella chat dell'altro sito.
       */
      await eliminaMessaggioGruppoChat({
        groupId: group.id,
        messageId: messaggio.id
      });

      setAzioneId(null);
    } catch (erroreElimina) {
      console.error(
        "Messaggio non eliminato:",
        erroreElimina
      );

      setErrore(
        "Non è stato possibile eliminare il messaggio."
      );
    }
  };

  /*
   * Solo gli admin fissano o tolgono il fissaggio. Il messaggio
   * fissato resta in cima alla chat per tutti i membri.
   */
  const alternaFissaggio = async (messaggio) => {
    if (!isAdmin || pinInCorso) {
      return;
    }

    const fissato = !messaggio.pinnedAt;

    setPinInCorso(messaggio.id);
    setErrore("");

    try {
      await fissaMessaggioGruppoChat({
        groupId: group.id,
        messageId: messaggio.id,
        fissato
      });

      setAzioneId(null);

      if (fissato) {
        setPinIndice(0);
      }
    } catch (errorePin) {
      console.error(
        "Messaggio non fissato:",
        errorePin
      );

      setErrore(
        fissato
          ? "Non è stato possibile fissare il messaggio."
          : "Non è stato possibile togliere il fissaggio."
      );
    } finally {
      setPinInCorso("");
    }
  };

  const vaiAlMessaggioFissato = (messaggio) => {
    if (!messaggio) return;

    const elemento = righeRef.current[messaggio.id];

    if (!elemento) return;

    elemento.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
    elemento.classList.add("chat-riga-evidenziata");

    window.setTimeout(() => {
      elemento.classList.remove(
        "chat-riga-evidenziata"
      );
    }, 1800);
  };

  /* Nessuno segnala i propri messaggi. */
  const segnalaMessaggio = async (messaggio) => {
    if (eMio(messaggio) || segnalatoDaMe(messaggio)) {
      setAzioneId(null);
      return;
    }

    setErrore("");

    try {
      await updateDoc(
        doc(
          db,
          "groupChats",
          group.id,
          "messages",
          messaggio.id
        ),
        {
          reportedBy: arrayUnion(user.uid),
          reportedAt: new Date().toISOString()
        }
      );

      try {
        await segnalaMessaggioGruppoChat({
          groupId: group.id,
          messageId: messaggio.id
        });
      } catch (erroreAvvisoAdmin) {
        console.warn(
          "Segnalazione salvata, avviso agli admin non partito:",
          erroreAvvisoAdmin
        );
      }

      setAzioneId(null);
    } catch (erroreSegnala) {
      console.error(
        "Messaggio non segnalato:",
        erroreSegnala
      );

      setErrore(
        "Non è stato possibile segnalare il messaggio."
      );
    }
  };

  const inviaMessaggio = async (evento) => {
    evento.preventDefault();

    const testoPulito = testo.trim();

    if (!testoPulito) {
      return;
    }

    if (sospeso) {
      setErrore(
        `Sei sospeso dal gruppo fino al ${formattaSospensione(
          sospesoFinoAl
        )}.`
      );
      return;
    }

    const clientId = nuovoIdInvio();
    const testoTagliato = testoPulito.slice(0, 500);
    const rispostaDaInviare = rispostaA || null;
    const ottimistico = {
      id: `temp-chat-${clientId}`,
      clientId,
      postId: group.id,
      userId: user?.uid || "",
      nickname: nomeMostrato,
      text: testoTagliato,
      createdAt: new Date().toISOString(),
      replyTo: rispostaDaInviare,
      _pending: true
    };

    /* Il messaggio compare subito e il campo si svuota: si può
       scrivere il successivo senza aspettare il Worker. */
    setOttimistici((precedenti) => [
      ...precedenti,
      ottimistico
    ]);
    setTesto("");
    setEmojiAperte(false);
    setRispostaA(null);
    setErrore("");
    inputRef.current?.focus();

    try {
      /* Il primo messaggio segna anche l'ingresso nel gruppo. */
      if (!membro) {
        await entraNelGruppo();
      }

      const creato = await inviaMessaggioGruppoChat({
        groupId: group.id,
        text: testoTagliato,
        replyTo: rispostaDaInviare,
        clientId
      });

      setOttimistici((precedenti) =>
        precedenti.map((messaggio) =>
          messaggio.clientId === clientId
            ? { ...messaggio, id: creato.id }
            : messaggio
        )
      );

      programmaNotificaGruppo(creato.id);

      /* Se l'aggiornamento in diretta tarda, il messaggio resta
         visibile lo stesso e non viene mostrato due volte. */
      window.setTimeout(() => {
        setOttimistici((precedenti) =>
          precedenti.filter(
            (messaggio) => messaggio.clientId !== clientId
          )
        );
      }, 15000);
    } catch (erroreInvio) {
      console.error(
        "Messaggio non inviato:",
        erroreInvio
      );

      setOttimistici((precedenti) =>
        precedenti.filter(
          (messaggio) => messaggio.clientId !== clientId
        )
      );
      setTesto((corrente) => corrente || testoTagliato);
      setErrore(
        `Messaggio non inviato: ${erroreInvio.message}`
      );
    }
  };

  /* Sceglie una foto dal dispositivo e la comprime prima di inviarla. */
  const scegliFoto = async (evento) => {
    const file = evento.target.files?.[0];

    evento.target.value = "";

    if (!file) return;

    if (file.type && !file.type.startsWith("image/")) {
      setErrore("Scegli una foto valida.");
      return;
    }

    setErrore("");

    try {
      const base64 = await comprimiImmagine(file, 900, 0.68);

      if (base64.length > 600000) {
        setErrore(
          "Foto troppo grande. Scegline una più piccola."
        );
        return;
      }

      setFotoDaInviare(base64);
    } catch (erroreFoto) {
      console.error("Foto non letta:", erroreFoto);
      setErrore("Foto non valida.");
    }
  };

  /* Invia la foto scelta: normale oppure a visualizzazione singola. */
  const inviaFoto = async (viewOnce) => {
    if (!fotoDaInviare || fotoInInvio) return;

    if (sospeso) {
      setErrore(
        `Sei sospeso dal gruppo fino al ${formattaSospensione(
          sospesoFinoAl
        )}.`
      );
      return;
    }

    setFotoInInvio(true);
    setErrore("");

    try {
      if (!membro) {
        await entraNelGruppo();
      }

      const didascalia = testo.trim().slice(0, 500);
      const creato = await inviaMessaggioGruppoChat({
        groupId: group.id,
        text: didascalia,
        photo: fotoDaInviare,
        photoViewOnce: Boolean(viewOnce),
        replyTo: rispostaA || null
      });

      programmaNotificaGruppo(creato.id);

      setFotoDaInviare(null);
      setTesto("");
      setEmojiAperte(false);
      setRispostaA(null);
      inputRef.current?.focus();
    } catch (erroreInvio) {
      console.error("Foto non inviata:", erroreInvio);
      setErrore(
        `Foto non inviata: ${erroreInvio.message}`
      );
    } finally {
      setFotoInInvio(false);
    }
  };

  return createPortal(
    <div
      className="pannello-sfondo chat-sfondo"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="chat-finestra"
        role="dialog"
        aria-modal="true"
        aria-label={`Chat del gruppo ${gruppoCorrente.name}`}
        style={tema}
        onClick={(evento) => evento.stopPropagation()}
      >

        <div className="chat-testa">

          <span className="chat-avatar" aria-hidden="true">
            {gruppoCorrente.photo ? (
              <img src={gruppoCorrente.photo} alt="" />
            ) : (
              "💬"
            )}
          </span>

          <div className="chat-testa-testi">
            <h2 title={gruppoCorrente.name}>
              {gruppoCorrente.name}
            </h2>
          </div>

          {giorniRimanenti !== null && (
            <span
              className={`chat-scadenza${
                giorniRimanenti <= 3 ? " is-urgente" : ""
              }`}
              title={
                dataScadenza
                  ? `Il gruppo si chiude il ${dataScadenza}`
                  : "Deadline del gruppo"
              }
            >
              ⏳ {giorniRimanenti <= 0
                ? "oggi"
                : `${giorniRimanenti} ${
                    giorniRimanenti === 1 ? "giorno" : "giorni"
                  }`}
            </span>
          )}

          {isAdmin && (
            <button
              type="button"
              className="chat-impostazioni-btn"
              title="Impostazioni del gruppo (solo admin)"
              aria-label="Impostazioni del gruppo"
              onClick={apriImpostazioni}
            >
              ⚙️
            </button>
          )}

          {dentro && (
            <button
              type="button"
              className="chat-esci"
              disabled={uscitaInCorso}
              title="Esci dal gruppo"
              aria-label="Esci dal gruppo"
              onClick={esciDalGruppo}
            >
              🚪
            </button>
          )}

          {user && (
            <button
              type="button"
              className={`post-follow-btn chat-campanella${
                campanella ? " is-following" : ""
              }`}
              aria-label={
                campanella
                  ? "Disattiva le notifiche del gruppo"
                  : "Attiva le notifiche del gruppo"
              }
              aria-pressed={campanella}
              disabled={campanellaInCorso}
              title={
                campanella
                  ? "Notifiche attive"
                  : "Attiva le notifiche"
              }
              onClick={alternaCampanella}
            >
              🔔
            </button>
          )}

          <button
            type="button"
            className="pannello-chiudi chat-chiudi"
            aria-label="Chiudi la chat"
            onClick={onClose}
          >
            ×
          </button>

        </div>

        {dentro && pinMostrato && (
          <div
            className="chat-fissato-barra"
            role="status"
            aria-label="Messaggio fissato"
          >
            <button
              type="button"
              className="chat-fissato-contenuto"
              onClick={() => vaiAlMessaggioFissato(pinMostrato)}
              title="Vai al messaggio fissato"
            >
              <span
                className="chat-fissato-icona"
                aria-hidden="true"
              >
                📌
              </span>
              <span className="chat-fissato-testi">
                <strong className="chat-fissato-autore">
                  {pinMostrato.nickname || "Messaggio"}
                </strong>
                <span className="chat-fissato-anteprima">
                  {pinMostrato.text ||
                    (pinMostrato.photo
                      ? "📷 Foto"
                      : "Messaggio fissato")}
                </span>
              </span>
            </button>

            <div className="chat-fissato-azioni">
              {messaggiFissati.length > 1 && (
                <>
                  <button
                    type="button"
                    className="chat-fissato-freccia"
                    aria-label="Messaggio fissato precedente"
                    onClick={() =>
                      setPinIndice(
                        (indicePinSicuro -
                          1 +
                          messaggiFissati.length) %
                          messaggiFissati.length
                      )
                    }
                  >
                    ‹
                  </button>
                  <span className="chat-fissato-contatore">
                    {indicePinSicuro + 1}/
                    {messaggiFissati.length}
                  </span>
                  <button
                    type="button"
                    className="chat-fissato-freccia"
                    aria-label="Messaggio fissato successivo"
                    onClick={() =>
                      setPinIndice(
                        (indicePinSicuro + 1) %
                          messaggiFissati.length
                      )
                    }
                  >
                    ›
                  </button>
                </>
              )}

              {isAdmin && (
                <button
                  type="button"
                  className="chat-fissato-rimuovi"
                  aria-label="Togli il fissaggio"
                  title="Togli il fissaggio"
                  disabled={
                    pinInCorso === pinMostrato.id
                  }
                  onClick={() =>
                    alternaFissaggio(pinMostrato)
                  }
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        <div className="chat-messaggi" ref={fondoRef}>

          {!dentro && (
            <div className="chat-gate">
              {!membroCaricato ? (
                <p className="chat-vuota">
                  Controllo dell'accesso…
                </p>
              ) : puoEntrare ? (
                <>
                  <p className="chat-gate-titolo">
                    🔐 Gruppo privato
                  </p>
                  <p className="chat-gate-testo">
                    I messaggi non sono visibili finché non entri.
                    Clicca «Entra nel gruppo» per leggere la chat.
                  </p>
                  <button
                    type="button"
                    className="chat-gate-btn"
                    onClick={entraNelGruppo}
                  >
                    💬 Entra nel gruppo
                  </button>
                </>
              ) : (
                <>
                  <p className="chat-gate-titolo">
                    🔒 Chat riservata
                  </p>
                  <p className="chat-gate-testo">
                    Per entrare nel gruppo devi prima mettere like
                    alla proposta gruppo.
                  </p>
                  {onMettiLike && (
                    <button
                      type="button"
                      className="chat-gate-btn"
                      onClick={onMettiLike}
                    >
                      ❤️ Metti like alla proposta
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {dentro && messaggiVisibili.length === 0 && !errore && (
            <p className="chat-vuota">
              Ancora nessun messaggio.
              <br />
              Scrivi tu il primo 👋
            </p>
          )}

          {dentro && messaggiVisibili.map((messaggio) => {
            if (messaggio.type === "system") {
              return (
                <div
                  key={messaggio.id}
                  className="chat-sistema"
                >
                  {messaggio.text}
                </div>
              );
            }

            const mio =
              messaggio.userId === user.uid;
            const inAttesa = Boolean(messaggio._pending);
            const azioniAperte = azioneId === messaggio.id;
            const miaSegnalazione = segnalatoDaMe(messaggio);
            const segnalato =
              miaSegnalazione ||
              (isAdmin &&
                Array.isArray(messaggio.reportedBy) &&
                messaggio.reportedBy.length > 0);
            const fotoVisibile =
              Boolean(messaggio.photo) &&
              !fotoScaduta(messaggio);
            const fotoSingola = Boolean(
              messaggio.photoViewOnce
            );

            return (
              <div
                key={messaggio.id}
                ref={(elemento) => {
                  if (elemento) {
                    righeRef.current[messaggio.id] = elemento;
                  } else {
                    delete righeRef.current[messaggio.id];
                  }
                }}
                className={`chat-riga ${
                  mio ? "is-mia" : "is-altrui"
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={azioniAperte}
                  aria-label="Azioni del messaggio"
                  className={`chat-bolla ${
                    mio
                      ? "chat-bolla-mia"
                      : "chat-bolla-altrui"
                  }`}
                  onClick={() => {
                    if (!inAttesa) alternaAzioni(messaggio.id);
                  }}
                  onKeyDown={(evento) => {
                    if (
                      !inAttesa &&
                      (evento.key === "Enter" ||
                        evento.key === " ")
                    ) {
                      evento.preventDefault();
                      alternaAzioni(messaggio.id);
                    }
                  }}
                >
                  {messaggio.replyTo && (
                    <span className="chat-risposta">
                      <strong>
                        {messaggio.replyTo.nickname}
                      </strong>
                      {messaggio.replyTo.text}
                    </span>
                  )}

                  {!mio &&
                    messaggio.nickname &&
                    (messaggio.origin === "affitto" ? (
                      <span className="chat-autore">
                        {messaggio.nickname}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="chat-autore chat-autore-btn"
                        title="Vedi profilo"
                        onClick={(evento) => {
                          evento.stopPropagation();
                          setProfiloAperto({
                            uid: messaggio.userId,
                            nickname: messaggio.nickname
                          });
                        }}
                        onKeyDown={(evento) =>
                          evento.stopPropagation()
                        }
                      >
                        {messaggio.nickname}
                      </button>
                    ))}

                  {fotoVisibile && !fotoSingola && (
                    <button
                      type="button"
                      className="chat-foto"
                      aria-label="Apri la foto"
                      onClick={(evento) => {
                        evento.stopPropagation();
                        setAzioneId(null);
                        setFotoAperta({
                          src: messaggio.photo,
                          viewOnce: false,
                          messageId: messaggio.id
                        });
                      }}
                    >
                      <img
                        src={messaggio.photo}
                        alt="Foto inviata in chat"
                        loading="lazy"
                      />
                    </button>
                  )}

                  {fotoVisibile && fotoSingola && (
                    <button
                      type="button"
                      className="chat-foto-singola"
                      disabled={mio}
                      aria-label={
                        mio
                          ? "Foto inviata a visualizzazione singola"
                          : "Apri la foto a visualizzazione singola"
                      }
                      onClick={(evento) => {
                        evento.stopPropagation();
                        setAzioneId(null);
                        setFotoAperta({
                          src: messaggio.photo,
                          viewOnce: true,
                          messageId: messaggio.id
                        });
                      }}
                    >
                      <span
                        className="chat-foto-singola-icona"
                        aria-hidden="true"
                      >
                        🔥
                      </span>
                      <span className="chat-foto-singola-testi">
                        <strong>Foto</strong>
                        <small>
                          {mio
                            ? "Visualizzazione singola"
                            : "Visualizzazione singola · tocca per aprire"}
                        </small>
                      </span>
                    </button>
                  )}

                  {!fotoVisibile &&
                    (messaggio.photo ||
                      messaggio.photoViewOnce ||
                      messaggio.photoVisto ||
                      messaggio.photoScaduta) && (
                      <span className="chat-foto-eliminata">
                        🗑️{" "}
                        {messaggio.photoVisto
                          ? "Foto vista una volta"
                          : "Foto eliminata dopo 7 giorni"}
                      </span>
                    )}

                  {Boolean(messaggio.text) && (
                    <span className="chat-testo">
                      {messaggio.text}
                    </span>
                  )}

                  {eAnnuncioAffitto(messaggio) && (
                    <a
                      className="chat-contatta"
                      href={
                        messaggio.originUrl || AFFITTO_CHAT_URL
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(evento) =>
                        evento.stopPropagation()
                      }
                      onKeyDown={(evento) =>
                        evento.stopPropagation()
                      }
                    >
                      CONTATTA
                    </a>
                  )}

                  <span className="chat-ora">
                    {messaggio.editedAt ? "modificato · " : ""}
                    {oraMessaggio(messaggio.createdAt)}
                    {segnalato && " 🚩"}
                    {messaggio.pinnedAt ? " 📌" : ""}
                  </span>
                </div>

                {azioniAperte && (
                  <div
                    className="chat-azioni"
                    role="group"
                    aria-label="Azioni del messaggio"
                  >
                    <button
                      type="button"
                      title="Rispondi"
                      aria-label="Rispondi"
                      onClick={() => avviaRisposta(messaggio)}
                    >
                      ↩️
                    </button>

                    {possoModificare(messaggio) && (
                      <button
                        type="button"
                        title="Modifica messaggio"
                        aria-label="Modifica messaggio"
                        onClick={() => avviaModifica(messaggio)}
                      >
                        ✏️
                      </button>
                    )}

                    {!mio && !miaSegnalazione && (
                      <button
                        type="button"
                        title="Segnala messaggio"
                        aria-label="Segnala messaggio"
                        onClick={() => segnalaMessaggio(messaggio)}
                      >
                        🚩
                      </button>
                    )}

                    {isAdmin && !inAttesa && (
                      <button
                        type="button"
                        title={
                          messaggio.pinnedAt
                            ? "Togli il fissaggio"
                            : "Fissa messaggio"
                        }
                        aria-label={
                          messaggio.pinnedAt
                            ? "Togli il fissaggio"
                            : "Fissa messaggio"
                        }
                        disabled={pinInCorso === messaggio.id}
                        onClick={() =>
                          alternaFissaggio(messaggio)
                        }
                      >
                        📌
                      </button>
                    )}

                    {possoEliminare(messaggio) && (
                      <button
                        type="button"
                        title="Elimina messaggio"
                        aria-label="Elimina messaggio"
                        onClick={() => eliminaMessaggio(messaggio)}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

        </div>

        {errore && (
          <p className="chat-errore">{errore}</p>
        )}

        {dentro && emojiAperte && (
          <div className="chat-emoji-panel">
            {EMOJI.map((emoji) => (
              <button
                type="button"
                key={emoji}
                aria-label={`Emoji ${emoji}`}
                onClick={() => {
                  setTesto((corrente) => corrente + emoji);
                  inputRef.current?.focus();
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {dentro && rispostaA && (
          <div className="chat-risposta-barra">
            <div>
              <strong>↩️ {rispostaA.nickname}</strong>
              <span>{rispostaA.text}</span>
            </div>
            <button
              type="button"
              title="Annulla risposta"
              aria-label="Annulla risposta"
              onClick={() => setRispostaA(null)}
            >
              ✖️
            </button>
          </div>
        )}

        {dentro && modifica && (
          <form
            className="chat-risposta-barra chat-modifica-barra"
            onSubmit={salvaModifica}
          >
            <div>
              <strong>✏️ Modifica messaggio</strong>
              <input
                type="text"
                className="chat-input"
                value={modifica.testo}
                maxLength={500}
                autoFocus
                onChange={(evento) =>
                  setModifica((corrente) => ({
                    ...corrente,
                    testo: evento.target.value
                  }))
                }
              />
            </div>
            <button type="submit" title="Salva" aria-label="Salva">
              ✔️
            </button>
            <button
              type="button"
              title="Annulla modifica"
              aria-label="Annulla modifica"
              onClick={() => setModifica(null)}
            >
              ✖️
            </button>
          </form>
        )}

        {dentro && sospeso && (
          <p className="chat-sospeso">
            🚫 Sei sospeso dal gruppo fino al{" "}
            {formattaSospensione(sospesoFinoAl)}
            {membro?.sospesoMotivo
              ? ` · ${membro.sospesoMotivo}`
              : ""}
          </p>
        )}

        {dentro && !modifica && !sospeso && (
        <>
          {fotoDaInviare && (
            <div className="chat-foto-anteprima">
              <img
                src={fotoDaInviare}
                alt="Anteprima della foto"
              />
              <div className="chat-foto-anteprima-testi">
                <strong>Foto pronta</strong>
                <small>
                  {testo.trim()
                    ? "Con la didascalia scritta"
                    : "Scegli come inviarla"}
                </small>
              </div>
              <button
                type="button"
                className="chat-foto-invia"
                disabled={fotoInInvio}
                onClick={() => inviaFoto(false)}
              >
                Invia
              </button>
              <button
                type="button"
                className="chat-foto-invia is-singola"
                disabled={fotoInInvio}
                title="La foto si apre una volta sola e poi sparisce"
                onClick={() => inviaFoto(true)}
              >
                👁️ Una volta
              </button>
              <button
                type="button"
                className="chat-foto-annulla"
                aria-label="Annulla foto"
                disabled={fotoInInvio}
                onClick={() => setFotoDaInviare(null)}
              >
                ✖️
              </button>
            </div>
          )}

          <form
            className="chat-composer"
            onSubmit={inviaMessaggio}
          >
            <button
              type="button"
              className="chat-emoji-btn"
              aria-label="Emoji"
              aria-expanded={emojiAperte}
              onClick={() =>
                setEmojiAperte(!emojiAperte)
              }
            >
              😊
            </button>

            <div className="chat-barra-scrivi">
              <input
                ref={inputRef}
                type="text"
                className="chat-input"
                value={testo}
                maxLength={500}
                placeholder={
                  fotoDaInviare
                    ? "Aggiungi una didascalia (facoltativa)"
                    : "Scrivi un messaggio"
                }
                onChange={(evento) =>
                  setTesto(evento.target.value)
                }
              />

              <button
                type="button"
                className="chat-foto-barra"
                aria-label="Aggiungi una foto"
                title="Aggiungi una foto"
                disabled={fotoInInvio}
                onClick={() => fotoInputRef.current?.click()}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21.44 11.05l-8.49 8.49a5.66 5.66 0 0 1-8-8l8.49-8.49a3.77 3.77 0 0 1 5.34 5.34l-8.49 8.49a1.89 1.89 0 0 1-2.67-2.67l7.78-7.78" />
                </svg>
              </button>

              <input
                ref={fotoInputRef}
                type="file"
                accept="image/*"
                className="chat-file-input"
                onChange={scegliFoto}
              />
            </div>

            <button
              type="submit"
              className="chat-invia"
              aria-label="Invia messaggio"
              disabled={!testo.trim()}
            >
              ➤
            </button>
          </form>
        </>
        )}

        {isAdmin && impostazioniAperte && (
          <div
            className="chat-impostazioni-sfondo"
            role="presentation"
            onClick={() => {
              if (!impSalvataggio) setImpostazioniAperte(false);
            }}
          >
            <form
              className="chat-impostazioni"
              aria-label="Impostazioni del gruppo"
              onClick={(evento) => evento.stopPropagation()}
              onSubmit={salvaImpostazioni}
            >
              <div className="chat-impostazioni-testa">
                <h3>⚙️ Impostazioni gruppo</h3>
                <button
                  type="button"
                  className="chat-impostazioni-chiudi"
                  aria-label="Chiudi impostazioni"
                  disabled={impSalvataggio}
                  onClick={() => setImpostazioniAperte(false)}
                >
                  ✕
                </button>
              </div>

              {impCaricamento ? (
                <p className="chat-impostazioni-nota">
                  Carico le impostazioni…
                </p>
              ) : (
                <>
                  <label className="chat-impostazioni-campo">
                    <span>Nome del gruppo</span>
                    <input
                      type="text"
                      value={impNome}
                      maxLength={60}
                      onChange={(evento) =>
                        setImpNome(evento.target.value)
                      }
                    />
                  </label>

                  {permanente && (
                    <label className="chat-impostazioni-campo">
                      <span>Descrizione</span>
                      <textarea
                        value={impDescrizione}
                        rows={3}
                        onChange={(evento) =>
                          setImpDescrizione(evento.target.value)
                        }
                      />
                    </label>
                  )}

                  <div className="chat-impostazioni-campo">
                    <span>Foto del gruppo</span>
                    {impFoto && (
                      <img
                        className="chat-impostazioni-foto"
                        src={impFoto}
                        alt="Foto del gruppo"
                      />
                    )}
                    <div className="chat-impostazioni-foto-azioni">
                      <button
                        type="button"
                        onClick={() =>
                          impFotoInputRef.current?.click()
                        }
                      >
                        📷 Scegli foto
                      </button>
                      {impFoto && (
                        <button
                          type="button"
                          onClick={() => setImpFoto("")}
                        >
                          Rimuovi foto
                        </button>
                      )}
                    </div>
                    <input
                      ref={impFotoInputRef}
                      type="file"
                      accept="image/*"
                      className="chat-file-input"
                      onChange={scegliFotoImpostazioni}
                    />
                  </div>

                  {permanente && (
                    <>
                      <label className="chat-impostazioni-campo">
                        <span>Link (separati da virgola)</span>
                        <input
                          type="text"
                          value={impLink}
                          onChange={(evento) =>
                            setImpLink(evento.target.value)
                          }
                        />
                      </label>

                      <label className="chat-impostazioni-campo">
                        <span>
                          🗑 Eliminazione automatica dei messaggi
                        </span>
                        <select
                          value={impRetention}
                          onChange={(evento) =>
                            setImpRetention(evento.target.value)
                          }
                        >
                          <option value="7">
                            1 settimana (predefinito)
                          </option>
                          <option value="15">15 giorni</option>
                          <option value="30">30 giorni</option>
                          <option value="90">3 mesi</option>
                          <option value="0">Mai</option>
                        </select>
                      </label>
                    </>
                  )}

                  <p className="chat-impostazioni-nota">
                    Solo gli admin possono cambiare queste
                    impostazioni.
                  </p>

                  <div className="chat-impostazioni-azioni">
                    <button
                      type="button"
                      className="chat-impostazioni-annulla"
                      disabled={impSalvataggio}
                      onClick={() =>
                        setImpostazioniAperte(false)
                      }
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      className="chat-impostazioni-salva"
                      disabled={impSalvataggio}
                    >
                      {impSalvataggio
                        ? "Salvo…"
                        : "💾 Salva impostazioni"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        )}

        {fotoAperta && (
          <div
            className="chat-foto-visualizzatore"
            role="dialog"
            aria-modal="true"
            aria-label="Foto"
            onClick={chiudiFotoAperta}
          >
            <div className="chat-foto-visualizzatore-barra">
              <span>
                {fotoAperta.viewOnce
                  ? "🔥 Visualizzazione singola · dopo la chiusura sparisce"
                  : "Foto"}
              </span>
              <button
                type="button"
                aria-label="Chiudi foto"
                onClick={(evento) => {
                  evento.stopPropagation();
                  chiudiFotoAperta();
                }}
              >
                ✕
              </button>
            </div>
            <img
              src={fotoAperta.src}
              alt="Foto"
              onClick={(evento) => evento.stopPropagation()}
            />
          </div>
        )}

        {profiloAperto && (
          <ProfiloUtenteChat
            groupId={group.id}
            gruppoNome={gruppoCorrente.name}
            userId={profiloAperto.uid}
            nickname={profiloAperto.nickname}
            user={user}
            isAdmin={isAdmin}
            puoModerare={puoModerare}
            onClose={() => setProfiloAperto(null)}
          />
        )}

      </div>
    </div>,
    document.body
  );
}

export default GroupChat;
