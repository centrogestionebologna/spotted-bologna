import { useMemo, useState } from "react";

import GroupChat from "./GroupChat";

/*
 * Le chat del Direct: un elenco come i messaggi di Instagram, con le
 * chat dei gruppi interni. Un gruppo nasce con almeno 3 utenti e vive
 * sette giorni: per questo ogni riga dice se la chat e' aperta, se
 * mancano like o se il tempo e' finito.
 */
const GIORNI_GRUPPO = 7;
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

function DirectChats({
  user,
  nickname = "",
  posts = [],
  likes = [],
  isAdmin = false,
  onMettiLike
}) {
  const [chatAperta, setChatAperta] = useState(null);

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

        const scaduto = sbloccato
          ? sbloccatoIl !== null &&
            ora > sbloccatoIl + GIORNI_GRUPPO * MS_GIORNO
          : creatoIl !== null &&
            ora > creatoIl + GIORNI_GRUPPO * MS_GIORNO;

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
          giorni,
          haLike,
          sbloccatoIl
        };
      })
      .sort(
        (a, b) =>
          new Date(b.post.createdAt || 0) -
          new Date(a.post.createdAt || 0)
      );
  }, [posts, likes, user]);

  return (
    <section className="direct-chat-lista">

      <div className="direct-chat-testa">
        <h2>💬 Chat dei gruppi</h2>
        <span className="direct-chat-conteggio">
          {chat.length}
        </span>
      </div>

      {chat.length === 0 && (
        <p className="direct-vuoto">
          Qui arrivano le chat dei gruppi interni, appena ne
          viene pubblicato uno.
        </p>
      )}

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

      {chatAperta && (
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
