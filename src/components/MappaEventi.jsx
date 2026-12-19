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
 * ne' registrazione. I segnaposto usano solo le coordinate salvate
 * con l'evento: il Worker le prepara prima con /eventi/geocodifica,
 * cosi' la mappa mostra subito tutti gli eventi senza aspettare.
 * Sopra lo stile di base si applica una tavolozza personalizzata
 * (notte viola/oro, giorno crema/terracotta) con edifici in 3D.
 */

const BOLOGNA = { lat: 44.4949, lon: 11.3426 };

const TEMA_MAPPA_CHIAVE = "spotted-mappa-tema";
const TEMI_MAPPA = {
  scuro: {
    stile: "https://tiles.openfreemap.org/styles/dark"
  },
  chiaro: {
    stile: "https://tiles.openfreemap.org/styles/liberty"
  }
};

const ID_EDIFICI_3D = "eventi-edifici-3d";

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

const posizioneEvento = (evento) => {
  const lat = numeroCoordinate(evento.luogoLat);
  const lon = numeroCoordinate(evento.luogoLon);

  if (lat === null || lon === null) return null;

  return { lat, lon };
};

/*
 * Tavolozza della mappa: cambia i colori dello stile OpenFreeMap e
 * aggiunge gli edifici in 3D con un gradiente.
 */
