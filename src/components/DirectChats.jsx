import { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  limit,
  orderBy,
  query
} from "../datiSql";
import { db } from "../firebase";
import GroupChat from "./GroupChat";

/*
 * Chat già lette: per ogni chat si salva sul dispositivo il momento
 * dell'ultima apertura. Se arriva un messaggio più recente di un
 * altro utente, la chat ha novità e sale in cima.
 */
const CHIAVE_CHAT_LETTE = "spotted-chat-lette-v1";

const leggiChatLette = () => {
  try {
    const valore = JSON.parse(
      window.localStorage.getItem(CHIAVE_CHAT_LETTE) || "{}"
    );

    return valore && typeof valore === "object"
      ? valore
      : {};
  } catch (errore) {
    return {};
  }
};

/*
 * Le chat del Direct: un elenco come i messaggi di Instagram, con le
 * chat dei gruppi permanenti a cui si è entrati e quelle dei gruppi
 * interni. Un gruppo interno nasce con almeno 3 utenti e vive sette
 * giorni; quello permanente resta finché si è iscritti.
 */
const GIORNI_GRUPPO = 7;
const GIORNI_DOPO_CHIUSURA = 2;
const MS_GIORNO = 24 * 60 * 60 * 1000;

const giornoBreve = (valore) =>
  valore === null
    ? ""
    : new Date(valore).toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "2-digit"
      });

const iniziale = (testo) => {
  const pulito = String(testo || "").trim();

  return pulito ? pulito.charAt(0).toUpperCase() : "💬";
};

const etichettaRetention = (giorni) => {
  if (giorni === 7) return "1 settimana";
  if (giorni === 15) return "15 giorni";
  if (giorni === 30) return "30 giorni";
  if (giorni === 90) return "3 mesi";
  return `${giorni} giorni`;
};

