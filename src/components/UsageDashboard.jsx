import { useCallback, useEffect, useMemo, useState } from "react";

import {
  statisticheServizi,
  statisticheUtilizzo
} from "../services/pushSender";
import { scegliTemaSpotted } from "../utils/temaSpotted";

const ETICHETTE_SEZIONI = {
  spotted: { etichetta: "Spotted nel feed", icona: "📰" },
  domande: { etichetta: "Domande della community", icona: "❓" },
  chat: { etichetta: "Chat temporanea", icona: "🌊" },
  direct: { etichetta: "Direct e chat dei gruppi", icona: "💬" },
  gruppi: { etichetta: "Gruppi", icona: "👥" },
  profilo: { etichetta: "Profilo e notifiche", icona: "🔔" },
  admin: { etichetta: "Dashboard admin", icona: "🛠" },
  mappa: { etichetta: "Mappa eventi", icona: "🗺️" }
};

const GIORNI_SETTIMANA = [
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
  "Domenica"
];

const PERIODI = {
  oggi: { etichetta: "Oggi", giorni: 1 },
  sette: { etichetta: "7 giorni", giorni: 7 },
  trenta: { etichetta: "30 giorni", giorni: 30 }
};

const SCHEDE = [
  { chiave: "persone", etichetta: "Persone" },
  { chiave: "contenuti", etichetta: "Contenuti" },
  { chiave: "utilizzo", etichetta: "Utilizzo" },
  { chiave: "acquisizione", etichetta: "Acquisizione" }
];

const GRAFICI = [
  { chiave: "attivi", etichetta: "Attivi", colore: "#22d3ee" },
  { chiave: "iscritti", etichetta: "Iscritti", colore: "#34d399" },
  { chiave: "interazioni", etichetta: "Interazioni", colore: "#f4c542" }
];

const GIORNO_MS = 24 * 60 * 60 * 1000;

const formattaDurata = (secondi) => {
  const totale = Math.max(0, Math.round(Number(secondi) || 0));

  if (totale < 60) return `${totale} s`;

  const minuti = Math.round(totale / 60);

  if (minuti < 60) return `${minuti} min`;

  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;

  return resto ? `${ore} h ${resto} min` : `${ore} h`;
};

const formattaGiornoEsteso = (chiave) => {
  if (!chiave) return "-";

  const data = new Date(`${chiave}T12:00:00`);

  if (Number.isNaN(data.getTime())) return chiave;

  return data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "2-digit",
    month: "long"
  });
};

const formattaGiornoBreve = (chiave) => {
  if (!chiave) return "-";

  const data = new Date(`${chiave}T12:00:00`);

  if (Number.isNaN(data.getTime())) return chiave;

  return data.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit"
  });
};

const formattaAccesso = (valore) => {
  if (!valore) return "mai";

  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "-";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const formattaOrario = (valore) => {
  if (!valore) return "";

  const data = new Date(valore);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit"
  });
};

const dataDaValore = (valore) => {
  if (!valore) return null;

  if (typeof valore.toDate === "function") {
    return valore.toDate();
  }

  if (valore instanceof Date) return valore;

  if (
    typeof valore === "object" &&
    Number.isFinite(valore.seconds)
  ) {
    return new Date(valore.seconds * 1000);
  }

  const data = new Date(valore);

  return Number.isNaN(data.getTime()) ? null : data;
};

const formattatoreGiorno = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

const chiaveGiorno = (data) => formattatoreGiorno.format(data);

const uidDi = (utente) => utente?.uid || utente?.id || "";

const nomeDi = (utente) =>
  utente?.nickname || utente?.name || "Utente";

const percentuale = (parte, totale) =>
  totale > 0 ? Math.round((parte / totale) * 100) : 0;

function InfoNota({ testo }) {
  return (
    <span
      className="usage-info"
      role="img"
      aria-label={testo}
      title={testo}
      tabIndex={0}
    >
      i
    </span>
  );
}

function Variazione({ valore, precedente, punti = false }) {
  const numero = Number(valore) || 0;
  const prima = Number(precedente) || 0;

  let classe = "stabile";
  let testo = punti ? "0 pt" : "0%";
  let titolo = "Stabile rispetto al periodo precedente";

  if (punti) {
    const delta = Math.round(numero - prima);

    if (delta > 0) {
      classe = "su";
      testo = `+${delta} pt`;
      titolo = `+${delta} punti percentuali rispetto al periodo precedente`;
    } else if (delta < 0) {
      classe = "giu";
      testo = `−${Math.abs(delta)} pt`;
      titolo = `${Math.abs(delta)} punti percentuali in meno rispetto al periodo precedente`;
    }
  } else if (prima > 0) {
    const delta = ((numero - prima) / prima) * 100;

    if (delta > 0 && Math.abs(delta) >= 1) {
      classe = "su";
      testo = `+${Math.round(delta)}%`;
      titolo = `In crescita rispetto al periodo precedente (${prima} prima)`;
    } else if (delta < 0 && Math.abs(delta) >= 1) {
      classe = "giu";
      testo = `−${Math.abs(Math.round(delta))}%`;
      titolo = `In calo rispetto al periodo precedente (${prima} prima)`;
    }
  } else if (numero > 0) {
    classe = "nuovo";
    testo = "—";
    titolo = "Nessun dato nel periodo precedente";
  }

  const freccia =
    classe === "su"
      ? "▲"
      : classe === "giu"
        ? "▼"
        : classe === "nuovo"
          ? "•"
          : "–";

  return (
    <span className={`usage-delta is-${classe}`} title={titolo}>
      {freccia} {testo}
    </span>
  );
}

function Sparkline({ valori, colore = "#22d3ee" }) {
  const lista = (valori || []).map(
    (valore) => Number(valore) || 0
  );
  const larghezza = 120;
  const altezza = 36;
  const margine = 4;

  if (lista.length === 0) {
    return (
      <svg
        className="usage-sparkline"
        viewBox={`0 0 ${larghezza} ${altezza}`}
        aria-hidden="true"
      />
    );
  }

  const massimo = Math.max(1, ...lista);
  const n = lista.length;
  const xDi = (indice) =>
    margine +
    (n <= 1
      ? (larghezza - 2 * margine) / 2
      : (indice / (n - 1)) * (larghezza - 2 * margine));
  const yDi = (valore) =>
    altezza -
    margine -
    (valore / massimo) * (altezza - 2 * margine);

  const percorso = lista
    .map(
      (valore, indice) =>
        `${indice === 0 ? "M" : "L"} ${xDi(indice).toFixed(1)} ${yDi(valore).toFixed(1)}`
    )
    .join(" ");

  return (
    <svg
      className="usage-sparkline"
      viewBox={`0 0 ${larghezza} ${altezza}`}
      aria-hidden="true"
    >
      <path
        d={percorso}
        fill="none"
        stroke={colore}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {n === 1 && (
        <circle
          cx={xDi(0)}
          cy={yDi(lista[0])}
          r="2.5"
          fill={colore}
        />
      )}
    </svg>
  );
}

function KpiCard({
  titolo,
  info,
  valore,
  dettaglio,
  delta,
  sparkline,
  colore
}) {
  return (
    <div className="usage-kpi">
      <div className="usage-kpi-top">
        <span>
          {titolo} <InfoNota testo={info} />
        </span>
        <Variazione
          valore={delta.valore}
          precedente={delta.precedente}
          punti={delta.punti}
        />
      </div>

      <strong>{valore}</strong>
      <small>{dettaglio}</small>

      <Sparkline valori={sparkline} colore={colore} />
    </div>
  );
}

/*
 * Grafico principale: linea piena per il periodo scelto, tratteggiata
 * per il periodo precedente. Al passaggio del mouse mostra i valori.
 */
