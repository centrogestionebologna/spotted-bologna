import { useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc
} from "firebase/firestore";

import { db } from "../firebase";
import { notificaMessaggioGruppo } from "../services/pushSender";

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

function GroupChat({
  group,
  user,
  nickname,
  onClose,
  puoEntrare = false,
  onMettiLike,
  giorniRimanenti = null,
  dataScadenza = ""
}) {
  const [messaggi, setMessaggi] = useState([]);
  const [testo, setTesto] = useState("");
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState("");
  const [emojiAperte, setEmojiAperte] = useState(false);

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

  const fondoRef = useRef(null);
  const inputRef = useRef(null);

  const nomeMostrato =
    nickname || user?.displayName || "Utente";

  const campanella = Boolean(membro?.notifications);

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
  }, [messaggi.length]);

  /* La chat si chiude anche con Esc. */
  useEffect(() => {
    const gestisciTasto = (evento) => {
      if (evento.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", gestisciTasto);

    return () =>
      window.removeEventListener("keydown", gestisciTasto);
  }, [onClose]);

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

  const inviaMessaggio = async (evento) => {
    evento.preventDefault();

    const testoPulito = testo.trim();

    if (!testoPulito || invio) {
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
          createdAt: new Date().toISOString()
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
            <small>Gruppo interno · solo testo ed emoji</small>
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

          {dentro && messaggi.length === 0 && !errore && (
            <p className="chat-vuota">
              Ancora nessun messaggio.
              <br />
              Scrivi tu il primo 👋
            </p>
          )}

          {dentro && messaggi.map((messaggio) => {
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

            return (
              <div
                key={messaggio.id}
                className={`chat-bolla ${
                  mio
                    ? "chat-bolla-mia"
                    : "chat-bolla-altrui"
                }`}
              >
                {!mio && messaggio.nickname && (
                  <span className="chat-autore">
                    {messaggio.nickname}
                  </span>
                )}

                <span className="chat-testo">
                  {messaggio.text}
                </span>

                <span className="chat-ora">
                  {oraMessaggio(messaggio.createdAt)}
                </span>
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

        {dentro && (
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

      </div>
    </div>
  );
}

export default GroupChat;
