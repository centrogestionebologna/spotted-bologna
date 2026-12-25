import { useState } from "react";

import {
  attivaNotifichePush,
  verificaNotifichePush,
  infoSupportoPush,
  rilevaBrowserInApp,
  apriNelBrowserEsterno
} from "../services/pushNotifications";
import { scegliTemaSpotted } from "../utils/temaSpotted";

/*
 * Interruttore ON/OFF: il salvataggio e' automatico, avviene nel
 * momento in cui l'utente tocca l'interruttore (il setter passato da
 * App.js scrive subito la preferenza su Firestore).
 */
function InterruttoreNotifica({
  etichetta,
  valore,
  cambiaValore
}) {
  return (
    <div className="notification-row">
      <span>{etichetta}</span>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(valore)}
        aria-label={etichetta}
        className={`notification-switch${
          valore ? " notification-switch-on" : ""
        }`}
        onClick={() => cambiaValore(!valore)}
      >
        <span className="notification-switch-label">
          {valore ? "ON" : "OFF"}
        </span>
        <span className="notification-switch-dot" />
      </button>
    </div>
  );
}

/*
 * Pannello aperto dalla campanella: push, riepiloghi, preferenze sulle
 * attivita' e elenco delle notifiche, con lo stesso comportamento che
 * aveva la card profilo.
 */
