import { useMemo, useState } from "react";

import GroupChat from "./GroupChat";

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

      {gruppiPermanenti.map((gruppo) => {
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
            className="direct-chat-riga"
            onClick={() =>
              setChatAperta({ permanente: true, gruppo })
            }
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
            </span>

            <span className="direct-chat-freccia" aria-hidden="true">
              ›
            </span>
          </button>
        );
      })}

      {chat.map((elemento) => {
        const nome =
          elemento.post.groupName || "Gruppo";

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
            }`}
            disabled={elemento.scaduto}
            onClick={() => setChatAperta(elemento)}
          >
            <span className="direct-chat-avatar" aria-hidden="true">
              {iniziale(nome)}
            </span>

            <span className="direct-chat-testi">
              <span className="direct-chat-nome">{nome}</span>
              <span className="direct-chat-stato">{stato}</span>
            </span>

            <span className="direct-chat-freccia" aria-hidden="true">
              ›
            </span>
          </button>
        );
      })}

      {chatAperta && chatAperta.permanente && (
        <GroupChat
          group={{
            id: chatAperta.gruppo.id,
            name: chatAperta.gruppo.name || "Gruppo",
            photo: chatAperta.gruppo.photo || ""
          }}
          user={user}
          nickname={nickname}
          onClose={() => setChatAperta(null)}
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
            name: chatAperta.post.groupName || "Gruppo"
          }}
          user={user}
          nickname={nickname}
          onClose={() => setChatAperta(null)}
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
