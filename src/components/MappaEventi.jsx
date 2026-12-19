import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import {
  emojiCategoria,
  formattaDataIso
} from "../utils/eventi";

/*
 * Mappa degli eventi del Centro eventi (visibile solo agli admin).
 * I segnaposto usano le coordinate salvate con l'indirizzo verificato.
 * Se un evento non ha coordinate, si ricavano dal testo del luogo con
 * il Worker: Photon come primo servizio e Nominatim come riserva,
 * senza salvare nulla.
 */

const BOLOGNA = { lat: 44.4949, lon: 11.3426 };
const WORKER_URL =
  "https://spotted-bologna-push.centrogestionebologna.workers.dev";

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

function MappaEventi({
  eventi = [],
  nomeCategoria = () => "",
  eventoDaMostrare = null
}) {
  const contenitoreRef = useRef(null);
  const mappaRef = useRef(null);
  const livelloRef = useRef(null);
  const marcatoriRef = useRef(new Map());
  const ultimoEventoRef = useRef(0);
  const tentatiRef = useRef(new Set());
  const vistaInizialeRef = useRef(false);
  const [posizioniStimate, setPosizioniStimate] =
    useState({});
  const [geocodificaInCorso, setGeocodificaInCorso] =
    useState(false);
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

    const mappa = L.map(contenitoreRef.current, {
      center: [BOLOGNA.lat, BOLOGNA.lon],
      zoom: 13,
      scrollWheelZoom: true
    });

    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
      }
    ).addTo(mappa);

    livelloRef.current = L.layerGroup().addTo(mappa);
    mappaRef.current = mappa;

    const timer = window.setTimeout(
      () => mappa.invalidateSize(),
      150
    );

    return () => {
      window.clearTimeout(timer);
      mappa.remove();
      mappaRef.current = null;
      livelloRef.current = null;
    };
  }, []);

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
      setGeocodificaInCorso(false);
      return undefined;
    }

    mancanti.forEach((evento) =>
      tentatiRef.current.add(evento.id)
    );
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

      if (attivo) setGeocodificaInCorso(false);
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
    const livello = livelloRef.current;

    if (!mappa || !livello) return;

    livello.clearLayers();
    marcatoriRef.current.clear();

    if (eventiConPosizione.length === 0) return;

    const punti = [];

    eventiConPosizione.forEach(({ evento, posizione }) => {
      const categorieEvento =
        Array.isArray(evento.categorie) &&
        evento.categorie.length > 0
          ? evento.categorie
          : evento.categoria
          ? [evento.categoria]
          : [];
      const emoji = emojiCategoria(categorieEvento[0]);
      const doppia = Array.from(emoji).length > 1;
      const icona = L.divIcon({
        className: "mappa-pin",
        html:
          '<span class="mappa-pin-punto">' +
          `<span class="mappa-pin-emoji${
            doppia ? " is-doppia" : ""
          }">${emoji}</span>` +
          "</span>",
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -16]
      });
      const marcatore = L.marker(
        [posizione.lat, posizione.lon],
        {
          icon: icona,
          title: evento.titolo || "Evento"
        }
      );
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

      marcatore.bindPopup(
        '<div class="mappa-popup">' +
          `<strong>${escapeHtml(evento.titolo)}</strong>` +
          `<span class="mappa-popup-categoria">${escapeHtml(
            categorieTesto
          )}</span>` +
          (evento.luogo
            ? `<p>📍 ${escapeHtml(evento.luogo)}</p>`
            : "") +
          (dateTesto
            ? `<p class="mappa-popup-date">🗓 ${dateTesto}</p>`
            : "") +
          (posizione.stimata
            ? "<small>Posizione stimata dall'indirizzo.</small>"
            : "") +
          `<a href="${linkMappe}" target="_blank" rel="noreferrer">Apri in Google Maps →</a>` +
          "</div>",
        { maxWidth: 260 }
      );

      marcatore.addTo(livello);
      marcatoriRef.current.set(evento.id, {
        marcatore,
        lat: posizione.lat,
        lon: posizione.lon
      });
      punti.push([posizione.lat, posizione.lon]);
    });

    /*
     * La vista si sceglie una sola volta, quando compaiono i primi
     * segnaposto. Dopo, la mappa resta dove la sposta chi la usa:
     * l'arrivo di altri eventi non la riporta indietro.
     */
    if (!vistaInizialeRef.current && punti.length > 0) {
      vistaInizialeRef.current = true;

      if (punti.length === 1) {
        mappa.setView(punti[0], 14);
      } else {
        mappa.fitBounds(punti, {
          padding: [30, 30],
          maxZoom: 14
        });
      }
    }
  }, [eventiConPosizione, nomeCategoria]);

  /*
   * Tocco su un evento della lista: la mappa va sull'evento scelto
   * e apre il suo popup. Se l'evento non e' sulla mappa, lo dice.
   */
  useEffect(() => {
    if (!eventoDaMostrare || !eventoDaMostrare.id) return;
    if (ultimoEventoRef.current === eventoDaMostrare.nonce) return;

    const mappa = mappaRef.current;

    if (!mappa) return;

    ultimoEventoRef.current = eventoDaMostrare.nonce;

    const voce = marcatoriRef.current.get(eventoDaMostrare.id);

    if (!voce) {
      setMessaggioSelezione(
        "Questo evento non è sulla mappa: non ha una data in programma o un luogo riconosciuto."
      );
      return;
    }

    setMessaggioSelezione("");
    mappa.flyTo([voce.lat, voce.lon], 17, { duration: 0.5 });
    voce.marcatore.openPopup();
  }, [eventoDaMostrare, eventiConPosizione]);

  const senzaPosizione =
    eventiFuturi.length - eventiConPosizione.length;

  /*
   * Niente stopPropagation qui: Leaflet ascolta mouse e dito su
   * document per muovere e fermare la mappa. Lo swipe della pagina
   * e' gia' bloccato in App.js quando il gesto parte dalla mappa.
   */
  return (
    <div className="eventi-mappa-wrap">
      <div className="eventi-mappa-testa">
        <span>
          {eventiFuturi.length}{" "}
          {eventiFuturi.length === 1
            ? "evento in programma"
            : "eventi in programma"}
        </span>

        {geocodificaInCorso ? (
          <span className="eventi-mappa-stato">
            Cerco gli indirizzi...
          </span>
        ) : messaggioSelezione ? (
          <span className="eventi-mappa-stato">
            {messaggioSelezione}
          </span>
        ) : null}
      </div>

      <div
        ref={contenitoreRef}
        className="eventi-mappa"
        role="application"
        aria-label="Mappa degli eventi"
      />

      <p className="eventi-aiuto">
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