function DirectChats({
  user,
  nickname = "",
  posts = [],
  likes = [],
  gruppi = [],
  gruppiIscritti = {},
  isAdmin = false,
  puoModerare = false,
  onMettiLike
}) {
  const [chatAperta, setChatAperta] = useState(null);
  const [chatLette, setChatLette] = useState(leggiChatLette);
  const [ultimiMessaggi, setUltimiMessaggi] = useState({});
  const [giro, setGiro] = useState(0);

  /* Gruppi permanenti a cui l'utente è già entrato. */
  const gruppiPermanenti = useMemo(
    () =>
      gruppi
        .filter((gruppo) => gruppiIscritti?.[gruppo.id])
        .map((gruppo) => {
          const valore = gruppo.retentionGiorni;

          return {
            ...gruppo,
            retentionGiorni:
              valore === undefined ||
              valore === null ||
              valore === ""
                ? 7
                : Number(valore) || 0
          };
        })
        .sort((a, b) =>
          String(a.name || "").localeCompare(
            String(b.name || ""),
            "it"
          )
        ),
    [gruppi, gruppiIscritti]
  );

  const chat = useMemo(() => {
    const ora = Date.now();

    return posts
      .filter(
        (post) =>
          post.type === "groupProposal" &&
          post.groupKind === "interno"
      )
      .map((post) => {
        const suoi = likes.filter(
          (like) => like.postId === post.id
        );
        const conteggio = suoi.length;
        const necessari = Math.max(
          3,
          Number(post.requiredLikes ?? 10) || 10
        );
        const sbloccato = conteggio >= necessari;
        const creatoIl = post.createdAt
          ? new Date(post.createdAt).getTime()
          : null;
        const sbloccatoIl = post.unlockedAt
          ? new Date(post.unlockedAt).getTime()
          : null;

        const chiusuraIl = sbloccato
          ? sbloccatoIl !== null
            ? sbloccatoIl + GIORNI_GRUPPO * MS_GIORNO
            : null
          : creatoIl !== null
          ? creatoIl + GIORNI_GRUPPO * MS_GIORNO
          : null;
        const scaduto =
          chiusuraIl !== null && ora > chiusuraIl;
        /* Dopo la chiusura il gruppo resta visibile per due giorni,
         * poi sparisce dalla lista delle chat. */
        const rimosso =
          chiusuraIl !== null &&
          ora >
            chiusuraIl + GIORNI_DOPO_CHIUSURA * MS_GIORNO;

        const giorni =
          sbloccato && sbloccatoIl !== null
            ? Math.max(
                0,
                Math.ceil(
                  (sbloccatoIl +
                    GIORNI_GRUPPO * MS_GIORNO -
                    ora) /
                    MS_GIORNO
                )
              )
            : null;

        const haLike =
          Boolean(user) &&
          suoi.some((like) => like.userId === user.uid);

        return {
          post,
          conteggio,
          necessari,
          sbloccato,
          scaduto,
          rimosso,
          giorni,
          haLike,
          sbloccatoIl
        };
      })
      .filter((voce) => !voce.rimosso)
      .sort(
        (a, b) =>
          new Date(b.post.createdAt || 0) -
          new Date(a.post.createdAt || 0)
      );
  }, [posts, likes, user]);

  const segnaChatLetta = (id) => {
    const adesso = Date.now();
    const aggiornate = {
      ...leggiChatLette(),
      [String(id)]: adesso
    };

    try {
      window.localStorage.setItem(
        CHIAVE_CHAT_LETTE,
        JSON.stringify(aggiornate)
      );
    } catch (errore) {
      console.warn("Chat letta non salvata:", errore);
    }

    setChatLette(aggiornate);
  };

  /*
   * Legge l'ultimo messaggio di ogni chat visibile per capire quali
   * hanno novità. Si aggiorna ogni 20 secondi e quando la scheda
   * torna in primo piano.
   */
  const idsChat = useMemo(() => {
    const elenco = [];

    gruppiPermanenti.forEach((gruppo) => {
      elenco.push(String(gruppo.id));
    });

    chat.forEach((elemento) => {
      if (elemento.sbloccato && !elemento.scaduto) {
        elenco.push(String(elemento.post.id));
      }
    });

    return elenco;
  }, [gruppiPermanenti, chat]);

  const chiaveIdsChat = idsChat.join("|");

  useEffect(() => {
    let attivo = true;

    const carica = async () => {
      const risultati = {};

      await Promise.all(
        idsChat.map(async (id) => {
          try {
            const snapshot = await getDocs(
              query(
                collection(
                  db,
                  "groupChats",
                  id,
                  "messages"
                ),
                orderBy("createdAt", "desc"),
                limit(30)
              )
            );
            const primo = snapshot.docs[0];

            if (primo) {
              const dati = primo.data();
              const letto = Number(
                leggiChatLette()[id] || 0
              );
              let nonLetti = 0;

              snapshot.docs.forEach((documento) => {
                const voce = documento.data();

                if (voce.type === "system") return;
                if (user && voce.userId === user.uid) return;

                const quando = new Date(
                  voce.createdAt || 0
                ).getTime();

                if (
                  Number.isFinite(quando) &&
                  quando > letto
                ) {
                  nonLetti += 1;
                }
              });

              const anteprima = dati.photo
                ? "📷 Foto"
                : String(dati.text || "").slice(0, 80);

              risultati[id] = {
                createdAt: dati.createdAt || "",
                userId: dati.userId || "",
                type: dati.type || "",
                anteprima,
                nonLetti
              };
            }
          } catch (errore) {
            /* Chat non leggibile: nessuna novità da mostrare. */
          }
        })
      );

      if (attivo) setUltimiMessaggi(risultati);
    };

    carica();

    const timer = setInterval(carica, 20000);
    const alRitorno = () => carica();

    window.addEventListener("focus", alRitorno);
    document.addEventListener("visibilitychange", alRitorno);

    return () => {
      attivo = false;
      clearInterval(timer);
      window.removeEventListener("focus", alRitorno);
      document.removeEventListener("visibilitychange", alRitorno);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiaveIdsChat, giro]);

  const haNovita = (id) => {
    const ultimo = ultimiMessaggi[String(id)];

    return Boolean(ultimo) && Number(ultimo.nonLetti) > 0;
  };

  const numeroNuovi = (id) => {
    const ultimo = ultimiMessaggi[String(id)];

    return Math.max(0, Number(ultimo?.nonLetti) || 0);
  };

  const anteprimaChat = (id) => {
    const ultimo = ultimiMessaggi[String(id)];

    if (!ultimo || ultimo.type === "system") return "";

    return String(ultimo.anteprima || "");
  };

  const tempoUltimo = (id) => {
    const ultimo = ultimiMessaggi[String(id)];
    const quando = ultimo?.createdAt
      ? new Date(ultimo.createdAt).getTime()
      : 0;

    return Number.isFinite(quando) ? quando : 0;
  };

  /*
   * Le chat con nuovi messaggi vanno in cima, dalla più recente.
   * Le altre restano nell'ordine di sempre.
   */
  const righe = useMemo(() => {
    const elenco = [
      ...gruppiPermanenti.map((gruppo) => ({
        tipo: "permanente",
        gruppo,
        id: String(gruppo.id),
        novita: haNovita(gruppo.id),
        ultimo: tempoUltimo(gruppo.id)
      })),
      ...chat.map((elemento) => ({
        tipo: "interno",
        elemento,
        id: String(elemento.post.id),
        novita: haNovita(elemento.post.id),
        ultimo: tempoUltimo(elemento.post.id)
      }))
    ];

    return elenco.sort((a, b) => {
      if (a.novita !== b.novita) return a.novita ? -1 : 1;
      if (a.novita && b.novita && a.ultimo !== b.ultimo) {
        return b.ultimo - a.ultimo;
      }
      return 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gruppiPermanenti, chat, ultimiMessaggi, chatLette, user]);

  const totaleChat =
    gruppiPermanenti.length + chat.length;

  return (
    <section className="direct-chat-lista">

      <div className="direct-chat-testa">
        <h2>💬 Chat dei gruppi</h2>
        <span className="direct-chat-conteggio">
          {totaleChat}
        </span>
      </div>

      {totaleChat === 0 && (
        <p className="direct-vuoto">
          Qui arrivano le chat dei gruppi a cui entri.
        </p>
      )}

      {righe.map((riga) => {
        if (riga.tipo === "permanente") {
          const gruppo = riga.gruppo;
          const nome = gruppo.name || "Gruppo";
          const stato =
            gruppo.retentionGiorni > 0
              ? `💬 Gruppo permanente · messaggi eliminati dopo ${etichettaRetention(
                  gruppo.retentionGiorni
                )}`
              : "💬 Gruppo permanente · messaggi sempre visibili";

          return (
            <button
              key={`permanente-${gruppo.id}`}
              type="button"
              className={`direct-chat-riga${
                riga.novita ? " is-non-letto" : ""
              }`}
              onClick={() => {
                setChatAperta({ permanente: true, gruppo });
              }}
            >
              <span className="direct-chat-avatar" aria-hidden="true">
                {gruppo.photo ? (
                  <img src={gruppo.photo} alt="" />
                ) : (
                  iniziale(nome)
                )}
              </span>

              <span className="direct-chat-testi">
                <span className="direct-chat-nome">{nome}</span>
                <span className="direct-chat-stato">{stato}</span>
                {anteprimaChat(gruppo.id) && (
                  <span className="direct-chat-anteprima">
                    {anteprimaChat(gruppo.id)}
                  </span>
                )}
              </span>

              {riga.novita && (
                <span className="direct-chat-nuovo">
                  {numeroNuovi(gruppo.id) > 1
                    ? `${numeroNuovi(gruppo.id)} nuovi`
                    : "1 nuovo"}
                </span>
              )}

              <span className="direct-chat-freccia" aria-hidden="true">
                ›
              </span>
            </button>
          );
        }

        const elemento = riga.elemento;
        const nome = elemento.post.groupName || "Gruppo";

        const stato = elemento.scaduto
          ? "⌛ Chat chiusa"
          : elemento.sbloccato
          ? `💬 Aperta · ${
              elemento.giorni === 0
                ? "oggi"
                : `${elemento.giorni} ${
                    elemento.giorni === 1
                      ? "giorno"
                      : "giorni"
                  }`
            }`
          : `🔒 ${elemento.conteggio}/${elemento.necessari} like per aprire`;

        return (
          <button
            key={elemento.post.id}
            type="button"
            className={`direct-chat-riga${
              elemento.scaduto ? " is-chiusa" : ""
            }${riga.novita ? " is-non-letto" : ""}`}
            disabled={elemento.scaduto}
            onClick={() => setChatAperta(elemento)}
          >
            <span className="direct-chat-avatar" aria-hidden="true">
              {iniziale(nome)}
            </span>

            <span className="direct-chat-testi">
              <span className="direct-chat-nome">{nome}</span>
              <span className="direct-chat-stato">{stato}</span>
              {anteprimaChat(elemento.post.id) && (
                <span className="direct-chat-anteprima">
                  {anteprimaChat(elemento.post.id)}
                </span>
              )}
            </span>

            {riga.novita && (
              <span className="direct-chat-nuovo">
                {numeroNuovi(elemento.post.id) > 1
                  ? `${numeroNuovi(elemento.post.id)} nuovi`
                  : "1 nuovo"}
              </span>
            )}

            <span className="direct-chat-freccia" aria-hidden="true">
              ›
            </span>
          </button>
        );
      })}

      {chatAperta && chatAperta.permanente && (
        <GroupChat
          group={{
            ...chatAperta.gruppo,
            id: chatAperta.gruppo.id,
            name: chatAperta.gruppo.name || "Gruppo",
            photo: chatAperta.gruppo.photo || ""
          }}
          user={user}
          nickname={nickname}
          onClose={() => {
            segnaChatLetta(chatAperta.gruppo.id);
            setChatAperta(null);
            setGiro((corrente) => corrente + 1);
          }}
          puoEntrare
          isAdmin={isAdmin}
          puoModerare={puoModerare}
          permanente
          retentionGiorni={chatAperta.gruppo.retentionGiorni}
        />
      )}

      {chatAperta && !chatAperta.permanente && (
        <GroupChat
          group={{
            id: chatAperta.post.id,
            name: chatAperta.post.groupName || "Gruppo",
            photo: chatAperta.post.groupPhoto || ""
          }}
          user={user}
          nickname={nickname}
          onClose={() => {
            segnaChatLetta(chatAperta.post.id);
            setChatAperta(null);
            setGiro((corrente) => corrente + 1);
          }}
          puoEntrare={chatAperta.haLike}
          isAdmin={isAdmin}
          puoModerare={puoModerare}
          onMettiLike={
            onMettiLike
              ? () => onMettiLike(chatAperta.post.id)
              : undefined
          }
          giorniRimanenti={chatAperta.giorni}
          dataScadenza={
            chatAperta.sbloccatoIl !== null
              ? giornoBreve(
                  chatAperta.sbloccatoIl +
                    GIORNI_GRUPPO * MS_GIORNO
                )
              : ""
          }
        />
      )}

    </section>
  );
}

export default DirectChats;
