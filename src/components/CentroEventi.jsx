import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { createPortal } from "react-dom";

import { auth, db } from "../firebase";
import { addDoc, collection } from "../datiSql";
import { attivaNotifichePush } from "../services/pushNotifications";
import {
  notificaPropostaGruppo,
  salvaPromemoriaEvento
} from "../services/pushSender";
import MappaEventi from "./MappaEventi";
import ImmaginiEventi from "./ImmaginiEventi";
import {
  CATEGORIE_PREDEFINITE,
  dataDaIso,
  descriviRipetizione,
  emojiCategoria as emojiCategoriaPredefinita,
  formattaDataIso,
  GIORNI_SETTIMANA,
  giornoSettimana,
  nuovaRipetizione,
  oggiIso,
  prossimeOccorrenze,
  raggruppaEventiPerPosto,
  slugCategoria
} from "../utils/eventi";

/*
 * Centro di selezione eventi: per ora si apre solo agli admin, con uno
 * swipe verso sinistra dalla schermata Direct (chat e gruppi). Gli
 * eventi si organizzano per categorie e possono avere piu' ripetizioni
 * personalizzate.
 */

const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

/*
 * Identificativo anonimo salvato nel browser: permette a chi non ha
 * un account di mettere like, dislike e segnalazioni agli eventi.
 */
const CHIAVE_OSPITE_EVENTI = "spotted-ospite-id";

const idOspiteEventi = () => {
  try {
    let valore = window.localStorage.getItem(
      CHIAVE_OSPITE_EVENTI
    );

    if (!/^ospite-[a-z0-9-]{8,64}$/i.test(valore || "")) {
      valore = `ospite-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 12)}`;
      window.localStorage.setItem(
        CHIAVE_OSPITE_EVENTI,
        valore
      );
    }

    return valore;
  } catch (errore) {
    return "";
  }
};

