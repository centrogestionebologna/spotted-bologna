import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import {
  emojiCategoria as emojiCategoriaPredefinita,
  formattaDataIso
} from "../utils/eventi";

/*
 * Mappa degli eventi del Centro eventi (visibile solo agli admin).
 * Usa MapLibre GL JS e gli stili gratuiti di OpenFreeMap, senza chiavi
 * ne' registrazione. I segnaposto usano le coordinate salvate con
 * l'indirizzo verificato. Se un evento non ha coordinate, si ricavano
 * dal testo del luogo con il Worker: Photon come primo servizio e
 * Nominatim come riserva, senza salvare nulla.
 */

const BOLOGNA = { lat: 44.4949, lon: 11.3426 };
const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

const TEMA_MAPPA_CHIAVE = "spotted-mappa-tema";
const TEMI_MAPPA = {
  scuro: {
    stile: "https://tiles.openfreemap.org/styles/dark"
  },
  chiaro: {
    stile: "https://tiles.openfreemap.org/styles/liberty"
  }
};

const leggiTemaMappa = () => {
  try {
    return window.localStorage.getItem(
      TEMA_MAPPA_CHIAVE
    ) === "chiaro"
      ? "chiaro"
      : "scuro";
  } catch (errore) {
    return "scuro";
  }
};

const numeroCoordinate = (valore) => {
  if (valore === null || valore === undefined || valore === "") {
    return null;
  }

  const numero = Number(valore);
  return Number.isFinite(numero) ? numero : null;
};

const escapeHtml = (valore) =>
  String(valore || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const posizioneEvento = (evento, stimate) => {
  const lat = numeroCoordinate(evento.luogoLat);
  const lon = numeroCoordinate(evento.luogoLon);

  if (lat !== null && lon !== null) {
    return { lat, lon, stimata: false };
  }

  const voce = stimate[evento.id];

  if (voce) {
    return { ...voce, stimata: true };
  }

  return null;
};

async function geocodificaEvento(evento) {
  const luogo = String(evento.luogo || "").trim();

  if (luogo.length < 3) return null;

  const parametri = new URLSearchParams({
    q: luogo.slice(0, 140)
  });

  try {
    const risposta = await fetch(
      `${WORKER_URL}/geocodifica?${parametri.toString()}`
    );

    if (!risposta.ok) return null;

    const dati = await risposta.json();
    const lat = Number(dati?.lat);
    const lon = Number(dati?.lon);

    if (
      !dati?.ok ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < 35 ||
      lat > 48.5 ||
      lon < 6 ||
      lon > 19
    ) {
      return null;
    }

    return { lat, lon, fonte: dati.fonte || "" };
  } catch (errore) {
    return null;
  }
}

/*
 * Il popup sta sotto il segnaposto (icona sopra, descrizione sotto).
 * Dopo l'apertura la mappa si sposta appena per tenere al centro
 * l'insieme segnaposto + descrizione.
 */
const centraEventoConPopup = (mappa, elementoMarcatore) => {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      try {
        const contenitore = mappa.getContainer();
        const nodoPopup = contenitore?.querySelector(
          ".maplibregl-popup"
        );

        if (!contenitore || !nodoPopup) return;

        const rectMappa = contenitore.getBoundingClientRect();
        const rectPopup = nodoPopup.getBoundingClientRect();
        const rectPin =
          elementoMarcatore?.getBoundingClientRect?.();
        let minX = rectPopup.left;
        let maxX = rectPopup.right;
        let minY = rectPopup.top;
        let maxY = rectPopup.bottom;

        if (rectPin && rectPin.width > 0) {
          minX = Math.min(minX, rectPin.left);
          maxX = Math.max(maxX, rectPin.right);
          minY = Math.min(minY, rectPin.top);
          maxY = Math.max(maxY, rectPin.bottom);
        }

        const centroInsiemeX = (minX + maxX) / 2;
        const centroInsiemeY = (minY + maxY) / 2;
        const centroMappaX = rectMappa.left + rectMappa.width / 2;
        const centroMappaY = rectMappa.top + rectMappa.height / 2;
        const dx = centroInsiemeX - centroMappaX;
        const dy = centroInsiemeY - centroMappaY;

        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

        const centro = mappa.unproject([
          contenitore.clientWidth / 2 + dx,
          contenitore.clientHeight / 2 + dy
        ]);

        mappa.easeTo({ center: centro, duration: 280 });
      } catch (errore) {
        return;
      }
    });
  });
};

