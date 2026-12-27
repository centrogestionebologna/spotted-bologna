import { useEffect, useRef, useState } from "react";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc
} from "../datiSql";

import ProfiloUtenteChat from "./ProfiloUtenteChat";
import { db } from "../firebase";
import {
  eliminaMessaggioGruppoChat,
  notificaMessaggioGruppo
} from "../services/pushSender";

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
  const [testo, setTesto] = useState("");
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState("");
  const [emojiAperte, setEmojiAperte] = useState(false);
  const [profiloAperto, setProfiloAperto] = useState(null);
  const [adesso, setAdesso] = useState(() => Date.now());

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

  /* Messaggi ancora visibili secondo la durata scelta dagli admin. */
  const messaggiVisibili =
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

  /* Ogni nuovo messaggio porta la chat in fondo, come su WhatsApp. */
  useEffect(() => {
    const fondo = fondoRef.current;

    if (fondo) {
      fondo.scrollTop = fondo.scrollHeight;
    }
  }, [messaggiVisibili.length]);

  /* La chat si chiude anche con Esc. */
  useEffect(() => {
    const gestisciTasto = (evento) => {
      if (evento.key === "Escape" && !profiloAperto) {
        onClose();
      }
    };

    window.addEventListener("keydown", gestisciTasto);

    return () =>
      window.removeEventListener("keydown", gestisciTasto);
  }, [onClose, profiloAperto]);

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

    const esistente = await getDoc(membroRef);

    if (esistente.exists()) {
      if (esistente.data().notifications === false) {
        await updateDoc(membroRef, {
          notifications: true,
          nickname: nomeMostrato
        });
      }

      return false;
    }

    await setDoc(membroRef, {
      groupId: group.id,
      postId: group.id,
      userId: user.uid,
      nickname: nomeMostrato,
      joinedAt: new Date().toISOString(),
      notifications: true
    });

    const ingresso = await addDoc(messaggiRef, {
      postId: group.id,
      userId: user.uid,
      nickname: "Spotted Bologna",
      text: `${nomeMostrato} si è unito/a al gruppo`,
      type: "system",
      createdAt: new Date().toISOString()
    });

    notificaMessaggioGruppo({
      postId: group.id,
      eventId: ingresso.id,
      tipo: "ingresso",
      nome: nomeMostrato
    }).catch((erroreNotifica) => {
      console.warn(
        "Ingresso nel gruppo, notifica non inviata:",
        erroreNotifica
      );
    });

    return true;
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
        await addDoc(messaggiRef, {
          postId: group.id,
          userId: user.uid,
          nickname: "Spotted Bologna",
          text: `${nomeMostrato} è uscito/a dal gruppo`,
          type: "system",
          createdAt: new Date().toISOString()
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
      if (!eMio(messaggio) && !isAdmin) {
        /* Il moderatore passa dal Worker, che controlla il ruolo. */
        await eliminaMessaggioGruppoChat({
          groupId: group.id,
          messageId: messaggio.id
        });
      } else {
        await deleteDoc(
          doc(
            db,
            "groupChats",
            group.id,
            "messages",
            messaggio.id
          )
        );
      }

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

    if (!testoPulito || invio) {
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

    setInvio(true);
    setErrore("");

    try {
      /* Il primo messaggio segna anche l'ingresso nel gruppo. */
      if (!membro) {
        await entraNelGruppo();
      }

      const creato = await addDoc(
        messaggiRef,
        {
          postId: group.id,
          userId: user.uid,
          nickname: nomeMostrato,
          text: testoPulito.slice(0, 500),
          createdAt: new Date().toISOString(),
          replyTo: rispostaA || null
        }
      );

      notificaMessaggioGruppo({
        postId: group.id,
        eventId: creato.id,
        tipo: "messaggio",
        nome: nomeMostrato
      }).catch((erroreNotifica) => {
        console.warn(
          "Messaggio inviato, notifica non partita:",
          erroreNotifica
        );
      });

      setTesto("");
      setEmojiAperte(false);
      setRispostaA(null);
      inputRef.current?.focus();
    } catch (erroreInvio) {
      console.error(
        "Messaggio non inviato:",
        erroreInvio
      );

      setErrore(
        `Messaggio non inviato: ${erroreInvio.message}`
      );
    } finally {
      setInvio(false);
    }
  };

  return (
    <div
      className="pannello-sfondo chat-sfondo"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="chat-finestra"
        role="dialog"
        aria-modal="true"
        aria-label={`Chat del gruppo ${group.name}`}
        onClick={(evento) => evento.stopPropagation()}
      >

        <div className="chat-testa">

          <span className="chat-avatar" aria-hidden="true">
            💬
          </span>

          <div className="chat-testa-testi">
            <h2>{group.name}</h2>
            <small>
              {permanente
                ? `Gruppo permanente · ${
                    giorniConservati > 0
                      ? `messaggi eliminati dopo ${etichettaRetention(
                          giorniConservati
                        )}`
                      : "messaggi sempre visibili"
                  }`
                : "Gruppo interno · solo testo ed emoji"}
            </small>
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

          {dentro && (
            <button
              type="button"
              className="chat-esci"
              disabled={uscitaInCorso}
              title="Esci dal gruppo"
              aria-label="Esci dal gruppo"
              onClick={esciDalGruppo}
            >
              🚪 Esci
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
            const azioniAperte = azioneId === messaggio.id;
            const miaSegnalazione = segnalatoDaMe(messaggio);
            const segnalato =
              miaSegnalazione ||
              (isAdmin &&
                Array.isArray(messaggio.reportedBy) &&
                messaggio.reportedBy.length > 0);

            return (
              <div
                key={messaggio.id}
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
                  onClick={() => alternaAzioni(messaggio.id)}
                  onKeyDown={(evento) => {
                    if (
                      evento.key === "Enter" ||
                      evento.key === " "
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

                  {!mio && messaggio.nickname && (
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
                  )}

                  <span className="chat-testo">
                    {messaggio.text}
                  </span>

                  <span className="chat-ora">
                    {messaggio.editedAt ? "modificato · " : ""}
                    {oraMessaggio(messaggio.createdAt)}
                    {segnalato && " 🚩"}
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

          <input
            ref={inputRef}
            type="text"
            className="chat-input"
            value={testo}
            maxLength={500}
            placeholder="Scrivi un messaggio"
            onChange={(evento) =>
              setTesto(evento.target.value)
            }
          />

          <button
            type="submit"
            className="chat-invia"
            aria-label="Invia messaggio"
            disabled={invio || !testo.trim()}
          >
            {invio ? "…" : "➤"}
          </button>
        </form>
        )}

        {profiloAperto && (
          <ProfiloUtenteChat
            groupId={group.id}
            gruppoNome={group.name}
            userId={profiloAperto.uid}
            nickname={profiloAperto.nickname}
            user={user}
            isAdmin={isAdmin}
            puoModerare={puoModerare}
            onClose={() => setProfiloAperto(null)}
          />
        )}

      </div>
    </div>
  );
}

export default GroupChat;
