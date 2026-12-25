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
import { notificaPropostaGruppo } from "../services/pushSender";
import MappaEventi from "./MappaEventi";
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

async function chiamaWorkerEventi(percorso, opzioni = {}) {
  const token = await auth.currentUser?.getIdToken();
  const pubblico = percorso === "/eventi/dati";

  if (!token && !pubblico) {
    throw new Error("Sessione scaduta: rifai l'accesso.");
  }

  const risposta = await fetch(`${WORKER_URL}${percorso}`, {
    ...opzioni,
    headers: {
      "Content-Type": "application/json",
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
  luogo: "",
  luogoLat: null,
  luogoLon: null,
  luogoVerificato: false,
  descrizione: "",
  ripetizioni: []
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
  onPropostaCreata = null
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
  const [categorieCustom, setCategorieCustom] = useState([]);
  const [categorieEliminate, setCategorieEliminate] = useState([]);
  const [caricamento, setCaricamento] = useState(true);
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
  const [emojiInModifica, setEmojiInModifica] =
    useState({});
  const [salvandoEmoji, setSalvandoEmoji] =
    useState("");
  const [erroreEmoji, setErroreEmoji] = useState("");
  const [descrizioniInModifica, setDescrizioniInModifica] =
    useState({});
  const [salvandoDescrizione, setSalvandoDescrizione] =
    useState("");
  const [erroreDescrizione, setErroreDescrizione] = useState("");
  const [mostraContenutiCategorie, setMostraContenutiCategorie] =
    useState(true);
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

  const [propostaEvento, setPropostaEvento] = useState(null);
  const [propostaTesto, setPropostaTesto] = useState("");
  const [propostaInCorso, setPropostaInCorso] = useState(false);
  const [propostaErrore, setPropostaErrore] = useState("");
  const mostraEventoSullaMappa = (evento) => {
    if (
      !isAdmin ||
      !evento?.id ||
      evento.stato === "inAttesa"
    ) {
      return;
    }

    nonceMappaRef.current += 1;
    setEventoDaMostrareSullaMappa({
      id: evento.id,
      nonce: nonceMappaRef.current
    });
    mappaSezioneRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  };

  const caricaDati = useCallback(async () => {
    setCaricamento(true);

    try {
      const dati = await chiamaWorkerEventi(
        "/eventi/dati"
      );
      const listaCategorie = (
        Array.isArray(dati.categorie) ? dati.categorie : []
      )
        .filter((categoria) => categoria.nome)
        .map((categoria) => {
          const voce = {
            id: categoria.id,
            nome: String(categoria.nome),
            emoji:
              typeof categoria.emoji === "string"
                ? categoria.emoji
                : "",
            createdAt: categoria.createdAt || ""
          };

          if (typeof categoria.descrizione === "string") {
            voce.descrizione = categoria.descrizione;
          }

          return voce;
        });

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
      setErrore("");
    } catch (erroreCaricamento) {
      console.error(
        "Errore nel caricamento del centro eventi:",
        erroreCaricamento
      );
      setErrore(
        "Non è stato possibile caricare gli eventi. Controlla la connessione e riprova."
      );
    } finally {
      setCaricamento(false);
    }
  }, []);

  useEffect(() => {
    caricaDati();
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
      setUltimoEsitoDrive(dati.ultimoEsitoDrive || "");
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
        descrizione:
          personalizzata?.descrizione !== undefined
            ? personalizzata.descrizione
            : categoria.descrizione || "",
        predefinita: true
      });
    });

    customById.forEach((categoria) => {
      elenco.push({
        id: categoria.id,
        nome: categoria.nome,
        emoji: categoria.emoji || "📍",
        descrizione: categoria.descrizione || "",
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

  const conteggioPerCategoria = useMemo(() => {
    const conteggi = new Map();

    eventi.forEach((evento) => {
      categorieDiEvento(evento).forEach((chiave) => {
        conteggi.set(chiave, (conteggi.get(chiave) || 0) + 1);
      });
    });

    return conteggi;
  }, [eventi]);

  const oggiCorrente = oggiIso();

  const { giorniDisponibili, conteggioGiorni } = useMemo(() => {
    const mappa = new Map();
    const aggiungi = (iso, id) => {
      if (!iso) return;
      if (!mappa.has(iso)) mappa.set(iso, new Set());
      mappa.get(iso).add(id);
    };

    eventi.forEach((evento) => {
      prossimeOccorrenze(evento, oggiCorrente, 8).forEach((iso) =>
        aggiungi(iso, evento.id)
      );
    });

    const domani = aggiungiGiorniIso(oggiCorrente, 1);

    if (!mappa.has(oggiCorrente)) mappa.set(oggiCorrente, new Set());
    if (!mappa.has(domani)) mappa.set(domani, new Set());

    const giorni = [...mappa.keys()].sort().slice(0, 20);
    const conteggi = new Map();

    giorni.forEach((iso) =>
      conteggi.set(iso, mappa.get(iso)?.size || 0)
    );

    return { giorniDisponibili: giorni, conteggioGiorni: conteggi };
  }, [eventi, oggiCorrente]);

  const eventiFiltrati = useMemo(
    () =>
      eventi
        .filter(
          (evento) =>
            (categoriaAttiva === "tutte" ||
              categorieDiEvento(evento).includes(
                categoriaAttiva
              )) &&
            (giornoAttivo === "tutti" ||
              eventoNelGiorno(evento, giornoAttivo))
        )
        .map((evento) => ({
          ...evento,
          prossime: prossimeOccorrenze(
            evento,
            oggiCorrente,
            6
          )
        }))
        .sort((a, b) => {
          const attesaA = a.stato === "inAttesa" ? 0 : 1;
          const attesaB = b.stato === "inAttesa" ? 0 : 1;

          if (attesaA !== attesaB) return attesaA - attesaB;

          const dataA = a.prossime[0] || "9999-12-31";
          const dataB = b.prossime[0] || "9999-12-31";

          if (dataA !== dataB) return dataA.localeCompare(dataB);

          return String(a.titolo || "").localeCompare(
            String(b.titolo || ""),
            "it"
          );
        }),
    [eventi, categoriaAttiva, giornoAttivo, oggiCorrente]
  );

  const eventiInAttesa = useMemo(
    () => eventi.filter((evento) => evento.stato === "inAttesa"),
    [eventi]
  );

  /* Gli eventi non ancora approvati restano nella lista, non sulla mappa. */
  const eventiMappa = useMemo(
    () =>
      eventiFiltrati.filter(
        (evento) => evento.stato !== "inAttesa"
      ),
    [eventiFiltrati]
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

    if (giornoAttivo !== "tutti") {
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
      luogo: evento.luogo || "",
      luogoLat,
      luogoLon,
      luogoVerificato: Boolean(
        evento.luogo && luogoLat !== null && luogoLon !== null
      ),
      descrizione: evento.descrizione || "",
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
          evento: dati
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
    if (!utente?.uid) {
      if (typeof onRichiediAccesso === "function") {
        onRichiediAccesso();
      }
      return;
    }

    if (!evento?.id || reazioneInCorso === evento.id) return;

    if (!utente?.uid) {
      if (typeof onRichiediAccesso === "function") {
        onRichiediAccesso();
      }
      return;
    }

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
      if (typeof onRichiediAccesso === "function") {
        onRichiediAccesso();
      }
      return;
    }

    setPropostaErrore("");
    setPropostaTesto("");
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
        requiredLikes: 10,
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
        "Cartella salvata. Il controllo automatico parte ogni giorno alle 8, anche se l'IA non è disponibile."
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

  const salvaEmojiCategoria = async (categoria) => {
    if (!categoria?.id || salvandoEmoji) return;

    setErroreEmoji("");
    setSalvandoEmoji(categoria.id);

    const emoji = String(
      emojiInModifica[categoria.id] ??
        categoria.emoji ??
        ""
    ).trim();

    try {
      await chiamaWorkerEventi(
        "/eventi/categorie/salva",
        {
          method: "POST",
          body: JSON.stringify({
            id: categoria.id,
            nome: categoria.nome,
            emoji
          })
        }
      );
      setEmojiInModifica((precedenti) => {
        const nuovo = { ...precedenti };
        delete nuovo[categoria.id];
        return nuovo;
      });
      await caricaDati();
    } catch (erroreSalvataggioEmoji) {
      console.error(
        "Errore nel salvataggio dell'emoji:",
        erroreSalvataggioEmoji
      );
      setErroreEmoji(
        "Non è stato possibile salvare l'emoji. Riprova."
      );
    } finally {
      setSalvandoEmoji("");
    }
  };

  const salvaDescrizioneCategoria = async (categoria) => {
    if (!categoria?.id || salvandoDescrizione) return;

    setErroreDescrizione("");
    setSalvandoDescrizione(categoria.id);

    const descrizione = String(
      descrizioniInModifica[categoria.id] ??
        categoria.descrizione ??
        ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 600);

    try {
      await chiamaWorkerEventi(
        "/eventi/categorie/salva",
        {
          method: "POST",
          body: JSON.stringify({
            id: categoria.id,
            nome: categoria.nome,
            descrizione
          })
        }
      );
      setDescrizioniInModifica((precedenti) => {
        const nuovo = { ...precedenti };
        delete nuovo[categoria.id];
        return nuovo;
      });
      await caricaDati();
    } catch (erroreSalvataggioDescrizione) {
      console.error(
        "Errore nel salvataggio del contenuto della categoria:",
        erroreSalvataggioDescrizione
      );
      setErroreDescrizione(
        "Non è stato possibile salvare il contenuto della categoria. Riprova."
      );
    } finally {
      setSalvandoDescrizione("");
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
            {ospite
              ? "Ospite"
              : etichettaRuolo === "admin"
              ? "Solo admin"
              : etichettaRuolo.charAt(0).toUpperCase() +
                etichettaRuolo.slice(1)}
          </span>
          <h1>Centro eventi</h1>
          <p>
            {ospite
              ? "Swipe a destra per tornare indietro"
              : "Swipe a destra per tornare alle chat"}
          </p>
        </div>
      </div>

      {errore && (
        <p className="eventi-errore" role="alert">
          {errore}
        </p>
      )}

      {isAdmin && (
      <section className="eventi-sezione eventi-auto">
        <div className="eventi-sezione-testa">
          <h2>CONTROLLI AUTOMATICI</h2>
          <span className="eventi-auto-ogni">Ogni giorno alle 8</span>
        </div>

        <p className="eventi-aiuto">
          Ogni giorno alle 8 il Worker controlla da solo i file della
          cartella Google Drive, compresi i file Excel (.xlsx). Gli
          eventi trovati arrivano tra gli eventi con l'etichetta «Da
          controllare». Se l'IA non è disponibile, il controllo parte
          lo stesso e riprova più tardi.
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

      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Categorie</h2>

          {isAdmin && (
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
          )}
        </div>

        <FilaScorrevole
          className="eventi-categorie"
          role="group"
          aria-label="Filtra per categoria"
        >
          <button
            type="button"
            className={`eventi-categoria${
              categoriaAttiva === "tutte"
                ? " is-attiva"
                : ""
            }`}
            onClick={() => setCategoriaAttiva("tutte")}
          >
            Tutte
            <span>{eventi.length}</span>
          </button>

          {categorie.map((categoria) => (
            <span
              key={categoria.id}
              className="eventi-categoria-wrap"
            >
              <button
                type="button"
                className={`eventi-categoria${
                  categoriaAttiva === categoria.id
                    ? " is-attiva"
                    : ""
                }`}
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

              {isAdmin && (
                <button
                  type="button"
                  className="eventi-categoria-rimuovi"
                  aria-label={`Rimuovi categoria ${categoria.nome}`}
                  onClick={() =>
                    eliminaCategoria(categoria)
                  }
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </FilaScorrevole>

        {isAdmin && categorie.length > 0 && (
          <details className="eventi-emoji-modifica">
            <summary>
              ✏️ Modifica emoji delle categorie
            </summary>

            <p className="eventi-aiuto">
              Le emoji compaiono sui segnaposto della mappa. Se un
              evento ha due categorie, compaiono tutte e due.
            </p>

            <div className="eventi-emoji-elenco">
              {categorie.map((categoria) => {
                const valore =
                  emojiInModifica[categoria.id] !==
                  undefined
                    ? emojiInModifica[categoria.id]
                    : categoria.emoji || "";

                return (
                  <form
                    key={categoria.id}
                    className="eventi-emoji-riga"
                    onSubmit={(eventoModulo) => {
                      eventoModulo.preventDefault();
                      salvaEmojiCategoria(categoria);
                    }}
                  >
                    <span className="eventi-emoji-nome">
                      {categoria.nome}
                    </span>

                    <input
                      type="text"
                      className="eventi-emoji-input"
                      value={valore}
                      onChange={(eventoInput) =>
                        setEmojiInModifica(
                          (precedenti) => ({
                            ...precedenti,
                            [categoria.id]:
                              eventoInput.target.value
                          })
                        )
                      }
                      placeholder="📍"
                      maxLength={16}
                      aria-label={`Emoji per ${categoria.nome}`}
                      disabled={
                        salvandoEmoji === categoria.id
                      }
                    />

                    <button
                      type="submit"
                      className="eventi-btn"
                      disabled={
                        salvandoEmoji === categoria.id
                      }
                    >
                      {salvandoEmoji === categoria.id
                        ? "Salvo..."
                        : "Salva"}
                    </button>
                  </form>
                );
              })}
            </div>

            {erroreEmoji && (
              <p className="eventi-errore" role="alert">
                {erroreEmoji}
              </p>
            )}
          </details>
        )}

        {isAdmin && mostraNuovaCategoria && (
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

      {isAdmin && categorie.length > 0 && (
        <section className="eventi-sezione eventi-categorie-ia">
          <div className="eventi-sezione-testa">
            <h2>Cosa contengono le categorie</h2>

            <button
              type="button"
              className="eventi-btn"
              onClick={() =>
                setMostraContenutiCategorie(
                  (valore) => !valore
                )
              }
            >
              {mostraContenutiCategorie
                ? "Nascondi"
                : "Mostra"}
            </button>
          </div>

          <p className="eventi-aiuto">
            Scrivi cosa include ogni categoria. L'IA legge questi
            testi per scegliere la categoria giusta quando crea gli
            eventi automatici. Puoi modificarli e salvarli: valgono
            subito per i controlli successivi.
          </p>

          {mostraContenutiCategorie && (
            <div className="eventi-contenuti-elenco">
              {categorie.map((categoria) => {
                const valore =
                  descrizioniInModifica[categoria.id] !==
                  undefined
                    ? descrizioniInModifica[categoria.id]
                    : categoria.descrizione || "";

                return (
                  <form
                    key={categoria.id}
                    className="eventi-contenuto-riga"
                    onSubmit={(eventoModulo) => {
                      eventoModulo.preventDefault();
                      salvaDescrizioneCategoria(categoria);
                    }}
                  >
                    <label
                      className="eventi-contenuto-nome"
                      htmlFor={`contenuto-categoria-${categoria.id}`}
                    >
                      {categoria.emoji
                        ? `${categoria.emoji} `
                        : ""}
                      {categoria.nome}
                    </label>

                    <textarea
                      id={`contenuto-categoria-${categoria.id}`}
                      value={valore}
                      onChange={(eventoInput) =>
                        setDescrizioniInModifica(
                          (precedenti) => ({
                            ...precedenti,
                            [categoria.id]:
                              eventoInput.target.value
                          })
                        )
                      }
                      placeholder="Scrivi gli argomenti di questa categoria..."
                      rows={2}
                      maxLength={600}
                      disabled={
                        salvandoDescrizione === categoria.id
                      }
                    />

                    <div className="eventi-contenuto-azioni">
                      <span>{valore.length}/600</span>

                      <button
                        type="submit"
                        className="eventi-btn"
                        disabled={
                          salvandoDescrizione === categoria.id
                        }
                      >
                        {salvandoDescrizione === categoria.id
                          ? "Salvo..."
                          : "Salva contenuto"}
                      </button>
                    </div>
                  </form>
                );
              })}
            </div>
          )}

          {erroreDescrizione && (
            <p className="eventi-errore" role="alert">
              {erroreDescrizione}
            </p>
          )}
        </section>
      )}

      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>Giorno</h2>
        </div>

        <FilaScorrevole
          className="eventi-categorie"
          role="group"
          aria-label="Filtra per giorno"
        >
          <button
            type="button"
            className={`eventi-categoria${
              giornoAttivo === "tutti" ? " is-attiva" : ""
            }`}
            aria-pressed={giornoAttivo === "tutti"}
            onClick={() => setGiornoAttivo("tutti")}
          >
            Tutti
            <span>{eventi.length}</span>
          </button>

          {giorniDisponibili.map((iso) => (
            <button
              key={iso}
              type="button"
              className={`eventi-categoria${
                giornoAttivo === iso ? " is-attiva" : ""
              }`}
              aria-pressed={giornoAttivo === iso}
              onClick={() =>
                setGiornoAttivo(
                  giornoAttivo === iso ? "tutti" : iso
                )
              }
            >
              {etichettaGiornoBreve(iso, oggiCorrente)}
              <span>{conteggioGiorni.get(iso) || 0}</span>
            </button>
          ))}
        </FilaScorrevole>
      </section>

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

      {isAdmin && (
        <section
          ref={mappaSezioneRef}
          className="eventi-sezione eventi-mappa-sezione"
        >
          <div className="eventi-sezione-testa">
            <h2>🗺️ Mappa eventi</h2>
            <span className="eventi-mappa-solo-admin">
              Solo admin
            </span>
          </div>

          <p className="eventi-aiuto">
            Vedi sulla mappa gli eventi approvati in programma per la
            categoria e il giorno scelti. Gli eventi ancora da
            approvare non compaiono sulla mappa. Gli indirizzi già
            verificati sono esatti; gli altri vengono cercati dal
            testo del luogo.
          </p>

          <MappaEventi
            eventi={eventiMappa}
            nomeCategoria={nomeCategoria}
            emojiCategoria={emojiPerCategoria}
            eventoDaMostrare={eventoDaMostrareSullaMappa}
          />
        </section>
      )}

      <section className="eventi-sezione">
        <div className="eventi-sezione-testa">
          <h2>
            Eventi
            {categoriaAttiva !== "tutte" &&
              ` · ${nomeCategoria(categoriaAttiva)}`}
            {giornoAttivo !== "tutti" &&
              ` · ${etichettaGiornoBreve(
                giornoAttivo,
                oggiCorrente
              )}`}
          </h2>

          <div className="eventi-testa-azioni">
            {isAdmin && (
              <span className="eventi-totale-eventi">
                Eventi totali:{" "}
                <strong>{eventi.length}</strong>
              </span>
            )}

            {puoCreare && (
              <button
                type="button"
                className="eventi-btn eventi-btn-principale"
                onClick={apriNuovoEvento}
              >
                + Nuovo evento
              </button>
            )}
          </div>
        </div>

        <p className="eventi-aiuto">
          Gli eventi passati senza ripetizioni vengono eliminati
          automaticamente. Gli eventi con ripetizioni restano.
          {isAdmin
            ? " Tocca un evento approvato per vederlo sulla mappa."
            : ""}
        </p>

        {puoApprovare && eventiInAttesa.length > 0 && (
          <div className="eventi-azioni-massa">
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
          </div>
        )}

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

              <CampoIndirizzo
                valore={form.luogo}
                verificato={form.luogoVerificato}
                onCambia={cambiaLuogo}
                onSeleziona={selezionaLuogo}
              />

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

        {ruolo === "moderatore" && (
          <p className="eventi-aiuto">
            Puoi approvare o eliminare le proposte in attesa.
          </p>
        )}

        {!caricamento && eventiFiltrati.length === 0 && (
          <p className="eventi-vuoto">
            {categoriaAttiva !== "tutte" ||
            giornoAttivo !== "tutti"
              ? "Nessun evento con questi filtri."
              : "Nessun evento in questa categoria."}
            {puoCreare
              ? " Tocca «+ Nuovo evento» per aggiungerne uno."
              : ""}
          </p>
        )}

        {!caricamento && eventiFiltrati.length > 0 && (
          <FilaScorrevole className="eventi-lista">
            {eventiFiltrati.map((evento) => (
              <article
                key={evento.id}
                className={`evento-card${
                  evento.prossime.length === 0
                    ? " is-concluso"
                    : ""
                }${
                  evento.stato === "inAttesa"
                    ? " is-in-attesa"
                    : ""
                }${
                  isAdmin && evento.stato !== "inAttesa"
                    ? " is-selezionabile"
                    : ""
                }`}
                onClick={
                  isAdmin && evento.stato !== "inAttesa"
                    ? (clickEvent) => {
                        if (
                          clickEvent.target instanceof Element &&
                          clickEvent.target.closest("a, button")
                        ) {
                          return;
                        }

                        mostraEventoSullaMappa(evento);
                      }
                    : undefined
                }
              >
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
                      onClick={() => approvaEvento(evento)}
                    >
                      ✓ Approva
                    </button>
                  )}

                  {puoModificareEvento(evento) && (
                    <button
                      type="button"
                      onClick={() => apriModifica(evento)}
                    >
                      ✏️ Modifica
                    </button>
                  )}

                  {puoEliminareEvento(evento) && (
                    <button
                      type="button"
                      onClick={() => eliminaEvento(evento)}
                    >
                      🗑 Elimina
                    </button>
                  )}
                </div>
              </div>

              <h3>{evento.titolo}</h3>

              {evento.luogo && (
                <p className="evento-card-luogo">
                  📍 {evento.luogo}
                </p>
              )}

              {evento.descrizione && (
                <p>{evento.descrizione}</p>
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
                    aria-pressed={Boolean(
                      evento.miaSegnalazione
                    )}
                    disabled={reazioneInCorso === evento.id}
                    onClick={() =>
                      reagisciEvento(evento, "segnala")
                    }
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

                  {evento.stato !== "inAttesa" && (
                    <button
                      type="button"
                      className="evento-reazione is-proponi"
                      onClick={() => apriPropostaGruppo(evento)}
                    >
                      👥 <span>Proponi gruppo</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </FilaScorrevole>
        )}
      </section>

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

              <p className="eventi-aiuto">
                ⏳ Stessa logica delle proposte gruppo: 7 giorni per
                raggiungere 10 like, poi 7 giorni per usare la chat
                del gruppo.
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

    </div>
  );
}

export default CentroEventi;