function MainChart({
  etichette,
  etichetteLunghe,
  corrente,
  precedente,
  colore = "#22d3ee",
  formato = (valore) => Math.round(Number(valore) || 0),
  nomeCorrente = "Periodo attuale",
  nomePrecedente = "Periodo precedente"
}) {
  const [indiceAttivo, setIndiceAttivo] = useState(null);

  const n = corrente.length;
  const larghezza = 680;
  const altezza = 250;
  const margineSinistra = 42;
  const margineDestra = 16;
  const margineAlto = 16;
  const margineBasso = 30;
  const areaX = larghezza - margineSinistra - margineDestra;
  const areaY = altezza - margineAlto - margineBasso;

  if (n === 0) {
    return (
      <p className="usage-vuoto">
        Ancora nessun dato nel periodo scelto.
      </p>
    );
  }

  const massimo = Math.max(
    1,
    ...corrente.map((valore) => Number(valore) || 0),
    ...precedente.map((valore) => Number(valore) || 0)
  );

  if (n === 1) {
    const attuale = Number(corrente[0]) || 0;
    const prima = Number(precedente[0]) || 0;
    const tetto = Math.max(1, attuale, prima);

    return (
      <div className="usage-compare-bars">
        <div className="usage-compare-bar">
          <span className="usage-compare-val">
            {formato(prima)}
          </span>
          <div className="usage-compare-track">
            <span
              className="is-prev"
              style={{ height: `${Math.max(2, (prima / tetto) * 100)}%` }}
            />
          </div>
          <small>{nomePrecedente}</small>
        </div>

        <div className="usage-compare-bar">
          <span className="usage-compare-val">
            {formato(attuale)}
          </span>
          <div className="usage-compare-track">
            <span
              style={{
                height: `${Math.max(2, (attuale / tetto) * 100)}%`,
                background: colore
              }}
            />
          </div>
          <small>{nomeCorrente}</small>
        </div>
      </div>
    );
  }

  const passoY = Math.ceil(massimo / 4) || 1;
  const massimoY = passoY * 4;
  const xDi = (indice) =>
    margineSinistra + (indice / (n - 1)) * areaX;
  const yDi = (valore) =>
    margineAlto +
    areaY -
    ((Number(valore) || 0) / massimoY) * areaY;

  const linea = (serie) =>
    serie
      .map(
        (valore, indice) =>
          `${indice === 0 ? "M" : "L"} ${xDi(indice).toFixed(1)} ${yDi(valore).toFixed(1)}`
      )
      .join(" ");

  const passoEtichette = Math.max(1, Math.floor(n / 6));

  const gestisciMouse = (evento) => {
    const rettangolo = evento.currentTarget.getBoundingClientRect();

    if (!rettangolo.width) return;

    const x =
      ((evento.clientX - rettangolo.left) / rettangolo.width) *
      larghezza;
    const rapporto = Math.min(
      1,
      Math.max(0, (x - margineSinistra) / areaX)
    );

    setIndiceAttivo(Math.round(rapporto * (n - 1)));
  };

  const indiceSicuro =
    indiceAttivo === null
      ? null
      : Math.min(n - 1, Math.max(0, indiceAttivo));

  return (
    <div className="usage-chart-area">
      <svg
        className="usage-mainchart"
        viewBox={`0 0 ${larghezza} ${altezza}`}
        role="img"
        aria-label="Andamento nel periodo"
        onMouseMove={gestisciMouse}
        onMouseLeave={() => setIndiceAttivo(null)}
      >
        {[0, 1, 2, 3, 4].map((indice) => {
          const y = margineAlto + (indice / 4) * areaY;

          return (
            <g key={indice}>
              <line
                x1={margineSinistra}
                x2={larghezza - margineDestra}
                y1={y}
                y2={y}
                className="usage-cartesian-grid"
              />
              <text
                x={margineSinistra - 6}
                y={y + 3}
                textAnchor="end"
                className="usage-cartesian-tick"
              >
                {Math.round((4 - indice) * passoY)}
              </text>
            </g>
          );
        })}

        <line
          x1={margineSinistra}
          x2={larghezza - margineDestra}
          y1={altezza - margineBasso}
          y2={altezza - margineBasso}
          className="usage-cartesian-axis"
        />
        <line
          x1={margineSinistra}
          x2={margineSinistra}
          y1={margineAlto}
          y2={altezza - margineBasso}
          className="usage-cartesian-axis"
        />

        <path
          d={linea(precedente)}
          fill="none"
          stroke="#64748b"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={linea(corrente)}
          fill="none"
          stroke={colore}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {corrente.map((valore, indice) => (
          <circle
            key={indice}
            cx={xDi(indice)}
            cy={yDi(valore)}
            r={indiceSicuro === indice ? "5" : "2.5"}
            fill={colore}
            className="usage-cartesian-point"
          />
        ))}

        {indiceSicuro !== null && (
          <line
            x1={xDi(indiceSicuro)}
            x2={xDi(indiceSicuro)}
            y1={margineAlto}
            y2={altezza - margineBasso}
            className="usage-chart-guide"
          />
        )}

        {etichette.map((etichetta, indice) => {
          if (
            indice % passoEtichette !== 0 &&
            indice !== n - 1
          ) {
            return null;
          }

          return (
            <text
              key={indice}
              x={xDi(indice)}
              y={altezza - 8}
              textAnchor="middle"
              className="usage-cartesian-label"
            >
              {etichetta}
            </text>
          );
        })}
      </svg>

      {indiceSicuro !== null && (
        <div
          className="usage-chart-tooltip"
          style={{
            left: `${Math.min(
              86,
              Math.max(14, (xDi(indiceSicuro) / larghezza) * 100)
            )}%`
          }}
        >
          <strong>
            {(etichetteLunghe || etichette)[indiceSicuro]}
          </strong>
          <span>
            <i style={{ background: colore }} />
            {nomeCorrente}: {formato(corrente[indiceSicuro])}
          </span>
          <span>
            <i className="is-prev" />
            {nomePrecedente}:{" "}
            {formato(precedente[indiceSicuro] || 0)}
          </span>
        </div>
      )}
    </div>
  );
}

