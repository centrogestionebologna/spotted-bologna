import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import {
  leggiProfiloGruppoChat,
  revocaSospensioneGruppoChat,
  sospendiUtenteGruppoChat
} from "../services/pushSender";

/*
 * Scheda del profilo aperta cliccando il nome di chi scrive in una chat
 * di gruppo. La vede ogni membro; sospensione e revoca compaiono solo
 * ad admin e moderatori.
 */
const PRESET_ADMIN = [
  { minuti: 60, etichetta: "1 ora" },
  { minuti: 6 * 60, etichetta: "6 ore" },
  { minuti: 24 * 60, etichetta: "1 giorno" },
  { minuti: 3 * 24 * 60, etichetta: "3 giorni" },
  { minuti: 7 * 24 * 60, etichetta: "7 giorni" },
  { minuti: 15 * 24 * 60, etichetta: "15 giorni" },
  { minuti: 30 * 24 * 60, etichetta: "30 giorni" },
  { minuti: 90 * 24 * 60, etichetta: "90 giorni" }
];

const PRESET_MODERATORE = PRESET_ADMIN.filter(
  (preset) => preset.minuti <= 7 * 24 * 60
);

const LIMITE_ADMIN_MINUTI = 5256000;
const LIMITE_MODERATORE_MINUTI = 7 * 24 * 60;

const etichettaRuolo = (ruolo) =>
  ({
    admin: "Amministratore",
    moderatore: "Moderatore",
    collaboratore: "Collaboratore"
  }[ruolo] || "Utente");

const formattaData = (valore) => {
  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
};