function applicaStilePersonalizzato(mappa, tema) {
  if (!mappa || !mappa.getStyle?.()) return;

  const scuro = tema !== "chiaro";
  const colore = (id, proprieta, valore) => {
    if (!mappa.getLayer(id)) return;

    try {
      mappa.setPaintProperty(id, proprieta, valore);
    } catch (errore) {
      /* Lo strato non accetta questa proprieta': si ignora. */
    }
  };

  if (scuro) {
    colore("background", "background-color", "#070b1c");
    colore("water", "fill-color", "#0f1b40");
    colore("waterway", "line-color", "#17275a");
    colore("landcover_ice_shelf", "fill-color", "#101733");
    colore("landcover_glacier", "fill-color", "#0a0f25");
    colore("landuse_residential", "fill-color", "#0c1229");
    colore("landcover_wood", "fill-color", "#0c1f24");
    colore("landuse_park", "fill-color", "#0d2222");
    colore("building", "fill-color", "#141a38");
    colore("building", "fill-outline-color", "#252e5c");
    colore("highway_path", "line-color", "#1c2448");
    colore("highway_minor", "line-color", "#28315c");
    colore("highway_major_casing", "line-color", "#0d1229");
    colore("highway_major_inner", "line-color", "#3f4a9c");
    colore("highway_major_subtle", "line-color", "#2a3270");
    colore("highway_motorway_casing", "line-color", "#10142f");
    colore("highway_motorway_inner", "line-color", "#f0a95c");
    colore("highway_motorway_subtle", "line-color", "#3a2c66");
    colore("railway_transit", "line-color", "#1a2148");
    colore("railway_transit_dashline", "line-color", "#0a0e22");
    colore("railway_minor", "line-color", "#1a2148");
    colore("railway_minor_dashline", "line-color", "#0a0e22");
    colore("railway", "line-color", "#1a2148");
    colore("railway_dashline", "line-color", "#0a0e22");
    colore("boundary_state", "line-color", "#3a3f7c");
    colore("boundary_country_z0-4", "line-color", "#343a72");
    colore("boundary_country_z5-", "line-color", "#343a72");
    colore("water_name", "text-color", "#7d98db");
    colore("water_name", "text-halo-color", "#060a19");
    colore("highway_name_other", "text-color", "#9ea4d8");
    colore("highway_name_other", "text-halo-color", "#060a19");
    colore("highway_name_motorway", "text-color", "#f2c48e");
    colore("highway_name_motorway", "text-halo-color", "#060a19");
    colore("road_oneway", "icon-opacity", 0.25);
    colore("road_oneway_opposite", "icon-opacity", 0.25);

    [
      "place_other",
      "place_suburb",
      "place_village",
      "place_town",
      "place_city",
      "place_city_large",
      "place_state",
      "place_country_other",
      "place_country_minor",
      "place_country_major"
    ].forEach((id) => {
      colore(id, "text-color", "#c8c3e8");
      colore(id, "text-halo-color", "#070b1c");
    });
  } else {
    colore("background", "background-color", "#f4efe8");
    colore("park", "fill-color", "#e4f0da");
    colore("park_outline", "line-color", "#c7ddb8");
    colore("landuse_residential", "fill-color", "#fbf6ef");
    colore("landcover_wood", "fill-color", "#d4e6c3");
    colore("landcover_grass", "fill-color", "#e4f0d8");
    colore("water", "fill-color", "#a7d4ee");
    colore("waterway_river", "line-color", "#9ac9e5");
    colore("waterway_other", "line-color", "#9ac9e5");
    colore("waterway_stream_canal", "line-color", "#9ac9e5");
    colore("building", "fill-color", "#efe3d7");
    colore("building", "fill-outline-color", "#dbc8b8");

    [
      "road_path_pedestrian",
      "road_minor",
      "road_service_track",
      "road_secondary_tertiary"
    ].forEach((id) => colore(id, "line-color", "#ffffff"));

    [
      "road_minor_casing",
      "road_service_track_casing",
      "road_link_casing",
      "road_secondary_tertiary_casing",
      "road_trunk_primary_casing",
      "road_motorway_casing"
    ].forEach((id) => colore(id, "line-color", "#e7d8c9"));

    [
      "road_trunk_primary",
      "road_motorway",
      "road_motorway_link",
      "road_link"
    ].forEach((id) => colore(id, "line-color", "#f6b26b"));

    [
      "label_other",
      "label_village",
      "label_town",
      "label_city",
      "label_city_capital",
      "label_state",
      "label_country_3",
      "label_country_2",
      "label_country_1",
      "highway-name-major",
      "highway-name-minor",
      "highway-name-path",
      "poi_r20",
      "poi_r7",
      "poi_r1"
    ].forEach((id) => {
      colore(id, "text-color", "#5f5266");
      colore(id, "text-halo-color", "#ffffff");
    });

    colore("water_name_point_label", "text-color", "#4b7bb0");
    colore("water_name_line_label", "text-color", "#4b7bb0");
  }

  /*
   * Edifici in 3D: nello stile chiaro esiste gia' lo strato
   * "building-3d"; in quello scuro lo aggiungiamo noi.
   */
  const gradienteEdifici = scuro
    ? [
        "interpolate",
        ["linear"],
        ["coalesce", ["get", "render_height"], 8],
        0,
        "#1a2047",
        15,
        "#33296e",
        40,
        "#7a4bd1",
        90,
        "#c07bff"
      ]
    : [
        "interpolate",
        ["linear"],
        ["coalesce", ["get", "render_height"], 8],
        0,
        "#f2e5da",
        15,
        "#e9cdbd",
        40,
        "#dcae98",
        90,
        "#c98b76"
      ];

  if (mappa.getLayer("building-3d")) {
    colore("building-3d", "fill-extrusion-color", gradienteEdifici);
    colore("building-3d", "fill-extrusion-opacity", 0.85);
    colore("building-3d", "fill-extrusion-vertical-gradient", true);
    return;
  }

  if (
    !mappa.getLayer(ID_EDIFICI_3D) &&
    mappa.getSource("openmaptiles")
  ) {
    const primaEtichetta = mappa
      .getStyle()
      .layers.find((strato) => strato.type === "symbol");

    try {
      mappa.addLayer(
        {
          id: ID_EDIFICI_3D,
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 13.8,
          filter: ["!", ["has", "hide_3d"]],
          paint: {
            "fill-extrusion-height": [
              "interpolate",
              ["linear"],
              ["zoom"],
              13.8,
              0,
              14.4,
              ["coalesce", ["get", "render_height"], 8]
            ],
            "fill-extrusion-base": [
              "coalesce",
              ["get", "render_min_height"],
              0
            ],
            "fill-extrusion-color": gradienteEdifici,
            "fill-extrusion-opacity": 0.9,
            "fill-extrusion-vertical-gradient": true
          }
        },
        primaEtichetta?.id
      );
    } catch (errore) {
      /* Se lo stile non ha i dati degli edifici, resta la mappa 2D. */
    }
  }
}

/*
 * Sposta appena la mappa per portare il popup al centro e dentro i
 * bordi: il titolo, la descrizione e il link restano sempre leggibili.
 */