async function chiamaWorkerEventi(percorso, opzioni = {}) {
  const token = await auth.currentUser?.getIdToken();
  const pubblico =
    percorso === "/eventi/dati" ||
    percorso === "/eventi/reazione";

  if (!token && !pubblico) {
    throw new Error("Sessione scaduta: rifai l'accesso.");
  }

  const ospiteId = token ? "" : idOspiteEventi();
  const risposta = await fetch(`${WORKER_URL}${percorso}`, {
    ...opzioni,
    headers: {
      "Content-Type": "application/json",
      ...(ospiteId ? { "X-Ospite-Id": ospiteId } : {}),
      ...(opzioni.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });

  const dati = await risposta.json().catch(() => null);

  if (!risposta.ok || dati?.success === false) {
    throw new Error(
      dati?.error || `Errore (${risposta.status}).`
    );
  }

  return dati || {};
}

const formattaControlloGmail = (iso) => {
  const data = new Date(iso);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const formattaSegnalazione = (iso) => {
  const data = new Date(iso);

  if (Number.isNaN(data.getTime())) return "";

  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const categorieDiEvento = (evento) => {
  const elenco = Array.isArray(evento?.categorie)
    ? evento.categorie
    : [evento?.categoria];

  return [
    ...new Set(
      elenco
        .map((valore) => String(valore || "").trim())
        .filter(Boolean)
    )
  ].slice(0, 2);
};

/*
 * La fonte dell'evento la vede solo l'admin. Per gli altri ruoli il
 * Worker la toglie gia' dalla descrizione; qui si aggiunge solo per
 * l'admin quando la fonte e' salvata a parte.
 */
const descrizioneConFonte = (evento, isAdmin) => {
  const base = String(evento?.descrizione || "").trim();

  if (!isAdmin) return base;

  const fonte = String(evento?.fonte || "").trim();

  if (!fonte || /fonte\s*:/i.test(base)) return base;

  const punto = /[.!?]$/.test(fonte) ? "" : ".";

  return `${base ? `${base} ` : ""}Fonte: ${fonte}${punto}`;
};

const MESI_BREVI = [
  "gen",
  "feb",
  "mar",
  "apr",
  "mag",
  "giu",
  "lug",
  "ago",
  "set",
  "ott",
  "nov",
  "dic"
];

const aggiungiGiorniIso = (iso, giorni) => {
  const data = dataDaIso(iso);

  if (!data) return iso;

  const nuova = new Date(
    data.getFullYear(),
    data.getMonth(),
    data.getDate() + giorni,
    12
  );
  const mese = String(nuova.getMonth() + 1).padStart(2, "0");
  const giorno = String(nuova.getDate()).padStart(2, "0");

  return `${nuova.getFullYear()}-${mese}-${giorno}`;
};

const etichettaGiornoBreve = (iso, oggi) => {
  if (iso === oggi) return "Oggi";
  if (iso === aggiungiGiorniIso(oggi, 1)) return "Domani";

  const data = dataDaIso(iso);

  if (!data) return iso;

  return `${data.getDate()} ${MESI_BREVI[data.getMonth()]}`;
};

const eventoNelGiorno = (evento, giorno) =>
  prossimeOccorrenze(evento, giorno, 1)[0] === giorno;

const eventoVuoto = (categoria) => ({
  titolo: "",
  categorie: categoria ? [categoria] : [],
  data: oggiIso(),
  ora: "",
  oraFine: "",
  prezzo: "",
  luogo: "",
  luogoLat: null,
  luogoLon: null,
  luogoVerificato: false,
  descrizione: "",
  ripetizioni: [],
  assegnaA: ""
});

const numeroCoordinate = (valore) => {
  if (valore === null || valore === undefined || valore === "") {
    return null;
  }

  const numero = Number(valore);
  return Number.isFinite(numero) ? numero : null;
};

/*
 * Indirizzi: si cercano su Photon e Nominatim (OpenStreetMap), senza
 * chiave e con i risultati vicini a Bologna in cima. Si accetta anche
 * solo il nome del posto: il suggerimento mostra il nome con la via.
 * Si salva solo un indirizzo scelto dall'elenco, con le sue coordinate.
 */
const PHOTON_URL = "https://photon.komoot.io/api/";
const PHOTON_REVERSE_URL = "https://photon.komoot.io/reverse";
const NOMINATIM_SEARCH_URL =
  "https://nominatim.openstreetmap.org/search";
const BOLOGNA_CENTRO = { lat: 44.4949, lon: 11.3426 };
const BBOX_BOLOGNA = "10.95,44.1,11.95,44.9";
const VIEWBOX_BOLOGNA = "10.95,44.95,11.95,44.1";
const DISTANZA_MASSIMA_BOLOGNA_KM = 45;
const cacheRisultatiIndirizzi = new Map();
const cacheVieReverse = new Map();

const testoNormalizzato = (valore) =>
  String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const distanzaDaBolognaKm = (lat, lon) => {
  const dLat = (lat - BOLOGNA_CENTRO.lat) * 111;
  const dLon =
    (lon - BOLOGNA_CENTRO.lon) *
    111 *
    Math.cos((BOLOGNA_CENTRO.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
};

const voceIndirizzo = ({
  etichetta,
  lat,
  lon,
  chiave,
  nome = "",
  via = "",
  citta = "",
  postcode = ""
}) => ({
  etichetta,
  lat,
  lon,
  chiave,
  nome,
  via,
  citta,
  postcode,
  haVia: Boolean(via)
});

const formattaIndirizzoPhoton = (feature) => {
  const p = feature?.properties || {};
  const via = [p.street, p.housenumber]
    .map((valore) => String(valore || "").trim())
    .filter(Boolean)
    .join(" ");
  const nome = String(p.name || "").trim();
  const citta = String(p.city || p.town || p.village || p.county || "").trim();
  const parti = [];

  if (
    nome &&
    nome.toLowerCase() !== via.toLowerCase() &&
    nome.toLowerCase() !== citta.toLowerCase()
  ) {
    parti.push(nome);
  }

  if (via) parti.push(via);
  if (parti.length === 0) parti.push(nome || citta || "Indirizzo");

  const localita = [String(p.postcode || "").trim(), citta]
    .filter(Boolean)
    .join(" ");

  if (localita) parti.push(localita);

  return {
    etichetta: parti.join(", ").slice(0, 120),
    nome,
    via,
    citta,
    postcode: String(p.postcode || "").trim()
  };
};

const formattaIndirizzoNominatim = (elemento) => {
  const a = elemento?.address || {};
  const viaBase =
    a.road || a.pedestrian || a.footway || a.cycleway || a.path || "";
  const via = [viaBase, a.house_number]
    .map((valore) => String(valore || "").trim())
    .filter(Boolean)
    .join(" ");
  const nome = String(
    elemento?.name ||
      a.amenity ||
      a.tourism ||
      a.leisure ||
      a.shop ||
      a.building ||
      ""
  ).trim();
  const citta = String(
    a.city || a.town || a.village || a.municipality || ""
  ).trim();
  const parti = [];

  if (
    nome &&
    nome.toLowerCase() !== via.toLowerCase() &&
    nome.toLowerCase() !== citta.toLowerCase()
  ) {
    parti.push(nome);
  }

  if (via) parti.push(via);

  if (parti.length === 0) {
    const display = String(elemento?.display_name || "")
      .split(",")
      .slice(0, 3)
      .join(", ")
      .trim();

    if (display) parti.push(display);
  }

  if (parti.length === 0) parti.push(nome || citta || "Indirizzo");

  const localita = [String(a.postcode || "").trim(), citta]
    .filter(Boolean)
    .join(" ");

  if (localita) parti.push(localita);

  return {
    etichetta: parti.join(", ").slice(0, 120),
    nome,
    via,
    citta,
    postcode: String(a.postcode || "").trim()
  };
};

const cercaPhoton = async (testo) => {
  const base = {
    q: testo,
    limit: "8",
    lat: String(BOLOGNA_CENTRO.lat),
    lon: String(BOLOGNA_CENTRO.lon)
  };
  const leggi = async (parametri) => {
    const risposta = await fetch(
      `${PHOTON_URL}?${new URLSearchParams(parametri)}`
    );

    if (!risposta.ok) {
      throw new Error(`Errore Photon ${risposta.status}`);
    }

    const dati = await risposta.json();
    return Array.isArray(dati?.features) ? dati.features : [];
  };
  let features = await leggi({
    ...base,
    bbox: BBOX_BOLOGNA
  });

  if (features.length === 0) {
    features = await leggi(base);
  }

  return features
    .map((feature) => {
      const coordinate = feature?.geometry?.coordinates || [];
      const formattato = formattaIndirizzoPhoton(feature);
      const lat = Number(coordinate[1]);
      const lon = Number(coordinate[0]);

      return voceIndirizzo({
        ...formattato,
        lat,
        lon,
        chiave: `photon/${feature?.properties?.osm_type || ""}/${
          feature?.properties?.osm_id || ""
        }`
      });
    })
    .filter(
      (voce) =>
        voce.etichetta &&
        Number.isFinite(voce.lat) &&
        Number.isFinite(voce.lon)
    );
};

const cercaNominatim = async (testo) => {
  const parametri = new URLSearchParams({
    q: testo,
    format: "jsonv2",
    addressdetails: "1",
    limit: "8",
    "accept-language": "it",
    viewbox: VIEWBOX_BOLOGNA,
    bounded: "1"
  });
  const risposta = await fetch(
    `${NOMINATIM_SEARCH_URL}?${parametri}`,
    { headers: { "Accept-Language": "it" } }
  );

  if (!risposta.ok) {
    throw new Error(`Errore Nominatim ${risposta.status}`);
  }

  const dati = await risposta.json();

  return (Array.isArray(dati) ? dati : [])
    .map((elemento) => {
      const lat = Number(elemento?.lat);
      const lon = Number(elemento?.lon);
      const formattato = formattaIndirizzoNominatim(elemento);

      return voceIndirizzo({
        ...formattato,
        lat,
        lon,
        chiave: `nominatim/${elemento?.osm_type || ""}/${
          elemento?.osm_id || ""
        }`
      });
    })
    .filter(
      (voce) =>
        voce.etichetta &&
        Number.isFinite(voce.lat) &&
        Number.isFinite(voce.lon)
    );
};

/*
 * Per i luoghi senza via (parchi, piazze) cerca la via più vicina:
 * il suggerimento mostra il nome del posto insieme alla via.
 */
const viaDaReverse = async (lat, lon) => {
  const chiave = `${lat.toFixed(4)},${lon.toFixed(4)}`;

  if (cacheVieReverse.has(chiave)) {
    return cacheVieReverse.get(chiave);
  }

  try {
    const parametri = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      limit: "5"
    });
    const risposta = await fetch(
      `${PHOTON_REVERSE_URL}?${parametri}`
    );

    if (!risposta.ok) {
      return null;
    }

    const dati = await risposta.json();
    const features = Array.isArray(dati?.features)
      ? dati.features
      : [];
    let risultato = null;

    for (const feature of features) {
      const p = feature?.properties || {};
      let via = [p.street, p.housenumber]
        .map((valore) => String(valore || "").trim())
        .filter(Boolean)
        .join(" ");

      /* Per le vie Photon mette il nome in name, non in street. */
      if (!via && p.osm_key === "highway" && p.name) {
        via = String(p.name).trim();
      }

      if (!via) continue;

      risultato = {
        via,
        citta: String(
          p.city || p.town || p.village || p.county || ""
        ).trim(),
        postcode: String(p.postcode || "").trim()
      };
      break;
    }

    cacheVieReverse.set(chiave, risultato);
    return risultato;
  } catch (errore) {
    return null;
  }
};

const arricchisciConVia = async (risultati) => {
  const mancanti = risultati
    .filter((voce) => !voce.haVia && voce.nome)
    .slice(0, 2);

  for (const voce of mancanti) {
    const info = await viaDaReverse(voce.lat, voce.lon);

    if (!info) continue;

    voce.via = info.via;
    voce.haVia = true;
    voce.citta = voce.citta || info.citta;
    voce.postcode = voce.postcode || info.postcode;
    const localita = [voce.postcode, voce.citta]
      .filter(Boolean)
      .join(" ");
    voce.etichetta = [voce.nome, voce.via, localita]
      .filter(Boolean)
      .join(", ")
      .slice(0, 120);
  }

  return risultati;
};

const cercaIndirizzi = async (testo, numeroRichiesta, richiestaCorrente) => {
  const chiaveCache = testoNormalizzato(testo);
  const inCache = cacheRisultatiIndirizzi.get(chiaveCache);

  if (inCache && Date.now() - inCache.tempo < 5 * 60 * 1000) {
    return inCache.voci;
  }

  let vociPhoton = [];
  let errorePhoton = null;
  let erroreNominatim = null;

  try {
    vociPhoton = await cercaPhoton(testo);
  } catch (errore) {
    errorePhoton = errore;
  }

  if (numeroRichiesta !== richiestaCorrente.current) return [];

  const valide = (voci) =>
    voci
      .map((voce) => ({
        ...voce,
        distanza: distanzaDaBolognaKm(voce.lat, voce.lon)
      }))
      .filter(
        (voce) => voce.distanza <= DISTANZA_MASSIMA_BOLOGNA_KM
      )
      .sort((prima, seconda) => prima.distanza - seconda.distanza);

  let grezzi = valide(vociPhoton);
  let vociNominatim = [];

  /*
   * Nominatim si usa solo quando Photon trova poco o niente, per
   * rispettare il limite di richieste del servizio pubblico.
   */
  if (grezzi.length < 2) {
    try {
      vociNominatim = await cercaNominatim(testo);
    } catch (errore) {
      erroreNominatim = errore;
    }

    if (numeroRichiesta !== richiestaCorrente.current) return [];

    grezzi = valide([
      ...vociPhoton,
      ...vociNominatim
    ]);
  }

  if (errorePhoton && erroreNominatim) {
    throw new Error("Ricerca indirizzo non disponibile.");
  }

  const visti = new Set();
  const risultati = [];

  grezzi.forEach((voce) => {
    const chiaveTesto = testoNormalizzato(voce.etichetta);
    const vicino = risultati.some(
      (altra) =>
        Math.abs(altra.lat - voce.lat) < 0.0006 &&
        Math.abs(altra.lon - voce.lon) < 0.0006
    );

    if (visti.has(chiaveTesto) || vicino) return;

    visti.add(chiaveTesto);
    risultati.push(voce);
  });

  const elenco = risultati.slice(0, 8);

  await arricchisciConVia(elenco);

  if (numeroRichiesta !== richiestaCorrente.current) return [];

  cacheRisultatiIndirizzi.set(chiaveCache, {
    tempo: Date.now(),
    voci: elenco
  });

  return elenco;
};

function CampoIndirizzo({
  valore,
  verificato,
  onCambia,
  onSeleziona
}) {
  const [suggerimenti, setSuggerimenti] = useState([]);
  const [cercando, setCercando] = useState(false);
  const [aperto, setAperto] = useState(false);
  const [evidenziato, setEvidenziato] = useState(-1);
  const [erroreRicerca, setErroreRicerca] = useState("");
  const richiestaCorrente = useRef(0);

  useEffect(() => {
    const testo = String(valore || "").trim();

    if (testo.length < 3 || verificato) {
      richiestaCorrente.current += 1;
      setSuggerimenti([]);
      setCercando(false);
      setAperto(false);
      setEvidenziato(-1);
      setErroreRicerca("");
      return undefined;
    }

    const numeroRichiesta = richiestaCorrente.current + 1;
    richiestaCorrente.current = numeroRichiesta;
    setCercando(true);
    setErroreRicerca("");
    setSuggerimenti([]);
    setAperto(false);

    const timer = window.setTimeout(async () => {
      try {
        const risultati = await cercaIndirizzi(
          testo,
          numeroRichiesta,
          richiestaCorrente
        );

        if (numeroRichiesta !== richiestaCorrente.current) return;

        setSuggerimenti(risultati);
        setAperto(true);
        setEvidenziato(-1);
      } catch (errore) {
        if (numeroRichiesta !== richiestaCorrente.current) return;

        console.warn("Ricerca indirizzo non riuscita:", errore);
        setSuggerimenti([]);
        setErroreRicerca(
          "Ricerca indirizzo non disponibile. Controlla la connessione e riprova."
        );
        setAperto(true);
      } finally {
        if (numeroRichiesta === richiestaCorrente.current) {
          setCercando(false);
        }
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [valore, verificato]);

  const scegli = (voce) => {
    setSuggerimenti([]);
    setAperto(false);
    setEvidenziato(-1);
    onSeleziona(voce);
  };

  const gestisciTasto = (evento) => {
    if (!aperto || suggerimenti.length === 0) return;

    if (evento.key === "ArrowDown") {
      evento.preventDefault();
      setEvidenziato(
        (indice) => (indice + 1) % suggerimenti.length
      );
    } else if (evento.key === "ArrowUp") {
      evento.preventDefault();
      setEvidenziato((indice) =>
        indice <= 0 ? suggerimenti.length - 1 : indice - 1
      );
    } else if (evento.key === "Enter") {
      const scelta = suggerimenti[evidenziato] || suggerimenti[0];

      if (scelta) {
        evento.preventDefault();
        scegli(scelta);
      }
    } else if (evento.key === "Escape") {
      setAperto(false);
    }
  };

  const testo = String(valore || "").trim();
  const mostraElenco =
    aperto &&
    (suggerimenti.length > 0 ||
      erroreRicerca ||
      (!cercando && testo.length >= 3));

  return (
    <div className="eventi-campo eventi-campo-indirizzo is-largo">
      <label htmlFor="evento-luogo">Luogo</label>

      <div className="eventi-indirizzo-box">
        <input
          id="evento-luogo"
          type="text"
          value={valore}
          onChange={(evento) => onCambia(evento.target.value)}
          onFocus={() => {
            if (suggerimenti.length > 0 && !verificato) {
              setAperto(true);
            }
          }}
          onBlur={() =>
            window.setTimeout(() => setAperto(false), 250)
          }
          onKeyDown={gestisciTasto}
          placeholder="Scrivi il nome del luogo o la via, es. Montagnola o Via Indipendenza 1, Bologna"
          maxLength={120}
          autoComplete="off"
          role="combobox"
          aria-expanded={mostraElenco}
          aria-autocomplete="list"
          aria-controls="evento-luogo-suggerimenti"
        />

        {cercando && (
          <span className="eventi-indirizzo-cerca">
            Cerco...
          </span>
        )}

        {mostraElenco && (
          <div
            id="evento-luogo-suggerimenti"
            className="eventi-indirizzo-suggerimenti"
            role="listbox"
          >
            {erroreRicerca && (
              <p className="eventi-indirizzo-vuoto">
                {erroreRicerca}
              </p>
            )}

            {!erroreRicerca && suggerimenti.length === 0 && (
              <p className="eventi-indirizzo-vuoto">
                Nessun luogo trovato. Scrivi il nome del posto o la
                via con il comune, per esempio «Montagnola,
                Bologna».
              </p>
            )}

            {suggerimenti.map((voce, indice) => (
              <button
                key={`${voce.chiave}-${indice}`}
                type="button"
                role="option"
                aria-selected={indice === evidenziato}
                className={`eventi-indirizzo-opzione${
                  indice === evidenziato ? " is-evidenziata" : ""
                }`}
                onPointerDown={(evento) => {
                  evento.preventDefault();
                  scegli(voce);
                }}
              >
                📍 {voce.etichetta}
              </button>
            ))}
          </div>
        )}
      </div>

      {verificato ? (
        <span className="eventi-indirizzo-ok">
          ✓ Indirizzo verificato
        </span>
      ) : testo ? (
        <span className="eventi-indirizzo-avviso">
          Scegli un indirizzo dall'elenco per verificarlo.
        </span>
      ) : null}
    </div>
  );
}

/*
 * Fila che scorre in orizzontale: mostra una freccia a destra o a
 * sinistra quando ci sono altre voci da vedere. Toccando la freccia
 * la fila scorre di un pezzo.
 */
function FilaScorrevole({
  className = "",
  children,
  ...attributi
}) {
  const nodoRef = useRef(null);
  const [frecce, setFrecce] = useState({
    sinistra: false,
    destra: false
  });

  const aggiorna = useCallback(() => {
    const nodo = nodoRef.current;

    if (!nodo) return;

    const sinistra = nodo.scrollLeft > 6;
    const destra =
      nodo.scrollLeft + nodo.clientWidth <
      nodo.scrollWidth - 6;

    setFrecce((precedenti) =>
      precedenti.sinistra === sinistra &&
      precedenti.destra === destra
        ? precedenti
        : { sinistra, destra }
    );
  }, []);

  useEffect(() => {
    const nodo = nodoRef.current;

    if (!nodo) return undefined;

    aggiorna();
    nodo.addEventListener("scroll", aggiorna, {
      passive: true
    });

    let osservatore = null;

    if (typeof ResizeObserver !== "undefined") {
      osservatore = new ResizeObserver(aggiorna);
      osservatore.observe(nodo);
    }

    window.addEventListener("resize", aggiorna);

    return () => {
      nodo.removeEventListener("scroll", aggiorna);
      window.removeEventListener("resize", aggiorna);
      osservatore?.disconnect();
    };
  }, [aggiorna]);

  useEffect(() => {
    aggiorna();
  });

  const scorri = (direzione) => {
    const nodo = nodoRef.current;

    if (!nodo) return;

    nodo.scrollBy({
      left:
        direzione *
        Math.max(180, Math.round(nodo.clientWidth * 0.75)),
      behavior: "smooth"
    });
  };

  return (
    <div className="eventi-fila-wrap">
      {frecce.sinistra && (
        <button
          type="button"
          className="eventi-freccia is-sinistra"
          aria-label="Scorri a sinistra"
          onClick={() => scorri(-1)}
        >
          ‹
        </button>
      )}

      <div
        ref={nodoRef}
        className={className}
        {...attributi}
      >
        {children}
      </div>

      {frecce.destra && (
        <button
          type="button"
          className="eventi-freccia is-destra"
          aria-label="Scorri a destra"
          onClick={() => scorri(1)}
        >
          ›
        </button>
      )}
    </div>
  );
}

function CentroEventi({
  ruolo = "admin",
  utente = {},
  onRichiediAccesso = null,
  onPropostaCreata = null,
  navDesktop = null
}) {
  const isAdmin = ruolo === "admin";
  const puoApprovare = isAdmin || ruolo === "moderatore";
  const puoCollaborare = ruolo === "collaboratore";
  const puoCreare = isAdmin || puoCollaborare;
  const ospite = !utente?.uid;
  const puoModificareEvento = (evento) =>
    isAdmin ||
    (puoCollaborare &&
      Boolean(utente?.uid) &&
      evento?.autoreId === utente.uid);
  const puoEliminareEvento = (evento) =>
    puoModificareEvento(evento) ||
    (ruolo === "moderatore" && evento?.stato === "inAttesa");
  const etichettaRuolo = ospite
    ? "ospite"
    : isAdmin
    ? "admin"
    : ruolo === "moderatore"
    ? "moderatore"
    : ruolo === "collaboratore"
    ? "collaboratore"
    : "utente";

  const [eventi, setEventi] = useState([]);
  const [proposteCommunity, setProposteCommunity] = useState([]);
  const [categorieCustom, setCategorieCustom] = useState([]);
  const [categorieEliminate, setCategorieEliminate] = useState([]);
  const [caricamento, setCaricamento] = useState(true);
  const [mappaPronta, setMappaPronta] = useState(false);
  const [errore, setErrore] = useState("");

  const [importando, setImportando] = useState(false);
  const [esitoImport, setEsitoImport] = useState("");
  const [erroreImport, setErroreImport] = useState("");

  const [urlBrowser, setUrlBrowser] = useState("");
  const [fraseBrowser, setFraseBrowser] = useState("");
  const [importandoBrowser, setImportandoBrowser] = useState(false);
  const [esitoBrowser, setEsitoBrowser] = useState("");
  const [erroreBrowser, setErroreBrowser] = useState("");

  const [mittenti, setMittenti] = useState([]);
  const [nuovoMittente, setNuovoMittente] = useState("");
  const [salvandoMittente, setSalvandoMittente] =
    useState(false);
  const [giorniGmail, setGiorniGmail] = useState(7);
  const [ultimoControlloGmail, setUltimoControlloGmail] =
    useState("");
  const [ultimoEsitoGmail, setUltimoEsitoGmail] =
    useState("");
  const [gmailCollegato, setGmailCollegato] = useState(null);

  const [frasiIa, setFrasiIa] = useState("");
  const [salvandoFrasi, setSalvandoFrasi] = useState(false);
  const [esitoFrasi, setEsitoFrasi] = useState("");
  const [erroreFrasi, setErroreFrasi] = useState("");

  const [cartellaDrive, setCartellaDrive] = useState("");
  const [salvandoCartella, setSalvandoCartella] =
    useState(false);
  const [esitoCartella, setEsitoCartella] = useState("");
  const [erroreCartella, setErroreCartella] = useState("");
  const [controllandoDrive, setControllandoDrive] =
    useState(false);
  const [esitoDrive, setEsitoDrive] = useState("");
  const [erroreDrive, setErroreDrive] = useState("");
  const [ultimoControlloDrive, setUltimoControlloDrive] =
    useState("");
  const [ultimoEsitoDrive, setUltimoEsitoDrive] =
    useState("");

  const [categoriaAttiva, setCategoriaAttiva] =
    useState("tutte");
  const [giornoAttivo, setGiornoAttivo] = useState(() =>
    oggiIso()
  );
  const [reazioneInCorso, setReazioneInCorso] =
    useState("");
  const [modificheCategorie, setModificheCategorie] =
    useState({});
  const [salvandoCategoria, setSalvandoCategoria] =
    useState("");
  const [erroreCategorieModifica, setErroreCategorieModifica] =
    useState("");
  const [mostraNuovaCategoria, setMostraNuovaCategoria] =
    useState(false);
  const [nuovaCategoria, setNuovaCategoria] = useState("");
  const [erroreCategoria, setErroreCategoria] =
    useState("");

  const [eventoInModifica, setEventoInModifica] =
    useState(null);
  const [eventoDaMostrareSullaMappa, setEventoDaMostrareSullaMappa] =
    useState(null);
  const mappaSezioneRef = useRef(null);
  const nonceMappaRef = useRef(0);
  const [form, setForm] = useState(eventoVuoto(""));
  const [erroreForm, setErroreForm] = useState("");
  const [salvataggio, setSalvataggio] = useState(false);
  const [azioneMassiva, setAzioneMassiva] = useState("");

  const [collaboratori, setCollaboratori] = useState([]);
  const [ricercaEventi, setRicercaEventi] = useState("");
  const [approvazioneDrive, setApprovazioneDrive] = useState(false);
  const [
    approvazioneCollaboratori,
    setApprovazioneCollaboratori
  ] = useState(false);
  const [salvandoApprovazione, setSalvandoApprovazione] =
    useState("");
  const [erroreApprovazione, setErroreApprovazione] = useState("");
  const [segnalazioneEvento, setSegnalazioneEvento] =
    useState(null);
  const [salvandoSegnalazione, setSalvandoSegnalazione] =
    useState(false);
  const [erroreSegnalazione, setErroreSegnalazione] =
    useState("");
  const [propostaEvento, setPropostaEvento] = useState(null);
  const [propostaTesto, setPropostaTesto] = useState("");
  const [propostaLike, setPropostaLike] = useState(10);
  const [propostaInCorso, setPropostaInCorso] = useState(false);
  const [propostaErrore, setPropostaErrore] = useState("");
  const [immaginiAperte, setImmaginiAperte] = useState(false);
  const [popupRegistrazione, setPopupRegistrazione] =
    useState(false);
  const [eventoCalendario, setEventoCalendario] =
    useState(null);
  const [calendarioInCorso, setCalendarioInCorso] =
    useState("");
  const [calendarioErrore, setCalendarioErrore] =
    useState("");
  const [calendarioEsito, setCalendarioEsito] =
    useState("");

  /* Dopo l'accesso il popup di registrazione non serve piu'. */
  useEffect(() => {
    if (utente?.uid) setPopupRegistrazione(false);
  }, [utente?.uid]);

  const mostraEventoSullaMappa = (evento) => {
    if (!evento?.id) return;

    nonceMappaRef.current += 1;
    setEventoDaMostrareSullaMappa({
      id: evento.id,
      nonce: nonceMappaRef.current
    });
  };

  /*
   * Tocco su un segnaposto della mappa: la fila in basso scorre
   * fino alla scheda dell'evento selezionato.
   */
  const scorriListaAllEvento = (evento) => {
    if (!evento?.id) return;

    const lista = document.querySelector(
      ".eventi-sovrapposta.is-bassa .eventi-lista"
    );

    if (!lista) return;

    const idEvento = String(evento.id);
    const scheda = Array.from(
      lista.querySelectorAll("[data-evento-id]")
    ).find((nodo) => nodo.dataset?.eventoId === idEvento);

    if (!scheda) return;

    const elencoGruppo = scheda.closest(".evento-gruppo-lista");

    if (elencoGruppo) {
      elencoGruppo.scrollTo({
        top: Math.max(
          0,
          scheda.offsetTop -
            Math.max(
              0,
              (elencoGruppo.clientHeight -
                scheda.offsetHeight) /
                2
            )
        ),
        behavior: "smooth"
      });
    }

    const schedaEsterna =
      scheda.closest(".evento-card-gruppo") || scheda;
    const sinistra = Math.max(
      0,
      schedaEsterna.offsetLeft -
        Math.max(
          0,
          (lista.clientWidth - schedaEsterna.offsetWidth) / 2
        )
    );

    lista.scrollTo({ left: sinistra, behavior: "smooth" });
  };

  const geocodificaInSfondoRef = useRef(false);
  const avviaGeocodificaRef = useRef(null);

  const caricaDati = useCallback(async (opzioni = {}) => {
    const silenziosa = Boolean(opzioni?.silenziosa);

    if (!silenziosa) setCaricamento(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/dati"
      );
      const listaCategorie = (
        Array.isArray(dati.categorie) ? dati.categorie : []
      )
        .filter((categoria) => categoria.nome)
        .map((categoria) => ({
          id: categoria.id,
          nome: String(categoria.nome),
          emoji:
            typeof categoria.emoji === "string"
              ? categoria.emoji
              : "",
          createdAt: categoria.createdAt || ""
        }));

      listaCategorie.sort(
        (a, b) =>
          String(a.createdAt).localeCompare(
            String(b.createdAt)
          ) || a.nome.localeCompare(b.nome, "it")
      );

      const listaEventi = (
        Array.isArray(dati.eventi) ? dati.eventi : []
      ).map((evento) => ({ ...evento }));

      setCategorieEliminate(
        (Array.isArray(dati.categorieEliminate)
          ? dati.categorieEliminate
          : []
        ).map((id) => String(id || ""))
      );
      setCategorieCustom(listaCategorie);
      setEventi(listaEventi);
      setProposteCommunity(
        (Array.isArray(dati.proposteCommunity)
          ? dati.proposteCommunity
          : []
        )
          .map((proposta) => ({
            id: String(proposta?.id || ""),
            titolo: String(
              proposta?.titolo || "Proposta gruppo"
            ),
            descrizione: String(proposta?.descrizione || ""),
            luogo: String(proposta?.luogo || ""),
            luogoLat: numeroCoordinate(proposta?.luogoLat),
            luogoLon: numeroCoordinate(proposta?.luogoLon),
            community: true
          }))
          .filter(
            (proposta) =>
              proposta.id &&
              proposta.luogo &&
              proposta.luogoLat !== null &&
              proposta.luogoLon !== null
          )
      );
      setCollaboratori(
        Array.isArray(dati.collaboratori)
          ? dati.collaboratori
          : []
      );
      setErrore("");

      const mancanoCoordinate = listaEventi.some((evento) => {
        const luogoTesto = String(evento.luogo || "").trim();
        const haCoordinate =
          numeroCoordinate(evento.luogoLat) !== null &&
          numeroCoordinate(evento.luogoLon) !== null;

        return (
          !haCoordinate &&
          luogoTesto.length >= 3 &&
          String(evento.luogoNonTrovato || "").trim() !==
            luogoTesto
        );
      });

      if (
        isAdmin &&
        !silenziosa &&
        mancanoCoordinate &&
        !geocodificaInSfondoRef.current
      ) {
        avviaGeocodificaRef.current?.();
      }
    } catch (erroreCaricamento) {
      console.error(
        "Errore nel caricamento del centro eventi:",
        erroreCaricamento
      );

      if (!silenziosa) {
        setErrore(
          "Non è stato possibile caricare gli eventi. Controlla la connessione e riprova."
        );
      }
    } finally {
      if (!silenziosa) setCaricamento(false);
    }
  }, [isAdmin]);

  /*
   * Salva in background le coordinate degli eventi che non le hanno:
   * dopo, la mappa li mostra subito senza cercarli a ogni apertura.
   */
  const avviaGeocodificaInSfondo = useCallback(async () => {
    if (geocodificaInSfondoRef.current) return;

    geocodificaInSfondoRef.current = true;

    try {
      for (let giro = 0; giro < 40; giro += 1) {
        const esito = await chiamaWorkerEventi(
          "/eventi/geocodifica",
          {
            method: "POST",
            body: JSON.stringify({ limite: 20 })
          }
        );
        const aggiornati = Array.isArray(
          esito?.dettagli?.aggiornati
        )
          ? esito.dettagli.aggiornati
          : [];
        const nonTrovati = Array.isArray(
          esito?.dettagli?.nonTrovati
        )
          ? esito.dettagli.nonTrovati
          : [];

        if (aggiornati.length > 0 || nonTrovati.length > 0) {
          setEventi((precedenti) =>
            precedenti.map((evento) => {
              const trovato = aggiornati.find(
                (voce) => voce.id === evento.id
              );

              if (trovato) {
                return {
                  ...evento,
                  luogoLat: trovato.lat,
                  luogoLon: trovato.lon,
                  luogoNonTrovato: ""
                };
              }

              const mancato = nonTrovati.find(
                (voce) => voce.id === evento.id
              );

              if (mancato) {
                return {
                  ...evento,
                  luogoLat:
                    numeroCoordinate(mancato.lat) ?? evento.luogoLat,
                  luogoLon:
                    numeroCoordinate(mancato.lon) ?? evento.luogoLon,
                  luogoNonTrovato: String(
                    mancato.luogo || evento.luogo || ""
                  ).slice(0, 200)
                };
              }

              return evento;
            })
          );
        }

        if (Number(esito?.rimasti) <= 0) break;
        if (aggiornati.length + nonTrovati.length === 0) {
          break;
        }
      }
    } catch (erroreGeocodifica) {
      console.warn(
        "Coordinate degli eventi non aggiornate:",
        erroreGeocodifica.message
      );
    } finally {
      geocodificaInSfondoRef.current = false;
    }
  }, []);

  useEffect(() => {
    avviaGeocodificaRef.current = avviaGeocodificaInSfondo;
  }, [avviaGeocodificaInSfondo]);

  useEffect(() => {
    caricaDati();
  }, [caricaDati]);

  /*
   * Aggiornamento silenzioso ogni 10 secondi: le segnalazioni con
   * motivazione e le reazioni compaiono sugli eventi in tempo reale.
   */
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        caricaDati({ silenziosa: true });
      }
    }, 10000);

    return () => window.clearInterval(timer);
  }, [caricaDati]);

  const caricaConfigGmail = useCallback(async () => {
    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail"
      );

      setMittenti(
        Array.isArray(dati.mittenti) ? dati.mittenti : []
      );
      setUltimoControlloGmail(dati.ultimoControllo || "");
      setUltimoEsitoGmail(dati.ultimoEsito || "");
      setGmailCollegato(
        typeof dati.gmailCollegato === "boolean"
          ? dati.gmailCollegato
          : null
      );
      setFrasiIa(dati.istruzioni || "");
      setCartellaDrive(dati.cartellaDrive || "");
      setUltimoControlloDrive(
        dati.ultimoControlloDrive || ""
      );
            setUltimoEsitoDrive(
        dati.ultimoEsitoDrive || ""
      );
      setApprovazioneDrive(
        Boolean(dati.approvazioneAutomaticaDrive)
      );
      setApprovazioneCollaboratori(
        Boolean(dati.approvazioneAutomaticaCollaboratori)
      );
    } catch (erroreConfig) {
      console.warn(
        "Configurazione Gmail non letta:",
        erroreConfig.message
      );
    }
  }, []);

  useEffect(() => {
    if (isAdmin) caricaConfigGmail();
  }, [caricaConfigGmail, isAdmin]);

  const cambiaApprovazioneEventi = async (quale) => {
    if (salvandoApprovazione) return;

    setErroreApprovazione("");
    setSalvandoApprovazione(quale);

    const nuovoValore =
      quale === "drive"
        ? !approvazioneDrive
        : !approvazioneCollaboratori;
    const corpo =
      quale === "drive"
        ? { approvazioneAutomaticaDrive: nuovoValore }
        : { approvazioneAutomaticaCollaboratori: nuovoValore };

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail/config",
        {
          method: "POST",
          body: JSON.stringify(corpo)
        }
      );

      setApprovazioneDrive(
        Boolean(dati.approvazioneAutomaticaDrive)
      );
      setApprovazioneCollaboratori(
        Boolean(dati.approvazioneAutomaticaCollaboratori)
      );
    } catch (erroreApprovazioneEventi) {
      console.error(
        "Errore nel salvataggio dell'approvazione automatica:",
        erroreApprovazioneEventi
      );
      setErroreApprovazione(
        "Non è stato possibile salvare l'impostazione. Riprova."
      );
    } finally {
      setSalvandoApprovazione("");
    }
  };

  const categorie = useMemo(() => {
    const eliminate = new Set(categorieEliminate);
    const customAttive = categorieCustom.filter(
      (categoria) => !eliminate.has(categoria.id)
    );
    const customById = new Map(
      customAttive.map((categoria) => [
        categoria.id,
        categoria
      ])
    );
    const elenco = [];

    CATEGORIE_PREDEFINITE.forEach((categoria) => {
      if (eliminate.has(categoria.id)) return;

      const personalizzata = customById.get(categoria.id);
      customById.delete(categoria.id);
      elenco.push({
        ...categoria,
        nome: personalizzata?.nome || categoria.nome,
        emoji:
          personalizzata?.emoji || categoria.emoji,
        predefinita: true
      });
    });

    customById.forEach((categoria) => {
      elenco.push({
        id: categoria.id,
        nome: categoria.nome,
        emoji: categoria.emoji || "📍",
        predefinita: false
      });
    });

    return elenco;
  }, [categorieCustom, categorieEliminate]);

  const nomiCategorie = useMemo(() => {
    const mappa = new Map();
    categorie.forEach((categoria) => {
      mappa.set(categoria.id, categoria.nome);
    });
    return mappa;
  }, [categorie]);

  const nomeCategoria = useCallback(
    (id) => nomiCategorie.get(id) || "Senza categoria",
    [nomiCategorie]
  );

  const emojiCategorie = useMemo(() => {
    const mappa = new Map();

    categorie.forEach((categoria) => {
      mappa.set(categoria.id, categoria.emoji || "📍");
    });

    return mappa;
  }, [categorie]);

  const emojiPerCategoria = useCallback(
    (id) =>
      emojiCategorie.get(id) ||
      emojiCategoriaPredefinita(id),
    [emojiCategorie]
  );

  const oggiCorrente = oggiIso();

  /*
   * I due filtri si aggiornano a vicenda: il numero delle categorie
   * e' quello degli eventi del giorno scelto, il numero dei giorni e'
   * quello degli eventi della categoria scelta.
   */
  const eventiDellaCategoria = useMemo(
    () =>
      categoriaAttiva === "tutte"
        ? eventi
        : eventi.filter((evento) =>
            categorieDiEvento(evento).includes(categoriaAttiva)
          ),
    [eventi, categoriaAttiva]
  );

  const eventiDelGiorno = useMemo(
    () =>
      eventi.filter((evento) =>
        eventoNelGiorno(evento, giornoAttivo)
      ),
    [eventi, giornoAttivo]
  );

  const conteggioPerCategoria = useMemo(() => {
    const conteggi = new Map();

    eventiDelGiorno.forEach((evento) => {
      categorieDiEvento(evento).forEach((chiave) => {
        conteggi.set(chiave, (conteggi.get(chiave) || 0) + 1);
      });
    });

    return conteggi;
  }, [eventiDelGiorno]);

  const { giorniDisponibili, conteggioGiorni } = useMemo(() => {
    const tuttiIGiorni = new Set();

    eventi.forEach((evento) => {
      prossimeOccorrenze(evento, oggiCorrente, 8).forEach((iso) => {
        if (iso) tuttiIGiorni.add(iso);
      });
    });

    tuttiIGiorni.add(oggiCorrente);
    tuttiIGiorni.add(aggiungiGiorniIso(oggiCorrente, 1));

    const giorni = [...tuttiIGiorni].sort().slice(0, 20);
    const mappa = new Map();

    eventiDellaCategoria.forEach((evento) => {
      prossimeOccorrenze(evento, oggiCorrente, 8).forEach((iso) => {
        if (!iso) return;
        if (!mappa.has(iso)) mappa.set(iso, new Set());
        mappa.get(iso).add(evento.id);
      });
    });

    const conteggi = new Map();

    giorni.forEach((iso) =>
      conteggi.set(iso, mappa.get(iso)?.size || 0)
    );

    return { giorniDisponibili: giorni, conteggioGiorni: conteggi };
  }, [eventi, eventiDellaCategoria, oggiCorrente]);

  const testoRicercaEventi = ricercaEventi.trim().toLowerCase();

  const eventiFiltrati = useMemo(() => {
    /*
     * Giorno, categoria e ricerca valgono sempre insieme: anche con
     * una ricerca scritta, la mappa mostra solo gli eventi del giorno
     * scelto e della categoria scelta.
     */
    const base = eventi.filter((evento) => {
      if (
        categoriaAttiva !== "tutte" &&
        !categorieDiEvento(evento).includes(categoriaAttiva)
      ) {
        return false;
      }

      if (!eventoNelGiorno(evento, giornoAttivo)) {
        return false;
      }

      if (!testoRicercaEventi) return true;

      const testo = [
        evento.titolo,
        evento.luogo,
        descrizioneConFonte(evento, isAdmin),
        ...categorieDiEvento(evento).map((id) =>
          nomeCategoria(id)
        )
      ]
        .join(" ")
        .toLowerCase();

      return testo.includes(testoRicercaEventi);
    });

    return base
      .map((evento) => ({
        ...evento,
        /* Le date partono dal giorno scelto, non da oggi. */
        prossime: prossimeOccorrenze(
          evento,
          giornoAttivo,
          6
        )
      }))
      .sort((a, b) => {
        const dataA = a.prossime[0] || "9999-12-31";
        const dataB = b.prossime[0] || "9999-12-31";

        if (dataA !== dataB) return dataA.localeCompare(dataB);

        const oraA = String(a.ora || "99:99");
        const oraB = String(b.ora || "99:99");

        if (oraA !== oraB) return oraA.localeCompare(oraB);

        return String(a.titolo || "").localeCompare(
          String(b.titolo || ""),
          "it"
        );
      });
  }, [
    eventi,
    categoriaAttiva,
    giornoAttivo,
    testoRicercaEventi,
    isAdmin,
    nomeCategoria
  ]);

  /*
   * Lista raggruppata per posto: gli eventi con le stesse coordinate
   * stanno in un'unica scheda con elenco scorrevole, cosi' una lista
   * lunga resta leggibile.
   */
  const gruppiListaEventi = useMemo(() => {
    const conPosizione = eventiFiltrati
      .map((evento) => {
        const lat = numeroCoordinate(evento.luogoLat);
        const lon = numeroCoordinate(evento.luogoLon);

        return lat !== null && lon !== null
          ? { evento, posizione: { lat, lon } }
          : null;
      })
      .filter(Boolean);
    const perPosto = raggruppaEventiPerPosto(conPosizione);
    const gruppoDiEvento = new Map();

    perPosto.forEach((gruppo) => {
      gruppo.eventi.forEach((evento) => {
        gruppoDiEvento.set(evento.id, gruppo);
      });
    });

    const risultati = [];
    const gruppiGiaAggiunti = new Set();

    eventiFiltrati.forEach((evento) => {
      const gruppo = gruppoDiEvento.get(evento.id);

      if (!gruppo || gruppo.eventi.length < 2) {
        risultati.push({
          chiave: `singolo:${evento.id}`,
          eventi: [evento]
        });
        return;
      }

      if (gruppiGiaAggiunti.has(gruppo.chiave)) return;

      gruppiGiaAggiunti.add(gruppo.chiave);
      risultati.push({
        chiave: gruppo.chiave,
        eventi: gruppo.eventi
      });
    });

    return risultati;
  }, [eventiFiltrati]);

  const eventiPerMappa = useMemo(
    () => [
      ...eventiFiltrati.map((evento) => ({
        ...evento,
        /*
         * Sulla mappa l'evento mostra solo il giorno scelto dal
         * filtro: niente date di altri giorni nel popup dello stesso
         * posto.
         */
        prossime: [giornoAttivo],
        descrizione: descrizioneConFonte(evento, isAdmin)
      })),
      ...proposteCommunity
    ],
    [eventiFiltrati, giornoAttivo, isAdmin, proposteCommunity]
  );

  const eventiInAttesa = useMemo(
    () => eventi.filter((evento) => evento.stato === "inAttesa"),
    [eventi]
  );

  const anteprimaDate = useMemo(() => {
    if (!eventoInModifica || !dataDaIso(form.data)) return [];

    return prossimeOccorrenze(
      { data: form.data, ripetizioni: form.ripetizioni },
      form.data,
      8
    );
  }, [eventoInModifica, form.data, form.ripetizioni]);

  const apriNuovoEvento = () => {
    const iniziale =
      categoriaAttiva !== "tutte"
        ? categoriaAttiva
        : categorie[0]?.id || "";

    const nuovo = eventoVuoto(iniziale);

    if (dataDaIso(giornoAttivo)) {
      nuovo.data = giornoAttivo;
    }

    setForm(nuovo);
    setErroreForm("");
    setEventoInModifica("nuovo");
  };

  const apriModifica = (evento) => {
    const luogoLat = numeroCoordinate(evento.luogoLat);
    const luogoLon = numeroCoordinate(evento.luogoLon);

    const categorieEvento = categorieDiEvento(evento);

    setForm({
      titolo: evento.titolo || "",
      categorie:
        categorieEvento.length > 0
          ? categorieEvento
          : categorie[0]?.id
          ? [categorie[0].id]
          : [],
      data: evento.data || oggiIso(),
      ora: evento.ora || "",
      oraFine: evento.oraFine || "",
      prezzo: evento.prezzo || "",
      luogo: evento.luogo || "",
      luogoLat,
      luogoLon,
      luogoVerificato: Boolean(
        evento.luogo && luogoLat !== null && luogoLon !== null
      ),
      descrizione: evento.descrizione || "",
      assegnaA: evento.autoreId || "",
      ripetizioni: Array.isArray(evento.ripetizioni)
        ? evento.ripetizioni.map((regola) => ({
            tipo: regola.tipo || "giornaliera",
            ogni: Math.max(1, Number(regola.ogni) || 1),
            giorni: Array.isArray(regola.giorni)
              ? regola.giorni.map(Number)
              : [],
            fine: regola.fine || "",
            volte: Math.max(0, Number(regola.volte) || 0)
          }))
        : []
    });
    setErroreForm("");
    setEventoInModifica(evento.id);
  };

  const chiudiForm = () => {
    setEventoInModifica(null);
    setErroreForm("");
  };

  const cambiaCampo = (campo, valore) => {
    setForm((precedente) => ({
      ...precedente,
      [campo]: valore
    }));
  };

  const cambiaLuogo = (testo) => {
    setForm((precedente) => ({
      ...precedente,
      luogo: testo,
      luogoLat: null,
      luogoLon: null,
      luogoVerificato: false
    }));
  };

  const selezionaLuogo = (voce) => {
    setForm((precedente) => ({
      ...precedente,
      luogo: voce.etichetta,
      luogoLat: voce.lat,
      luogoLon: voce.lon,
      luogoVerificato: true
    }));
  };

  const aggiungiRipetizione = () => {
    setForm((precedente) => ({
      ...precedente,
      ripetizioni: [
        ...precedente.ripetizioni,
        nuovaRipetizione(precedente.data)
      ]
    }));
  };

  const aggiornaRipetizione = (indice, modifiche) => {
    setForm((precedente) => ({
      ...precedente,
      ripetizioni: precedente.ripetizioni.map((regola, i) =>
        i === indice ? { ...regola, ...modifiche } : regola
      )
    }));
  };

  const rimuoviRipetizione = (indice) => {
    setForm((precedente) => ({
      ...precedente,
      ripetizioni: precedente.ripetizioni.filter(
        (regola, i) => i !== indice
      )
    }));
  };

  const alternaGiorno = (indice, giorno) => {
    setForm((precedente) => ({
      ...precedente,
      ripetizioni: precedente.ripetizioni.map((regola, i) => {
        if (i !== indice) return regola;

        const giorni = new Set(
          (regola.giorni || []).map(Number)
        );

        if (giorni.has(giorno)) {
          giorni.delete(giorno);
        } else {
          giorni.add(giorno);
        }

        return {
          ...regola,
          giorni: [...giorni].sort((a, b) => a - b)
        };
      })
    }));
  };

  const salvaEvento = async (eventoModulo) => {
    eventoModulo.preventDefault();
    setErroreForm("");

    const titolo = form.titolo.trim();

    if (!titolo) {
      setErroreForm("Scrivi il titolo dell'evento.");
      return;
    }

    const categorieScelte = [
      ...new Set(
        (form.categorie || [])
          .map((valore) => String(valore || "").trim())
          .filter(Boolean)
      )
    ].slice(0, 2);

    if (categorieScelte.length === 0) {
      setErroreForm("Scegli una categoria.");
      return;
    }

    if (!dataDaIso(form.data)) {
      setErroreForm("Scegli una data valida.");
      return;
    }

    if (form.oraFine && !form.ora) {
      setErroreForm(
        "Indica l'ora di inizio per usare l'ora di fine."
      );
      return;
    }

    if (!form.luogo.trim()) {
      setErroreForm(
        "Scrivi e scegli l'indirizzo del luogo dell'evento."
      );
      return;
    }

    if (!form.luogoVerificato) {
      setErroreForm(
        "Scegli l'indirizzo dall'elenco dei suggerimenti per verificarlo."
      );
      return;
    }

    const senzaGiorni = form.ripetizioni.find(
      (regola) =>
        regola.tipo === "settimanale" &&
        (!regola.giorni || regola.giorni.length === 0)
    );

    if (senzaGiorni) {
      setErroreForm(
        "Scegli almeno un giorno per ogni ripetizione settimanale."
      );
      return;
    }

    const fineNonValida = form.ripetizioni.find(
      (regola) => regola.fine && regola.fine < form.data
    );

    if (fineNonValida) {
      setErroreForm(
        "La data finale di una ripetizione non può venire prima della data dell'evento."
      );
      return;
    }

    const dati = {
      titolo,
      categoria: categorieScelte[0],
      categorie: categorieScelte,
      data: form.data,
      ora: form.ora || "",
      oraFine: form.oraFine || "",
      prezzo: String(form.prezzo || "").trim().slice(0, 60),
      luogo: form.luogo.trim(),
      luogoLat: form.luogoLat,
      luogoLon: form.luogoLon,
      descrizione: form.descrizione.trim(),
      ripetizioni: form.ripetizioni.map((regola) => ({
        tipo: regola.tipo,
        ogni: Math.max(
          1,
          Math.trunc(Number(regola.ogni) || 1)
        ),
        giorni:
          regola.tipo === "settimanale"
            ? [...(regola.giorni || [])]
                .map(Number)
                .sort((a, b) => a - b)
            : [],
        fine: regola.fine || "",
        volte: Math.max(
          0,
          Math.trunc(Number(regola.volte) || 0)
        )
      }))
    };

    setSalvataggio(true);

    try {
      await chiamaWorkerEventi("/eventi/salva", {
        method: "POST",
        body: JSON.stringify({
          id:
            eventoInModifica === "nuovo"
              ? ""
              : eventoInModifica,
          evento: dati,
          ...(isAdmin && eventoInModifica !== "nuovo"
            ? { assegnaA: form.assegnaA || "" }
            : {})
        })
      });

      setEventoInModifica(null);
      await caricaDati();
    } catch (erroreSalvataggio) {
      console.error(
        "Errore nel salvataggio dell'evento:",
        erroreSalvataggio
      );
      setErroreForm(
        "Non è stato possibile salvare l'evento. Riprova."
      );
    } finally {
      setSalvataggio(false);
    }
  };

  const approvaEvento = async (evento) => {
    try {
      await chiamaWorkerEventi("/eventi/approva", {
        method: "POST",
        body: JSON.stringify({ id: evento.id })
      });
      await caricaDati();
    } catch (erroreApprovazione) {
      console.error(
        "Errore nell'approvazione dell'evento:",
        erroreApprovazione
      );
      setErrore(
        "Non è stato possibile approvare l'evento."
      );
    }
  };

  const reagisciEvento = async (evento, azione) => {
    if (!evento?.id || reazioneInCorso === evento.id) return;

    setErrore("");
    setReazioneInCorso(evento.id);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/reazione",
        {
          method: "POST",
          body: JSON.stringify({
            id: evento.id,
            azione
          })
        }
      );

      setEventi((precedenti) =>
        precedenti.map((voce) =>
          voce.id === evento.id
            ? {
                ...voce,
                like: Number(dati.like) || 0,
                dislike: Number(dati.dislike) || 0,
                segnalazioni:
                  Number(dati.segnalazioni) || 0,
                segnalazioniDettagli: Array.isArray(
                  dati.segnalazioniDettagli
                )
                  ? dati.segnalazioniDettagli
                  : voce.segnalazioniDettagli,
                mioLike: Boolean(dati.mioLike),
                mioDislike: Boolean(dati.mioDislike),
                miaSegnalazione: Boolean(
                  dati.miaSegnalazione
                )
              }
            : voce
        )
      );
    } catch (erroreReazione) {
      console.error(
        "Errore nel salvataggio della reazione:",
        erroreReazione
      );
      setErrore(
        "Non è stato possibile salvare la reazione. Riprova."
      );
    } finally {
      setReazioneInCorso("");
    }
  };

  const apriPropostaGruppo = (evento) => {
    if (!utente?.uid) {
      setPopupRegistrazione(true);
      return;
    }

    setPropostaErrore("");
    setPropostaTesto("");
    setPropostaLike(10);
    setPropostaEvento(evento);
  };

  const inviaPropostaGruppo = async (eventoModulo) => {
    eventoModulo.preventDefault();

    if (!propostaEvento?.id || propostaInCorso) return;

    if (!utente?.uid) {
      if (typeof onRichiediAccesso === "function") {
        onRichiediAccesso();
      }
      return;
    }

    setPropostaErrore("");

    /* Un gruppo nasce con almeno 3 utenti. */
    const likeRichiesti = Math.floor(Number(propostaLike));

    if (!Number.isFinite(likeRichiesti) || likeRichiesti < 3) {
      setPropostaErrore(
        "Servono almeno 3 like per creare un gruppo."
      );
      return;
    }

    setPropostaInCorso(true);

    try {
      const evento = propostaEvento;
      const descrizioneUtente = propostaTesto.trim();
      const categorieNome = categorieDiEvento(evento)
        .map((id) => nomeCategoria(id))
        .filter(Boolean);
      const dateEvento = (
        Array.isArray(evento.prossime) && evento.prossime.length > 0
          ? evento.prossime
          : prossimeOccorrenze(evento, oggiIso(), 3)
      )
        .slice(0, 3)
        .map(
          (iso) =>
            formattaDataIso(iso, true) +
            (evento.ora
              ? ` · ${evento.ora}${
                  evento.oraFine ? `–${evento.oraFine}` : ""
                }`
              : "")
        )
        .join(" · ");

      const righeEvento = [
        `📅 ${evento.titolo || "Evento"}`,
        dateEvento ? `🕒 ${dateEvento}` : "",
        evento.luogo ? `📍 ${evento.luogo}` : "",
        categorieNome.length
          ? `🏷️ ${categorieNome.join(" · ")}`
          : "",
        evento.descrizione ? `\n${evento.descrizione}` : ""
      ].filter(Boolean);

      const testoProposta = [
        ...righeEvento,
        descrizioneUtente ? `\n${descrizioneUtente}` : ""
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 1800);

      /*
       * Stessa logica delle proposte gruppo, ma approvazione
       * automatica: il contenuto sono le informazioni dell'evento più
       * la descrizione facoltativa scritta dall'utente.
       */
      const nuovaProposta = {
        type: "groupProposal",
        groupKind: "interno",
        groupName: String(evento.titolo || "Gruppo evento").slice(0, 60),
        text: testoProposta,
        groupLink: "",
        /* Like scelti dall'utente, minimo 3. */
        requiredLikes: Math.max(3, likeRichiesti),
        authorId: utente.uid,
        createdAt: new Date().toISOString(),
        status: "published",
        reports: 0,
        reportedBy: [],
        unlockedAt: null,
        flagReason: null,
        eventoCollegato: evento.id,
        eventoInfo: {
          id: evento.id,
          titolo: evento.titolo || "",
          data: evento.data || "",
          ora: evento.ora || "",
          oraFine: evento.oraFine || "",
          luogo: evento.luogo || "",
          categorie: categorieDiEvento(evento)
        },
        descrizioneUtente
      };

      const postRef = await addDoc(
        collection(db, "posts"),
        nuovaProposta
      );

      notificaPropostaGruppo(postRef.id).catch((erroreNotifica) => {
        console.warn(
          "Proposta gruppo evento pubblicata, notifica admin non inviata:",
          erroreNotifica
        );
      });

      if (typeof onPropostaCreata === "function") {
        Promise.resolve(onPropostaCreata()).catch((errorePost) => {
          console.warn(
            "Proposta gruppo evento creata, feed non ricaricato:",
            errorePost
          );
        });
      }

      setPropostaEvento(null);
      setPropostaTesto("");
      alert("Proposta gruppo pubblicata. La trovi negli spotted.");
    } catch (erroreProposta) {
      console.error(
        "Errore nella pubblicazione della proposta gruppo:",
        erroreProposta
      );
      setPropostaErrore(
        "Non è stato possibile pubblicare la proposta. Riprova."
      );
    } finally {
      setPropostaInCorso(false);
    }
  };

  const apriSegnalazione = (evento) => {
    const mia = (evento.segnalazioniDettagli || []).find(
      (voce) => voce.mia
    );

    setErroreSegnalazione("");
    setSegnalazioneEvento({
      id: evento.id,
      titolo: evento.titolo || "",
      motivo: mia?.motivo || "",
      giaSegnalato: Boolean(evento.miaSegnalazione)
    });
  };

  const inviaSegnalazione = async (eventoModulo) => {
    eventoModulo.preventDefault();
    if (!segnalazioneEvento?.id || salvandoSegnalazione) return;

    const motivo = String(
      segnalazioneEvento.motivo || ""
    )
      .replace(/\s+/g, " ")
      .trim();

    if (motivo.length < 3) {
      setErroreSegnalazione(
        "Scrivi la motivazione della segnalazione (almeno 3 caratteri)."
      );
      return;
    }

    setErroreSegnalazione("");
    setSalvandoSegnalazione(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/reazione",
        {
          method: "POST",
          body: JSON.stringify({
            id: segnalazioneEvento.id,
            azione: "segnala",
            motivo
          })
        }
      );
      const idEvento = segnalazioneEvento.id;

      setEventi((precedenti) =>
        precedenti.map((voce) =>
          voce.id === idEvento
            ? {
                ...voce,
                segnalazioni:
                  Number(dati.segnalazioni) || 0,
                segnalazioniDettagli: Array.isArray(
                  dati.segnalazioniDettagli
                )
                  ? dati.segnalazioniDettagli
                  : voce.segnalazioniDettagli,
                miaSegnalazione: Boolean(
                  dati.miaSegnalazione
                )
              }
            : voce
        )
      );
      setSegnalazioneEvento(null);
    } catch (erroreInvioSegnalazione) {
      console.error(
        "Errore nell'invio della segnalazione:",
        erroreInvioSegnalazione
      );
      setErroreSegnalazione(
        erroreInvioSegnalazione.message ||
          "Non è stato possibile inviare la segnalazione. Riprova."
      );
    } finally {
      setSalvandoSegnalazione(false);
    }
  };

  const rimuoviSegnalazione = async () => {
    if (!segnalazioneEvento?.id || salvandoSegnalazione) return;

    setErroreSegnalazione("");
    setSalvandoSegnalazione(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/reazione",
        {
          method: "POST",
          body: JSON.stringify({
            id: segnalazioneEvento.id,
            azione: "annulla-segnala"
          })
        }
      );
      const idEvento = segnalazioneEvento.id;

      setEventi((precedenti) =>
        precedenti.map((voce) =>
          voce.id === idEvento
            ? {
                ...voce,
                segnalazioni:
                  Number(dati.segnalazioni) || 0,
                segnalazioniDettagli: Array.isArray(
                  dati.segnalazioniDettagli
                )
                  ? dati.segnalazioniDettagli
                  : voce.segnalazioniDettagli,
                miaSegnalazione: Boolean(
                  dati.miaSegnalazione
                )
              }
            : voce
        )
      );
      setSegnalazioneEvento(null);
    } catch (erroreRimozioneSegnalazione) {
      console.error(
        "Errore nella rimozione della segnalazione:",
        erroreRimozioneSegnalazione
      );
      setErroreSegnalazione(
        erroreRimozioneSegnalazione.message ||
          "Non è stato possibile rimuovere la segnalazione."
      );
    } finally {
      setSalvandoSegnalazione(false);
    }
  };

  const salvaMittenti = async (nuovaLista) => {
    setErroreImport("");
    setSalvandoMittente(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail/config",
        {
          method: "POST",
          body: JSON.stringify({ mittenti: nuovaLista })
        }
      );

      setMittenti(
        Array.isArray(dati.mittenti)
          ? dati.mittenti
          : nuovaLista
      );
      return true;
    } catch (erroreMittenti) {
      console.error(
        "Errore nel salvataggio dei mittenti:",
        erroreMittenti
      );
      setErroreImport(
        erroreMittenti.message ||
          "Non è stato possibile salvare i mittenti."
      );
      return false;
    } finally {
      setSalvandoMittente(false);
    }
  };

  const aggiungiMittente = async (eventoModulo) => {
    eventoModulo.preventDefault();
    setErroreImport("");

    const valore = nuovoMittente.trim().toLowerCase();

    if (!valore) return;

    if (!/^[a-z0-9._%+\-@]+$/.test(valore)) {
      setErroreImport(
        "Scrivi un'email o un dominio valido (es. eventbrite.it)."
      );
      return;
    }

    if (mittenti.includes(valore)) {
      setNuovoMittente("");
      return;
    }

    const salvato = await salvaMittenti([
      ...mittenti,
      valore
    ]);

    if (salvato) setNuovoMittente("");
  };

  const rimuoviMittente = async (indirizzo) => {
    await salvaMittenti(
      mittenti.filter((voce) => voce !== indirizzo)
    );
  };

  const salvaFrasiIa = async (eventoModulo) => {
    eventoModulo.preventDefault();
    setEsitoFrasi("");
    setErroreFrasi("");
    setSalvandoFrasi(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail/config",
        {
          method: "POST",
          body: JSON.stringify({ istruzioni: frasiIa })
        }
      );

      setFrasiIa(
        typeof dati?.istruzioni === "string"
          ? dati.istruzioni
          : frasiIa
      );
      setEsitoFrasi(
        "Frasi salvate. L'IA le usa nei prossimi controlli."
      );
    } catch (erroreSalvataggioFrasi) {
      console.error(
        "Errore nel salvataggio delle frasi per l'IA:",
        erroreSalvataggioFrasi
      );
      setErroreFrasi(
        erroreSalvataggioFrasi.message ||
          "Non è stato possibile salvare le frasi."
      );
    } finally {
      setSalvandoFrasi(false);
    }
  };

  const importaGmail = async () => {
    setImportando(true);
    setErroreImport("");
    setEsitoImport("");

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail",
        {
          method: "POST",
          body: JSON.stringify({
            giorni: giorniGmail,
            massimoMessaggi: 10,
            mittenti
          })
        }
      );

      setEsitoImport(
        dati?.messaggio || "Controllo completato."
      );

      if (dati?.ultimoControllo) {
        setUltimoControlloGmail(dati.ultimoControllo);
      }

      if (dati?.messaggio) {
        setUltimoEsitoGmail(dati.messaggio);
      }

      await caricaDati();
    } catch (erroreImportazione) {
      console.error(
        "Errore nell'import da Gmail:",
        erroreImportazione
      );
      setErroreImport(
        erroreImportazione.message ||
          "Non è stato possibile controllare Gmail."
      );
    } finally {
      setImportando(false);
    }
  };

  const salvaCartellaDrive = async (eventoModulo) => {
    eventoModulo.preventDefault();
    setEsitoCartella("");
    setErroreCartella("");

    const link = cartellaDrive.trim();

    if (!link) {
      setErroreCartella(
        "Incolla il link della cartella Google Drive."
      );
      return;
    }

    setSalvandoCartella(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/gmail/config",
        {
          method: "POST",
          body: JSON.stringify({ cartellaDrive: link })
        }
      );

      setCartellaDrive(dati?.cartellaDrive || link);
      setEsitoCartella(
        "Cartella salvata. Il controllo automatico parte ogni giorno alle 8."
      );
    } catch (erroreCartellaSalvataggio) {
      console.error(
        "Errore nel salvataggio della cartella Drive:",
        erroreCartellaSalvataggio
      );
      setErroreCartella(
        erroreCartellaSalvataggio.message ||
          "Non è stato possibile salvare la cartella."
      );
    } finally {
      setSalvandoCartella(false);
    }
  };

  const controllaDrive = async () => {
    setEsitoDrive("");
    setErroreDrive("");

    const link = cartellaDrive.trim();

    if (!link) {
      setErroreDrive(
        "Incolla e salva il link della cartella Google Drive."
      );
      return;
    }

    setControllandoDrive(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/drive",
        {
          method: "POST",
          body: JSON.stringify({ url: link })
        }
      );

      setEsitoDrive(dati?.messaggio || "Controllo completato.");

      if (dati?.ultimoControllo) {
        setUltimoControlloDrive(dati.ultimoControllo);
      }

      if (dati?.messaggio) {
        setUltimoEsitoDrive(dati.messaggio);
      }

      await caricaDati();
    } catch (erroreControlloDrive) {
      console.error(
        "Errore nel controllo della cartella Drive:",
        erroreControlloDrive
      );
      setErroreDrive(
        erroreControlloDrive.message ||
          "Non è stato possibile controllare la cartella Drive."
      );
      await caricaConfigGmail();
    } finally {
      setControllandoDrive(false);
    }
  };

  const importaDalBrowser = async (eventoModulo) => {
    eventoModulo.preventDefault();

    const link = urlBrowser.trim();

    setEsitoBrowser("");
    setErroreBrowser("");

    if (!link) {
      setErroreBrowser(
        "Incolla il link di una pagina web o di un post Instagram."
      );
      return;
    }

    setImportandoBrowser(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/browser",
        {
          method: "POST",
          body: JSON.stringify({
            url: link,
            frase: fraseBrowser
          })
        }
      );

      setEsitoBrowser(
        dati?.messaggio || "Controllo completato."
      );
      setUrlBrowser("");
      setFraseBrowser("");
      await caricaDati();
    } catch (erroreImportBrowser) {
      console.error(
        "Errore nell'import dal browser:",
        erroreImportBrowser
      );
      setErroreBrowser(
        erroreImportBrowser.message ||
          "Non è stato possibile leggere questo link."
      );
    } finally {
      setImportandoBrowser(false);
    }
  };

  const eliminaEvento = async (evento) => {
    if (
      !window.confirm(
        `Eliminare l'evento "${evento.titolo}"?`
      )
    ) {
      return;
    }

    try {
      await chiamaWorkerEventi("/eventi/elimina", {
        method: "POST",
        body: JSON.stringify({ id: evento.id })
      });

      if (eventoInModifica === evento.id) {
        setEventoInModifica(null);
      }

      await caricaDati();
    } catch (erroreEliminazione) {
      console.error(
        "Errore nell'eliminazione dell'evento:",
        erroreEliminazione
      );
      setErrore(
        "Non è stato possibile eliminare l'evento."
      );
    }
  };

  const approvaTuttiEventi = async () => {
    if (eventiInAttesa.length === 0) return;

    setErrore("");
    setAzioneMassiva("approva");

    let falliti = 0;

    for (const evento of eventiInAttesa) {
      try {
        await chiamaWorkerEventi("/eventi/approva", {
          method: "POST",
          body: JSON.stringify({ id: evento.id })
        });
      } catch (erroreApprovazione) {
        console.error(
          "Errore nell'approvazione dell'evento:",
          evento.id,
          erroreApprovazione
        );
        falliti += 1;
      }
    }

    await caricaDati();
    setAzioneMassiva("");

    if (falliti > 0) {
      setErrore(
        `Non è stato possibile approvare ${falliti} eventi su ${eventiInAttesa.length}.`
      );
    }
  };

  const eliminaTuttiEventi = async () => {
    if (eventiInAttesa.length === 0) return;

    if (
      !window.confirm(
        `Eliminare tutte le ${eventiInAttesa.length} proposte di eventi?`
      )
    ) {
      return;
    }

    setErrore("");
    setAzioneMassiva("elimina");

    let falliti = 0;

    for (const evento of eventiInAttesa) {
      try {
        await chiamaWorkerEventi("/eventi/elimina", {
          method: "POST",
          body: JSON.stringify({ id: evento.id })
        });

        if (eventoInModifica === evento.id) {
          setEventoInModifica(null);
        }
      } catch (erroreEliminazione) {
        console.error(
          "Errore nell'eliminazione dell'evento:",
          evento.id,
          erroreEliminazione
        );
        falliti += 1;
      }
    }

    await caricaDati();
    setAzioneMassiva("");

    if (falliti > 0) {
      setErrore(
        `Non è stato possibile eliminare ${falliti} proposte su ${eventiInAttesa.length}.`
      );
    }
  };

  const aggiungiCategoria = async (eventoModulo) => {
    eventoModulo.preventDefault();
    setErroreCategoria("");

    const nome = nuovaCategoria.trim();

    if (!nome) return;

    const id = slugCategoria(nome);

    if (!id) {
      setErroreCategoria("Scrivi un nome valido.");
      return;
    }

    const esisteGia = categorie.some(
      (categoria) =>
        categoria.id === id ||
        categoria.nome.toLowerCase() === nome.toLowerCase()
    );

    if (esisteGia) {
      setErroreCategoria("Questa categoria esiste già.");
      return;
    }

    try {
      await chiamaWorkerEventi(
        "/eventi/categorie/salva",
        {
          method: "POST",
          body: JSON.stringify({ id, nome })
        }
      );
      setNuovaCategoria("");
      setMostraNuovaCategoria(false);
      await caricaDati();
    } catch (erroreCategoria) {
      console.error(
        "Errore nell'aggiunta della categoria:",
        erroreCategoria
      );
      setErroreCategoria(
        "Non è stato possibile aggiungere la categoria."
      );
    }
  };

  const eliminaCategoria = async (categoria) => {
    if (
      !window.confirm(
        `Rimuovere la categoria "${categoria.nome}"? Gli eventi restano, ma senza categoria.`
      )
    ) {
      return;
    }

    try {
      await chiamaWorkerEventi(
        "/eventi/categorie/elimina",
        {
          method: "POST",
          body: JSON.stringify({
            id: categoria.id,
            nome: categoria.nome
          })
        }
      );

      if (categoriaAttiva === categoria.id) {
        setCategoriaAttiva("tutte");
      }

      setModificheCategorie((precedenti) => {
        const nuovo = { ...precedenti };
        delete nuovo[categoria.id];
        return nuovo;
      });
      setErroreCategorieModifica("");
      await caricaDati();
    } catch (erroreCategoria) {
      console.error(
        "Errore nella rimozione della categoria:",
        erroreCategoria
      );
      setErroreCategoria(
        "Non è stato possibile rimuovere la categoria."
      );
    }
  };

  const salvaCategoriaModificata = async (categoria) => {
    if (!categoria?.id || salvandoCategoria) return;

    setErroreCategorieModifica("");
    const modifiche = modificheCategorie[categoria.id] || {};
    const nome = String(
      modifiche.nome !== undefined
        ? modifiche.nome
        : categoria.nome || ""
    )
      .trim()
      .slice(0, 40);
    const emoji = String(
      modifiche.emoji !== undefined
        ? modifiche.emoji
        : categoria.emoji || ""
    ).trim();

    if (!nome) {
      setErroreCategorieModifica(
        "Scrivi un nome per la categoria."
      );
      return;
    }

    const duplicata = categorie.some(
      (altra) =>
        altra.id !== categoria.id &&
        altra.nome.toLowerCase() === nome.toLowerCase()
    );

    if (duplicata) {
      setErroreCategorieModifica(
        "Esiste già un'altra categoria con questo nome."
      );
      return;
    }

    setSalvandoCategoria(categoria.id);

    try {
      await chiamaWorkerEventi(
        "/eventi/categorie/salva",
        {
          method: "POST",
          body: JSON.stringify({
            id: categoria.id,
            nome,
            emoji
          })
        }
      );
      setModificheCategorie((precedenti) => {
        const nuovo = { ...precedenti };
        delete nuovo[categoria.id];
        return nuovo;
      });
      await caricaDati();
    } catch (erroreSalvataggioCategoria) {
      console.error(
        "Errore nel salvataggio della categoria:",
        erroreSalvataggioCategoria
      );
      setErroreCategorieModifica(
        "Non è stato possibile salvare la categoria. Riprova."
      );
    } finally {
      setSalvandoCategoria("");
    }
  };

  const unitaRipetizione =
    form.ripetizioni.length > 0
      ? {
          giornaliera: "giorni",
          settimanale: "settimane",
          mensile: "mesi"
        }
      : {};

  const fonteEventoInModifica =
    isAdmin && eventoInModifica && eventoInModifica !== "nuovo"
      ? String(
          eventi.find((evento) => evento.id === eventoInModifica)
            ?.fonte || ""
        ).trim()
      : "";

  const scorriElencoGruppo = (clickEvent, direzione) => {
    const scheda = clickEvent.currentTarget.closest(
      ".evento-card-gruppo"
    );
    const elenco = scheda?.querySelector(".evento-gruppo-lista");

    if (!elenco) return;

    elenco.scrollBy({
      top:
        direzione *
        Math.max(140, Math.round(elenco.clientHeight * 0.75)),
      behavior: "smooth"
    });
  };

  /* Crea e scarica un file .ics per il calendario del telefono. */
  const scaricaCalendarioEvento = (evento) => {
    const dataIso = evento?.prossime?.[0];

    if (!dataIso) return;

    const [anno, mese, giorno] = dataIso.split("-").map(Number);
    const leggiOra = (valore, predefinita) => {
      const parti = String(valore || "")
        .split(":")
        .map(Number);

      if (
        parti.length >= 2 &&
        Number.isFinite(parti[0]) &&
        Number.isFinite(parti[1])
      ) {
        return [parti[0], parti[1]];
      }

      return predefinita;
    };
    const [oraInizio, minInizio] = leggiOra(evento.ora, [19, 0]);
    const [oraFine, minFine] = evento.oraFine
      ? leggiOra(evento.oraFine, [oraInizio + 1, minInizio])
      : [oraInizio + 1, minInizio];
    const due = (valore) => String(valore).padStart(2, "0");
    const dataOra = (ore, minuti) =>
      `${anno}${due(mese)}${due(giorno)}T${due(ore)}${due(
        minuti
      )}00`;
    const pulisci = (testo) =>
      String(testo || "")
        .replace(/\\/g, "\\\\")
        .replace(/\n/g, "\\n")
        .replace(/,/g, "\\,")
        .replace(/;/g, "\\;");
    const righe = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Spotted Bologna//Eventi//IT",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${evento.id || Date.now()}@spottedbologna`,
      `DTSTAMP:${new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d+Z$/, "Z")}`,
      `DTSTART;TZID=Europe/Rome:${dataOra(
        oraInizio,
        minInizio
      )}`,
      `DTEND;TZID=Europe/Rome:${dataOra(oraFine, minFine)}`,
      `SUMMARY:${pulisci(evento.titolo || "Evento")}`,
      evento.luogo
        ? `LOCATION:${pulisci(evento.luogo)}`
        : "",
      evento.descrizione
        ? `DESCRIPTION:${pulisci(evento.descrizione)}`
        : "",
      "END:VEVENT",
      "END:VCALENDAR"
    ].filter(Boolean);
    const blob = new Blob([righe.join("\r\n")], {
      type: "text/calendar;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const nomeFile =
      String(evento.titolo || "evento")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || "evento";

    link.href = url;
    link.download = `spotted-bologna-${nomeFile}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const apriCalendarioEvento = (evento) => {
    if (!evento?.prossime?.length) return;

    setEventoCalendario(evento);
    setCalendarioInCorso("");
    setCalendarioErrore("");
    setCalendarioEsito("");
  };

  const chiudiCalendarioEvento = () => {
    if (calendarioInCorso) return;

    setEventoCalendario(null);
    setCalendarioErrore("");
    setCalendarioEsito("");
  };

  const aggiungiEventoAlCalendario = () => {
    if (!eventoCalendario) return;

    scaricaCalendarioEvento(eventoCalendario);
    setEventoCalendario(null);
  };

  const attivaNotificaPushEvento = async () => {
    const evento = eventoCalendario;

    if (!evento?.prossime?.length) return;

    setCalendarioErrore("");
    setCalendarioEsito("");

    if (ospite) {
      setCalendarioErrore(
        "Per ricevere la notifica push dal sito devi accedere o registrarti."
      );
      return;
    }

    if (!evento.id) {
      setCalendarioErrore(
        "Evento senza identificativo: non è possibile attivare la notifica."
      );
      return;
    }

    setCalendarioInCorso("push");

    try {
      await attivaNotifichePush();

      const esito = await salvaPromemoriaEvento({
        eventoId: evento.id,
        data: evento.prossime[0],
        ora: evento.ora || ""
      });

      setCalendarioEsito(
        esito?.messaggio ||
          "Notifica push attivata. Ti avvisiamo prima dell'evento."
      );
    } catch (errore) {
      setCalendarioErrore(
        errore?.message ||
          "Non è stato possibile attivare la notifica push."
      );
    } finally {
      setCalendarioInCorso("");
    }
  };

  const contenutoSchedaEvento = (evento, inGruppo = false) => (
    <>
              <div className="evento-card-testa">
                <div className="evento-card-etichette">
                  {(categorieDiEvento(evento).length > 0
                    ? categorieDiEvento(evento)
                    : [""]
                  ).map((id) => (
                    <span
                      key={id || "nessuna"}
                      className="evento-card-categoria"
                    >
                      {nomeCategoria(id)}
                    </span>
                  ))}

                  {evento.stato === "inAttesa" && (
                    <span className="evento-card-attesa">
                      Da controllare
                    </span>
                  )}
                </div>

                <div className="evento-card-azioni">
                  {evento.stato === "inAttesa" &&
                    puoApprovare && (
                    <button
                      type="button"
                      title="Approva"
                      aria-label={`Approva ${evento.titolo}`}
                      onClick={() => approvaEvento(evento)}
                    >
                      ✓
                    </button>
                  )}

                  {puoModificareEvento(evento) && (
                    <button
                      type="button"
                      title="Modifica"
                      aria-label={`Modifica ${evento.titolo}`}
                      onClick={() => apriModifica(evento)}
                    >
                      ✏️
                    </button>
                  )}

                  {puoEliminareEvento(evento) && (
                    <button
                      type="button"
                      title="Elimina"
                      aria-label={`Elimina ${evento.titolo}`}
                      onClick={() => eliminaEvento(evento)}
                    >
                      🗑
                    </button>
                  )}
                </div>
              </div>

              <h3>{evento.titolo}</h3>

              {evento.luogo && !inGruppo && (
                <p className="evento-card-luogo">
                  📍 {evento.luogo}
                </p>
              )}

              {descrizioneConFonte(evento, isAdmin) && (
                <p>{descrizioneConFonte(evento, isAdmin)}</p>
              )}

              <p className="evento-card-date">
                <strong>Prossime date:</strong>{" "}
                {evento.prossime.length > 0
                  ? evento.prossime
                      .map(
                        (iso) =>
                          formattaDataIso(iso, true) +
                          (evento.ora
                            ? ` · ${evento.ora}${
                                evento.oraFine
                                  ? `–${evento.oraFine}`
                                  : ""
                              }`
                            : "")
                      )
                      .join(" · ")
                  : "Nessuna data futura"}
              </p>

              {Array.isArray(evento.ripetizioni) &&
                evento.ripetizioni.length > 0 && (
                  <p className="evento-card-ripetizioni">
                    🔁{" "}
                    {evento.ripetizioni
                      .map(descriviRipetizione)
                      .join(" / ")}
                  </p>
                )}

                <div className="evento-card-reazioni">
                  <button
                    type="button"
                    className={`evento-reazione${
                      evento.mioLike
                        ? " is-attiva is-like"
                        : ""
                    }`}
                    title="Like"
                    aria-label={`Like ${evento.titolo}`}
                    aria-pressed={Boolean(evento.mioLike)}
                    disabled={reazioneInCorso === evento.id}
                    onClick={() =>
                      reagisciEvento(evento, "like")
                    }
                  >
                    👍 <span>Like</span>
                    <strong>{evento.like || 0}</strong>
                  </button>

                  <button
                    type="button"
                    className={`evento-reazione${
                      evento.mioDislike
                        ? " is-attiva is-dislike"
                        : ""
                    }`}
                    title="Dislike"
                    aria-label={`Dislike ${evento.titolo}`}
                    aria-pressed={Boolean(
                      evento.mioDislike
                    )}
                    disabled={reazioneInCorso === evento.id}
                    onClick={() =>
                      reagisciEvento(evento, "dislike")
                    }
                  >
                    👎 <span>Dislike</span>
                    <strong>{evento.dislike || 0}</strong>
                  </button>

                  <button
                    type="button"
                    className={`evento-reazione is-segnala${
                      evento.miaSegnalazione
                        ? " is-attiva"
                        : ""
                    }`}
                    title={
                      evento.miaSegnalazione
                        ? "Segnalato: modifica la segnalazione"
                        : "Segnala"
                    }
                    aria-label={`Segnala ${evento.titolo}`}
                    aria-pressed={Boolean(
                      evento.miaSegnalazione
                    )}
                    disabled={reazioneInCorso === evento.id}
                    onClick={() => apriSegnalazione(evento)}
                  >
                    🚩{" "}
                    <span>
                      {evento.miaSegnalazione
                        ? "Segnalato"
                        : "Segnala"}
                    </span>
                    {(evento.segnalazioni || 0) > 0 && (
                      <strong>{evento.segnalazioni}</strong>
                    )}
                  </button>

                  {Array.isArray(evento.prossime) &&
                    evento.prossime.length > 0 && (
                    <button
                      type="button"
                      className="evento-reazione is-calendario"
                      title="Salva evento: notifica push o calendario"
                      aria-label={`Salva ${evento.titolo}: notifica push o calendario`}
                      onClick={() =>
                        apriCalendarioEvento(evento)
                      }
                    >
                      📅 <span>Calendario</span>
                    </button>
                  )}

                  {evento.stato !== "inAttesa" && (
                    <button
                      type="button"
                      className={`evento-reazione is-proponi${
                        ospite ? " is-bloccata" : ""
                      }`}
                      title={
                        ospite
                          ? "Solo per utenti registrati"
                          : "Proponi gruppo"
                      }
                      aria-label={`Proponi gruppo per ${evento.titolo}`}
                      onClick={() => apriPropostaGruppo(evento)}
                    >
                      {ospite ? "🔒" : "👥"}{" "}
                      <span>Proponi gruppo</span>
                    </button>
                  )}
                </div>

                {Array.isArray(evento.segnalazioniDettagli) &&
                  evento.segnalazioniDettagli.length > 0 && (
                    <div className="evento-segnalazioni">
                      <strong>🚩 Segnalazioni</strong>
                      <ul>
                        {evento.segnalazioniDettagli.map(
                          (segnalazione, indice) => (
                            <li
                              key={`${segnalazione.quando}-${indice}`}
                            >
                              <span>
                                «{segnalazione.motivo}»
                              </span>
                              <small>
                                {segnalazione.autore
                                  ? `${segnalazione.autore} · `
                                  : ""}
                                {formattaSegnalazione(
                                  segnalazione.quando
                                )}
                                {segnalazione.mia ? " · tua" : ""}
                              </small>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  )}
    </>
  );

  return (
    <div
      className="eventi-pagina"
      role="dialog"
      aria-modal="true"
      aria-label="Centro eventi"
    >
      <div className="eventi-testa">
        <div className="eventi-testa-testi">
          <span className="eventi-eyebrow">
            Spotted Bologna
          </span>
          <h1>Centro eventi</h1>
        </div>
        <span className="eventi-testa-swipe solo-touch">
          {ospite
            ? "Swipe a destra per tornare indietro"
            : "Swipe a destra per tornare alle chat"}
        </span>

        {navDesktop}
      </div>

      <div className="eventi-scena">
        <div className="eventi-mappa-sfondo" ref={mappaSezioneRef}>
          <MappaEventi
            eventi={eventiPerMappa}
            nomeCategoria={nomeCategoria}
            emojiCategoria={emojiPerCategoria}
            eventoDaMostrare={eventoDaMostrareSullaMappa}
            chiaveVista={`${categoriaAttiva}|${giornoAttivo}`}
            caricamentoEventi={caricamento}
            onMappaPronta={setMappaPronta}
            onEventoSelezionato={scorriListaAllEvento}
          />
        </div>

        {popupRegistrazione && ospite && (
          <div
            className="eventi-popup-accesso-sfondo"
            role="presentation"
            onClick={() => setPopupRegistrazione(false)}
          >
            <div
              className="eventi-popup-accesso"
              role="dialog"
              aria-modal="true"
              aria-label="Registrati per proporre un gruppo"
              onClick={(eventoClick) =>
                eventoClick.stopPropagation()
              }
            >
              <button
                type="button"
                className="eventi-popup-accesso-chiudi"
                aria-label="Chiudi"
                onClick={() => setPopupRegistrazione(false)}
              >
                ×
              </button>

              <span
                className="eventi-popup-accesso-lucchetto"
                aria-hidden="true"
              >
                🔒
              </span>

              <strong>
                Registrati per proporre un gruppo
              </strong>

              <p>
                «Proponi gruppo» è solo per gli utenti
                registrati. Accedi o crea un account: è gratis.
              </p>

              <button
                type="button"
                className="eventi-popup-accesso-btn"
                onClick={() => {
                  setPopupRegistrazione(false);

                  if (typeof onRichiediAccesso === "function") {
                    onRichiediAccesso();
                  }
                }}
              >
                Accedi o registrati
              </button>
            </div>
          </div>
        )}

        {mappaPronta && (
        <div className="eventi-sovrapposta is-alta">
          <details className="eventi-ruolo">
            <summary className="eventi-ruolo-barra">
              <span className="eventi-ruolo-etichetta">
                Accesso {etichettaRuolo}
              </span>
              <span
                className="eventi-ruolo-freccia"
                aria-hidden="true"
              >
                ▾
              </span>
            </summary>

            <div className="eventi-ruolo-pannello">
              <section className="eventi-sezione eventi-azioni-ruolo">
                {(puoCreare ||
                  (puoApprovare && eventiInAttesa.length > 0)) && (
                  <div className="eventi-azioni-massa">
                    {puoCreare && (
                      <button
                        type="button"
                        className="eventi-btn eventi-btn-principale"
                        onClick={apriNuovoEvento}
                      >
                        + Nuovo evento
                      </button>
                    )}

                    <button
                      type="button"
                      className="eventi-btn"
                      onClick={() => setImmaginiAperte(true)}
                    >
                      🖼️ Immagini eventi
                    </button>

                    {puoApprovare && eventiInAttesa.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="eventi-btn eventi-btn-principale"
                          onClick={approvaTuttiEventi}
                          disabled={Boolean(azioneMassiva)}
                        >
                          {azioneMassiva === "approva"
                            ? "Approvazione..."
                            : `✓ Approva tutti (${eventiInAttesa.length})`}
                        </button>

                        <button
                          type="button"
                          className="eventi-btn eventi-btn-principale"
                          onClick={eliminaTuttiEventi}
                          disabled={Boolean(azioneMassiva)}
                        >
                          {azioneMassiva === "elimina"
                            ? "Eliminazione..."
                            : `🗑 Elimina tutti (${eventiInAttesa.length})`}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {puoApprovare && (
                  <div className="eventi-ricerca">
                    <input
                      type="search"
                      value={ricercaEventi}
                      onChange={(evento) =>
                        setRicercaEventi(evento.target.value)
                      }
                      placeholder="Cerca un evento per titolo, luogo o categoria"
                      aria-label="Cerca eventi da modificare"
                      maxLength={80}
                    />

                    {ricercaEventi && (
                      <button
                        type="button"
                        className="eventi-ricerca-pulisci"
                        aria-label="Cancella la ricerca"
                        onClick={() => setRicercaEventi("")}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}

                {ruolo === "moderatore" && (
                  <p className="eventi-aiuto">
                    Puoi approvare o eliminare le proposte in
                    attesa.
                  </p>
                )}
                {!puoCreare && !puoApprovare && (
                  <p className="eventi-aiuto">
                    {ospite
                      ? "Scopri gli eventi di Bologna. Tocca un evento della lista per vederlo sulla mappa. Metti like, dislike o segnala. Accedi per proporre un gruppo."
                      : "Scopri gli eventi di Bologna. Tocca un evento della lista per vederlo sulla mappa. Metti like, dislike o segnala, oppure proponi un gruppo."}
                  </p>
                )}
                {puoCollaborare && (
                  <p className="eventi-aiuto">
                    Puoi creare eventi e modificare solo quelli che
                    hai creato tu. Il nuovo evento va in «Da
                    controllare».
                  </p>
                )}
                {isAdmin && (
                  <p className="eventi-aiuto">
                    Tocca un evento della lista per vederlo sulla
                    mappa. Le proposte in attesa sono contrassegnate
                    con «Da controllare».
                  </p>
                )}
              </section>

      {isAdmin && (
      <section className="eventi-sezione eventi-auto">
        <div className="eventi-sezione-testa">
          <h2>CONTROLLI AUTOMATICI</h2>
          <span className="eventi-auto-ogni">
            Ogni giorno alle 8
          </span>
        </div>

        <p className="eventi-aiuto">
          Ogni giorno alle 8 il Worker legge tutto il file Excel
          della cartella Google Drive e crea gli eventi mancanti.
          Gli eventi trovati arrivano tra gli eventi con l'etichetta
          «Da controllare».
        </p>

        <div className="eventi-auto-riga">
          <div className="eventi-auto-testo">
            <strong>Google Drive</strong>
            <p className="eventi-aiuto">
              {ultimoControlloDrive
                ? `Ultimo controllo: ${formattaControlloGmail(
                    ultimoControlloDrive
                  )}.`
                : "Nessun controllo ancora."}{" "}
              {ultimoEsitoDrive}
            </p>
          </div>

          <button
            type="button"
            className="eventi-btn"
            onClick={controllaDrive}
            disabled={controllandoDrive || salvandoCartella}
          >
            {controllandoDrive
              ? "Controllo..."
              : "Controlla ora"}
          </button>
        </div>

        <form
          className="eventi-mittente-form"
          onSubmit={salvaCartellaDrive}
        >
          <input
            type="text"
            inputMode="url"
            value={cartellaDrive}
            onChange={(evento) =>
              setCartellaDrive(evento.target.value)
            }
            placeholder="https://drive.google.com/drive/folders/..."
            aria-label="Link della cartella Google Drive da controllare ogni giorno"
            maxLength={500}
            disabled={salvandoCartella || controllandoDrive}
          />
          <button
            type="submit"
            className="eventi-btn"
            disabled={salvandoCartella || controllandoDrive}
          >
            {salvandoCartella
              ? "Salvataggio..."
              : "Salva cartella"}
          </button>
        </form>

        {esitoCartella && (
          <p className="eventi-import-esito" role="status">
            {esitoCartella}
          </p>
        )}

        {erroreCartella && (
          <p className="eventi-errore" role="alert">
            {erroreCartella}
          </p>
        )}

        {esitoDrive && (
          <p className="eventi-import-esito" role="status">
            {esitoDrive}
          </p>
        )}

        {erroreDrive && (
          <p className="eventi-errore" role="alert">
            {erroreDrive}
          </p>
        )}
      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Approvazione automatica eventi</h2>
          <span className="eventi-auto-ogni">
            impostazioni live
          </span>
        </div>

        <p className="eventi-aiuto">
          Scegli se gli eventi entrano subito nel calendario oppure
          vanno in «Da controllare». Le due opzioni sono separate.
        </p>

        <button
          type="button"
          role="switch"
          aria-checked={approvazioneDrive}
          className={`community-switch-row ${
            approvazioneDrive ? "is-on" : ""
          }`}
          onClick={() => cambiaApprovazioneEventi("drive")}
          disabled={Boolean(salvandoApprovazione)}
        >
          <span className="community-switch-copy">
            <strong>🟢 Eventi da Google Drive</strong>
            <small>
              {approvazioneDrive
                ? "Approvazione automatica: entrano subito nel calendario"
                : "Approvazione manuale: vanno in «Da controllare»"}
            </small>
          </span>

          <span className="community-switch" aria-hidden="true">
            <span />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={approvazioneCollaboratori}
          className={`community-switch-row ${
            approvazioneCollaboratori ? "is-on" : ""
          }`}
          onClick={() =>
            cambiaApprovazioneEventi("collaboratori")
          }
          disabled={Boolean(salvandoApprovazione)}
        >
          <span className="community-switch-copy">
            <strong>✍️ Eventi dei collaboratori</strong>
            <small>
              {approvazioneCollaboratori
                ? "Approvazione automatica: gli eventi dei collaboratori entrano subito"
                : "Approvazione manuale: vanno in «Da controllare»"}
            </small>
          </span>

          <span className="community-switch" aria-hidden="true">
            <span />
          </span>
        </button>

        {erroreApprovazione && (
          <p className="eventi-errore" role="alert">
            {erroreApprovazione}
          </p>
        )}
      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Frasi per l'IA</h2>
        </div>

        <p className="eventi-aiuto">
          Scrivi una frase per riga. L'IA le segue quando crea gli
          eventi da Gmail, Google Drive e dai link, per esempio per
          scegliere la categoria o correggere il titolo. Esempio:
          «Tutti gli eventi che vengono da example.com sono
          Dj set».
        </p>

        <form
          className="eventi-frasi-form"
          onSubmit={salvaFrasiIa}
        >
          <textarea
            value={frasiIa}
            onChange={(evento) =>
              setFrasiIa(evento.target.value)
            }
            placeholder={
              "Tutti gli eventi che vengono da example.com sono Dj set\nMetti la categoria Aperitivo per gli eventi del giovedì"
            }
            aria-label="Frasi per l'IA che generano gli eventi"
            rows={4}
            maxLength={3000}
            disabled={salvandoFrasi}
          />
          <button
            type="submit"
            className="eventi-btn eventi-btn-principale"
            disabled={salvandoFrasi}
          >
            {salvandoFrasi
              ? "Salvataggio..."
              : "Salva frasi"}
          </button>
        </form>

        {esitoFrasi && (
          <p className="eventi-import-esito" role="status">
            {esitoFrasi}
          </p>
        )}

        {erroreFrasi && (
          <p className="eventi-errore" role="alert">
            {erroreFrasi}
          </p>
        )}
      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Categorie</h2>

          <button
            type="button"
            className="eventi-btn"
            onClick={() => {
              setMostraNuovaCategoria(
                (valore) => !valore
              );
              setErroreCategoria("");
            }}
          >
            {mostraNuovaCategoria
              ? "Annulla"
              : "+ Nuova categoria"}
          </button>
        </div>

        {categorie.length > 0 && (
          <details className="eventi-emoji-modifica">
            <summary>
              ✏️ Modifica categorie
            </summary>

            <p className="eventi-aiuto">
              Puoi cambiare nome ed emoji di tutte le categorie,
              anche quelle predefinite, o eliminarne una. Le emoji
              compaiono sui segnaposto della mappa: se un evento ha
              due categorie, compaiono tutte e due.
            </p>

            <div className="eventi-emoji-elenco">
              {categorie.map((categoria) => {
                const modifiche =
                  modificheCategorie[categoria.id] || {};
                const nomeValore =
                  modifiche.nome !== undefined
                    ? modifiche.nome
                    : categoria.nome || "";
                const emojiValore =
                  modifiche.emoji !== undefined
                    ? modifiche.emoji
                    : categoria.emoji || "";
                const inSalvataggio =
                  salvandoCategoria === categoria.id;

                return (
                  <form
                    key={categoria.id}
                    className="eventi-emoji-riga eventi-categoria-riga"
                    onSubmit={(eventoModulo) => {
                      eventoModulo.preventDefault();
                      salvaCategoriaModificata(categoria);
                    }}
                  >
                    <input
                      type="text"
                      className="eventi-categoria-nome-input"
                      value={nomeValore}
                      onChange={(eventoInput) =>
                        setModificheCategorie(
                          (precedenti) => ({
                            ...precedenti,
                            [categoria.id]: {
                              ...(precedenti[
                                categoria.id
                              ] || {}),
                              nome: eventoInput.target.value
                            }
                          })
                        )
                      }
                      placeholder="Nome categoria"
                      maxLength={40}
                      aria-label={`Nome della categoria ${categoria.nome}`}
                      disabled={inSalvataggio}
                    />

                    <input
                      type="text"
                      className="eventi-emoji-input"
                      value={emojiValore}
                      onChange={(eventoInput) =>
                        setModificheCategorie(
                          (precedenti) => ({
                            ...precedenti,
                            [categoria.id]: {
                              ...(precedenti[
                                categoria.id
                              ] || {}),
                              emoji: eventoInput.target.value
                            }
                          })
                        )
                      }
                      placeholder="📍"
                      maxLength={16}
                      aria-label={`Emoji per ${categoria.nome}`}
                      disabled={inSalvataggio}
                    />

                    <button
                      type="submit"
                      className="eventi-btn"
                      disabled={inSalvataggio}
                    >
                      {inSalvataggio ? "Salvo..." : "Salva"}
                    </button>

                    <button
                      type="button"
                      className="eventi-emoji-elimina"
                      aria-label={`Elimina categoria ${categoria.nome}`}
                      title="Elimina categoria"
                      onClick={() =>
                        eliminaCategoria(categoria)
                      }
                      disabled={inSalvataggio}
                    >
                      🗑
                    </button>
                  </form>
                );
              })}
            </div>

            {erroreCategorieModifica && (
              <p className="eventi-errore" role="alert">
                {erroreCategorieModifica}
              </p>
            )}
          </details>
        )}

        {mostraNuovaCategoria && (
          <form
            className="eventi-nuova-categoria"
            onSubmit={aggiungiCategoria}
          >
            <input
              type="text"
              value={nuovaCategoria}
              onChange={(evento) =>
                setNuovaCategoria(evento.target.value)
              }
              placeholder="Nome della categoria"
              aria-label="Nome della nuova categoria"
              maxLength={40}
            />
            <button
              type="submit"
              className="eventi-btn eventi-btn-principale"
            >
              Aggiungi
            </button>
          </form>
        )}

        {erroreCategoria && (
          <p className="eventi-errore-categoria">
            {erroreCategoria}
          </p>
        )}
      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Gmail (controllo manuale)</h2>
          <span className="eventi-auto-ogni">Solo a mano</span>
        </div>

        <p className="eventi-aiuto">
          Le email non vengono controllate in automatico. Tocca
          «Controlla ora» per cercare eventi nelle newsletter.
        </p>

        <div className="eventi-auto-riga">
          <div className="eventi-auto-testo">
            <strong>Gmail</strong>
            <p className="eventi-aiuto">
              {gmailCollegato === true
                ? "Collegato in lettura."
                : gmailCollegato === false
                ? "Non collegato: mancano i segreti Gmail nel Worker."
                : "Stato non letto."}{" "}
              {ultimoControlloGmail
                ? `Ultimo controllo: ${formattaControlloGmail(
                    ultimoControlloGmail
                  )}.`
                : "Nessun controllo ancora."}{" "}
              {ultimoEsitoGmail}
            </p>
          </div>

          <button
            type="button"
            className="eventi-btn"
            onClick={importaGmail}
            disabled={importando || salvandoMittente}
          >
            {importando ? "Controllo..." : "Controlla ora"}
          </button>
        </div>

        {esitoImport && (
          <p className="eventi-import-esito" role="status">
            {esitoImport}
          </p>
        )}

        {erroreImport && (
          <p className="eventi-errore" role="alert">
            {erroreImport}
          </p>
        )}
      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Mittenti Gmail</h2>
        </div>

        <p className="eventi-aiuto">
          Scrivi le email o i domini dei mittenti da leggere
          (es. eventbrite.it, info@comune.bologna.it). Senza
          mittenti leggo solo le newsletter con il link
          «disiscriviti».
        </p>

        {mittenti.length > 0 && (
          <div className="eventi-mittenti">
            {mittenti.map((indirizzo) => (
              <span
                key={indirizzo}
                className="eventi-mittente"
              >
                {indirizzo}
                <button
                  type="button"
                  aria-label={`Rimuovi ${indirizzo}`}
                  onClick={() =>
                    rimuoviMittente(indirizzo)
                  }
                  disabled={salvandoMittente}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <form
          className="eventi-mittente-form"
          onSubmit={aggiungiMittente}
        >
          <input
            type="text"
            value={nuovoMittente}
            onChange={(evento) =>
              setNuovoMittente(evento.target.value)
            }
            placeholder="Email o dominio del mittente"
            aria-label="Email o dominio del mittente da leggere"
            maxLength={80}
          />
          <button
            type="submit"
            className="eventi-btn"
            disabled={salvandoMittente || importando}
          >
            + Aggiungi mittente
          </button>
        </form>

        <div className="eventi-gmail-opzioni">
          <label className="eventi-campo">
            Cerca nelle email degli ultimi
            <select
              value={giorniGmail}
              onChange={(evento) =>
                setGiorniGmail(
                  Number(evento.target.value) || 7
                )
              }
            >
              <option value={7}>7 giorni</option>
              <option value={30}>30 giorni</option>
              <option value={90}>90 giorni</option>
            </select>
          </label>
        </div>

      </section>
      )}

      {isAdmin && (
      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Importa dal browser o da Google Drive</h2>
        </div>

        <p className="eventi-aiuto">
          Incolla il link di una pagina web, di un post Instagram
          pubblico (o reel) oppure di un file o una cartella Google
          Drive condivisi con «Chiunque abbia il link». Leggo il testo
          di documenti, fogli, presentazioni, file di testo, Word
          (.docx), Excel (.xlsx) e PDF e creo gli eventi da
          controllare, come per le newsletter.
        </p>

        <form
          className="eventi-mittente-form"
          onSubmit={importaDalBrowser}
        >
          <input
            type="text"
            inputMode="url"
            value={urlBrowser}
            onChange={(evento) =>
              setUrlBrowser(evento.target.value)
            }
            placeholder="https://... pagina, post Instagram o Google Drive"
            aria-label="Link della pagina, del post o del file da cui importare gli eventi"
            maxLength={500}
            disabled={importandoBrowser}
          />
          <input
            type="text"
            className="eventi-frase-link"
            value={fraseBrowser}
            onChange={(evento) =>
              setFraseBrowser(evento.target.value)
            }
            placeholder="Frase per questo link (es. tutti gli eventi sono Dj set)"
            aria-label="Frase per l'IA valida solo per questo link"
            maxLength={500}
            disabled={importandoBrowser}
          />
          <button
            type="submit"
            className="eventi-btn eventi-btn-principale"
            disabled={importandoBrowser}
          >
            {importandoBrowser
              ? "Analisi del link..."
              : "🌐 Importa dal link"}
          </button>
        </form>

        <p className="eventi-aiuto">
          La frase accanto al link vale solo per questa importazione
          e ha la precedenza sulle frasi generali. Esempio: «Tutti
          gli eventi sono Dj set».
        </p>

        {esitoBrowser && (
          <p className="eventi-import-esito" role="status">
            {esitoBrowser}
          </p>
        )}

        {erroreBrowser && (
          <p className="eventi-errore" role="alert">
            {erroreBrowser}
          </p>
        )}
      </section>
      )}

            </div>
          </details>

          <div
            className="eventi-filtri"
            role="group"
            aria-label="Filtri degli eventi"
          >
            <FilaScorrevole
              className="eventi-categorie eventi-filtri-riga"
              role="group"
              aria-label="Filtra per giorno"
            >
              {giorniDisponibili.map((iso) => (
                <button
                  key={iso}
                  type="button"
                  className={`eventi-categoria eventi-filtro-chip${
                    giornoAttivo === iso ? " is-attiva" : ""
                  }`}
                  aria-pressed={giornoAttivo === iso}
                  onClick={() => setGiornoAttivo(iso)}
                >
                  {etichettaGiornoBreve(iso, oggiCorrente)}
                  <span>
                    {conteggioGiorni.get(iso) || 0}
                  </span>
                </button>
              ))}
            </FilaScorrevole>

            <FilaScorrevole
              className="eventi-categorie eventi-filtri-riga"
              role="group"
              aria-label="Filtra per categoria"
            >
              <button
                type="button"
                className={`eventi-categoria eventi-filtro-chip${
                  categoriaAttiva === "tutte"
                    ? " is-attiva"
                    : ""
                }`}
                aria-pressed={categoriaAttiva === "tutte"}
                onClick={() => setCategoriaAttiva("tutte")}
              >
                Tutte
                <span>{eventiDelGiorno.length}</span>
              </button>

              {categorie.map((categoria) => (
                <button
                  key={categoria.id}
                  type="button"
                  className={`eventi-categoria eventi-filtro-chip${
                    categoriaAttiva === categoria.id
                      ? " is-attiva"
                      : ""
                  }`}
                  aria-pressed={categoriaAttiva === categoria.id}
                  onClick={() =>
                    setCategoriaAttiva(categoria.id)
                  }
                >
                  {categoria.emoji
                    ? `${categoria.emoji} `
                    : ""}
                  {categoria.nome}
                  <span>
                    {conteggioPerCategoria.get(categoria.id) ||
                      0}
                  </span>
                </button>
              ))}
            </FilaScorrevole>
          </div>

          {errore && (
            <p
              className="eventi-errore eventi-errore-mappa"
              role="alert"
            >
              {errore}
            </p>
          )}
        </div>
        )}

        {mappaPronta && (
        <div className="eventi-sovrapposta is-bassa">
          <div className="eventi-lista-testa">
            <h2>
              {etichettaGiornoBreve(
                giornoAttivo,
                oggiCorrente
              )}
              {categoriaAttiva !== "tutte"
                ? ` · ${nomeCategoria(categoriaAttiva)}`
                : ""}
              <span className="eventi-lista-numero">
                {eventiFiltrati.length}
              </span>
            </h2>

            {isAdmin && (
              <span className="eventi-totale-eventi">
                Totale <strong>{eventi.length}</strong>
              </span>
            )}
          </div>

        {eventoInModifica &&
          createPortal(
            <div
              className="eventi-modale-sfondo"
              onMouseDown={(evento) => {
                if (evento.target === evento.currentTarget) {
                  chiudiForm();
                }
              }}
            >
              <form
                className="eventi-form eventi-modale"
                role="dialog"
                aria-modal="true"
                aria-label={
                  eventoInModifica === "nuovo"
                    ? "Nuovo evento"
                    : "Modifica evento"
                }
                onSubmit={salvaEvento}
              >
            <div className="eventi-modale-testa">
              <h3>
                {eventoInModifica === "nuovo"
                  ? "Nuovo evento"
                  : "Modifica evento"}
              </h3>

              <button
                type="button"
                className="eventi-modale-chiudi"
                aria-label="Chiudi"
                onClick={chiudiForm}
                disabled={salvataggio}
              >
                ×
              </button>
            </div>

            {!isAdmin && (
              <p className="eventi-aiuto">
                Il nuovo evento va in «Da controllare» finché
                un admin o un moderatore non lo approva. Puoi
                modificare ed eliminare solo i tuoi eventi.
              </p>
            )}

            <div className="eventi-campi">
              <label className="eventi-campo is-largo">
                Titolo
                <input
                  type="text"
                  value={form.titolo}
                  onChange={(evento) =>
                    cambiaCampo(
                      "titolo",
                      evento.target.value
                    )
                  }
                  placeholder="Es. Corsa al parco"
                  maxLength={120}
                />
              </label>

              <label className="eventi-campo">
                Categoria
                <select
                  value={form.categorie[0] || ""}
                  onChange={(evento) => {
                    const prima = evento.target.value;

                    setForm((precedente) => {
                      const seconda =
                        precedente.categorie[1] || "";

                      return {
                        ...precedente,
                        categorie: [
                          prima,
                          seconda && seconda !== prima
                            ? seconda
                            : ""
                        ]
                      };
                    });
                  }}
                >
                  {categorie.map((categoria) => (
                    <option
                      key={categoria.id}
                      value={categoria.id}
                    >
                      {categoria.nome}
                    </option>
                  ))}
                </select>
              </label>

              <label className="eventi-campo">
                Seconda categoria (facoltativa)
                <select
                  value={form.categorie[1] || ""}
                  onChange={(evento) => {
                    const seconda = evento.target.value;

                    setForm((precedente) => ({
                      ...precedente,
                      categorie: [
                        precedente.categorie[0] || "",
                        seconda
                      ]
                    }));
                  }}
                >
                  <option value="">Nessuna</option>
                  {categorie
                    .filter(
                      (categoria) =>
                        categoria.id !== form.categorie[0]
                    )
                    .map((categoria) => (
                      <option
                        key={categoria.id}
                        value={categoria.id}
                      >
                        {categoria.nome}
                      </option>
                    ))}
                </select>
              </label>

              <label className="eventi-campo">
                Data del primo evento
                <input
                  type="date"
                  value={form.data}
                  onChange={(evento) =>
                    cambiaCampo(
                      "data",
                      evento.target.value
                    )
                  }
                />
              </label>

              <label className="eventi-campo">
                Ora
                <input
                  type="time"
                  value={form.ora}
                  onChange={(evento) =>
                    cambiaCampo("ora", evento.target.value)
                  }
                />
              </label>

              <label className="eventi-campo">
                Ora di fine (facoltativa)
                <input
                  type="time"
                  value={form.oraFine}
                  onChange={(evento) =>
                    cambiaCampo(
                      "oraFine",
                      evento.target.value
                    )
                  }
                />
              </label>

              <label className="eventi-campo">
                Prezzo (facoltativo)
                <input
                  type="text"
                  value={form.prezzo || ""}
                  onChange={(evento) =>
                    cambiaCampo("prezzo", evento.target.value)
                  }
                  placeholder="es. 10 € oppure Gratuito"
                  maxLength={60}
                />
              </label>

              <CampoIndirizzo
                valore={form.luogo}
                verificato={form.luogoVerificato}
                onCambia={cambiaLuogo}
                onSeleziona={selezionaLuogo}
              />

              {isAdmin && eventoInModifica !== "nuovo" && (
                <label className="eventi-campo is-largo">
                  Proprietario (collaboratore)
                  <select
                    value={form.assegnaA || ""}
                    onChange={(evento) =>
                      cambiaCampo(
                        "assegnaA",
                        evento.target.value
                      )
                    }
                  >
                    <option value="">
                      Nessuno (solo admin e moderatori)
                    </option>
                    {collaboratori.map((collaboratore) => (
                      <option
                        key={collaboratore.uid}
                        value={collaboratore.uid}
                      >
                        {collaboratore.nome || collaboratore.uid}
                      </option>
                    ))}
                  </select>
                  <span className="eventi-aiuto">
                    Il collaboratore scelto potrà modificare questo
                    evento dalla sua sezione.
                  </span>
                </label>
              )}

              <label className="eventi-campo is-largo">
                Descrizione
                <textarea
                  value={form.descrizione}
                  onChange={(evento) =>
                    cambiaCampo(
                      "descrizione",
                      evento.target.value
                    )
                  }
                  placeholder="Due righe per raccontare l'evento"
                  maxLength={600}
                />
                {fonteEventoInModifica && (
                  <span className="eventi-aiuto">
                    Fonte (visibile solo agli admin):{" "}
                    {fonteEventoInModifica}
                  </span>
                )}
              </label>
            </div>

            <div className="eventi-ripetizioni">
              <div className="eventi-ripetizioni-testa">
                <h3>🔁 Ripetizioni</h3>

                <button
                  type="button"
                  className="eventi-btn"
                  onClick={aggiungiRipetizione}
                >
                  + Aggiungi ripetizione
                </button>
              </div>

              {form.ripetizioni.length === 0 && (
                <p className="eventi-aiuto">
                  L'evento si svolge una volta sola. Aggiungi
                  una ripetizione per ripeterlo.
                </p>
              )}

              {form.ripetizioni.map((regola, indice) => (
                <div
                  key={indice}
                  className="eventi-ripetizione-riga"
                >
                  <div className="eventi-ripetizione-campi">
                    <label className="eventi-campo">
                      Ripetizione
                      <select
                        value={regola.tipo}
                        onChange={(evento) => {
                          const tipo = evento.target.value;

                          aggiornaRipetizione(indice, {
                            tipo,
                            ...(tipo === "settimanale" &&
                            (!regola.giorni ||
                              regola.giorni.length === 0)
                              ? {
                                  giorni: [
                                    giornoSettimana(
                                      form.data
                                    )
                                  ]
                                }
                              : {})
                          });
                        }}
                      >
                        <option value="giornaliera">
                          Ogni giorno
                        </option>
                        <option value="settimanale">
                          Ogni settimana
                        </option>
                        <option value="mensile">
                          Ogni mese
                        </option>
                      </select>
                    </label>

                    <label className="eventi-campo">
                      Ogni
                      <input
                        type="number"
                        min="1"
                        max="52"
                        value={regola.ogni}
                        onChange={(evento) =>
                          aggiornaRipetizione(indice, {
                            ogni: evento.target.value
                          })
                        }
                      />
                    </label>

                    <span className="eventi-unita">
                      {unitaRipetizione[regola.tipo] || ""}
                    </span>
                  </div>

                  {regola.tipo === "settimanale" && (
                    <div
                      className="eventi-giorni"
                      role="group"
                      aria-label="Giorni della settimana"
                    >
                      {GIORNI_SETTIMANA.map((giorno) => {
                        const attivo = (
                          regola.giorni || []
                        )
                          .map(Number)
                          .includes(giorno.valore);

                        return (
                          <button
                            key={giorno.valore}
                            type="button"
                            className={`eventi-giorno${
                              attivo ? " is-attivo" : ""
                            }`}
                            aria-pressed={attivo}
                            aria-label={giorno.nome}
                            onClick={() =>
                              alternaGiorno(
                                indice,
                                giorno.valore
                              )
                            }
                          >
                            {giorno.breve}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="eventi-ripetizione-campi">
                    <label className="eventi-campo">
                      Fino al (facoltativo)
                      <input
                        type="date"
                        value={regola.fine}
                        min={form.data}
                        onChange={(evento) =>
                          aggiornaRipetizione(indice, {
                            fine: evento.target.value
                          })
                        }
                      />
                    </label>

                    <label className="eventi-campo">
                      Numero di volte (0 = senza limite)
                      <input
                        type="number"
                        min="0"
                        max="999"
                        value={regola.volte}
                        onChange={(evento) =>
                          aggiornaRipetizione(indice, {
                            volte: evento.target.value
                          })
                        }
                      />
                    </label>

                    <button
                      type="button"
                      className="eventi-btn eventi-rimuovi"
                      onClick={() =>
                        rimuoviRipetizione(indice)
                      }
                    >
                      Rimuovi
                    </button>
                  </div>
                </div>
              ))}

              <div className="eventi-anteprima">
                <strong>Prossime date:</strong>{" "}
                {anteprimaDate.length > 0 ? (
                  anteprimaDate.map((iso) => (
                    <span
                      key={iso}
                      className="eventi-data-pill"
                    >
                      {formattaDataIso(iso, true)}
                      {form.ora
                        ? ` · ${form.ora}${
                            form.oraFine
                              ? `–${form.oraFine}`
                              : ""
                          }`
                        : ""}
                    </span>
                  ))
                ) : (
                  <span>Nessuna data</span>
                )}
              </div>
            </div>

            {erroreForm && (
              <p className="eventi-errore" role="alert">
                {erroreForm}
              </p>
            )}

            <div className="eventi-form-azioni">
              <button
                type="submit"
                className="eventi-salva"
                disabled={salvataggio}
              >
                {salvataggio
                  ? "Salvataggio..."
                  : eventoInModifica === "nuovo"
                  ? "Salva evento"
                  : "Salva modifiche"}
              </button>

              <button
                type="button"
                className="eventi-btn"
                onClick={chiudiForm}
                disabled={salvataggio}
              >
                Annulla
              </button>
            </div>
              </form>
            </div>,
            document.body
          )}

        {caricamento && (
          <p className="eventi-vuoto">
            Caricamento degli eventi...
          </p>
        )}

        {!caricamento && eventiFiltrati.length === 0 && (
          <p className="eventi-vuoto">
            {categoriaAttiva !== "tutte" ||
            giornoAttivo !== oggiCorrente
              ? "Nessun evento con questi filtri."
              : "Nessun evento in programma oggi."}
            {puoCreare
              ? " Apri il riquadro in alto per aggiungerne uno."
              : ""}
          </p>
        )}

        {!caricamento && eventiFiltrati.length > 0 && (
          <FilaScorrevole className="eventi-lista">
            {gruppiListaEventi.map((gruppo) => {
              if (gruppo.eventi.length === 1) {
                const evento = gruppo.eventi[0];

                return (
                  <article
                    key={gruppo.chiave}
                    data-evento-id={evento.id}
                    className={`evento-card${
                      evento.prossime.length === 0
                        ? " is-concluso"
                        : ""
                    }${
                      evento.stato === "inAttesa"
                        ? " is-in-attesa"
                        : ""
                    } is-selezionabile`}
                    onClick={(clickEvent) => {
                      if (
                        clickEvent.target instanceof Element &&
                        clickEvent.target.closest("a, button")
                      ) {
                        return;
                      }

                      mostraEventoSullaMappa(evento);
                    }}
                  >
                    {contenutoSchedaEvento(evento)}
                  </article>
                );
              }

              const luogoGruppo =
                gruppo.eventi
                  .map((evento) => evento.luogo)
                  .find((valore) => Boolean(valore)) || "";

              return (
                <article
                  key={gruppo.chiave}
                  className="evento-card evento-card-gruppo"
                  data-evento-ids={gruppo.eventi
                    .map((evento) => evento.id)
                    .join(" ")}
                  aria-label={`${gruppo.eventi.length} eventi in questo posto${
                    luogoGruppo ? `: ${luogoGruppo}` : ""
                  }`}
                >
                  <div className="evento-gruppo-testa">
                    <div className="evento-gruppo-titoli">
                      <span className="evento-gruppo-occhiello">
                        📍 Stesso posto
                      </span>
                      <h3>
                        {luogoGruppo ||
                          "Eventi nello stesso luogo"}
                      </h3>
                    </div>

                    <span className="evento-gruppo-conteggio">
                      {gruppo.eventi.length} eventi
                    </span>
                  </div>

                  <p className="evento-gruppo-nota">
                    Scorri l&apos;elenco per leggere tutti gli
                    eventi.
                  </p>

                  <div
                    className="evento-gruppo-lista"
                    tabIndex={0}
                    role="group"
                    aria-label={`Elenco di ${gruppo.eventi.length} eventi in questo posto`}
                  >
                    {gruppo.eventi.map((evento, indice) => (
                      <div
                        key={evento.id}
                        data-evento-id={evento.id}
                        className={`evento-gruppo-voce${
                          evento.prossime.length === 0
                            ? " is-concluso"
                            : ""
                        }${
                          evento.stato === "inAttesa"
                            ? " is-in-attesa"
                            : ""
                        }`}
                        onClick={(clickEvent) => {
                          if (
                            clickEvent.target instanceof
                              Element &&
                            clickEvent.target.closest(
                              "a, button"
                            )
                          ) {
                            return;
                          }

                          mostraEventoSullaMappa(evento);
                        }}
                      >
                        <span
                          className="evento-gruppo-numero"
                          aria-hidden="true"
                        >
                          {indice + 1}
                        </span>

                        <div className="evento-gruppo-voce-testi">
                          {contenutoSchedaEvento(evento, true)}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="evento-gruppo-piede">
                    <button
                      type="button"
                      className="evento-gruppo-freccia"
                      aria-label="Eventi precedenti nell'elenco"
                      title="Eventi precedenti"
                      onClick={(clickEvent) =>
                        scorriElencoGruppo(clickEvent, -1)
                      }
                    >
                      ▲
                    </button>

                    <span>Scorri l&apos;elenco</span>

                    <button
                      type="button"
                      className="evento-gruppo-freccia"
                      aria-label="Altri eventi nell'elenco"
                      title="Altri eventi"
                      onClick={(clickEvent) =>
                        scorriElencoGruppo(clickEvent, 1)
                      }
                    >
                      ▼
                    </button>
                  </div>
                </article>
              );
            })}
          </FilaScorrevole>
        )}
        </div>
        )}
      </div>
      {immaginiAperte &&
        createPortal(
          <div
            className="eventi-modale-sfondo"
            onMouseDown={(evento) => {
              if (evento.target === evento.currentTarget) {
                setImmaginiAperte(false);
              }
            }}
          >
            <div
              className="eventi-form eventi-modale immagini-eventi-modale"
              role="dialog"
              aria-modal="true"
              aria-label="Immagini eventi"
            >
              <ImmaginiEventi
                eventi={eventi}
                onClose={() => setImmaginiAperte(false)}
              />
            </div>
          </div>,
          document.body
        )}

      {propostaEvento &&
        createPortal(
          <div
            className="eventi-modale-sfondo"
            onMouseDown={(evento) => {
              if (evento.target === evento.currentTarget && !propostaInCorso) {
                setPropostaEvento(null);
              }
            }}
          >
            <form
              className="eventi-form eventi-modale eventi-modale-proposta"
              role="dialog"
              aria-modal="true"
              aria-label="Proponi gruppo per l'evento"
              onSubmit={inviaPropostaGruppo}
            >
              <div className="eventi-modale-testa">
                <h3>👥 Proponi gruppo per l'evento</h3>

                <button
                  type="button"
                  className="eventi-modale-chiudi"
                  aria-label="Chiudi"
                  onClick={() => setPropostaEvento(null)}
                  disabled={propostaInCorso}
                >
                  ×
                </button>
              </div>

              <p className="eventi-aiuto">
                Il gruppo usa le informazioni dell&apos;evento. Puoi
                aggiungere una descrizione facoltativa. La proposta
                viene pubblicata subito, senza approvazione.
              </p>

              <div className="evento-proposta-riepilogo">
                <strong>{propostaEvento.titolo}</strong>
                <span>
                  {propostaEvento.luogo
                    ? `📍 ${propostaEvento.luogo}`
                    : "Evento di Bologna"}
                  {propostaEvento.ora
                    ? ` · 🕒 ${propostaEvento.ora}${
                        propostaEvento.oraFine
                          ? `–${propostaEvento.oraFine}`
                          : ""
                      }`
                    : ""}
                </span>
              </div>

              <label className="eventi-campo is-largo">
                Descrizione facoltativa
                <textarea
                  value={propostaTesto}
                  onChange={(evento) =>
                    setPropostaTesto(evento.target.value)
                  }
                  placeholder="Perché vuoi creare questo gruppo? Aggiungi un messaggio per gli altri utenti..."
                  rows={3}
                  maxLength={400}
                  disabled={propostaInCorso}
                  autoFocus
                />
              </label>

              <label className="eventi-campo is-largo">
                Numero minimo di like per aprire il gruppo
                <input
                  type="number"
                  min="3"
                  step="1"
                  value={propostaLike}
                  onChange={(evento) =>
                    setPropostaLike(evento.target.value)
                  }
                  disabled={propostaInCorso}
                />
                <span className="eventi-aiuto">
                  Puoi decidere tu quanti like servono. Minimo 3.
                  Il gruppo resta nascosto fino a quel numero di
                  like.
                </span>
              </label>

              <p className="eventi-aiuto">
                ⏳ Stessa logica delle proposte gruppo: 7 giorni per
                raggiungere {Math.max(3, Math.floor(Number(propostaLike)) || 10)}{" "}
                like, poi 7 giorni per usare la chat del gruppo.
              </p>

              {propostaErrore && (
                <p className="eventi-errore" role="alert">
                  {propostaErrore}
                </p>
              )}

              <div className="eventi-form-azioni">
                <button
                  type="submit"
                  className="eventi-salva"
                  disabled={propostaInCorso}
                >
                  {propostaInCorso
                    ? "Pubblicazione..."
                    : "Pubblica proposta"}
                </button>

                <button
                  type="button"
                  className="eventi-btn"
                  onClick={() => setPropostaEvento(null)}
                  disabled={propostaInCorso}
                >
                  Annulla
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {eventoCalendario &&
        createPortal(
          <div
            className="eventi-modale-sfondo"
            onMouseDown={(eventoClick) => {
              if (
                eventoClick.target === eventoClick.currentTarget &&
                !calendarioInCorso
              ) {
                chiudiCalendarioEvento();
              }
            }}
          >
            <div
              className="eventi-form eventi-modale eventi-modale-calendario"
              role="dialog"
              aria-modal="true"
              aria-label="Salva evento: notifica push o calendario"
            >
              <div className="eventi-modale-testa">
                <h3>📅 Salva questo evento</h3>

                <button
                  type="button"
                  className="eventi-modale-chiudi"
                  aria-label="Chiudi"
                  onClick={chiudiCalendarioEvento}
                  disabled={Boolean(calendarioInCorso)}
                >
                  ×
                </button>
              </div>

              <div className="evento-calendario-riepilogo">
                <strong>{eventoCalendario.titolo}</strong>
                <span>
                  {formattaDataIso(
                    eventoCalendario.prossime?.[0],
                    true
                  )}
                  {eventoCalendario.ora
                    ? ` · ${eventoCalendario.ora}${
                        eventoCalendario.oraFine
                          ? `–${eventoCalendario.oraFine}`
                          : ""
                      }`
                    : ""}
                  {eventoCalendario.luogo
                    ? ` · 📍 ${eventoCalendario.luogo}`
                    : ""}
                </span>
              </div>

              <p className="eventi-aiuto">
                Come vuoi salvare questo evento?
              </p>

              <div className="evento-calendario-scelte">
                <button
                  type="button"
                  className="evento-calendario-scelta"
                  onClick={attivaNotificaPushEvento}
                  disabled={Boolean(calendarioInCorso)}
                >
                  <span
                    className="evento-calendario-icona"
                    aria-hidden="true"
                  >
                    🔔
                  </span>
                  <span>
                    <strong>
                      {calendarioInCorso === "push"
                        ? "Attivazione..."
                        : "Notifica push dal sito"}
                    </strong>
                    <small>
                      {eventoCalendario.ora
                        ? "Ti avvisiamo con una notifica push dal sito 1 ora prima dell'evento."
                        : "Ti avvisiamo con una notifica push dal sito alle 9:00 del giorno dell'evento."}
                    </small>
                  </span>
                </button>

                <button
                  type="button"
                  className="evento-calendario-scelta"
                  onClick={aggiungiEventoAlCalendario}
                  disabled={Boolean(calendarioInCorso)}
                >
                  <span
                    className="evento-calendario-icona"
                    aria-hidden="true"
                  >
                    📆
                  </span>
                  <span>
                    <strong>Aggiungi al calendario</strong>
                    <small>
                      Scarica l'evento e aprilo nel calendario del telefono.
                    </small>
                  </span>
                </button>
              </div>

              {calendarioEsito && (
                <p
                  className="evento-calendario-esito"
                  role="status"
                >
                  ✅ {calendarioEsito}
                </p>
              )}

              {calendarioErrore && (
                <p className="eventi-errore" role="alert">
                  {calendarioErrore}
                </p>
              )}

              {ospite && !calendarioEsito && (
                <p className="eventi-aiuto">
                  La notifica push è solo per gli utenti
                  registrati. L&apos;aggiunta al calendario è
                  libera per tutti.
                  {typeof onRichiediAccesso === "function" && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="eventi-btn"
                        onClick={() => {
                          setEventoCalendario(null);
                          onRichiediAccesso();
                        }}
                      >
                        Accedi o registrati
                      </button>
                    </>
                  )}
                </p>
              )}

              <div className="eventi-form-azioni">
                <button
                  type="button"
                  className="eventi-btn"
                  onClick={chiudiCalendarioEvento}
                  disabled={Boolean(calendarioInCorso)}
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {segnalazioneEvento &&
        createPortal(
          <div
            className="eventi-modale-sfondo"
            onMouseDown={(evento) => {
              if (evento.target === evento.currentTarget) {
                setSegnalazioneEvento(null);
              }
            }}
          >
            <form
              className="eventi-form eventi-modale eventi-modale-segnalazione"
              role="dialog"
              aria-modal="true"
              aria-label="Segnala evento"
              onSubmit={inviaSegnalazione}
            >
              <div className="eventi-modale-testa">
                <h3>🚩 Segnala evento</h3>

                <button
                  type="button"
                  className="eventi-modale-chiudi"
                  aria-label="Chiudi"
                  onClick={() => setSegnalazioneEvento(null)}
                  disabled={salvandoSegnalazione}
                >
                  ×
                </button>
              </div>

              <p className="eventi-aiuto">
                {segnalazioneEvento.titolo}
              </p>

              <label className="eventi-campo is-largo">
                Motivazione della segnalazione
                <textarea
                  value={segnalazioneEvento.motivo}
                  onChange={(evento) =>
                    setSegnalazioneEvento((precedente) => ({
                      ...precedente,
                      motivo: evento.target.value
                    }))
                  }
                  placeholder="Scrivi cosa non va o cosa va corretto..."
                  rows={3}
                  maxLength={300}
                  disabled={salvandoSegnalazione}
                  autoFocus
                />
              </label>

              <p className="eventi-aiuto">
                La motivazione resta attaccata all&apos;evento e si
                vede in tempo reale.
              </p>

              {erroreSegnalazione && (
                <p className="eventi-errore" role="alert">
                  {erroreSegnalazione}
                </p>
              )}

              <div className="eventi-form-azioni">
                <button
                  type="submit"
                  className="eventi-salva"
                  disabled={salvandoSegnalazione}
                >
                  {salvandoSegnalazione
                    ? "Invio..."
                    : segnalazioneEvento.giaSegnalato
                    ? "Aggiorna segnalazione"
                    : "Invia segnalazione"}
                </button>

                {segnalazioneEvento.giaSegnalato && (
                  <button
                    type="button"
                    className="eventi-btn"
                    onClick={rimuoviSegnalazione}
                    disabled={salvandoSegnalazione}
                  >
                    Rimuovi segnalazione
                  </button>
                )}

                <button
                  type="button"
                  className="eventi-btn"
                  onClick={() => setSegnalazioneEvento(null)}
                  disabled={salvandoSegnalazione}
                >
                  Annulla
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}

export default CentroEventi;