function MappaEventi({
  eventi = [],
  nomeCategoria = () => "",
  emojiCategoria = emojiCategoriaPredefinita,
  eventoDaMostrare = null
}) {
  const contenitoreRef = useRef(null);
  const mappaRef = useRef(null);
  const popupApertoRef = useRef(null);
  const stileCorrenteRef = useRef("");
  const marcatoriRef = useRef(new Map());
  const ultimoEventoRef = useRef(0);
  const selezioneRef = useRef(0);
  const tentatiRef = useRef(new Set());
  const vistaInizialeRef = useRef(false);
  const utenteHaInteragitoRef = useRef(false);
  const geocodificaInCorsoRef = useRef(true);
  const [tema, setTema] = useState(leggiTemaMappa);
  const [mappaPronta, setMappaPronta] = useState(false);
  const [posizioniStimate, setPosizioniStimate] =
    useState({});
  const [geocodificaInCorso, setGeocodificaInCorso] =
    useState(true);
  const [messaggioSelezione, setMessaggioSelezione] =
    useState("");

  const eventiFuturi = useMemo(
    () =>
      eventi.filter(
        (evento) =>
          evento.stato !== "inAttesa" &&
          (Array.isArray(evento.prossime)
            ? evento.prossime.length > 0
            : true)
      ),
    [eventi]
  );

  useEffect(() => {
    if (!contenitoreRef.current || mappaRef.current) {
      return undefined;
    }

    const marcatori = marcatoriRef.current;
    const stileIniziale = (
      TEMI_MAPPA[leggiTemaMappa()] || TEMI_MAPPA.scuro
    ).stile;
    const mappa = new MapLibreMap({
      container: contenitoreRef.current,
      style: stileIniziale,
      center: [BOLOGNA.lon, BOLOGNA.lat],
      zoom: 13,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false
    });

    mappa.addControl(
      new NavigationControl({
        showCompass: false,
        showZoom: true
      }),
      "top-right"
    );
    mappa.touchZoomRotate.disableRotation();

    const segnaInterazione = () => {
      utenteHaInteragitoRef.current = true;
    };

    mappa.on("dragstart", segnaInterazione);
    mappa.on("wheel", segnaInterazione);
    mappa.on("mousedown", segnaInterazione);
    mappa.on("touchstart", segnaInterazione);

    stileCorrenteRef.current = stileIniziale;
    mappaRef.current = mappa;
    setMappaPronta(true);

    let osservatore = null;

    if (typeof ResizeObserver !== "undefined") {
      osservatore = new ResizeObserver(() => mappa.resize());
      osservatore.observe(contenitoreRef.current);
    }

    const timer = window.setTimeout(
      () => mappa.resize(),
      200
    );

    return () => {
      window.clearTimeout(timer);
      osservatore?.disconnect();

      if (popupApertoRef.current) {
        popupApertoRef.current.remove();
        popupApertoRef.current = null;
      }

      marcatori.forEach((voce) =>
        voce.marcatore.remove()
      );
      marcatori.clear();
      mappa.remove();
      mappaRef.current = null;
      stileCorrenteRef.current = "";
    };
  }, []);

  useEffect(() => {
    const mappa = mappaRef.current;

    if (!mappa || !mappaPronta) return;

    const configurazione =
      TEMI_MAPPA[tema] || TEMI_MAPPA.scuro;

    if (stileCorrenteRef.current === configurazione.stile) {
      return;
    }

    stileCorrenteRef.current = configurazione.stile;
    mappa.setStyle(configurazione.stile);
  }, [tema, mappaPronta]);

  useEffect(() => {
    let attivo = true;
    const mancanti = eventiFuturi.filter((evento) => {
      const lat = numeroCoordinate(evento.luogoLat);
      const lon = numeroCoordinate(evento.luogoLon);
      const luogoTesto = String(evento.luogo || "").trim();

      return (
        (lat === null || lon === null) &&
        luogoTesto.length >= 3 &&
        String(evento.luogoNonTrovato || "").trim() !==
          luogoTesto &&
        !tentatiRef.current.has(evento.id)
      );
    });

    if (mancanti.length === 0) {
      geocodificaInCorsoRef.current = false;
      setGeocodificaInCorso(false);
      return undefined;
    }

    mancanti.forEach((evento) =>
      tentatiRef.current.add(evento.id)
    );
    geocodificaInCorsoRef.current = true;
    setGeocodificaInCorso(true);

    (async () => {
      for (const evento of mancanti.slice(0, 40)) {
        if (!attivo) break;

        const posizione = await geocodificaEvento(evento);

        if (!attivo) break;

        setPosizioniStimate((precedenti) => ({
          ...precedenti,
          [evento.id]: posizione
        }));

        await new Promise((risolvi) =>
          window.setTimeout(risolvi, 300)
        );
      }

      if (attivo) {
        geocodificaInCorsoRef.current = false;
        setGeocodificaInCorso(false);
      }
    })();

    return () => {
      attivo = false;
    };
  }, [eventiFuturi]);

  const eventiConPosizione = useMemo(
    () =>
      eventiFuturi
        .map((evento) => ({
          evento,
          posizione: posizioneEvento(
            evento,
            posizioniStimate
          )
        }))
        .filter((voce) => voce.posizione),
    [eventiFuturi, posizioniStimate]
  );

  useEffect(() => {
    const mappa = mappaRef.current;

    if (!mappa) return;

    if (popupApertoRef.current) {
      popupApertoRef.current.remove();
      popupApertoRef.current = null;
    }

    marcatoriRef.current.forEach((voce) =>
      voce.marcatore.remove()
    );
    marcatoriRef.current.clear();

    if (eventiConPosizione.length === 0) return;

    eventiConPosizione.forEach(({ evento, posizione }) => {
      const categorieEvento =
        Array.isArray(evento.categorie) &&
        evento.categorie.length > 0
          ? evento.categorie
          : evento.categoria
          ? [evento.categoria]
          : [];
      const emojiEvento = [
        ...new Set(
          categorieEvento.slice(0, 2).map((id) => {
            const valore = emojiCategoria(id);
            return String(valore || "").trim();
          })
        )
      ].filter(Boolean);
      const emoji = emojiEvento.join("") || "📍";
      const numeroEmoji = Array.from(emoji).length;
      const doppia = numeroEmoji > 1;
      const tripla = numeroEmoji > 2;
      const classiPunto = `mappa-pin-punto${
        doppia ? " is-doppia" : ""
      }${tripla ? " is-tripla" : ""}`;
      const classiEmoji = `mappa-pin-emoji${
        doppia ? " is-doppia" : ""
      }${tripla ? " is-tripla" : ""}`;
      const element = document.createElement("div");
      const punto = document.createElement("span");
      const testoEmoji = document.createElement("span");

      element.className = "mappa-pin";
      element.title = evento.titolo || "Evento";
      element.setAttribute("role", "button");
      element.setAttribute("tabindex", "0");
      element.setAttribute(
        "aria-label",
        `${evento.titolo || "Evento"} sulla mappa`
      );
      punto.className = classiPunto;
      testoEmoji.className = classiEmoji;
      testoEmoji.textContent = emoji;
      punto.appendChild(testoEmoji);
      element.appendChild(punto);

      const dateTesto = (evento.prossime || [])
        .slice(0, 3)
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
        .join("<br>");
      const linkMappe =
        "https://www.google.com/maps/search/?api=1&query=" +
        `${posizione.lat},${posizione.lon}`;
      const categorieTesto = categorieEvento
        .map((id) => nomeCategoria(id))
        .filter(Boolean)
        .join(", ");
      const contenutoPopup =
        '<div class="mappa-popup">' +
        `<strong>${escapeHtml(evento.titolo)}</strong>` +
        `<span class="mappa-popup-categoria">${escapeHtml(
          categorieTesto
        )}</span>` +
        (evento.descrizione
          ? `<p class="mappa-popup-descrizione">${escapeHtml(
              evento.descrizione
            )}</p>`
          : "") +
        (evento.luogo
          ? `<p class="mappa-popup-luogo">📍 ${escapeHtml(
              evento.luogo
            )}</p>`
          : "") +
        (dateTesto
          ? `<p class="mappa-popup-date">🗓 ${dateTesto}</p>`
          : "") +
        (posizione.stimata
          ? "<small>Posizione stimata dall'indirizzo.</small>"
          : "") +
        `<a href="${linkMappe}" target="_blank" rel="noreferrer">Apri in Google Maps →</a>` +
        "</div>";
      const popup = new Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: "320px",
        anchor: "top",
        offset: [0, 24],
        className: "mappa-popup-bolla"
      }).setHTML(contenutoPopup);
      const marcatore = new Marker({
        element,
        anchor: "center"
      })
        .setLngLat([posizione.lon, posizione.lat])
        .addTo(mappa);

      const apri = () => {
        if (!mappaRef.current) return;

        if (
          popupApertoRef.current &&
          popupApertoRef.current !== popup
        ) {
          popupApertoRef.current.remove();
        }

        popup
          .setLngLat([posizione.lon, posizione.lat])
          .addTo(mappa);
        popupApertoRef.current = popup;
        centraEventoConPopup(mappa, element);
      };

      element.addEventListener("click", (eventoClick) => {
        eventoClick.stopPropagation();
        apri();
      });
      element.addEventListener("keydown", (eventoTasto) => {
        if (
          eventoTasto.key === "Enter" ||
          eventoTasto.key === " "
        ) {
          eventoTasto.preventDefault();
          apri();
        }
      });
      popup.on("close", () => {
        if (popupApertoRef.current === popup) {
          popupApertoRef.current = null;
        }
      });

      marcatoriRef.current.set(evento.id, {
        marcatore,
        popup,
        apri,
        lat: posizione.lat,
        lon: posizione.lon
      });
    });
  }, [eventiConPosizione, nomeCategoria, emojiCategoria]);

  /*
   * La vista iniziale si sceglie una sola volta, quando tutti gli
   * indirizzi sono stati cercati: cosi' la mappa mostra tutti gli
   * eventi in programma. Dopo, resta dove la sposta chi la usa.
   */
  useEffect(() => {
    if (
      vistaInizialeRef.current ||
      geocodificaInCorsoRef.current
    ) {
      return;
    }

    const mappa = mappaRef.current;

    if (!mappa) return;

    if (
      utenteHaInteragitoRef.current ||
      selezioneRef.current > 0
    ) {
      vistaInizialeRef.current = true;
      return;
    }

    const punti = eventiConPosizione.map(({ posizione }) => [
      posizione.lon,
      posizione.lat
    ]);

    if (punti.length === 0) return;

    vistaInizialeRef.current = true;

    if (punti.length === 1) {
      mappa.jumpTo({ center: punti[0], zoom: 14 });
      return;
    }

    const lngMin = Math.min(...punti.map((p) => p[0]));
    const lngMax = Math.max(...punti.map((p) => p[0]));
    const latMin = Math.min(...punti.map((p) => p[1]));
    const latMax = Math.max(...punti.map((p) => p[1]));

    mappa.fitBounds(
      [
        [lngMin, latMin],
        [lngMax, latMax]
      ],
      {
        padding: 44,
        maxZoom: 14,
        duration: 0
      }
    );
  }, [eventiConPosizione, geocodificaInCorso]);

  /*
   * Tocco su un evento della lista: la mappa va sull'evento scelto
   * e apre il suo popup. Se l'evento non e' sulla mappa, lo dice.
   */
  useEffect(() => {
    if (!eventoDaMostrare || !eventoDaMostrare.id) return;
    if (ultimoEventoRef.current === eventoDaMostrare.nonce) return;

    const mappa = mappaRef.current;

    if (!mappa) return;

    const richiesta = selezioneRef.current + 1;
    selezioneRef.current = richiesta;
    const voce = marcatoriRef.current.get(eventoDaMostrare.id);

    if (!voce) {
      if (geocodificaInCorso) {
        setMessaggioSelezione(
          "Cerco l'indirizzo dell'evento..."
        );
        return;
      }

      ultimoEventoRef.current = eventoDaMostrare.nonce;
      setMessaggioSelezione(
        "Questo evento non è sulla mappa: non ha una data in programma o un luogo riconosciuto."
      );
      return;
    }

    ultimoEventoRef.current = eventoDaMostrare.nonce;
    setMessaggioSelezione("");

    /*
     * Il popup si apre a volo finito: cosi' la mappa lo tiene
     * tutto dentro i suoi bordi, descrizione compresa.
     */
    let timerPopup = null;
    const apriPopup = () => {
      if (selezioneRef.current !== richiesta) return;

      if (timerPopup) {
        window.clearTimeout(timerPopup);
        timerPopup = null;
      }

      mappa.off("moveend", apriPopup);

      if (!mappaRef.current) return;

      voce.apri();
    };

    mappa.once("moveend", apriPopup);
    timerPopup = window.setTimeout(apriPopup, 1200);
    mappa.flyTo({
      center: [voce.lon, voce.lat],
      zoom: 15,
      duration: 600
    });
  }, [
    eventoDaMostrare,
    eventiConPosizione,
    geocodificaInCorso
  ]);

  const cambiaTema = (nuovoTema) => {
    if (nuovoTema !== "chiaro" && nuovoTema !== "scuro") {
      return;
    }

    setTema(nuovoTema);

    try {
      window.localStorage.setItem(
        TEMA_MAPPA_CHIAVE,
        nuovoTema
      );
    } catch (errore) {
      console.warn("Tema della mappa non salvato:", errore);
    }
  };

  const senzaPosizione =
    eventiFuturi.length - eventiConPosizione.length;

  /*
   * Niente stopPropagation qui: MapLibre ascolta mouse e dito
   * sull'area della mappa. Lo swipe della pagina e' gia' bloccato
   * in App.js quando il gesto parte dalla mappa.
   */
  return (
    <div className={`eventi-mappa-wrap is-${tema}`}>
      <div className="eventi-mappa-testa">
        <div className="eventi-mappa-info">
          <span className="eventi-mappa-conteggio">
            📍 {eventiFuturi.length}{" "}
            {eventiFuturi.length === 1
              ? "evento in programma"
              : "eventi in programma"}
          </span>

          {messaggioSelezione ? (
            <span className="eventi-mappa-stato">
              {messaggioSelezione}
            </span>
          ) : geocodificaInCorso ? (
            <span className="eventi-mappa-stato">
              Cerco gli indirizzi...
            </span>
          ) : null}
        </div>

        <div
          className="eventi-mappa-tema"
          role="group"
          aria-label="Tema della mappa"
        >
          <button
            type="button"
            className={`eventi-mappa-tema-btn${
              tema === "chiaro" ? " is-attivo" : ""
            }`}
            aria-pressed={tema === "chiaro"}
            onClick={() => cambiaTema("chiaro")}
          >
            ☀️ Chiaro
          </button>
          <button
            type="button"
            className={`eventi-mappa-tema-btn${
              tema === "scuro" ? " is-attivo" : ""
            }`}
            aria-pressed={tema === "scuro"}
            onClick={() => cambiaTema("scuro")}
          >
            🌙 Scuro
          </button>
        </div>
      </div>

      <div className="eventi-mappa-riquadro">
        <div
          ref={contenitoreRef}
          className="eventi-mappa"
          role="application"
          aria-label="Mappa degli eventi"
        />

        <div className="eventi-mappa-attrib">
          <a
            href="https://openfreemap.org"
            target="_blank"
            rel="noreferrer"
          >
            OpenFreeMap
          </a>
          {" · "}
          <a
            href="https://openmaptiles.org/"
            target="_blank"
            rel="noreferrer"
          >
            © OpenMapTiles
          </a>
          {" · "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap
          </a>
        </div>
      </div>

      <p className="eventi-aiuto eventi-mappa-aiuto">
        Tocca un segnaposto per vedere l'evento.
        {senzaPosizione > 0
          ? ` ${senzaPosizione} ${
              senzaPosizione === 1 ? "evento" : "eventi"
            } senza un luogo riconoscibile non sono sulla mappa.`
          : ""}
      </p>
    </div>
  );
}

export default MappaEventi;