const centraPopupNellaMappa = (mappa) => {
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
        const centroMappaX = rectMappa.left + rectMappa.width / 2;
        const centroMappaY = rectMappa.top + rectMappa.height / 2;
        const centroPopupX = rectPopup.left + rectPopup.width / 2;
        const centroPopupY = rectPopup.top + rectPopup.height / 2;
        const margine = 10;
        let dx = centroPopupX - centroMappaX;
        let dy = centroPopupY - centroMappaY;

        if (Math.abs(dx) < 4 && Math.abs(dy) < 8) return;

        /*
         * Il limite tiene il popup dentro la mappa; se il popup e'
         * piu' grande della mappa, si punta solo al centro.
         */
        const dxMin =
          rectPopup.right - rectMappa.right + margine;
        const dxMax =
          rectPopup.left - rectMappa.left - margine;
        const dyMin =
          rectPopup.bottom - rectMappa.bottom + margine;
        const dyMax =
          rectPopup.top - rectMappa.top - margine;

        dx =
          dxMin > dxMax
            ? centroPopupX - centroMappaX
            : Math.min(Math.max(dx, dxMin), dxMax);
        dy =
          dyMin > dyMax
            ? centroPopupY - centroMappaY
            : Math.min(Math.max(dy, dyMin), dyMax);

        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

        const centro = mappa.unproject([
          contenitore.clientWidth / 2 + dx,
          contenitore.clientHeight / 2 + dy
        ]);

        mappa.easeTo({
          center: centro,
          duration: 280,
          essential: true
        });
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
  eventoDaMostrare = null,
  chiaveVista = ""
}) {
  const contenitoreRef = useRef(null);
  const mappaRef = useRef(null);
  const popupApertoRef = useRef(null);
  const stileCorrenteRef = useRef("");
  const marcatoriRef = useRef(new Map());
  const ultimoEventoRef = useRef(0);
  const selezioneRef = useRef(0);
  const vistaInizialeRef = useRef(false);
  const utenteHaInteragitoRef = useRef(false);
  const chiaveVistaRef = useRef(chiaveVista);
  const temaRef = useRef(leggiTemaMappa());
  const [tema, setTema] = useState(leggiTemaMappa);
  const [mappaPronta, setMappaPronta] = useState(false);
  const [messaggioSelezione, setMessaggioSelezione] =
    useState("");

  const eventiFuturi = useMemo(
    () =>
      eventi.filter((evento) =>
        Array.isArray(evento.prossime)
          ? evento.prossime.length > 0
          : true
      ),
    [eventi]
  );

  useEffect(() => {
    if (!contenitoreRef.current || mappaRef.current) {
      return undefined;
    }

    const marcatori = marcatoriRef.current;
    const temaIniziale = leggiTemaMappa();
    const stileIniziale = (
      TEMI_MAPPA[temaIniziale] || TEMI_MAPPA.scuro
    ).stile;
    const mappa = new MapLibreMap({
      container: contenitoreRef.current,
      style: stileIniziale,
      center: [BOLOGNA.lon, BOLOGNA.lat],
      zoom: 12.5,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 60
    });

    mappa.addControl(
      new NavigationControl({
        showCompass: false,
        showZoom: true
      }),
      "top-right"
    );
    mappa.touchZoomRotate.disableRotation();

    temaRef.current = temaIniziale;
    mappa.on("style.load", () => {
      applicaStilePersonalizzato(mappa, temaRef.current);
    });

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

    const timer = window.setTimeout(() => mappa.resize(), 200);

    return () => {
      window.clearTimeout(timer);
      osservatore?.disconnect();

      if (popupApertoRef.current) {
        popupApertoRef.current.remove();
        popupApertoRef.current = null;
      }

      marcatori.forEach((voce) => voce.marcatore.remove());
      marcatori.clear();
      mappa.remove();
      mappaRef.current = null;
      stileCorrenteRef.current = "";
    };
  }, []);

  useEffect(() => {
    const mappa = mappaRef.current;

    if (!mappa || !mappaPronta) return;

    temaRef.current = tema;

    const configurazione =
      TEMI_MAPPA[tema] || TEMI_MAPPA.scuro;

    if (stileCorrenteRef.current === configurazione.stile) {
      return;
    }

    stileCorrenteRef.current = configurazione.stile;
    mappa.setStyle(configurazione.stile, { diff: false });
  }, [tema, mappaPronta]);

  const eventiConPosizione = useMemo(
    () =>
      eventiFuturi
        .map((evento) => ({
          evento,
          posizione: posizioneEvento(evento)
        }))
        .filter((voce) => voce.posizione),
    [eventiFuturi]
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
        (categorieTesto
          ? `<span class="mappa-popup-categoria">${escapeHtml(
              categorieTesto
            )}</span>`
          : "") +
        `<strong class="mappa-popup-titolo">${escapeHtml(
          evento.titolo
        )}</strong>` +
        (evento.descrizione
          ? `<p class="mappa-popup-descrizione">${escapeHtml(
              evento.descrizione
            )}</p>`
          : "") +
        '<div class="mappa-popup-dettagli">' +
        (evento.luogo
          ? `<p class="mappa-popup-luogo"><span aria-hidden="true">📍</span> ${escapeHtml(
              evento.luogo
            )}</p>`
          : "") +
        (dateTesto
          ? `<p class="mappa-popup-date"><span aria-hidden="true">🗓</span> ${dateTesto}</p>`
          : "") +
        "</div>" +
        `<a class="mappa-popup-link" href="${linkMappe}" target="_blank" rel="noreferrer">Apri in Google Maps <span aria-hidden="true">→</span></a>` +
        "</div>";
      const popup = new Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: "330px",
        offset: 22,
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
        centraPopupNellaMappa(mappa);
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
   * Cambio di categoria o di giorno: la mappa torna a inquadrare
   * tutti gli eventi del nuovo filtro.
   */
  useEffect(() => {
    if (chiaveVistaRef.current === chiaveVista) return;

    chiaveVistaRef.current = chiaveVista;
    vistaInizialeRef.current = false;
    utenteHaInteragitoRef.current = false;
    selezioneRef.current = 0;
    setMessaggioSelezione("");
  }, [chiaveVista]);

  /*
   * La vista iniziale si sceglie una sola volta, appena la mappa e
   * gli eventi sono pronti: tutti i segnaposto sono gia' caricati.
   * Dopo, resta dove la sposta chi la usa.
   */
  useEffect(() => {
    if (!mappaPronta || vistaInizialeRef.current) return;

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
      mappa.jumpTo({
        center: punti[0],
        zoom: 15,
        pitch: 0,
        bearing: 0
      });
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
        padding: 52,
        maxZoom: 14.5,
        duration: 0,
        pitch: 0,
        bearing: 0
      }
    );
  }, [eventiConPosizione, mappaPronta]);

  /*
   * Tocco su un evento della lista: volo fluido con vista in 3D,
   * zoom ravvicinato e popup al centro della mappa.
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
      ultimoEventoRef.current = eventoDaMostrare.nonce;
      setMessaggioSelezione(
        "Questo evento non è sulla mappa: manca un luogo riconosciuto."
      );
      return;
    }

    ultimoEventoRef.current = eventoDaMostrare.nonce;
    setMessaggioSelezione("");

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

    const altezza = mappa.getContainer().clientHeight || 460;
    const larghezza = mappa.getContainer().clientWidth || 360;
    const spazioSopra = Math.min(
      280,
      Math.round(altezza * 0.34)
    );

    mappa.flyTo({
      center: [voce.lon, voce.lat],
      zoom: 16.1,
      pitch: larghezza >= 480 ? 46 : 30,
      bearing: larghezza >= 480 ? -14 : 0,
      padding: {
        top: spazioSopra,
        bottom: 0,
        left: 0,
        right: 0
      },
      speed: 1.2,
      curve: 1.35,
      essential: true
    });

    timerPopup = window.setTimeout(apriPopup, 1800);
  }, [eventoDaMostrare, eventiConPosizione]);

  const cambiaTema = (nuovoTema) => {
    if (nuovoTema !== "chiaro" && nuovoTema !== "scuro") {
      return;
    }

    temaRef.current = nuovoTema;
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
            } senza un luogo riconosciuto non sono sulla mappa.`
          : ""}
      </p>
    </div>
  );
}

export default MappaEventi;
