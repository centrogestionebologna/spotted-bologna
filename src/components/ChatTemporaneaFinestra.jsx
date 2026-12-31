import { useEffect, useState } from "react";

import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query
} from "../datiSql";

import { db } from "../firebase";

/*
 * La finestra della chat temporanea: resta sempre visibile nel Direct
 * e mostra gli ultimi messaggi ancora online, dal piu' vecchio al piu'
 * recente come su WhatsApp. Un tocco apre la chat completa in un pop
 * up a tutto schermo.
 */
const DURATA = 10 * 60 * 1000;
const MASSIMO_RIGHE = 3;

const formattaRestanti = (secondi) => {
  const totale = Math.max(0, Math.ceil(Number(secondi) || 0));
  const minuti = Math.floor(totale / 60);
  const resto = String(totale % 60).padStart(2, "0");

  return `${minuti}:${resto}`;
};

function ChatTemporaneaFinestra({ onApri }) {
  const [messaggi, setMessaggi] = useState([]);
  const [adesso, setAdesso] = useState(() => Date.now());

  useEffect(() => {
    const messaggiQuery = query(
      collection(db, "riverMessages"),
      orderBy("createdAtMs", "desc"),
      limit(40)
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
      },
      (errore) => {
        console.warn(
          "Finestra della chat temporanea:",
          errore
        );

        setMessaggi([]);
      }
    );
  }, []);

  /* Il conto alla rovescia si aggiorna due volte al secondo. */
  useEffect(() => {
    const timer = setInterval(
      () => setAdesso(Date.now()),
      500
    );

    return () => clearInterval(timer);
  }, []);

  const attivi = messaggi.filter((messaggio) => {
    const natoIl = Number(messaggio.createdAtMs);

    if (!Number.isFinite(natoIl) || natoIl <= 0) {
      return false;
    }

    return adesso - natoIl < DURATA;
  });

  /* Gli ultimi tre, dal piu' vecchio al piu' recente. */
  const righe = attivi
    .slice(0, MASSIMO_RIGHE)
    .reverse();

  return (
    <button
      type="button"
      className="chat-temporanea-card"
      onClick={onApri}
      aria-label="Apri la chat temporanea"
    >
      <span className="chat-temporanea-testa">
        <span className="chat-temporanea-live">
          <span
            className="chat-temporanea-punto"
            aria-hidden="true"
          />
          LIVE
        </span>

        <span className="chat-temporanea-titolo">
          🛰️ Chat temporanea
        </span>

        <span className="chat-temporanea-apri">
          Apri ▸
        </span>
      </span>

      <span className="chat-temporanea-righe">
        {righe.map((messaggio) => {
          const restano = formattaRestanti(
            (DURATA -
              (adesso - Number(messaggio.createdAtMs))) /
              1000
          );

          return (
            <span
              key={messaggio.id}
              className="chat-temporanea-riga"
            >
              <span
                className="chat-temporanea-glifo"
                aria-hidden="true"
              >
                ⚡
              </span>

              <span className="chat-temporanea-autore">
                {String(messaggio.nickname || "").trim() ||
                  "Utente"}
              </span>

              <span className="chat-temporanea-testo">
                {messaggio.text}
              </span>

              <span className="chat-temporanea-secondi">
                {restano}
              </span>
            </span>
          );
        })}

        {attivi.length === 0 && (
          <span className="chat-temporanea-riga is-vuota">
            Nessun dato in transito · ogni messaggio resta 10
            minuti
          </span>
        )}
      </span>

      <span className="chat-temporanea-piede">
        <span>
          {attivi.length === 0
            ? "Nessun messaggio attivo"
            : `${attivi.length} ${
                attivi.length === 1
                  ? "messaggio attivo"
                  : "messaggi attivi"
              }`}
        </span>

        <span>Tocca per aprire</span>
      </span>
    </button>
  );
}

export default ChatTemporaneaFinestra;