const formattaDataOra = (valore) => {
  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const iniziali = (profilo) => {
  const testo = String(
    profilo?.nickname || profilo?.name || "?"
  ).trim();
  const parti = testo.split(/\s+/).filter(Boolean);

  if (parti.length === 0) return "?";
  if (parti.length === 1) return parti[0].slice(0, 2).toUpperCase();

  return (
    parti[0].charAt(0) +
    parti[parti.length - 1].charAt(0)
  ).toUpperCase();
};

const fotoValida = (valore) =>
  /^(https?:|data:image\/)/i.test(String(valore || ""));

function ProfiloUtenteChat({
  groupId,
  gruppoNome = "",
  userId,
  nickname = "",
  user,
  isAdmin = false,
  puoModerare = false,
  onClose,
  onSospensioneCambiata
}) {
  const [dati, setDati] = useState(null);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState("");
  const [versione, setVersione] = useState(0);
  const [preset, setPreset] = useState("60");
  const [giorni, setGiorni] = useState("0");
  const [ore, setOre] = useState("1");
  const [inCorso, setInCorso] = useState(false);
  const [erroreAzione, setErroreAzione] = useState("");
  const [esito, setEsito] = useState("");

  useEffect(() => {
    let attivo = true;

    setCaricamento(true);
    setErrore("");

    leggiProfiloGruppoChat({ groupId, userId })
      .then((risposta) => {
        if (!attivo) return;
        setDati(risposta);
      })
      .catch((erroreProfilo) => {
        if (!attivo) return;
        setErrore(
          erroreProfilo?.message ||
            "Non è stato possibile leggere il profilo."
        );
      })
      .finally(() => {
        if (attivo) setCaricamento(false);
      });

    return () => {
      attivo = false;
    };
  }, [groupId, userId, versione]);

  useEffect(() => {
    const gestisciTasto = (evento) => {
      if (evento.key === "Escape") onClose();
    };

    document.addEventListener("keydown", gestisciTasto);

    return () =>
      document.removeEventListener("keydown", gestisciTasto);
  }, [onClose]);

  const profilo = dati?.profilo || null;
  const membro = dati?.membro || {};
  const adminChiamante =
    Boolean(dati?.chiamante?.admin) || isAdmin;
  const staff =
    adminChiamante ||
    Boolean(dati?.chiamante?.staff) ||
    Boolean(puoModerare);
  const ruoloTarget = profilo?.role || "user";
  const eSelf = Boolean(user) && userId === user.uid;
  const protetto =
    ruoloTarget === "admin" ||
    (!adminChiamante && ruoloTarget === "moderatore");
  const puoAgire =
    Boolean(dati) && staff && !eSelf && !protetto;

  const finoA = membro.sospesoFinoA
    ? new Date(membro.sospesoFinoA).getTime()
    : 0;
  const sospeso = Number.isFinite(finoA) && finoA > Date.now();

  const presets = adminChiamante
    ? PRESET_ADMIN
    : PRESET_MODERATORE;
  const limiteMinuti = adminChiamante
    ? LIMITE_ADMIN_MINUTI
    : LIMITE_MODERATORE_MINUTI;
  const minutiScelti =
    preset === "personalizzato"
      ? (Number(giorni) || 0) * 24 * 60 +
        (Number(ore) || 0) * 60
      : Number(preset);
  const durataValida =
    Number.isFinite(minutiScelti) &&
    minutiScelti >= 1 &&
    minutiScelti <= limiteMinuti;

  const sospendi = async () => {
    if (!puoAgire || !durataValida || inCorso) return;

    setInCorso(true);
    setErroreAzione("");
    setEsito("");

    try {
      const risposta = await sospendiUtenteGruppoChat({
        groupId,
        userId,
        minuti: minutiScelti
      });

      setEsito(
        `Utente sospeso fino al ${formattaDataOra(
          risposta.sospesoFinoA
        )}.`
      );
      setVersione((corrente) => corrente + 1);
      if (onSospensioneCambiata) onSospensioneCambiata();
    } catch (erroreSospensione) {
      setErroreAzione(
        erroreSospensione?.message ||
          "Non è stato possibile sospendere l'utente."
      );
    } finally {
      setInCorso(false);
    }
  };

  const revoca = async () => {
    if (!puoAgire || inCorso) return;

    setInCorso(true);
    setErroreAzione("");
    setEsito("");

    try {
      await revocaSospensioneGruppoChat({
        groupId,
        userId
      });

      setEsito("Sospensione revocata.");
      setVersione((corrente) => corrente + 1);
      if (onSospensioneCambiata) onSospensioneCambiata();
    } catch (erroreRevoca) {
      setErroreAzione(
        erroreRevoca?.message ||
          "Non è stato possibile revocare la sospensione."
      );
    } finally {
      setInCorso(false);
    }
  };

  return createPortal(
    <div
      className="pannello-sfondo chat-profilo-sfondo"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="pannello chat-profilo"
        role="dialog"
        aria-modal="true"
        aria-label={`Profilo di ${
          profilo?.nickname || nickname || "utente"
        }`}
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="pannello-testa">
          <h2>👤 Profilo utente</h2>

          <button
            type="button"
            className="pannello-chiudi"
            onClick={onClose}
            aria-label="Chiudi profilo"
          >
            ×
          </button>
        </div>

        <div className="pannello-corpo chat-profilo-corpo">
          {caricamento && !dati && (
            <p className="chat-profilo-nota">
              Carico il profilo…
            </p>
          )}

          {errore && !dati && (
            <p className="chat-errore">{errore}</p>
          )}

          {dati && profilo && (
            <>
              <div className="chat-profilo-identita">
                <span className="chat-profilo-avatar">
                  {fotoValida(profilo.photoURL) ? (
                    <img
                      src={profilo.photoURL}
                      alt=""
                    />
                  ) : (
                    iniziali(profilo)
                  )}
                </span>

                <div className="chat-profilo-testi">
                  <h3 className="chat-profilo-nome">
                    {profilo.nickname || nickname || "Utente"}
                  </h3>

                  {profilo.name && (
                    <p className="chat-profilo-sotto">
                      {profilo.name}
                    </p>
                  )}

                  {profilo.role && (
                    <span
                      className={`chat-profilo-badge is-${profilo.role}`}
                    >
                      {etichettaRuolo(profilo.role)}
                    </span>
                  )}
                </div>
              </div>

              {gruppoNome && (
                <p className="chat-profilo-gruppo">
                  💬 {gruppoNome}
                </p>
              )}

              <div className="chat-profilo-righe">
                {membro.joinedAt && (
                  <div className="chat-profilo-riga">
                    <span>Nel gruppo dal</span>
                    <strong>
                      {formattaData(membro.joinedAt)}
                    </strong>
                  </div>
                )}

                {profilo.createdAt && (
                  <div className="chat-profilo-riga">
                    <span>Iscritto dal</span>
                    <strong>
                      {formattaData(profilo.createdAt)}
                    </strong>
                  </div>
                )}

                {adminChiamante && profilo.email && (
                  <div className="chat-profilo-riga">
                    <span>Email</span>
                    <strong>{profilo.email}</strong>
                  </div>
                )}

                {adminChiamante &&
                  profilo.banned !== undefined && (
                    <div className="chat-profilo-riga">
                      <span>Stato account</span>
                      <strong>
                        {profilo.banned
                          ? "Bannato"
                          : "Attivo"}
                      </strong>
                    </div>
                  )}
              </div>

              {staff && sospeso && (
                <p className="chat-profilo-sospeso">
                  🚫 Sospeso fino al{" "}
                  {formattaDataOra(membro.sospesoFinoA)}
                  {membro.sospesoDaNome
                    ? ` · da ${membro.sospesoDaNome}`
                    : ""}
                  {membro.sospesoMotivo
                    ? ` · ${membro.sospesoMotivo}`
                    : ""}
                </p>
              )}

              {staff && !eSelf && (
                <div className="chat-profilo-box">
                  <h4>🛡 Moderazione nel gruppo</h4>

                  {protetto ? (
                    <p className="chat-profilo-nota">
                      {ruoloTarget === "admin"
                        ? "Gli amministratori non possono essere sospesi."
                        : "I moderatori possono sospendere solo utenti non moderatori."}
                    </p>
                  ) : (
                    <>
                      <label className="chat-profilo-etichetta">
                        Durata sospensione
                      </label>

                      <select
                        className="chat-profilo-select"
                        value={preset}
                        disabled={inCorso}
                        onChange={(evento) =>
                          setPreset(evento.target.value)
                        }
                      >
                        {presets.map((voce) => (
                          <option
                            key={voce.minuti}
                            value={String(voce.minuti)}
                          >
                            {voce.etichetta}
                          </option>
                        ))}
                        <option value="personalizzato">
                          Personalizzato…
                        </option>
                      </select>

                      {preset === "personalizzato" && (
                        <div className="chat-profilo-durata">
                          <label>
                            Giorni
                            <input
                              type="number"
                              min="0"
                              max={
                                adminChiamante ? 3650 : 7
                              }
                              value={giorni}
                              disabled={inCorso}
                              onChange={(evento) =>
                                setGiorni(evento.target.value)
                              }
                            />
                          </label>

                          <label>
                            Ore
                            <input
                              type="number"
                              min="0"
                              max="23"
                              value={ore}
                              disabled={inCorso}
                              onChange={(evento) =>
                                setOre(evento.target.value)
                              }
                            />
                          </label>
                        </div>
                      )}

                      <p className="chat-profilo-nota">
                        {adminChiamante
                          ? "Tempo libero. L'utente non potrà scrivere in questa chat fino alla scadenza."
                          : "Puoi sospendere per al massimo 1 settimana."}
                        {!durataValida &&
                          " Inserisci una durata valida."}
                      </p>

                      <div className="chat-profilo-azioni">
                        <button
                          type="button"
                          className="chat-profilo-btn-danger"
                          disabled={
                            inCorso || !durataValida
                          }
                          onClick={sospendi}
                        >
                          {inCorso
                            ? "Attendere…"
                            : "🚫 Sospendi dal gruppo"}
                        </button>

                        {sospeso && (
                          <button
                            type="button"
                            className="chat-profilo-btn-ok"
                            disabled={inCorso}
                            onClick={revoca}
                          >
                            ✅ Revoca sospensione
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {erroreAzione && (
                    <p className="chat-profilo-errore">
                      {erroreAzione}
                    </p>
                  )}

                  {esito && (
                    <p className="chat-profilo-esito">
                      {esito}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default ProfiloUtenteChat;
