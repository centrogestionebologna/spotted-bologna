import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  Popup
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import Logo from "./Logo";

import {
  emojiCategoria as emojiCategoriaPredefinita,
  formattaDataIso,
  raggruppaEventiPerPosto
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

/*
 * Sulla mappa non si scrive mai se un evento e' ricorrente o
 * singolo: l'etichetta serve solo a capire come si ripete.
 */
const pulisciTestoMappa = (valore) =>
  String(valore || "")
    .replace(/\s+/g, " ")
    .replace(
      /\b(?:ricorrente|ricorrenti|singolo|singola|singoli|singole)\b/gi,
      " "
    )
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

const posizioneEvento = (evento) => {
  const lat = numeroCoordinate(evento.luogoLat);
  const lon = numeroCoordinate(evento.luogoLon);

  if (lat === null || lon === null) return null;

  return { lat, lon };
};

const categorieDiEvento = (evento) =>
  Array.isArray(evento.categorie) && evento.categorie.length > 0
    ? evento.categorie
    : evento.categoria
    ? [evento.categoria]
    : [];

const testoDateEvento = (evento) =>
  (evento.prossime || [])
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
    .join("<br>");

const contenutoPopupEventi = ({
  eventi,
  posizione,
  community,
  categorieTesto
}) => {
  const linkMappe =
    "https://www.google.com/maps/search/?api=1&query=" +
    `${posizione.lat},${posizione.lon}`;
  const etichettaPopup = community
    ? "👥 Dalla community Spotted"
    : categorieTesto;
  const categoriaHtml = etichettaPopup
    ? `<span class="mappa-popup-categoria${
        community ? " is-community" : ""
      }">${escapeHtml(etichettaPopup)}</span>`
    : "";
  const linkHtml = `<a class="mappa-popup-link" href="${linkMappe}" target="_blank" rel="noreferrer">Apri in Google Maps <span aria-hidden="true">→</span></a>`;

  if (eventi.length === 1) {
    const evento = eventi[0];
    const dateTesto = testoDateEvento(evento);
    const titoloEvento = pulisciTestoMappa(evento.titolo);
    const descrizioneEvento = pulisciTestoMappa(evento.descrizione);

    return (
      '<div class="mappa-popup">' +
      categoriaHtml +
      `<strong class="mappa-popup-titolo">${escapeHtml(
        titoloEvento
      )}</strong>` +
      (descrizioneEvento
        ? `<p class="mappa-popup-descrizione">${escapeHtml(
            descrizioneEvento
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
      linkHtml +
      "</div>"
    );
  }

  const luogo = eventi
    .map((evento) => evento.luogo)
    .find((valore) => Boolean(valore));
  const eventiHtml = eventi
    .map((evento, indice) => {
      const dateTesto = testoDateEvento(evento);
      const titoloEvento = pulisciTestoMappa(evento.titolo);
      const descrizioneEvento = pulisciTestoMappa(evento.descrizione);

      return (
        '<article class="mappa-popup-evento">' +
        `<span class="mappa-popup-numero" aria-hidden="true">${
          indice + 1
        }</span>` +
        '<div class="mappa-popup-evento-testi">' +
        `<strong class="mappa-popup-titolo">${escapeHtml(
          titoloEvento
        )}</strong>` +
        (descrizioneEvento
          ? `<p class="mappa-popup-descrizione">${escapeHtml(
              descrizioneEvento
            )}</p>`
          : "") +
        (dateTesto
          ? `<p class="mappa-popup-date"><span aria-hidden="true">🗓</span> ${dateTesto}</p>`
          : "") +
        "</div>" +
        "</article>"
      );
    })
    .join("");
  const linkGruppo = `<a class="mappa-popup-link" href="${linkMappe}" target="_blank" rel="noreferrer">Apri in Google Maps <span aria-hidden="true">→</span></a>`;

  return (
    '<div class="mappa-popup mappa-popup-gruppo">' +
    '<div class="mappa-popup-gruppo-testa">' +
    categoriaHtml +
    `<span class="mappa-popup-conteggio">📍 ${eventi.length} eventi in questo posto</span>` +
    (luogo
      ? `<p class="mappa-popup-gruppo-luogo"><span aria-hidden="true">📍</span> ${escapeHtml(
          luogo
        )}</p>`
      : "") +
    "</div>" +
    `<div class="mappa-popup-elenco" tabindex="0" role="group" aria-label="Elenco di ${eventi.length} eventi in questo posto">` +
    eventiHtml +
    "</div>" +
    '<div class="mappa-popup-piede">' +
    '<div class="mappa-popup-scorri">' +
    '<button type="button" class="mappa-popup-freccia" data-scorri-elenco="-1" aria-label="Eventi precedenti" title="Eventi precedenti">▲</button>' +
    "<span>Scorri l'elenco</span>" +
    '<button type="button" class="mappa-popup-freccia" data-scorri-elenco="1" aria-label="Altri eventi" title="Altri eventi">▼</button>' +
    "</div>" +
    linkGruppo +
    "</div>" +
    "</div>"
  );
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
/*
 * Spazio della mappa non coperto dai filtri in alto e dalla lista in
 * basso: il popup e il volo sull'evento si centrano li'.
 */
const limitiMappaVisibile = (mappa) => {
  const contenitore = mappa?.getContainer?.();

  if (!contenitore) {
    return { top: 0, bottom: 0, visuale: 0 };
  }

  const rectMappa = contenitore.getBoundingClientRect();
  const alta = document.querySelector(
    ".eventi-sovrapposta.is-alta"
  );
  const bassa = document.querySelector(
    ".eventi-sovrapposta.is-bassa"
  );
  let top = 0;
  let bottom = 0;

  if (alta) {
    top = Math.max(
      0,
      alta.getBoundingClientRect().bottom - rectMappa.top
    );
  }

  if (bassa) {
    bottom = Math.max(
      0,
      rectMappa.bottom - bassa.getBoundingClientRect().top
    );
  }

  top = Math.min(top, rectMappa.height * 0.65);
  bottom = Math.min(bottom, rectMappa.height * 0.65);

  return {
    top,
    bottom,
    visuale: Math.max(120, rectMappa.height - top - bottom)
  };
};

/*
 * Popup con piu' eventi: i pulsanti su/giu' scorrono l'elenco e
 * rotellina e dito restano dentro il popup, senza muovere la mappa.
 */
const collegaPopupEventi = (popup) => {
  const nodo = popup?.getElement?.();

  if (!nodo || nodo.dataset.scorriCollegato === "1") return;

  nodo.dataset.scorriCollegato = "1";

  nodo.addEventListener("click", (eventoClick) => {
    const bottone =
      eventoClick.target instanceof Element
        ? eventoClick.target.closest("[data-scorri-elenco]")
        : null;

    if (!bottone) return;

    eventoClick.preventDefault();
    eventoClick.stopPropagation();

    const elenco = nodo.querySelector(".mappa-popup-elenco");

    if (!elenco) return;

    const direzione =
      Number(bottone.getAttribute("data-scorri-elenco")) || 1;

    elenco.scrollBy({
      top:
        direzione *
        Math.max(120, Math.round(elenco.clientHeight * 0.8)),
      behavior: "smooth"
    });
  });

  ["wheel", "touchstart", "touchmove", "pointerdown"].forEach(
    (tipo) => {
      nodo.addEventListener(
        tipo,
        (eventoScroll) => eventoScroll.stopPropagation(),
        { passive: true }
      );
    }
  );
};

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
        const limiti = limitiMappaVisibile(mappa);
        const margine = 10;
        const topVisibile =
          rectMappa.top + limiti.top + margine;
        const bottomVisibile =
          rectMappa.bottom - limiti.bottom - margine;
        const centroMappaX = rectMappa.left + rectMappa.width / 2;
        const centroMappaY = rectMappa.top + rectMappa.height / 2;
        const centroPopupX = rectPopup.left + rectPopup.width / 2;
        const centroPopupY = rectPopup.top + rectPopup.height / 2;
        /*
         * Se il popup entra nello spazio libero si centra li';
         * altrimenti si tiene dentro la mappa, centrato il piu'
         * possibile nello spazio visibile.
         */
        const entraNelloSpazio =
          bottomVisibile - topVisibile >=
          rectPopup.height + margine * 2;
        let dx = centroPopupX - centroMappaX;
        let dy = entraNelloSpazio
          ? centroPopupY - (topVisibile + bottomVisibile) / 2
          : centroPopupY - centroMappaY;

        if (Math.abs(dx) < 4 && Math.abs(dy) < 8) return;

        const dxMin =
          rectPopup.right - rectMappa.right + margine;
        const dxMax =
          rectPopup.left - rectMappa.left - margine;
        const dyMin = entraNelloSpazio
          ? rectPopup.bottom - bottomVisibile + margine
          : rectPopup.bottom - rectMappa.bottom + margine;
        const dyMax = entraNelloSpazio
          ? rectPopup.top - topVisibile - margine
          : rectPopup.top - rectMappa.top - margine;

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
  chiaveVista = "",
  caricamentoEventi = false,
  onMappaPronta = null,
  onEventoSelezionato = null
}) {
  const contenitoreRef = useRef(null);
  const onEventoSelezionatoRef = useRef(null);
  onEventoSelezionatoRef.current = onEventoSelezionato;
  const onMappaProntaRef = useRef(onMappaPronta);
  onMappaProntaRef.current = onMappaPronta;
  const nomeCategoriaRef = useRef(nomeCategoria);
  nomeCategoriaRef.current = nomeCategoria;
  const emojiCategoriaRef = useRef(emojiCategoria);
  emojiCategoriaRef.current = emojiCategoria;
  const firmaGruppiRef = useRef(null);
  const gruppoApertoRef = useRef("");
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
  const [mappaCaricata, setMappaCaricata] = useState(false);
  const [stileCaricato, setStileCaricato] = useState(false);
  const [marcatoriPronti, setMarcatoriPronti] = useState(false);
  const [messaggioSelezione, setMessaggioSelezione] =
    useState("");
  const [messaggioPosizione, setMessaggioPosizione] =
    useState("");
  const [cercandoPosizione, setCercandoPosizione] =
    useState(false);
  const marcatoreUtenteRef = useRef(null);
  const timerPosizioneRef = useRef(null);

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

    mappa.touchZoomRotate.disableRotation();

    temaRef.current = temaIniziale;
    mappa.on("style.load", () => {
      applicaStilePersonalizzato(mappa, temaRef.current);
    });

    /*
     * La pagina di caricamento resta finché la mappa non ha finito
     * di scaricare stile, riquadri e prima resa. Un timer di sicurezza
     * la toglie comunque se la rete non risponde.
     */
    const segnaStileCaricato = () => setStileCaricato(true);
    mappa.once("load", segnaStileCaricato);
    const timerCaricamento = window.setTimeout(
      () => {
        setMappaCaricata(true);
        onMappaProntaRef.current?.(true);
      },
      20000
    );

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
      window.clearTimeout(timerCaricamento);
      mappa.off("load", segnaStileCaricato);
      osservatore?.disconnect();

      if (popupApertoRef.current) {
        popupApertoRef.current.remove();
        popupApertoRef.current = null;
      }

      if (timerPosizioneRef.current) {
        window.clearTimeout(timerPosizioneRef.current);
        timerPosizioneRef.current = null;
      }

      if (marcatoreUtenteRef.current) {
        marcatoreUtenteRef.current.remove();
        marcatoreUtenteRef.current = null;
      }

      const marcatoriUnici = new Set();
      marcatori.forEach((voce) =>
        marcatoriUnici.add(voce.marcatore)
      );
      marcatoriUnici.forEach((marcatore) =>
        marcatore.remove()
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

  const gruppiEventi = useMemo(
    () => raggruppaEventiPerPosto(eventiConPosizione),
    [eventiConPosizione]
  );

  /*
   * Firma dei gruppi: se i dati non cambiano, i segnaposto e il
   * popup aperto restano fermi. Evita che la descrizione si chiuda
   * da sola quando il componente si aggiorna.
   */
  const firmaGruppi = useMemo(
    () =>
      gruppiEventi
        .map(
          (gruppo) =>
            `${gruppo.chiave}|` +
            gruppo.eventi
              .map((evento) =>
                [
                  evento.id,
                  evento.titolo,
                  evento.descrizione,
                  evento.luogo,
                  evento.ora,
                  evento.oraFine,
                  (evento.prossime || []).join(","),
                  (evento.categorie || []).join(","),
                  evento.categoria,
                  evento.community ? "1" : "0"
                ].join("~")
              )
              .join("^")
        )
        .join("||"),
    [gruppiEventi]
  );

  useEffect(() => {
    const mappa = mappaRef.current;

    if (!mappa) return;

    if (firmaGruppiRef.current === firmaGruppi) return;
    firmaGruppiRef.current = firmaGruppi;

    const gruppoEraAperto = gruppoApertoRef.current;

    if (popupApertoRef.current) {
      popupApertoRef.current.remove();
      popupApertoRef.current = null;
    }

    const marcatoriUnici = new Set();
    marcatoriRef.current.forEach((voce) =>
      marcatoriUnici.add(voce.marcatore)
    );
    marcatoriUnici.forEach((marcatore) =>
      marcatore.remove()
    );
    marcatoriRef.current.clear();

    if (gruppiEventi.length === 0) {
      setMarcatoriPronti(true);
      return;
    }

    let riapertura = null;

    gruppiEventi.forEach(({ chiave, posizione, eventi: eventiGruppo }) => {
      const eventoPrincipale = eventiGruppo[0];
      const community = eventiGruppo.every(
        (evento) => evento.community === true
      );
      const categorieGruppo = [
        ...new Set(
          eventiGruppo.flatMap((evento) =>
            categorieDiEvento(evento)
          )
        )
      ];
      const emojiEvento = [
        ...new Set(
          categorieGruppo.slice(0, 2).map((id) => {
            const valore =
              emojiCategoriaRef.current(id);
            return String(valore || "").trim();
          })
        )
      ].filter(Boolean);
      const emoji = community
        ? "👥"
        : emojiEvento.join("") || "📍";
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
      const luogoGruppo =
        eventiGruppo
          .map((evento) => evento.luogo)
          .find((valore) => Boolean(valore)) || "";
      const plurale = eventiGruppo.length > 1;
      const titoloPrincipale =
        pulisciTestoMappa(eventoPrincipale.titolo) ||
        (community ? "Proposta gruppo" : "Evento");

      element.className = `mappa-pin${
        community ? " is-community" : ""
      }`;
      element.title = plurale
        ? `${eventiGruppo.length} ${
            community ? "proposte" : "eventi"
          } in questo posto${
            luogoGruppo ? ` · ${luogoGruppo}` : ""
          }`
        : community
        ? `${titoloPrincipale} · dalla community Spotted`
        : titoloPrincipale;
      element.setAttribute("role", "button");
      element.setAttribute("tabindex", "0");
      element.setAttribute(
        "aria-label",
        plurale
          ? `${eventiGruppo.length} ${
              community ? "proposte" : "eventi"
            } in questo posto${
              luogoGruppo ? `, ${luogoGruppo}` : ""
            }, sulla mappa`
          : community
          ? `${titoloPrincipale} dalla community Spotted sulla mappa`
          : `${titoloPrincipale} sulla mappa`
      );
      punto.className = classiPunto;
      testoEmoji.className = classiEmoji;
      testoEmoji.textContent = emoji;
      punto.appendChild(testoEmoji);
      element.appendChild(punto);

      if (plurale) {
        const conteggio = document.createElement("span");
        conteggio.className = "mappa-pin-conteggio";
        conteggio.setAttribute("aria-hidden", "true");
        conteggio.textContent = String(eventiGruppo.length);
        element.appendChild(conteggio);
      }

      const categorieTesto = categorieGruppo
        .map((id) => nomeCategoriaRef.current(id))
        .filter(Boolean)
        .join(", ");
      const contenutoPopup = contenutoPopupEventi({
        eventi: eventiGruppo,
        posizione,
        community,
        categorieTesto
      });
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

      const apri = (opzioni = {}) => {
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
        gruppoApertoRef.current = chiave;
        collegaPopupEventi(popup);

        if (!opzioni.senzaCentrare) {
          centraPopupNellaMappa(mappa);
        }
      };

      element.addEventListener("click", (eventoClick) => {
        eventoClick.stopPropagation();
        apri();
        if (typeof onEventoSelezionatoRef.current === "function") {
          onEventoSelezionatoRef.current(eventoPrincipale);
        }
      });
      element.addEventListener("keydown", (eventoTasto) => {
        if (
          eventoTasto.key === "Enter" ||
          eventoTasto.key === " "
        ) {
          eventoTasto.preventDefault();
          apri();
          if (typeof onEventoSelezionatoRef.current === "function") {
            onEventoSelezionatoRef.current(eventoPrincipale);
          }
        }
      });
      popup.on("close", () => {
        if (popupApertoRef.current === popup) {
          popupApertoRef.current = null;
          gruppoApertoRef.current = "";
        }
      });

      const voce = {
        marcatore,
        popup,
        apri,
        lat: posizione.lat,
        lon: posizione.lon
      };

      eventiGruppo.forEach((evento) => {
        marcatoriRef.current.set(evento.id, voce);
      });

      if (chiave === gruppoEraAperto) {
        riapertura = apri;
      }
    });

    if (riapertura) {
      riapertura({ senzaCentrare: true });
    }

    setMarcatoriPronti(true);
  }, [gruppiEventi, firmaGruppi]);

  /*
   * La pagina di caricamento resta finché non sono pronti tutti e tre:
   * lo stile della mappa, i dati degli eventi e i loro segnaposto.
   * Solo dopo due fotogrammi toglie la pagina, così i segnaposto sono
   * già disegnati sulla mappa.
   */
  useEffect(() => {
    if (
      mappaCaricata ||
      !stileCaricato ||
      caricamentoEventi ||
      !marcatoriPronti
    ) {
      return undefined;
    }

    let id = 0;

    id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        mappaRef.current?.triggerRepaint();
        setMappaCaricata(true);
        onMappaProntaRef.current?.(true);
      });
    });

    return () => cancelAnimationFrame(id);
  }, [
    mappaCaricata,
    stileCaricato,
    caricamentoEventi,
    marcatoriPronti
  ]);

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

    const limiti = limitiMappaVisibile(mappa);
    const altezzaMappa =
      mappa.getContainer().clientHeight || 500;
    let paddingTop = limiti.top + 20;
    let paddingBottom = limiti.bottom + 20;
    const totale = paddingTop + paddingBottom;
    const massimo = Math.round(altezzaMappa * 0.72);

    if (totale > massimo && totale > 0) {
      const fattore = massimo / totale;
      paddingTop = Math.round(paddingTop * fattore);
      paddingBottom = Math.round(paddingBottom * fattore);
    }

    mappa.fitBounds(
      [
        [lngMin, latMin],
        [lngMax, latMax]
      ],
      {
        padding: {
          top: paddingTop,
          bottom: paddingBottom,
          left: 30,
          right: 56
        },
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
    const limiti = limitiMappaVisibile(mappa);
    const visuale = Math.max(120, limiti.visuale);
    let paddingBottom = limiti.bottom;
    let paddingTop =
      limiti.top + Math.round(visuale * 0.5);
    const massimo = Math.round(altezza * 0.86);

    if (paddingTop + paddingBottom > massimo) {
      const fattore =
        massimo / (paddingTop + paddingBottom);
      paddingTop = Math.round(paddingTop * fattore);
      paddingBottom = Math.round(paddingBottom * fattore);
    }

    mappa.flyTo({
      center: [voce.lon, voce.lat],
      zoom: 16.1,
      pitch: larghezza >= 480 ? 46 : 30,
      bearing: larghezza >= 480 ? -14 : 0,
      padding: {
        top: paddingTop,
        bottom: paddingBottom,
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

  const mostraAvvisoPosizione = (testo) => {
    if (timerPosizioneRef.current) {
      window.clearTimeout(timerPosizioneRef.current);
    }

    setMessaggioPosizione(testo);
    timerPosizioneRef.current = window.setTimeout(() => {
      setMessaggioPosizione("");
      timerPosizioneRef.current = null;
    }, 4500);
  };

  /*
   * Posizione di chi usa la mappa: chiede il permesso al browser e,
   * se lo ottiene, vola sul punto con un segnaposto blu.
   */
  const vaiAllaMiaPosizione = () => {
    if (
      typeof navigator === "undefined" ||
      !("geolocation" in navigator)
    ) {
      mostraAvvisoPosizione(
        "Geolocalizzazione non disponibile in questo browser."
      );
      return;
    }

    if (cercandoPosizione) return;

    setCercandoPosizione(true);
    navigator.geolocation.getCurrentPosition(
      (posizione) => {
        setCercandoPosizione(false);

        const mappa = mappaRef.current;

        if (!mappa) return;

        const lat = Number(posizione.coords.latitude);
        const lon = Number(posizione.coords.longitude);

        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          mostraAvvisoPosizione(
            "Posizione non disponibile. Riprova tra poco."
          );
          return;
        }

        utenteHaInteragitoRef.current = true;
        vistaInizialeRef.current = true;

        if (!marcatoreUtenteRef.current) {
          const punto = document.createElement("div");
          punto.className = "mappa-pin-utente";
          punto.title = "La tua posizione";
          punto.setAttribute("aria-label", "La tua posizione");
          marcatoreUtenteRef.current = new Marker({
            element: punto,
            anchor: "center"
          })
            .setLngLat([lon, lat])
            .addTo(mappa);
        } else {
          marcatoreUtenteRef.current.setLngLat([lon, lat]);
        }

        setMessaggioPosizione("");
        mappa.flyTo({
          center: [lon, lat],
          zoom: 15.8,
          pitch: 0,
          bearing: 0,
          speed: 1.2,
          essential: true
        });
      },
      (errore) => {
        setCercandoPosizione(false);
        mostraAvvisoPosizione(
          errore && errore.code === 1
            ? "Permesso posizione negato: attivalo nelle impostazioni del browser."
            : "Posizione non disponibile. Riprova tra poco."
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  };

  const avvisoMappa =
    messaggioPosizione ||
    messaggioSelezione ||
    (senzaPosizione > 0
      ? `${senzaPosizione} ${
          senzaPosizione === 1
            ? "evento senza un luogo riconosciuto non è sulla mappa."
            : "eventi senza un luogo riconosciuto non sono sulla mappa."
        }`
      : "");

  /*
   * Niente stopPropagation qui: MapLibre ascolta mouse e dito
   * sull'area della mappa. Lo swipe della pagina e' gia' bloccato
   * in App.js quando il gesto parte dalla mappa.
   */
  return (
    <div className={`eventi-mappa-wrap is-${tema}`}>
      <div
        ref={contenitoreRef}
        className="eventi-mappa"
        role="application"
        aria-label="Mappa degli eventi"
      />

      {(!mappaCaricata || caricamentoEventi) && (
        <div
          className="eventi-mappa-caricamento"
          role="status"
          aria-live="polite"
          aria-label="Caricamento della mappa degli eventi"
        >
          <div className="eventi-mappa-caricamento-luci" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>

          <div className="eventi-mappa-caricamento-marchio">
            <Logo variant="splash" />
          </div>

          <span className="eventi-mappa-caricamento-occhiello">
            🗺️ Centro eventi
          </span>

          <h2>Caricamento della mappa degli eventi</h2>

          <p>
            Stiamo preparando gli eventi di Bologna sulla mappa.
            Ancora un momento…
          </p>

          <div className="splash-bar" aria-hidden="true">
            <span />
          </div>

          <small className="eventi-mappa-caricamento-nota">
            Spotted Bologna Official
          </small>
        </div>
      )}

      <div className="eventi-mappa-controlli">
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
            aria-label="Tema chiaro"
            title="Tema chiaro"
            onClick={() => cambiaTema("chiaro")}
          >
            ☀️
          </button>
          <button
            type="button"
            className={`eventi-mappa-tema-btn${
              tema === "scuro" ? " is-attivo" : ""
            }`}
            aria-pressed={tema === "scuro"}
            aria-label="Tema scuro"
            title="Tema scuro"
            onClick={() => cambiaTema("scuro")}
          >
            🌙
          </button>
        </div>

        <button
          type="button"
          className="eventi-mappa-bottone"
          aria-label="Ingrandisci la mappa"
          title="Ingrandisci"
          onClick={() => mappaRef.current?.zoomIn()}
        >
          +
        </button>
        <button
          type="button"
          className="eventi-mappa-bottone"
          aria-label="Riduci la mappa"
          title="Riduci"
          onClick={() => mappaRef.current?.zoomOut()}
        >
          −
        </button>
        <button
          type="button"
          className={`eventi-mappa-bottone eventi-mappa-posizione${
            cercandoPosizione ? " is-caricamento" : ""
          }`}
          aria-label="Vai alla tua posizione"
          title="Vai alla tua posizione"
          disabled={cercandoPosizione}
          onClick={vaiAllaMiaPosizione}
        >
          📍
        </button>
      </div>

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

      {avvisoMappa && (
        <p className="eventi-mappa-avviso" role="status">
          {avvisoMappa}
        </p>
      )}
    </div>
  );
}

export default MappaEventi;