function UsageDashboard({
  utenti = [],
  posts = [],
  comments = [],
  likes = [],
  registro = [],
  pendingPosts = [],
  richiesteNickname = [],
  onApriUtente = () => {},
  onVaiModerazione = () => {},
  onApriSpotted = () => {}
}) {
  const [dati, setDati] = useState(null);
  const [chiaveCaricata, setChiaveCaricata] = useState("");
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState("");
  const [periodo, setPeriodo] = useState("sette");
  const [escludiAdmin, setEscludiAdmin] = useState(true);
  const [graficoTab, setGraficoTab] = useState("attivi");
  const [scheda, setScheda] = useState("persone");
  const [ordine, setOrdine] = useState({
    campo: "attivita",
    verso: "desc"
  });
  const [giornoDettaglio, setGiornoDettaglio] =
    useState(null);
  const [servizi, setServizi] = useState([]);
  const [serviziAggiornatiIl, setServiziAggiornatiIl] =
    useState("");
  const [caricamentoServizi, setCaricamentoServizi] =
    useState(true);
  const [erroreServizi, setErroreServizi] = useState("");

  const giorniPeriodo = PERIODI[periodo].giorni;
  const giorniRichiesta = Math.min(
    90,
    Math.max(giorniPeriodo * 3, 9)
  );
  const chiaveRichiesta = `${giorniRichiesta}-${escludiAdmin}`;

  const carica = useCallback(async () => {
    setCaricamento(true);
    setErrore("");

    try {
      const risultato = await statisticheUtilizzo(
        giorniRichiesta,
        escludiAdmin
      );
      setDati(risultato);
      setChiaveCaricata(chiaveRichiesta);
    } catch (erroreCaricamento) {
      console.error(
        "Statistiche non caricate:",
        erroreCaricamento
      );

      setErrore(
        "Non riesco a leggere le statistiche. Riprova."
      );
    } finally {
      setCaricamento(false);
    }
  }, [giorniRichiesta, escludiAdmin, chiaveRichiesta]);

  useEffect(() => {
    carica();
  }, [carica]);

  const caricaServizi = useCallback(async () => {
    setCaricamentoServizi(true);
    setErroreServizi("");

    try {
      const risultato = await statisticheServizi();
      setServizi(
        Array.isArray(risultato?.servizi)
          ? risultato.servizi
          : []
      );
      setServiziAggiornatiIl(risultato?.generatedAt || "");
    } catch (erroreCaricamentoServizi) {
      console.error(
        "Consumi dei servizi non letti:",
        erroreCaricamentoServizi
      );

      setErroreServizi(
        "Non riesco a leggere i consumi dei servizi. Riprova."
      );
    } finally {
      setCaricamentoServizi(false);
    }
  }, []);

  useEffect(() => {
    caricaServizi();
  }, [caricaServizi]);

  const avvisiConsumi = useMemo(
    () =>
      servizi.flatMap((servizio) =>
        (servizio.consumo || [])
          .filter(
            (voce) =>
              typeof voce.percentuale === "number" &&
              voce.percentuale >= 80
          )
          .map((voce) => ({
            ...voce,
            servizio: servizio.nome,
            icona: servizio.icona
          }))
      ),
    [servizi]
  );

  const adminUids = useMemo(
    () =>
      new Set(
        utenti
          .filter((utente) => utente.role === "admin")
          .map(uidDi)
      ),
    [utenti]
  );

  const utentiAttivi = useMemo(
    () =>
      escludiAdmin
        ? utenti.filter(
            (utente) => !adminUids.has(uidDi(utente))
          )
        : utenti,
    [utenti, escludiAdmin, adminUids]
  );

  const iscrittiTotale = utentiAttivi.length;

  const commentiValidi = useMemo(
    () =>
      escludiAdmin
        ? comments.filter(
            (commento) => !adminUids.has(commento.userId)
          )
        : comments,
    [comments, escludiAdmin, adminUids]
  );

  const likeValidi = useMemo(
    () =>
      escludiAdmin
        ? likes.filter((like) => !adminUids.has(like.userId))
        : likes,
    [likes, escludiAdmin, adminUids]
  );

  const attivitàUtenti = useMemo(() => {
    const mappa = new Map();

    utenti.forEach((utente) => {
      mappa.set(uidDi(utente), {
        spotted: 0,
        commenti: 0,
        like: 0
      });
    });

    const incrementa = (uid, campo) => {
      if (!uid) return;

      const voce = mappa.get(uid) || {
        spotted: 0,
        commenti: 0,
        like: 0
      };

      voce[campo] += 1;
      mappa.set(uid, voce);
    };

    posts.forEach((post) => {
      if (post.type === "groupProposal") return;
      incrementa(post.authorId, "spotted");
    });
    comments.forEach((commento) =>
      incrementa(commento.userId, "commenti")
    );
    likes.forEach((like) => incrementa(like.userId, "like"));

    return mappa;
  }, [utenti, posts, comments, likes]);

  const giorni = useMemo(() => {
    const interazioniGiorno = new Map();
    const commentiGiorno = new Map();
    const likeGiorno = new Map();
    const nuoviGiorno = new Map();

    commentiValidi.forEach((commento) => {
      const data = dataDaValore(commento.createdAt);
      if (!data) return;

      const chiave = chiaveGiorno(data);
      interazioniGiorno.set(
        chiave,
        (interazioniGiorno.get(chiave) || 0) + 1
      );
      commentiGiorno.set(
        chiave,
        (commentiGiorno.get(chiave) || 0) + 1
      );
    });

    likeValidi.forEach((like) => {
      const data = dataDaValore(like.createdAt);
      if (!data) return;

      const chiave = chiaveGiorno(data);
      interazioniGiorno.set(
        chiave,
        (interazioniGiorno.get(chiave) || 0) + 1
      );
      likeGiorno.set(
        chiave,
        (likeGiorno.get(chiave) || 0) + 1
      );
    });

    utentiAttivi.forEach((utente) => {
      const data = dataDaValore(utente.createdAt);
      if (!data) return;

      const chiave = chiaveGiorno(data);
      nuoviGiorno.set(
        chiave,
        (nuoviGiorno.get(chiave) || 0) + 1
      );
    });

    return (dati?.days || []).map((giorno) => ({
      ...giorno,
      utenti: giorno.users || [],
      interazioni: interazioniGiorno.get(giorno.day) || 0,
      commenti: commentiGiorno.get(giorno.day) || 0,
      like: likeGiorno.get(giorno.day) || 0,
      nuoviIscritti: nuoviGiorno.get(giorno.day) || 0
    }));
  }, [dati, commentiValidi, likeValidi, utentiAttivi]);

  const calcolaPeriodo = useCallback(
    (lista, inizioIndice) => {
      const ids = new Set();
      let secondi = 0;
      let sessioni = 0;
      let interazioni = 0;
      let commenti = 0;
      let like = 0;
      let nuovi = 0;
      let loginVisite = 0;
      let loginVisitatori = 0;

      lista.forEach((giorno) => {
        giorno.utenti.forEach((persona) =>
          ids.add(persona.uid)
        );
        secondi += giorno.seconds || 0;
        sessioni += giorno.sessions || 0;
        interazioni += giorno.interazioni || 0;
        commenti += giorno.commenti || 0;
        like += giorno.like || 0;
        nuovi += giorno.nuoviIscritti || 0;
        loginVisite += giorno.loginVisits || 0;
        loginVisitatori += giorno.loginVisitors || 0;
      });

      const attivi = ids.size;

      const base = new Set();
      giorni
        .slice(Math.max(0, inizioIndice - 7), inizioIndice)
        .forEach((giorno) =>
          giorno.utenti.forEach((persona) =>
            base.add(persona.uid)
          )
        );

      let fedeli = 0;
      ids.forEach((uid) => {
        if (base.has(uid)) fedeli += 1;
      });

      return {
        attivi,
        fedeli,
        secondi,
        sessioni,
        interazioni,
        commenti,
        like,
        nuovi,
        loginVisite,
        loginVisitatori,
        fidelizzazione:
          attivi > 0 ? percentuale(fedeli, attivi) : 0,
        adesione: percentuale(attivi, iscrittiTotale),
        coinvolgimento:
          attivi > 0 ? interazioni / attivi : 0,
        tempoPerUtente: attivi > 0 ? secondi / attivi : 0,
        tempoMedioSessione:
          sessioni > 0 ? secondi / sessioni : 0,
        conversione:
          loginVisite > 0
            ? percentuale(nuovi, loginVisite)
            : 0
      };
    },
    [giorni, iscrittiTotale]
  );

  const totaleGiorni = giorni.length;
  const corrente = useMemo(
    () => giorni.slice(Math.max(0, totaleGiorni - giorniPeriodo)),
    [giorni, totaleGiorni, giorniPeriodo]
  );
  const precedente = useMemo(
    () =>
      giorni.slice(
        Math.max(0, totaleGiorni - giorniPeriodo * 2),
        Math.max(0, totaleGiorni - giorniPeriodo)
      ),
    [giorni, totaleGiorni, giorniPeriodo]
  );

  const periodoCorrente = useMemo(
    () =>
      calcolaPeriodo(
        corrente,
        Math.max(0, totaleGiorni - giorniPeriodo)
      ),
    [calcolaPeriodo, corrente, totaleGiorni, giorniPeriodo]
  );

  const periodoPrecedente = useMemo(
    () =>
      calcolaPeriodo(
        precedente,
        Math.max(0, totaleGiorni - giorniPeriodo * 2)
      ),
    [calcolaPeriodo, precedente, totaleGiorni, giorniPeriodo]
  );

  const sparkAttivi = corrente.map(
    (giorno) => giorno.activeUsers
  );

  const sparkFidelizzazione = corrente.map((giorno) => {
    const indice = giorni.findIndex(
      (voce) => voce.day === giorno.day
    );
    const attivi = new Set(
      giorno.utenti.map((persona) => persona.uid)
    );

    if (attivi.size === 0) return 0;

    const base = new Set();
    giorni
      .slice(Math.max(0, indice - 7), indice)
      .forEach((voce) =>
        voce.utenti.forEach((persona) =>
          base.add(persona.uid)
        )
      );

    let fedeli = 0;
    attivi.forEach((uid) => {
      if (base.has(uid)) fedeli += 1;
    });

    return percentuale(fedeli, attivi.size);
  });

  const sparkNuovi = corrente.map(
    (giorno) => giorno.nuoviIscritti
  );

  const sparkCoinvolgimento = corrente.map((giorno) =>
    giorno.activeUsers > 0
      ? giorno.interazioni / giorno.activeUsers
      : 0
  );

  const sparkTempo = corrente.map((giorno) =>
    giorno.activeUsers > 0
      ? giorno.seconds / giorno.activeUsers
      : 0
  );

  const etichetteGrafico = corrente.map((giorno) =>
    formattaGiornoBreve(giorno.day)
  );
  const etichetteLunghe = corrente.map((giorno) =>
    formattaGiornoEsteso(giorno.day)
  );

  const datiGrafico = useMemo(() => {
    const estrai = (giorno) => {
      if (!giorno) return 0;
      if (graficoTab === "attivi") return giorno.activeUsers;
      if (graficoTab === "iscritti")
        return giorno.nuoviIscritti;
      return giorno.interazioni;
    };

    return {
      corrente: corrente.map(estrai),
      precedente: corrente.map((_, indice) =>
        estrai(precedente[indice])
      )
    };
  }, [corrente, precedente, graficoTab]);

  /* Interessi e contenuti. */
  const interessi = useMemo(() => {
    const commentiPerPost = new Map();
    const likePerPost = new Map();

    commentiValidi.forEach((commento) => {
      commentiPerPost.set(
        commento.postId,
        (commentiPerPost.get(commento.postId) || 0) + 1
      );
    });

    likeValidi.forEach((like) => {
      likePerPost.set(
        like.postId,
        (likePerPost.get(like.postId) || 0) + 1
      );
    });

    const spotted = posts.filter(
      (post) =>
        post.type !== "groupProposal" &&
        !(escludiAdmin && adminUids.has(post.authorId))
    );

    const nomiUtenti = new Map();
    utenti.forEach((utente) =>
      nomiUtenti.set(uidDi(utente), nomeDi(utente))
    );

    const temi = new Map();

    spotted.forEach((post) => {
      const tema = scegliTemaSpotted(post.text || "");

      if (!tema || tema.chiave === "bologna") return;

      const voce = temi.get(tema.chiave) || {
        chiave: tema.chiave,
        etichetta: tema.etichetta,
        icona: tema.icona,
        valore: 0,
        commenti: 0
      };

      voce.valore += 1;
      voce.commenti += commentiPerPost.get(post.id) || 0;
      temi.set(tema.chiave, voce);
    });

    const totaleSpotted = spotted.length;
    const totaleCommentiSpotted = spotted.reduce(
      (totale, post) =>
        totale + (commentiPerPost.get(post.id) || 0),
      0
    );
    const totaleLikeSpotted = spotted.reduce(
      (totale, post) =>
        totale + (likePerPost.get(post.id) || 0),
      0
    );

    const elencoTemi = Array.from(temi.values())
      .map((voce) => ({
        ...voce,
        percentuale: percentuale(voce.valore, totaleSpotted),
        mediaCommenti:
          voce.valore > 0 ? voce.commenti / voce.valore : 0
      }))
      .sort((primo, secondo) => secondo.valore - primo.valore);

    const topPost = spotted
      .map((post) => {
        const numeroCommenti =
          commentiPerPost.get(post.id) || 0;
        const numeroLike = likePerPost.get(post.id) || 0;

        return {
          id: post.id,
          testo: String(post.text || "").trim(),
          autore:
            nomiUtenti.get(post.authorId) || "Anonimo",
          commenti: numeroCommenti,
          like: numeroLike,
          totale: numeroCommenti + numeroLike,
          tema: scegliTemaSpotted(post.text || "")
        };
      })
      .filter((voce) => voce.totale > 0)
      .sort((primo, secondo) => secondo.totale - primo.totale)
      .slice(0, 5);

    const mediaCommenti =
      totaleSpotted > 0
        ? totaleCommentiSpotted / totaleSpotted
        : 0;
    const mediaLike =
      totaleSpotted > 0
        ? totaleLikeSpotted / totaleSpotted
        : 0;

    let temaMigliore = null;

    elencoTemi.forEach((tema) => {
      if (tema.valore < 2) return;
      if (!temaMigliore || tema.mediaCommenti > temaMigliore.mediaCommenti) {
        temaMigliore = tema;
      }
    });

    return {
      temi: elencoTemi.slice(0, 6),
      totaleSpotted,
      topPost,
      mediaCommenti,
      mediaLike,
      rapportoCommentiLike:
        totaleLikeSpotted > 0
          ? totaleCommentiSpotted / totaleLikeSpotted
          : 0,
      totaleCommentiSpotted,
      totaleLikeSpotted,
      temaMigliore
    };
  }, [
    posts,
    utenti,
    commentiValidi,
    likeValidi,
    escludiAdmin,
    adminUids
  ]);

  /* Classifica unica: attività e tempo. */
  const classifica = useMemo(() => {
    const topMap = new Map(
      (dati?.topUsers || []).map((voce) => [voce.uid, voce])
    );

    return utentiAttivi
      .map((utente) => {
        const uid = uidDi(utente);
        const attività = attivitàUtenti.get(uid) || {
          spotted: 0,
          commenti: 0,
          like: 0
        };
        const uso = topMap.get(uid);
        const tempo =
          Number(uso?.totalSeconds ?? utente.usageSeconds ?? 0) || 0;

        const accessoIso =
          uso?.lastSeenAt || utente.lastSeenAt || "";
        const accessoData = dataDaValore(accessoIso);
        let ultimoMs = accessoData
          ? accessoData.getTime()
          : 0;
        let ultimoTesto = accessoData
          ? formattaAccesso(accessoIso)
          : "mai";

        const giornoUltimo =
          uso?.lastSeenDay || utente.lastSeenDay || "";

        if (!accessoData && giornoUltimo) {
          const dataGiorno = dataDaValore(
            `${giornoUltimo}T12:00:00`
          );

          if (dataGiorno) {
            ultimoMs = dataGiorno.getTime();
            ultimoTesto =
              formattaGiornoEsteso(giornoUltimo);
          }
        }

        return {
          utente,
          uid,
          spotted: attività.spotted,
          commenti: attività.commenti,
          like: attività.like,
          tempo,
          ultimoMs,
          ultimoTesto,
          attivita:
            attività.spotted +
            attività.commenti +
            attività.like
        };
      })
      .filter(
        (voce) =>
          voce.attivita > 0 ||
          voce.tempo > 0 ||
          voce.ultimoMs > 0
      );
  }, [utentiAttivi, attivitàUtenti, dati]);

  const classificaOrdinata = useMemo(() => {
    const { campo, verso } = ordine;
    const segno = verso === "asc" ? 1 : -1;

    const valore = (voce) => {
      if (campo === "utente") {
        return nomeDi(voce.utente).toLowerCase();
      }
      if (campo === "ultimo") return voce.ultimoMs;
      return voce[campo] || 0;
    };

    return [...classifica].sort((primo, secondo) => {
      const a = valore(primo);
      const b = valore(secondo);

      if (typeof a === "string") {
        return a.localeCompare(b) * segno;
      }

      return (a - b) * segno;
    });
  }, [classifica, ordine]);

  const cambiaOrdine = (campo) => {
    setOrdine((precedenteOrdine) => {
      if (precedenteOrdine.campo === campo) {
        return {
          campo,
          verso:
            precedenteOrdine.verso === "desc" ? "asc" : "desc"
        };
      }

      return {
        campo,
        verso: campo === "utente" ? "asc" : "desc"
      };
    });
  };

  const daRecuperare = useMemo(() => {
    const settimanaFa = Date.now() - 7 * GIORNO_MS;

    return classifica
      .filter(
        (voce) =>
          (voce.attivita >= 3 || voce.tempo >= 600) &&
          voce.ultimoMs > 0 &&
          voce.ultimoMs < settimanaFa
      )
      .sort(
        (primo, secondo) =>
          secondo.attivita +
          secondo.tempo / 60 -
          (primo.attivita + primo.tempo / 60)
      )
      .slice(0, 5);
  }, [classifica]);

  const nuoviDaAccogliere = useMemo(() => {
    const trentaFa = Date.now() - 30 * GIORNO_MS;

    return utentiAttivi
      .filter((utente) => {
        const data = dataDaValore(utente.createdAt);

        if (!data || data.getTime() < trentaFa) return false;

        const attività = attivitàUtenti.get(uidDi(utente));
        const totale = attività
          ? attività.spotted +
            attività.commenti +
            attività.like
          : 0;

        return totale === 0;
      })
      .sort((primo, secondo) => {
        const a = dataDaValore(primo.createdAt)?.getTime() || 0;
        const b = dataDaValore(secondo.createdAt)?.getTime() || 0;
        return b - a;
      })
      .slice(0, 8);
  }, [utentiAttivi, attivitàUtenti]);

  /* Sezioni e orari di utilizzo. */
  const sezioni = useMemo(
    () =>
      (dati?.sezioni || [])
        .filter((voce) => voce.seconds > 0)
        .map((voce) => ({
          ...voce,
          ...(ETICHETTE_SEZIONI[voce.key] || {
            etichetta: voce.key,
            icona: "📊"
          })
        })),
    [dati]
  );

  const totaleSecondiSezioni = useMemo(
    () =>
      sezioni.reduce(
        (totale, voce) => totale + voce.seconds,
        0
      ),
    [sezioni]
  );

  const fasce = useMemo(
    () =>
      Array.isArray(dati?.fasce) && dati.fasce.length === 7
        ? dati.fasce
        : Array.from({ length: 7 }, () => Array(24).fill(0)),
    [dati]
  );

  const massimoFascia = useMemo(
    () => Math.max(1, ...fasce.flatMap((riga) => riga)),
    [fasce]
  );

  const picco = useMemo(() => {
    let migliore = { giorno: 0, ora: 0, valore: 0 };

    fasce.forEach((riga, giorno) => {
      riga.forEach((valore, ora) => {
        if (valore > migliore.valore) {
          migliore = { giorno, ora, valore };
        }
      });
    });

    return migliore;
  }, [fasce]);

  const giorniUltimi7 = useMemo(
    () => giorni.slice(-7).reverse(),
    [giorni]
  );

  /*
   * Mappa eventi: chi ci sta e per quanto tempo, separando utenti
   * registrati e visitatori senza account.
   */
  const mappaDati = useMemo(() => {
    const registrati = new Map();
    let registratiSecondi = 0;
    let ospitiSecondi = 0;
    let ospitiSessioni = 0;
    let ospitiVisite = 0;
    const ospitiIds = new Set();

    corrente.forEach((giorno) => {
      registratiSecondi += giorno.mappaRegistratiSecondi || 0;
      ospitiSecondi += giorno.mappaOspitiSecondi || 0;
      ospitiSessioni += giorno.mappaOspitiSessioni || 0;
      ospitiVisite += giorno.mappaOspitiVisite || 0;

      (giorno.mappaOspitiIds || []).forEach((id) =>
        ospitiIds.add(id)
      );

      (giorno.utenti || []).forEach((persona) => {
        const secondiMappa = Number(persona.mappaSeconds) || 0;

        if (secondiMappa <= 0) return;

        const esistente = registrati.get(persona.uid) || {
          uid: persona.uid,
          nickname: persona.nickname || "Utente",
          secondi: 0
        };

        esistente.secondi += secondiMappa;
        registrati.set(persona.uid, esistente);
      });
    });

    const elencoRegistrati = [...registrati.values()].sort(
      (primo, secondo) => secondo.secondi - primo.secondi
    );

    return {
      registrati: {
        secondi: registratiSecondi,
        utenti: elencoRegistrati.length,
        elenco: elencoRegistrati
      },
      ospiti: {
        secondi: ospitiSecondi,
        visitatori: ospitiIds.size,
        sessioni: ospitiSessioni,
        visite: ospitiVisite
      }
    };
  }, [corrente]);

  const mappaOggi = useMemo(() => {
    const giorno = giorni[giorni.length - 1];

    if (!giorno) {
      return {
        registrati: { secondi: 0, utenti: 0 },
        ospiti: { secondi: 0, visitatori: 0, sessioni: 0 }
      };
    }

    return {
      registrati: {
        secondi: giorno.mappaRegistratiSecondi || 0,
        utenti: giorno.mappaRegistratiUtenti || 0
      },
      ospiti: {
        secondi: giorno.mappaOspitiSecondi || 0,
        visitatori: giorno.mappaOspitiVisitatori || 0,
        sessioni: giorno.mappaOspitiSessioni || 0
      }
    };
  }, [giorni]);

  /* Insight automatici, in frasi semplici. */
  const insights = useMemo(() => {
    const frasi = [];
    const attuali = periodoCorrente.attivi;
    const prima = periodoPrecedente.attivi;

    if (prima > 0) {
      const delta =
        ((attuali - prima) / prima) * 100;

      if (Math.abs(delta) < 1) {
        frasi.push(
          `Gli attivi sono stabili: ${attuali} utenti, come nel periodo precedente.`
        );
      } else if (delta > 0) {
        frasi.push(
          `Gli attivi sono +${Math.round(delta)}% rispetto al periodo precedente (${prima} prima).`
        );
      } else {
        frasi.push(
          `Gli attivi sono in calo del ${Math.abs(Math.round(delta))}% rispetto al periodo precedente (${prima} prima).`
        );
      }
    } else if (attuali > 0) {
      frasi.push(
        `Nel periodo ci sono ${attuali} utenti attivi.`
      );
    }

    if (periodoCorrente.loginVisite > 0) {
      frasi.push(
        `Dalle ${periodoCorrente.loginVisite} visite alla pagina di login sono arrivati ${periodoCorrente.nuovi} nuovi iscritti (${periodoCorrente.conversione}%).`
      );
    } else if (periodoCorrente.nuovi > 0) {
      frasi.push(
        `Nel periodo sono arrivati ${periodoCorrente.nuovi} nuovi iscritti.`
      );
    }

    const trentaFa = Date.now() - 30 * GIORNO_MS;
    const nuovi30 = utentiAttivi.filter((utente) => {
      const data = dataDaValore(utente.createdAt);
      return data && data.getTime() >= trentaFa;
    });

    if (nuovi30.length >= 3) {
      const fermi = nuovi30.filter((utente) => {
        const attività = attivitàUtenti.get(uidDi(utente));
        const totale = attività
          ? attività.spotted +
            attività.commenti +
            attività.like
          : 0;
        return totale === 0;
      }).length;
      const quota = percentuale(fermi, nuovi30.length);

      if (quota > 0) {
        frasi.push(
          `Il ${quota}% dei nuovi iscritti degli ultimi 30 giorni non ha ancora fatto nulla.`
        );
      }
    }

    const tema = interessi.temaMigliore;

    if (
      tema &&
      interessi.mediaCommenti > 0 &&
      tema.mediaCommenti >= interessi.mediaCommenti * 1.5
    ) {
      const altriSpotted =
        interessi.totaleSpotted - tema.valore;
      const altriCommenti =
        interessi.totaleCommentiSpotted - tema.commenti;
      const mediaAltri =
        altriSpotted > 0 ? altriCommenti / altriSpotted : 0;

      if (
        mediaAltri > 0 &&
        tema.mediaCommenti > mediaAltri * 1.5
      ) {
        frasi.push(
          `Gli spotted su ${tema.etichetta.toLowerCase()} generano ${tema.mediaCommenti.toFixed(1)} commenti in media, contro ${mediaAltri.toFixed(1)} degli altri.`
        );
      }
    }

    return frasi.slice(0, 3);
  }, [
    periodoCorrente,
    periodoPrecedente,
    utentiAttivi,
    attivitàUtenti,
    interessi
  ]);

  const inModerazione =
    pendingPosts.length + richiesteNickname.length;

  const partiModerazione = [
    pendingPosts.length > 0
      ? `${pendingPosts.length} spotted`
      : null,
    richiesteNickname.length > 0
      ? `${richiesteNickname.length} nickname`
      : null
  ].filter(Boolean);

  const visiteLogin = dati?.logins || {
    today: { views: 0, visitors: 0 },
    month: { views: 0, visitors: 0 }
  };

  const adesioneDescrizione =
    periodoCorrente.attivi > 0
      ? `${periodoCorrente.adesione}% degli iscritti`
      : `su ${iscrittiTotale} iscritti`;

  const datiPronti =
    Boolean(dati) && chiaveCaricata === chiaveRichiesta;

  const aggiornatoAlle = formattaOrario(dati?.generatedAt);

  return (
    <div className="usage-panel">
      <div className="usage-head">
        <div>
          <h3>📊 Panoramica della community</h3>
          <p>
            Come sta la community e cosa richiede attenzione. I dati
            seguono il periodo scelto.
          </p>
        </div>
      </div>

      <div className="usage-topbar">
        <div
          className="usage-periodi"
          role="group"
          aria-label="Periodo delle statistiche"
        >
          {Object.entries(PERIODI).map(([chiave, voce]) => (
            <button
              key={chiave}
              type="button"
              className={`usage-periodo-btn ${
                periodo === chiave ? "is-active" : ""
              }`}
              onClick={() => setPeriodo(chiave)}
            >
              {voce.etichetta}
            </button>
          ))}
        </div>

        <div className="usage-topbar-actions">
          <button
            type="button"
            role="switch"
            aria-checked={escludiAdmin}
            className={`usage-switch ${
              escludiAdmin ? "is-on" : ""
            }`}
            onClick={() =>
              setEscludiAdmin((valore) => !valore)
            }
          >
            <span
              className="usage-switch-track"
              aria-hidden="true"
            >
              <span className="usage-switch-thumb" />
            </span>
            Escludi admin
          </button>

          <button
            type="button"
            className="usage-refresh"
            onClick={() => {
              carica();
              caricaServizi();
            }}
            disabled={caricamento || caricamentoServizi}
          >
            {caricamento || caricamentoServizi
              ? "Aggiorno..."
              : "🔄 Aggiorna"}
          </button>

          {aggiornatoAlle && (
            <span className="usage-updated">
              aggiornato alle {aggiornatoAlle}
            </span>
          )}
        </div>
      </div>

      {errore && (
        <p className="usage-errore" role="alert">
          {errore}
        </p>
      )}

      {!errore && !datiPronti && (
        <p className="usage-vuoto">Carico i dati...</p>
      )}

      {!errore && datiPronti && (
        <>
          {inModerazione > 0 ? (
            <button
              type="button"
              className="usage-todo"
              onClick={onVaiModerazione}
            >
              <span>
                🔶 <strong>{partiModerazione.join(" e ")}</strong> in
                attesa di moderazione
              </span>
              <span className="usage-todo-link">
                Vai alla moderazione →
              </span>
            </button>
          ) : (
            <div className="usage-todo is-ok">
              ✅ Niente in sospeso
            </div>
          )}

          <div className="usage-kpis">
            <KpiCard
              titolo="Utenti attivi"
              info="Utenti diversi che hanno aperto l'app nel periodo. La percentuale usa gli iscritti totali."
              valore={periodoCorrente.attivi}
              dettaglio={adesioneDescrizione}
              delta={{
                valore: periodoCorrente.attivi,
                precedente: periodoPrecedente.attivi
              }}
              sparkline={sparkAttivi}
              colore="#22d3ee"
            />

            <KpiCard
              titolo="Fidelizzazione"
              info="% di utenti attivi nel periodo che erano già stati visti nei 7 giorni prima dell'inizio del periodo."
              valore={`${periodoCorrente.fidelizzazione}%`}
              dettaglio={
                periodoCorrente.attivi > 0
                  ? `${periodoCorrente.fedeli} su ${periodoCorrente.attivi} già visti prima`
                  : "nessun attivo nel periodo"
              }
              delta={{
                valore: periodoCorrente.fidelizzazione,
                precedente: periodoPrecedente.fidelizzazione,
                punti: true
              }}
              sparkline={sparkFidelizzazione}
              colore="#34d399"
            />

            <KpiCard
              titolo="Nuovi iscritti"
              info="Account creati nel periodo, in base alla data di iscrizione."
              valore={periodoCorrente.nuovi}
              dettaglio={`${iscrittiTotale} iscritti in tutto`}
              delta={{
                valore: periodoCorrente.nuovi,
                precedente: periodoPrecedente.nuovi
              }}
              sparkline={sparkNuovi}
              colore="#f4c542"
            />

            <KpiCard
              titolo="Coinvolgimento"
              info="Commenti e like nel periodo divisi per gli utenti attivi. Così il dato resta confrontabile anche se la community cresce."
              valore={periodoCorrente.coinvolgimento.toFixed(1)}
              dettaglio={`${periodoCorrente.interazioni} interazioni · ${periodoCorrente.commenti} commenti · ${periodoCorrente.like} like`}
              delta={{
                valore: periodoCorrente.coinvolgimento,
                precedente:
                  periodoPrecedente.coinvolgimento
              }}
              sparkline={sparkCoinvolgimento}
              colore="#fb923c"
            />

            <KpiCard
              titolo="Tempo per utente"
              info="Tempo medio nell'app per utente attivo nel periodo. Conta solo la pagina visibile degli utenti connessi."
              valore={formattaDurata(
                periodoCorrente.tempoPerUtente
              )}
              dettaglio={`${formattaDurata(
                periodoCorrente.tempoMedioSessione
              )} per sessione`}
              delta={{
                valore: periodoCorrente.tempoPerUtente,
                precedente: periodoPrecedente.tempoPerUtente
              }}
              sparkline={sparkTempo}
              colore="#b388ff"
            />
          </div>

          <section className="usage-card usage-chart-card">
            <div className="usage-card-head usage-mainchart-head">
              <div>
                <h4>Andamento nel periodo</h4>
                <span>
                  {PERIODI[periodo].etichetta} · confronto con il
                  periodo precedente
                </span>
              </div>

              <div
                className="usage-chart-tabs"
                role="tablist"
                aria-label="Cosa mostrare nel grafico"
              >
                {GRAFICI.map((voce) => (
                  <button
                    key={voce.chiave}
                    type="button"
                    role="tab"
                    aria-selected={graficoTab === voce.chiave}
                    className={`usage-chart-tab ${
                      graficoTab === voce.chiave
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => setGraficoTab(voce.chiave)}
                  >
                    {voce.etichetta}
                  </button>
                ))}
              </div>
            </div>

            <div className="usage-legend">
              <span>
                <i className="is-current" />
                Periodo scelto
              </span>
              <span>
                <i className="is-prev" />
                Periodo precedente
              </span>
            </div>

            <MainChart
              etichette={etichetteGrafico}
              etichetteLunghe={etichetteLunghe}
              corrente={datiGrafico.corrente}
              precedente={datiGrafico.precedente}
              colore={
                GRAFICI.find((voce) => voce.chiave === graficoTab)
                  ?.colore || "#22d3ee"
              }
            />

            <p className="usage-nota">
              Il periodo precedente ha la stessa durata e finisce
              dove inizia quello scelto. Passa il mouse sul grafico
              per vedere i valori del giorno.
            </p>
          </section>

          <section className="usage-card usage-insights">
            <h4>💡 Insight automatici</h4>
            {insights.length === 0 ? (
              <p className="usage-vuoto">
                Ancora troppi pochi dati per un'interpretazione.
              </p>
            ) : (
              <ul>
                {insights.map((frase, indice) => (
                  <li key={indice}>{frase}</li>
                ))}
              </ul>
            )}
          </section>

          <div
            className="usage-tabs"
            role="tablist"
            aria-label="Sezioni della panoramica"
          >
            {SCHEDE.map((voce) => (
              <button
                key={voce.chiave}
                type="button"
                role="tab"
                aria-selected={scheda === voce.chiave}
                className={`usage-tab ${
                  scheda === voce.chiave ? "is-active" : ""
                }`}
                onClick={() => setScheda(voce.chiave)}
              >
                {voce.etichetta}
              </button>
            ))}
          </div>

          {scheda === "persone" && (
            <div className="usage-tab-panel">
              <section className="usage-card usage-card-wide">
                <div className="usage-card-head">
                  <div>
                    <h4>Classifica persone</h4>
                    <span>
                      Attività e tempo di utilizzo. Clic per aprire il
                      profilo.
                    </span>
                  </div>
                </div>

                {classificaOrdinata.length === 0 ? (
                  <p className="usage-vuoto">
                    Ancora nessuna attività registrata.
                  </p>
                ) : (
                  <div className="usage-table-wrap">
                    <table className="usage-table usage-rank-table">
                      <thead>
                        <tr>
                          <th>
                            <button
                              type="button"
                              className="usage-sort"
                              onClick={() =>
                                cambiaOrdine("utente")
                              }
                            >
                              Utente{" "}
                              {ordine.campo === "utente"
                                ? ordine.verso === "asc"
                                  ? "▲"
                                  : "▼"
                                : ""}
                            </button>
                          </th>
                          {[
                            ["spotted", "Spotted"],
                            ["commenti", "Commenti"],
                            ["like", "Like"],
                            ["tempo", "Tempo"],
                            ["ultimo", "Ultimo accesso"]
                          ].map(([campo, etichetta]) => (
                            <th key={campo}>
                              <button
                                type="button"
                                className="usage-sort"
                                onClick={() => cambiaOrdine(campo)}
                              >
                                {etichetta}{" "}
                                {ordine.campo === campo
                                  ? ordine.verso === "asc"
                                    ? "▲"
                                    : "▼"
                                  : ""}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {classificaOrdinata
                          .slice(0, 20)
                          .map((voce) => (
                            <tr
                              key={voce.uid}
                              onClick={() =>
                                onApriUtente(voce.utente)
                              }
                            >
                              <td data-label="Utente">
                                <button
                                  type="button"
                                  className="usage-person-button"
                                  onClick={(evento) => {
                                    evento.stopPropagation();
                                    onApriUtente(voce.utente);
                                  }}
                                >
                                  <span className="usage-person-avatar">
                                    {nomeDi(voce.utente)
                                      .slice(0, 1)
                                      .toUpperCase()}
                                  </span>
                                  <span className="usage-person-main">
                                    <strong>
                                      {nomeDi(voce.utente)}
                                    </strong>
                                  </span>
                                </button>
                              </td>
                              <td data-label="Spotted">
                                {voce.spotted}
                              </td>
                              <td data-label="Commenti">
                                {voce.commenti}
                              </td>
                              <td data-label="Like">
                                {voce.like}
                              </td>
                              <td data-label="Tempo">
                                {formattaDurata(voce.tempo)}
                              </td>
                              <td data-label="Ultimo accesso">
                                {voce.ultimoTesto}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="usage-charts">
                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>Da recuperare</h4>
                    <span>
                      Persone attive che non si vedono da 7 o più giorni
                    </span>
                  </div>

                  {daRecuperare.length === 0 ? (
                    <p className="usage-vuoto">
                      Nessuno da recuperare: chi era attivo si è
                      fatto vedere negli ultimi 7 giorni.
                    </p>
                  ) : (
                    <ul className="usage-mini-list">
                      {daRecuperare.map((voce) => (
                        <li key={voce.uid}>
                          <button
                            type="button"
                            className="usage-person-button"
                            onClick={() =>
                              onApriUtente(voce.utente)
                            }
                          >
                            <span className="usage-person-avatar">
                              {nomeDi(voce.utente)
                                .slice(0, 1)
                                .toUpperCase()}
                            </span>
                            <span className="usage-person-main">
                              <strong>
                                {nomeDi(voce.utente)}
                              </strong>
                              <small>
                                {voce.attivita} attività ·{" "}
                                {formattaDurata(voce.tempo)} in
                                totale · ultimo accesso{" "}
                                {voce.ultimoTesto}
                              </small>
                            </span>
                            <span className="usage-person-time">
                              →
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>Nuovi da accogliere</h4>
                    <span>
                      Iscritti degli ultimi 30 giorni che non hanno
                      ancora fatto nulla
                    </span>
                  </div>

                  {nuoviDaAccogliere.length === 0 ? (
                    <p className="usage-vuoto">
                      Nessun nuovo iscritto in attesa: tutti hanno
                      già fatto qualcosa.
                    </p>
                  ) : (
                    <ul className="usage-mini-list">
                      {nuoviDaAccogliere.map((utente) => {
                        const data = dataDaValore(
                          utente.createdAt
                        );

                        return (
                          <li key={uidDi(utente)}>
                            <button
                              type="button"
                              className="usage-person-button"
                              onClick={() =>
                                onApriUtente(utente)
                              }
                            >
                              <span className="usage-person-avatar">
                                {nomeDi(utente)
                                  .slice(0, 1)
                                  .toUpperCase()}
                              </span>
                              <span className="usage-person-main">
                                <strong>
                                  {nomeDi(utente)}
                                </strong>
                                <small>
                                  {data
                                    ? `iscritto il ${data.toLocaleDateString(
                                        "it-IT",
                                        {
                                          day: "2-digit",
                                          month: "short"
                                        }
                                      )}`
                                    : "iscritto di recente"}
                                </small>
                              </span>
                              <span className="usage-person-time">
                                →
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {scheda === "contenuti" && (
            <div className="usage-tab-panel">
              <section className="usage-card usage-card-wide">
                <div className="usage-card-head">
                  <h4>Spotted più discussi</h4>
                  <span>Per commenti e like totali</span>
                </div>

                {interessi.topPost.length === 0 ? (
                  <p className="usage-vuoto">
                    Ancora nessuno spotted con commenti o like.
                  </p>
                ) : (
                  <ol className="usage-top-posts">
                    {interessi.topPost.map((voce, indice) => (
                      <li key={voce.id}>
                        <span className="usage-top-post-rank">
                          {indice + 1}
                        </span>

                        <div className="usage-top-post-main">
                          <p>
                            {voce.tema?.icona ? (
                              <span aria-hidden="true">
                                {voce.tema.icona}{" "}
                              </span>
                            ) : null}
                            {voce.testo.length > 95
                              ? `${voce.testo.slice(0, 95).trim()}…`
                              : voce.testo || "Senza testo"}
                          </p>

                          <small>
                            {voce.autore} · {voce.commenti} commenti
                            · {voce.like} like
                          </small>
                        </div>

                        <button
                          type="button"
                          className="usage-link usage-top-post-open"
                          onClick={() => onApriSpotted(voce.id)}
                        >
                          Apri →
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <div className="usage-charts">
                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>Interessi</h4>
                    <span>Temi più presenti negli spotted</span>
                  </div>

                  {interessi.temi.length === 0 ? (
                    <p className="usage-vuoto">
                      Nessun tema riconosciuto negli spotted.
                    </p>
                  ) : (
                    <div className="usage-section-bars">
                      {interessi.temi.map((tema) => (
                        <div
                          className="usage-section-row"
                          key={tema.chiave}
                        >
                          <div className="usage-section-top">
                            <span className="usage-section-label">
                              <span aria-hidden="true">
                                {tema.icona}
                              </span>{" "}
                              {tema.etichetta}
                            </span>

                            <span className="usage-section-value">
                              {tema.valore} spotted ·{" "}
                              {tema.percentuale}%
                            </span>
                          </div>

                          <div className="usage-section-track">
                            <span
                              className="usage-section-fill"
                              style={{
                                width: `${Math.max(
                                  3,
                                  percentuale(
                                    tema.valore,
                                    interessi.temi[0].valore
                                  )
                                )}%`
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>Rapporto commenti e like</h4>
                    <span>Media per ogni spotted pubblicato</span>
                  </div>

                  <div className="usage-card-subkpis">
                    <div>
                      <strong>
                        {interessi.mediaCommenti.toFixed(1)}
                      </strong>
                      <span>commenti per spotted</span>
                    </div>
                    <div>
                      <strong>
                        {interessi.mediaLike.toFixed(1)}
                      </strong>
                      <span>like per spotted</span>
                    </div>
                    <div>
                      <strong>
                        {interessi.rapportoCommentiLike > 0
                          ? interessi.rapportoCommentiLike.toFixed(1)
                          : "–"}
                      </strong>
                      <span>commenti per ogni like</span>
                    </div>
                  </div>

                  <p className="usage-nota">
                    Calcolato su {interessi.totaleSpotted} spotted,{" "}
                    {interessi.totaleCommentiSpotted} commenti e{" "}
                    {interessi.totaleLikeSpotted} like
                    {escludiAdmin
                      ? ", senza quelli degli admin"
                      : ", admin inclusi"}
                    .
                  </p>
                </section>
              </div>
            </div>
          )}

          {scheda === "utilizzo" && (
            <div className="usage-tab-panel">
              <div className="usage-charts">
                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>
                      Quando sono attivi{" "}
                      <InfoNota testo="Presenze per giorno della settimana e ora in Italia nel periodo scelto. Con 'Escludi admin' attivo conta solo il dettaglio per utente registrato dalle nuove aperture." />
                    </h4>
                  </div>

                  <p className="usage-conclusion">
                    {picco.valore > 0
                      ? `Il picco è ${GIORNI_SETTIMANA[
                          picco.giorno
                        ].toLowerCase()} ${String(
                          picco.ora
                        ).padStart(2, "0")}:00–${String(
                          (picco.ora + 1) % 24
                        ).padStart(2, "0")}:00 (${picco.valore} presenze).`
                      : "Ancora nessun dato sugli orari di accesso."}
                  </p>

                  <div className="usage-heatmap">
                    <div className="usage-heat-grid">
                      {fasce.map((riga, indiceGiorno) => (
                        <div
                          className="usage-heat-row"
                          key={GIORNI_SETTIMANA[indiceGiorno]}
                        >
                          <span className="usage-heat-day">
                            {GIORNI_SETTIMANA[
                              indiceGiorno
                            ].slice(0, 3)}
                          </span>

                          {riga.map((valore, ora) => (
                            <span
                              key={ora}
                              className="usage-heat-cell"
                              style={{
                                background: valore
                                  ? `rgba(244, 197, 66, ${Math.max(
                                      0.16,
                                      (valore / massimoFascia) *
                                        0.92
                                    )})`
                                  : "rgba(255, 255, 255, 0.04)"
                              }}
                              title={`${GIORNI_SETTIMANA[indiceGiorno]} alle ${String(
                                ora
                              ).padStart(
                                2,
                                "0"
                              )}:00 · ${valore} presenze`}
                            />
                          ))}
                        </div>
                      ))}

                      <div className="usage-heat-hour-labels">
                        <span />
                        {Array.from(
                          { length: 24 },
                          (_, ora) => (
                            <span key={ora}>
                              {ora % 3 === 0 ? ora : ""}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <h4>
                      Dove passano il tempo{" "}
                      <InfoNota testo="Secondi di pagina visibile per ogni parte dell'app nel periodo. Conta solo gli utenti connessi." />
                    </h4>
                    <span>Secondi per parte dell'app</span>
                  </div>

                  {sezioni.length === 0 ? (
                    <p className="usage-vuoto">
                      Ancora nessun tempo registrato per parte. I dati
                      partono dall'apertura dell'app dopo questo
                      aggiornamento.
                    </p>
                  ) : (
                    <div className="usage-section-bars">
                      {sezioni.map((voce) => (
                        <div
                          className="usage-section-row"
                          key={voce.key}
                        >
                          <div className="usage-section-top">
                            <span className="usage-section-label">
                              <span aria-hidden="true">
                                {voce.icona}
                              </span>{" "}
                              {voce.etichetta}
                            </span>

                            <span className="usage-section-value">
                              {formattaDurata(voce.seconds)} ·{" "}
                              {percentuale(
                                voce.seconds,
                                totaleSecondiSezioni
                              )}
                              %
                            </span>
                          </div>

                          <div className="usage-section-track">
                            <span
                              className="usage-section-fill"
                              style={{
                                width: `${Math.max(
                                  3,
                                  percentuale(
                                    voce.seconds,
                                    totaleSecondiSezioni
                                  )
                                )}%`
                              }}
                            />
                          </div>

                          <small className="usage-section-meta">
                            {voce.users}{" "}
                            {voce.users === 1
                              ? "persona"
                              : "persone"}{" "}
                            · media{" "}
                            {formattaDurata(
                              voce.users
                                ? voce.seconds / voce.users
                                : 0
                            )}{" "}
                            a testa
                          </small>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="usage-card usage-card-wide">
                  <div className="usage-card-head">
                    <div>
                      <h4>
                        🗺️ Persone sulla mappa{" "}
                        <InfoNota testo="Tempo passato sulla mappa del Centro eventi, diviso tra utenti registrati e visitatori senza account. Conta solo la pagina visibile. I dati partono dall'apertura dell'app dopo questo aggiornamento." />
                      </h4>
                      <span>
                        Mappa del Centro eventi ·{" "}
                        {periodo === "oggi"
                          ? "oggi"
                          : `ultimi ${PERIODI[
                              periodo
                            ].etichetta.toLowerCase()}`}
                      </span>
                    </div>
                  </div>

                  <div className="usage-card-subkpis">
                    <div>
                      <strong>{mappaOggi.registrati.utenti}</strong>
                      <span>
                        Registrati oggi ·{" "}
                        {formattaDurata(mappaOggi.registrati.secondi)}
                      </span>
                    </div>
                    <div>
                      <strong>{mappaOggi.ospiti.visitatori}</strong>
                      <span>
                        Ospiti oggi ·{" "}
                        {formattaDurata(mappaOggi.ospiti.secondi)}
                      </span>
                    </div>
                    <div>
                      <strong>{mappaDati.registrati.utenti}</strong>
                      <span>
                        Registrati nel periodo ·{" "}
                        {formattaDurata(mappaDati.registrati.secondi)}
                      </span>
                    </div>
                    <div>
                      <strong>{mappaDati.ospiti.visitatori}</strong>
                      <span>
                        Ospiti nel periodo ·{" "}
                        {formattaDurata(mappaDati.ospiti.secondi)}
                      </span>
                    </div>
                  </div>

                  <p className="usage-nota">
                    {mappaDati.registrati.secondi > 0 &&
                    mappaDati.registrati.utenti > 0
                      ? `Tempo medio dei registrati sulla mappa: ${formattaDurata(
                          mappaDati.registrati.secondi /
                            mappaDati.registrati.utenti
                        )} a testa. `
                      : ""}
                    {mappaDati.ospiti.sessioni > 0
                      ? `Tempo medio degli ospiti per sessione: ${formattaDurata(
                          mappaDati.ospiti.secondi /
                            mappaDati.ospiti.sessioni
                        )}.`
                      : "Nessun tempo registrato sulla mappa per gli ospiti."}
                  </p>

                  {mappaDati.registrati.elenco.length > 0 && (
                    <>
                      <h5 className="usage-mappa-titolo">
                        Chi è passato dalla mappa
                      </h5>
                      <ul className="usage-mappa-elenco">
                        {mappaDati.registrati.elenco
                          .slice(0, 12)
                          .map((voce) => (
                            <li key={voce.uid}>
                              <span>
                                {voce.nickname || "Utente"}
                              </span>
                              <strong>
                                {formattaDurata(voce.secondi)}
                              </strong>
                            </li>
                          ))}
                      </ul>
                    </>
                  )}
                </section>
              </div>

              <section className="usage-card usage-card-wide">
                <div className="usage-card-head">
                  <h4>Ultimi 7 giorni</h4>
                  <span>
                    Clicca su un giorno per vedere chi si è collegato
                  </span>
                </div>

                {giorniUltimi7.length === 0 ? (
                  <p className="usage-vuoto">
                    Nessun giorno disponibile.
                  </p>
                ) : (
                  <div className="usage-day-list">
                    {giorniUltimi7.map((giorno) => (
                      <button
                        key={giorno.day}
                        type="button"
                        className="usage-day-head usage-day-open"
                        onClick={() =>
                          setGiornoDettaglio(giorno)
                        }
                      >
                        <span className="usage-day-date">
                          {formattaGiornoEsteso(giorno.day)}
                        </span>
                        <span className="usage-day-meta">
                          {giorno.activeUsers} attivi ·{" "}
                          {formattaDurata(giorno.seconds)}
                        </span>
                        <span className="usage-day-toggle">
                          Dettaglio →
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {scheda === "acquisizione" && (
            <div className="usage-tab-panel">
              <section className="usage-card usage-card-wide">
                <div className="usage-card-head">
                  <div>
                    <h4>
                      Visite alla pagina di login{" "}
                      <InfoNota testo="Aperture anonime della pagina di login da chi non ha un account. Visitatori: browser diversi nello stesso giorno. Il mese conta dal primo giorno del mese." />
                    </h4>
                    <span>
                      Oggi, mese in corso e andamento del periodo
                    </span>
                  </div>
                </div>

                <div className="usage-card-subkpis">
                  <div>
                    <strong>{visiteLogin.today.views}</strong>
                    <span>Visite oggi</span>
                  </div>
                  <div>
                    <strong>
                      {visiteLogin.today.visitors}
                    </strong>
                    <span>Visitatori oggi</span>
                  </div>
                  <div>
                    <strong>{visiteLogin.month.views}</strong>
                    <span>Visite nel mese</span>
                  </div>
                  <div>
                    <strong>
                      {visiteLogin.month.visitors}
                    </strong>
                    <span>Visitatori nel mese</span>
                  </div>
                  <div>
                    <strong>{periodoCorrente.loginVisite}</strong>
                    <span>
                      Visite nel periodo (
                      {PERIODI[periodo].etichetta.toLowerCase()})
                    </span>
                  </div>
                </div>

                <div className="usage-legend">
                  <span>
                    <i className="is-current" />
                    Periodo scelto
                  </span>
                  <span>
                    <i className="is-prev" />
                    Periodo precedente
                  </span>
                </div>

                <MainChart
                  etichette={etichetteGrafico}
                  etichetteLunghe={etichetteLunghe}
                  corrente={corrente.map(
                    (giorno) => giorno.loginVisits || 0
                  )}
                  precedente={corrente.map((_, indice) =>
                    precedente[indice]
                      ? precedente[indice].loginVisits || 0
                      : 0
                  )}
                  colore="#f4c542"
                />
              </section>

              <section className="usage-card usage-card-wide">
                <div className="usage-card-head">
                  <div>
                    <h4>
                      Conversione: login → nuovi iscritti{" "}
                      <InfoNota testo="Nuovi iscritti nel periodo divisi per le visite alla pagina di login nello stesso periodo. I nuovi iscritti possono arrivare anche da un link diretto o da un invito: è un'indicazione, non un conteggio esatto." />
                    </h4>
                    <span>
                      Quanti nuovi iscritti arrivano dalle visite al
                      login
                    </span>
                  </div>
                </div>

                <div className="usage-conversion">
                  <div className="usage-conversion-flow">
                    <div>
                      <strong>
                        {periodoCorrente.loginVisite}
                      </strong>
                      <span>visite al login</span>
                    </div>
                    <span className="usage-conversion-arrow">
                      →
                    </span>
                    <div>
                      <strong>{periodoCorrente.nuovi}</strong>
                      <span>nuovi iscritti</span>
                    </div>
                    <span className="usage-conversion-arrow">
                      =
                    </span>
                    <div>
                      <strong>
                        {periodoCorrente.loginVisite > 0
                          ? `${periodoCorrente.conversione}%`
                          : "–"}
                      </strong>
                      <span>
                        conversione{" "}
                        <Variazione
                          valore={periodoCorrente.conversione}
                          precedente={
                            periodoPrecedente.conversione
                          }
                          punti
                        />
                      </span>
                    </div>
                  </div>
                </div>

                <p className="usage-nota">
                  Confronto con il periodo precedente:{" "}
                  {periodoPrecedente.loginVisite} visite →{" "}
                  {periodoPrecedente.nuovi} nuovi iscritti
                  {periodoPrecedente.loginVisite > 0
                    ? ` (${periodoPrecedente.conversione}%)`
                    : ""}
                  . I nuovi iscritti possono arrivare anche da un link
                  diretto o da un invito: la conversione è
                  un'indicazione, non un conteggio esatto.
                </p>
              </section>
            </div>
          )}

          <section className="usage-card usage-card-wide usage-servizi">
            <div className="usage-card-head">
              <div>
                <h4>☁️ Consumi e limiti dei servizi</h4>
                <span>
                  Cloudflare, Firebase, Supabase e AI
                  {serviziAggiornatiIl
                    ? ` · aggiornato alle ${new Date(
                        serviziAggiornatiIl
                      ).toLocaleTimeString("it-IT", {
                        hour: "2-digit",
                        minute: "2-digit"
                      })}`
                    : ""}
                </span>
              </div>

              <button
                type="button"
                className="usage-refresh"
                onClick={caricaServizi}
                disabled={caricamentoServizi}
              >
                {caricamentoServizi
                  ? "Aggiorno..."
                  : "🔄 Aggiorna consumi"}
              </button>
            </div>

            {erroreServizi && (
              <p className="usage-errore" role="alert">
                {erroreServizi}
              </p>
            )}

            {!erroreServizi &&
              caricamentoServizi &&
              servizi.length === 0 && (
                <p className="usage-vuoto">
                  Carico i consumi dei servizi...
                </p>
              )}

            {avvisiConsumi.length > 0 && (
              <div className="usage-servizi-avviso" role="alert">
                <strong>⚠️ Consumi vicini al limite gratuito</strong>
                <ul>
                  {avvisiConsumi.map((voce) => (
                    <li key={`${voce.servizio}-${voce.chiave || voce.nome}`}>
                      {voce.servizio} · {voce.nome}:{" "}
                      <strong>
                        {voce.esaurito
                          ? "Esaurito"
                          : `${voce.percentuale}%`}
                      </strong>{" "}
                      ({voce.testo})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {servizi.length > 0 && (
              <div className="usage-table-wrap">
                <table className="usage-table usage-servizi-table">
                  <thead>
                    <tr>
                      <th>Servizio</th>
                      <th>Consumi di oggi</th>
                      <th>Limite gratuito</th>
                      <th>Dettagli</th>
                    </tr>
                  </thead>

                  <tbody>
                    {servizi.map((servizio) => (
                      <tr key={servizio.id}>
                        <td data-label="Servizio">
                          <span className="usage-servizi-nome">
                            <span aria-hidden="true">
                              {servizio.icona}
                            </span>{" "}
                            <strong>{servizio.nome}</strong>
                          </span>
                          <small className="usage-servizi-piano">
                            {servizio.piano}
                          </small>
                        </td>

                        <td data-label="Consumi di oggi">
                          {(servizio.consumo || []).map((voce) => {
                            const livello =
                              voce.livello ||
                              (typeof voce.percentuale === "number"
                                ? voce.percentuale >= 95
                                  ? "critico"
                                  : voce.percentuale >= 80
                                  ? "attenzione"
                                  : "ok"
                                : "info");

                            return (
                              <div
                                className={`usage-servizi-riga is-${livello}`}
                                key={voce.chiave || voce.nome}
                              >
                                <div className="usage-servizi-riga-testa">
                                  <span>
                                    <strong>{voce.nome}</strong>
                                  </span>

                                  {voce.esaurito ? (
                                    <span
                                      className={`usage-servizi-percentuale is-${livello}`}
                                      title={`Limite gratuito raggiunto: ${voce.percentuale}%`}
                                    >
                                      Esaurito
                                    </span>
                                  ) : voce.stato === "in-pausa" ? (
                                    <span className="usage-servizi-percentuale is-attenzione">
                                      In pausa
                                    </span>
                                  ) : typeof voce.percentuale ===
                                    "number" ? (
                                    <span
                                      className={`usage-servizi-percentuale is-${livello}`}
                                      title={`${voce.percentuale}% del limite`}
                                    >
                                      {voce.percentuale}%
                                    </span>
                                  ) : voce.stato === "pronto" ? (
                                    <span className="usage-servizi-info is-pronto">
                                      Pronto
                                    </span>
                                  ) : voce.stato === "non-configurato" ? (
                                    <span className="usage-servizi-info">
                                      Non attivo
                                    </span>
                                  ) : (
                                    <span className="usage-servizi-info">
                                      Informativo
                                    </span>
                                  )}
                                </div>

                                <span className="usage-servizi-testo">
                                  {voce.testo}
                                </span>

                                {typeof voce.percentuale ===
                                  "number" && (
                                  <span
                                    className={`usage-servizi-barra is-${livello}`}
                                    title={`${voce.percentuale}% del limite`}
                                    role="img"
                                    aria-label={`${voce.nome}: ${voce.percentuale}% del limite`}
                                  >
                                    <span
                                      style={{
                                        width: `${Math.min(
                                          100,
                                          Math.max(
                                            2,
                                            voce.percentuale
                                          )
                                        )}%`
                                      }}
                                    />
                                  </span>
                                )}

                                {voce.nota && (
                                  <small className="usage-servizi-nota">
                                    {voce.nota}
                                  </small>
                                )}
                              </div>
                            );
                          })}
                        </td>

                        <td data-label="Limite gratuito">
                          <ul className="usage-servizi-limiti">
                            {(servizio.limiti || []).map(
                              (limite) => (
                                <li key={limite}>{limite}</li>
                              )
                            )}
                          </ul>
                        </td>

                        <td data-label="Dettagli">
                          {servizio.top}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="usage-nota">
              Dati aggiornati al momento della richiesta. La barra è
              verde fino al 79%, arancione dall&apos;80% e rossa dal
              95%. All&apos;80% il Worker manda una notifica solo agli
              admin, una volta al giorno per ogni consumo. Le letture
              Firestore sono contate dal Worker; la cache D1 evita le
              letture ripetute. Cloudflare Worker e Workers AI usano il
              giorno UTC (reset ufficiale a mezzanotte UTC, 01:00 in
              Italia; Cloudflare può applicare una finestra scorrevole
              di 24 ore). Le chiamate IA di Spotted sono contate oggi
              ora italiana e includono verifica automatica e tentativi
              falliti. Il totale Cloudflare AI è dell&apos;intero account
              e include anche gli altri Worker. Se una AI finisce la
              quota, il Worker passa alla successiva e riprova più
              tardi.
            </p>
          </section>

          <p className="usage-nota">
            {escludiAdmin
              ? "Statistiche senza gli account admin."
              : "Statistiche con gli account admin inclusi."}{" "}
            Passa il mouse o tocca l'icona (i) accanto a ogni
            titolo per sapere come si calcola il dato.
          </p>

          <details className="usage-tech">
            <summary>Info tecniche</summary>
            <ul>
              <li>
                Eventi nel registro: {registro.length}.
              </li>
              <li>
                Il tempo conta solo quando la pagina è visibile e solo
                per gli utenti connessi.
              </li>
              <li>
                Le visite alla pagina di login contano le aperture
                anonime, non il tempo.
              </li>
              <li>
                Con "Escludi admin" attivo, la mappa degli orari conta
                solo i dati per utente registrati dalle nuove
                aperture.
              </li>
            </ul>
          </details>

          {giornoDettaglio && (
            <div
              className="usage-sheet-bg"
              role="presentation"
              onClick={() => setGiornoDettaglio(null)}
            >
              <aside
                className="usage-sheet"
                role="dialog"
                aria-modal="true"
                aria-label={`Dettaglio ${formattaGiornoEsteso(
                  giornoDettaglio.day
                )}`}
                onClick={(evento) => evento.stopPropagation()}
              >
                <div className="usage-sheet-head">
                  <div>
                    <strong>
                      {formattaGiornoEsteso(giornoDettaglio.day)}
                    </strong>
                    <small>
                      {giornoDettaglio.activeUsers} attivi ·{" "}
                      {formattaDurata(giornoDettaglio.seconds)} ·{" "}
                      {giornoDettaglio.sessions} sessioni
                    </small>
                  </div>

                  <button
                    type="button"
                    className="usage-sheet-close"
                    aria-label="Chiudi"
                    onClick={() =>
                      setGiornoDettaglio(null)
                    }
                  >
                    ×
                  </button>
                </div>

                {(giornoDettaglio.utenti || []).length === 0 ? (
                  <p className="usage-vuoto">
                    Nessun accesso registrato.
                  </p>
                ) : (
                  <ul className="usage-day-users">
                    {giornoDettaglio.utenti.map((persona) => (
                      <li key={persona.uid}>
                        <span className="usage-person-avatar">
                          {(persona.nickname || "U")
                            .slice(0, 1)
                            .toUpperCase()}
                        </span>
                        <span className="usage-person-main">
                          <strong>
                            {persona.nickname || "Utente"}
                          </strong>
                          <small>
                            {persona.sessions} sessioni
                          </small>
                        </span>
                        <span className="usage-person-time">
                          {formattaDurata(persona.seconds)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default UsageDashboard;