function NotificationSettings({
  newsletter,
  setNewsletter,

  notifyPending,
  setNotifyPending,
  notifyReports,
  setNotifyReports,
  notifyNewUsers,
  setNotifyNewUsers,
  notifyNewPosts,
  setNotifyNewPosts,
  notifyAllComments,
  setNotifyAllComments,
  notifyAllLikes,
  setNotifyAllLikes,
  notifyGroupMessages,
  setNotifyGroupMessages,
  notifyGroupProposals,
  setNotifyGroupProposals,
  notifyUsageAlerts,
  setNotifyUsageAlerts,
  notifyServiceNotices,
  setNotifyServiceNotices,
  notifyModules,
  setNotifyModules,

  notifications,
  nonLette,

  markAllNotificationsRead,

  isAdmin,

  apriSpotted
}) {
  const [attivazionePush, setAttivazionePush] =
    useState(false);

  const [messaggioPush, setMessaggioPush] =
    useState("");

  const [verificaPush, setVerificaPush] =
    useState(false);

  const [messaggioVerificaPush, setMessaggioVerificaPush] =
    useState("");

  /*
   * Si vedono sempre le tre notifiche piu' recenti; “Mostra altre
   * notifiche” apre le successive, che sono le piu' vecchie.
   */
  const LIMITE_NOTIFICHE_INIZIALE = 3;
  const PASSO_NOTIFICHE = 5;

  const [
    notificheVisibiliNumero,
    setNotificheVisibiliNumero
  ] = useState(LIMITE_NOTIFICHE_INIZIALE);

  const notificheVisibili = notifications.slice(
    0,
    notificheVisibiliNumero
  );

  const notificheNascoste =
    notifications.length - notificheVisibili.length;

  const supportoPush = infoSupportoPush();
  const browserInApp = rilevaBrowserInApp();

  const notificheGiaAttive =
    typeof Notification !== "undefined" &&
    Notification.permission === "granted";

  const gestisciAttivazionePush = async () => {
    try {
      setAttivazionePush(true);
      setMessaggioPush("");

      await attivaNotifichePush();

      setMessaggioPush(
        "✅ Notifiche push attivate su questo dispositivo."
      );
    } catch (errore) {
      console.error(
        "Errore durante l'attivazione delle notifiche push:",
        errore
      );

      setMessaggioPush(`❌ ${errore.message}`);
    } finally {
      setAttivazionePush(false);
    }
  };

  const gestisciVerificaPush = async () => {
    try {
      setVerificaPush(true);
      setMessaggioVerificaPush("");

      const risultato =
        await verificaNotifichePush();

      const totale =
        risultato.totalDevices ||
        risultato.sent;

      setMessaggioVerificaPush(
        `✅ Notifica di prova inviata${
          totale > 1
            ? ` (${risultato.sent} su ${totale} dispositivi)`
            : ""
        }. Controlla la notifica sul dispositivo.`
      );
    } catch (errore) {
      console.error(
        "Errore durante la verifica delle notifiche push:",
        errore
      );

      setMessaggioVerificaPush(
        `❌ ${errore.message}`
      );
    } finally {
      setVerificaPush(false);
    }
  };

  return (
    <div className="impostazioni-notifiche">

      <div className="push-notifications-box">
        <p>
          Ricevi le notifiche di Spotted Bologna anche
          quando il sito non è aperto.
        </p>

        {browserInApp.inApp ? (
          <div className="push-inapp-notice">
            <p>
              <strong>
                Stai usando il browser di{" "}
                {browserInApp.nome}.
              </strong>{" "}
              Qui le notifiche push non funzionano.
            </p>

            <button
              type="button"
              onClick={() => apriNelBrowserEsterno()}
            >
              🌐 Apri nel browser
            </button>

            {!browserInApp.android && (
              <p className="push-notifications-message">
                Se il pulsante non apre il browser, tocca ⋯ in alto a
                destra, scegli “Apri nel browser” e attiva le notifiche
                da li'.
              </p>
            )}

            <p className="push-notifications-message">
              Se il pulsante non funziona, copia questo
              indirizzo e incollalo in Chrome o Safari:{" "}
              {window.location.host}
            </p>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={gestisciAttivazionePush}
              disabled={attivazionePush}
            >
              {attivazionePush
                ? "Attivazione..."
                : "Attiva notifiche push"}
            </button>

            <button
              type="button"
              onClick={gestisciVerificaPush}
              disabled={verificaPush || attivazionePush}
            >
              {verificaPush
                ? "Invio della prova..."
                : "📨 Invia notifica di prova"}
            </button>
          </>
        )}

        {supportoPush.iOS && !supportoPush.standalone && (
          <p className="push-notifications-message">
            📱 Su iPhone le notifiche funzionano solo
            dall'app installata: tocca Condividi, scegli
            “Aggiungi alla schermata Home” e riapri
            Spotted Bologna dall'icona.
          </p>
        )}

        {notificheGiaAttive &&
          !(supportoPush.iOS && !supportoPush.standalone) && (
            <p className="push-notifications-message">
              🔔 Notifiche attive su questo dispositivo.
            </p>
          )}

        {messaggioPush && (
          <p className="push-notifications-message">
            {messaggioPush}
          </p>
        )}

        {messaggioVerificaPush && (
          <p className="push-notifications-message">
            {messaggioVerificaPush}
          </p>
        )}
      </div>

      <div className="notifications-layout">

        <div className="notifications-left">

          <h3>Riepilogo</h3>

          <label className="newsletter-option">
            <input
              type="radio"
              name="newsletter"
              checked={newsletter === "mai"}
              onChange={() => setNewsletter("mai")}
            />
            <span>Mai</span>
          </label>

          <label className="newsletter-option">
            <input
              type="radio"
              name="newsletter"
              checked={newsletter === "giornaliera"}
              onChange={() => setNewsletter("giornaliera")}
            />
            <span>Giornaliera — riepilogo alle 14</span>
          </label>

          <label className="newsletter-option">
            <input
              type="radio"
              name="newsletter"
              checked={newsletter === "settimanale"}
              onChange={() => setNewsletter("settimanale")}
            />
            <span>
              Settimanale — riepilogo domenica alle 14
            </span>
          </label>

          {isAdmin && (
            <label className="newsletter-option">
              <input
                type="radio"
                name="newsletter"
                checked={newsletter === "immediata"}
                onChange={() => setNewsletter("immediata")}
              />
              <span>Immediata — push a ogni nuovo spotted</span>
            </label>
          )}

          <hr />
          <h3>Notifiche immediate</h3>

          <InterruttoreNotifica
            etichetta="Nuovi iscritti"
            valore={notifyNewUsers}
            cambiaValore={setNotifyNewUsers}
          />

          <InterruttoreNotifica
            etichetta="Comunicazioni di servizio"
            valore={notifyServiceNotices}
            cambiaValore={setNotifyServiceNotices}
          />

          <InterruttoreNotifica
            etichetta="Sondaggi e feedback"
            valore={notifyModules}
            cambiaValore={setNotifyModules}
          />

          {isAdmin && (
            <>
              <hr />
              <h3>Notifiche amministratore</h3>

              <InterruttoreNotifica
                etichetta="Nuovi post pubblicati"
                valore={notifyNewPosts}
                cambiaValore={setNotifyNewPosts}
              />

              <InterruttoreNotifica
                etichetta="Nuovi contenuti pending"
                valore={notifyPending}
                cambiaValore={setNotifyPending}
              />

              <InterruttoreNotifica
                etichetta="Post segnalati"
                valore={notifyReports}
                cambiaValore={setNotifyReports}
              />

              <InterruttoreNotifica
                etichetta="Tutti i commenti"
                valore={notifyAllComments}
                cambiaValore={setNotifyAllComments}
              />

              <InterruttoreNotifica
                etichetta="Tutti i like"
                valore={notifyAllLikes}
                cambiaValore={setNotifyAllLikes}
              />

              <InterruttoreNotifica
                etichetta="Tutte le chat dei gruppi"
                valore={notifyGroupMessages}
                cambiaValore={setNotifyGroupMessages}
              />

              <InterruttoreNotifica
                etichetta="Proposte gruppo"
                valore={notifyGroupProposals}
                cambiaValore={setNotifyGroupProposals}
              />

              <InterruttoreNotifica
                etichetta="Avvisi consumi (80%)"
                valore={notifyUsageAlerts}
                cambiaValore={setNotifyUsageAlerts}
              />
            </>
          )}

        </div>

        <div className="notifications-right">

          <div className="notifications-head">
            <h3>🔔 Le tue notifiche ({nonLette})</h3>

            <button
              type="button"
              onClick={markAllNotificationsRead}
            >
              ✅ Segna tutte lette
            </button>
          </div>

          {notifications.length === 0 && (
            <p>Nessuna notifica</p>
          )}

          {notificheVisibili.map((notifica) => (
            <div
              key={notifica.id}
              className={`notification-card ${
                !notifica.read ? "notification-unread" : ""
              } ${
                notifica.postId
                  ? "notification-clickable"
                  : ""
              }`}
              onClick={() => {
                if (
                  notifica.postId &&
                  typeof apriSpotted === "function"
                ) {
                  apriSpotted(notifica.postId);
                }
              }}
              title={
                notifica.postId
                  ? "Vai allo spotted"
                  : undefined
              }
            >
              <strong>{notifica.title}</strong>

              <p>{notifica.body}</p>

              {notifica.type === "digest" &&
                Array.isArray(
                  notifica.previews
                ) &&
                notifica.previews.length >
                  0 && (
                  <div className="notification-digest">
                    <span className="notification-digest-label">
                      In evidenza
                    </span>

                    {notifica.previews.map(
                      (preview) => {
                        if (
                          !preview?.postId ||
                          !preview?.text
                        ) {
                          return null;
                        }

                        const temaPreview =
                          scegliTemaSpotted(
                            preview.text
                          );

                        return (
                          <button
                            type="button"
                            key={`${notifica.id}-${preview.postId}`}
                            className="notification-digest-item"
                            onClick={(event) => {
                              event.stopPropagation();

                              if (
                                typeof apriSpotted ===
                                "function"
                              ) {
                                apriSpotted(
                                  preview.postId
                                );
                              }
                            }}
                          >
                            <span className="notification-digest-meta">
                              {temaPreview.icona}{" "}
                              {temaPreview.localita}{" "}
                              ·{" "}
                              {temaPreview.etichetta}
                            </span>

                            <span className="notification-digest-text">
                              “{preview.text}”
                            </span>

                            <span className="notification-digest-open">
                              Leggi →
                            </span>
                          </button>
                        );
                      }
                    )}
                  </div>
                )}

              <small>
                {new Date(
                  notifica.createdAt
                ).toLocaleString("it-IT")}

                {notifica.postId && (
                  <span className="notification-open-hint">
                    {" "}
                    · ➜ vedi spotted
                  </span>
                )}
              </small>
            </div>
          ))}

          {notificheNascoste > 0 && (
            <button
              type="button"
              className="notifications-show-more"
              onClick={() =>
                setNotificheVisibiliNumero(
                  (correnti) => correnti + PASSO_NOTIFICHE
                )
              }
            >
              Mostra altre notifiche ({notificheNascoste})
            </button>
          )}

        </div>

      </div>

    </div>
  );
}

export default NotificationSettings;
