import {
  CATEGORIE_PREDEFINITE,
  emojiCategoria,
  formattaDataIso,
  oggiIso,
  prossimeOccorrenze
} from "./eventi";

/*
 * Immagini e caroselli degli eventi: ogni slide e' un'immagine
 * verticale 1080x1350 pronta per Instagram. Le righe mostrano il nome
 * del locale in grassetto, il titolo dell'evento, l'orario e il prezzo
 * quando ci sono.
 */

const FONT_TESTO =
  '"Poppins", "Segoe UI", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';

/*
 * Due formati Instagram: verticale 1080x1350 (6 eventi per immagine)
 * e quadrato 1080x1080 (5 eventi per immagine).
 */
const FORMATI = {
  verticale: {
    etichetta: "Verticale Instagram",
    dimensioni: "1080 × 1350",
    larghezza: 1080,
    altezza: 1350,
    eventiPerSlide: 10,
    fattoreGlow: 1,
    grigliaPasso: 90,
    intestazioneY: 88,
    intestazioneCuoreFont: 34,
    intestazioneMarcaFont: 30,
    intestazioneOfficialFont: 15,
    intestazioneDataFont: 40,
    intestazioneDataFontMin: 22,
    intestazioneLineaY: 118,
    margine: 58,
    inizioRighe: 142,
    altezzaRiga: 96,
    spazioRiga: 8,
    lineaRigaAltezza: 34,
    raggioRiga: 18,
    accentoX: 10,
    accentoY: 14,
    accentoLarghezza: 6,
    accentoRaggio: 3,
    testoX: 32,
    testoMargine: 56,
    localeFont: 26,
    titoloFont: 25,
    metaFont: 20,
    piedeLineaY: 1258,
    piedeTestoY: 1294,
    piedeTestoFont: 22,
    piedeMarcaY: 1324,
    piedeMarcaFont: 17,
    piedeMarcaSpazio: 4
  },
  quadrato: {
    etichetta: "Quadrato Instagram",
    dimensioni: "1080 × 1080",
    larghezza: 1080,
    altezza: 1080,
    eventiPerSlide: 10,
    fattoreGlow: 0.8,
    grigliaPasso: 72,
    intestazioneY: 64,
    intestazioneCuoreFont: 26,
    intestazioneMarcaFont: 23,
    intestazioneOfficialFont: 12,
    intestazioneDataFont: 32,
    intestazioneDataFontMin: 18,
    intestazioneLineaY: 88,
    margine: 44,
    inizioRighe: 108,
    altezzaRiga: 70,
    spazioRiga: 6,
    lineaRigaAltezza: 25,
    raggioRiga: 14,
    accentoX: 8,
    accentoY: 10,
    accentoLarghezza: 5,
    accentoRaggio: 3,
    testoX: 24,
    testoMargine: 42,
    localeFont: 19,
    titoloFont: 19,
    metaFont: 15,
    piedeLineaY: 936,
    piedeTestoY: 974,
    piedeTestoFont: 16,
    piedeMarcaY: 1004,
    piedeMarcaFont: 13,
    piedeMarcaSpazio: 3
  }
};

const stileFormato = (formato) =>
  FORMATI[formato] || FORMATI.verticale;

let promessaFont = null;

const caricaFont = () => {
  if (promessaFont) return promessaFont;

  if (
    typeof document === "undefined" ||
    !document.fonts ||
    typeof FontFace === "undefined"
  ) {
    promessaFont = Promise.resolve();
    return promessaFont;
  }

  const base = String(process.env.PUBLIC_URL || "").replace(
    /\/$/,
    ""
  );
  const definizioni = [
    ["400", "Poppins-Regular.ttf"],
    ["600", "Poppins-SemiBold.ttf"],
    ["700", "Poppins-Bold.ttf"]
  ];

  promessaFont = Promise.all(
    definizioni.map(async ([peso, file]) => {
      try {
        const font = new FontFace(
          "Poppins",
          `url(${base}/fonts/${file})`,
          { weight: peso }
        );
        await font.load();
        document.fonts.add(font);
      } catch (errore) {
        // Se il font non si carica si usa Arial.
      }
    })
  );

  return promessaFont;
};

export const orarioEvento = (evento) => {
  const ora = String(evento?.ora || "").trim();
  const oraFine = String(evento?.oraFine || "").trim();

  if (!ora) return "";
  return oraFine ? `${ora}–${oraFine}` : ora;
};

/*
 * Nome del locale: nella maggior parte degli eventi il luogo e'
 * «Locale, Via, Comune». Si prende la prima parte; se manca si usa
 * tutto il luogo.
 */
export const nomeLocaleEvento = (evento) => {
  const luogo = String(evento?.luogo || "").trim();

  if (!luogo) return "Evento";

  const parti = luogo
    .split(",")
    .map((parte) => parte.trim())
    .filter(Boolean);

  return parti[0] || luogo;
};

export const estraiPrezzoEvento = (evento) => {
  const campo = String(evento?.prezzo || "").trim();

  if (campo) return campo.slice(0, 80);

  const descrizione = String(evento?.descrizione || "");

  if (!descrizione) return "";

  const trovato = descrizione.match(
    /\b(?:prezzo|costo|ingresso|costo\s+ingresso)\s*[:\-–]?\s*([^.\n;]+)/i
  );

  if (trovato && trovato[1]) {
    return trovato[1].trim().replace(/[,;]$/, "").slice(0, 80);
  }

  if (/\b(?:gratuito|gratis|ingresso\s+libero|accesso\s+libero)\b/i.test(descrizione)) {
    return "Gratuito";
  }

  return "";
};

const normalizzaCategoria = (valore) =>
  String(valore || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/* True se l'evento e' un dj set: nel carosello va prima degli altri. */
const eDjSet = (evento) => {
  const categorie = Array.isArray(evento?.categorie)
    ? evento.categorie
    : [evento?.categoria];

  return categorie.some((valore) => {
    const id = normalizzaCategoria(valore);
    return id === "dj-set" || id === "djset";
  });
};

export const costruisciGiorniEventi = (
  eventi = [],
  { giorniMassimi = 180, maxOccorrenze = 60 } = {}
) => {
  const oggi = oggiIso();
  const mappa = new Map();
  const limite = (() => {
    const data = new Date();
    data.setDate(data.getDate() + giorniMassimi);
    const mese = String(data.getMonth() + 1).padStart(2, "0");
    const giorno = String(data.getDate()).padStart(2, "0");
    return `${data.getFullYear()}-${mese}-${giorno}`;
  })();

  (Array.isArray(eventi) ? eventi : []).forEach((evento) => {
    if (!evento || evento.stato === "inAttesa") return;

    const date = prossimeOccorrenze(evento, oggi, maxOccorrenze);

    date.forEach((iso) => {
      if (!iso || iso < oggi || iso > limite) return;

      if (!mappa.has(iso)) mappa.set(iso, []);
      mappa.get(iso).push(evento);
    });
  });

  return [...mappa.entries()]
    .sort(([primo], [secondo]) => primo.localeCompare(secondo))
    .map(([iso, lista]) => ({
      iso,
      eventi: lista
        .slice()
        .sort((primo, secondo) => {
          const djPrima =
            Number(eDjSet(secondo)) - Number(eDjSet(primo));
          const oraPrima = String(primo.ora || "99:99");
          const oraSeconda = String(secondo.ora || "99:99");
          return (
            djPrima ||
            oraPrima.localeCompare(oraSeconda) ||
            String(primo.titolo || "").localeCompare(
              String(secondo.titolo || ""),
              "it"
            )
          );
        })
    }));
};

const spezzaRiga = (context, testo, maxWidth) => {
  const parole = String(testo || "")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const righe = [];
  let corrente = "";

  parole.forEach((parola) => {
    const candidata = corrente
      ? `${corrente} ${parola}`
      : parola;

    if (
      corrente &&
      context.measureText(candidata).width > maxWidth
    ) {
      righe.push(corrente);
      corrente = parola;
    } else {
      corrente = candidata;
    }
  });

  if (corrente) righe.push(corrente);

  return righe;
};

const troncaTesto = (context, testo, maxWidth) => {
  let risultato = String(testo || "").trim();

  if (context.measureText(risultato).width <= maxWidth) {
    return risultato;
  }

  while (
    risultato.length > 0 &&
    context.measureText(`${risultato}…`).width > maxWidth
  ) {
    risultato = risultato.slice(0, -1).trimEnd();
  }

  return `${risultato}…`;
};

const disegnaRettangoloArrotondato = (
  context,
  x,
  y,
  width,
  height,
  radius
) => {
  const r = Math.min(radius, width / 2, height / 2);

  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
};

const scriviSpaziato = (
  context,
  testo,
  centroX,
  y,
  spaziatura
) => {
  const caratteri = [...String(testo || "")];
  const larghezze = caratteri.map((carattere) =>
    context.measureText(carattere).width
  );
  const totale =
    larghezze.reduce((somma, larghezza) => somma + larghezza, 0) +
    Math.max(0, caratteri.length - 1) * spaziatura;
  let x = centroX - totale / 2;

  caratteri.forEach((carattere, indice) => {
    context.fillText(carattere, x, y);
    x += larghezze[indice] + spaziatura;
  });
};

/* Emoji della categoria dell'evento, da mettere prima del titolo. */
const emojiEvento = (evento) => {
  const categorie = Array.isArray(evento?.categorie)
    ? evento.categorie
    : [evento?.categoria];

  for (const valore of categorie) {
    const id = normalizzaCategoria(valore);

    if (!id) continue;

    const diretta = emojiCategoria(id);

    if (diretta && diretta !== "📍") return diretta;

    const trovata = CATEGORIE_PREDEFINITE.find(
      (categoria) =>
        normalizzaCategoria(categoria.id) === id ||
        normalizzaCategoria(categoria.nome) === id
    );

    if (trovata) return trovata.emoji;
  }

  return "📍";
};

/*
 * Intestazione su una sola riga: logo a sinistra e giorno a destra.
 * La data si rimpicciolisce se serve per restare sulla stessa riga.
 */
const disegnaIntestazione = (context, stile, dataTesto) => {
  const margine = stile.margine;
  const y = stile.intestazioneY;

  context.save();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  context.fillStyle = "#ed3345";
  context.font = `700 ${stile.intestazioneCuoreFont}px ${FONT_TESTO}`;
  context.fillText("♥", margine, y);
  const fineCuore =
    margine + context.measureText("♥").width + 10;

  context.fillStyle = "#ffffff";
  context.font = `700 ${stile.intestazioneMarcaFont}px ${FONT_TESTO}`;
  context.fillText("SPOTTED BOLOGNA", fineCuore, y);
  const fineMarca =
    fineCuore + context.measureText("SPOTTED BOLOGNA").width;

  context.fillStyle = "rgba(255,255,255,0.72)";
  context.font = `400 ${stile.intestazioneOfficialFont}px ${FONT_TESTO}`;
  context.fillText("OFFICIAL", fineMarca + 10, y);
  const fineLogo =
    fineMarca + 10 + context.measureText("OFFICIAL").width;

  const disponibileData = Math.max(
    140,
    stile.larghezza - margine - (fineLogo + 24)
  );
  let fontData = stile.intestazioneDataFont;

  context.textAlign = "right";
  context.fillStyle = "#ffffff";
  context.font = `700 ${fontData}px ${FONT_TESTO}`;

  while (
    fontData > stile.intestazioneDataFontMin &&
    context.measureText(dataTesto).width > disponibileData
  ) {
    fontData -= 2;
    context.font = `700 ${fontData}px ${FONT_TESTO}`;
  }

  context.fillText(
    troncaTesto(context, dataTesto, disponibileData),
    stile.larghezza - margine,
    y
  );
  context.restore();
};

const calcolaLarghezzaParole = (context, parole) => {
  let larghezza = 0;

  parole.forEach((voce, indice) => {
    if (indice > 0 && voce.spazioPrima) {
      larghezza += voce.spazioLarghezza;
    }
    larghezza += voce.larghezza;
  });

  return larghezza;
};

/*
 * Mette in fila parole di stili diversi e vai a capo quando non c'e'
 * piu' spazio. Oltre le righe massime il testo viene troncato con ….
 */
const disegnaParoleInlinea = ({
  context,
  parole,
  x,
  y,
  altezzaRiga,
  lineaAltezza,
  maxRighe,
  maxWidth
}) => {
  const frammenti = [];

  parole.forEach((voce) => {
    context.font = voce.font;
    const larghezzaParola = context.measureText(voce.testo).width;

    if (larghezzaParola <= maxWidth) {
      frammenti.push({ ...voce, larghezza: larghezzaParola });
      return;
    }

    let pezzo = "";

    [...voce.testo].forEach((carattere) => {
      const candidato = pezzo + carattere;

      if (
        pezzo &&
        context.measureText(candidato).width > maxWidth
      ) {
        frammenti.push({
          ...voce,
          testo: pezzo,
          larghezza: context.measureText(pezzo).width
        });
        pezzo = carattere;
      } else {
        pezzo = candidato;
      }
    });

    if (pezzo) {
      frammenti.push({
        ...voce,
        testo: pezzo,
        larghezza: context.measureText(pezzo).width
      });
    }
  });

  const righe = [];
  let riga = [];
  let larghezzaRiga = 0;
  let troncato = false;

  for (const voce of frammenti) {
    context.font = voce.font;
    const spazioLarghezza = context.measureText(" ").width;
    const spazioPrima = riga.length > 0;
    const aggiunta =
      (spazioPrima ? spazioLarghezza : 0) + voce.larghezza;

    if (riga.length > 0 && larghezzaRiga + aggiunta > maxWidth) {
      righe.push({ parole: riga, larghezza: larghezzaRiga });
      riga = [];
      larghezzaRiga = 0;

      if (righe.length >= maxRighe) {
        troncato = true;
        break;
      }

      riga = [
        {
          ...voce,
          spazioPrima: false,
          spazioLarghezza
        }
      ];
      larghezzaRiga = voce.larghezza;
      continue;
    }

    riga.push({ ...voce, spazioPrima, spazioLarghezza });
    larghezzaRiga += aggiunta;
  }

  if (riga.length > 0) {
    righe.push({ parole: riga, larghezza: larghezzaRiga });
  }

  if (righe.length === 0) return;

  if (troncato) {
    const ultima = righe[righe.length - 1];
    const ultimoToken =
      ultima.parole[ultima.parole.length - 1];
    const fontEllisse = ultimoToken.font;
    const coloreEllisse = ultimoToken.colore;

    context.font = fontEllisse;
    const ellisseLarghezza = context.measureText("…").width;

    while (
      ultima.parole.length > 0 &&
      ultima.larghezza + ellisseLarghezza > maxWidth
    ) {
      ultima.parole.pop();
      ultima.larghezza = calcolaLarghezzaParole(
        context,
        ultima.parole
      );
    }

    ultima.parole.push({
      testo: "…",
      font: fontEllisse,
      colore: coloreEllisse,
      spazioPrima: ultima.parole.length > 0,
      spazioLarghezza: 0,
      larghezza: ellisseLarghezza
    });
  }

  const totaleAltezza = righe.length * lineaAltezza;
  const primaBase =
    y +
    Math.max(0, (altezzaRiga - totaleAltezza) / 2) +
    lineaAltezza * 0.72;

  context.save();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  righe.forEach((linea, indiceRiga) => {
    let cursoreX = x;
    const baseY = primaBase + indiceRiga * lineaAltezza;

    linea.parole.forEach((voce, indiceParola) => {
      context.font = voce.font;
      context.fillStyle = voce.colore;

      if (indiceParola > 0 && voce.spazioPrima) {
        cursoreX += voce.spazioLarghezza;
      }

      context.fillText(voce.testo, cursoreX, baseY);
      cursoreX += voce.larghezza;
    });
  });

  context.restore();
};

/* Divide un testo in parole pronte per il disegno in linea. */
const paroleDaTesto = (testo, font, colore) =>
  String(testo || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((parola) => ({ testo: parola, font, colore }));

export const creaSlideEventi = async ({
  iso,
  eventi = [],
  formato = "verticale"
}) => {
  await caricaFont();

  const stile = stileFormato(formato);
  const larghezza = stile.larghezza;
  const altezza = stile.altezza;
  const g = stile.fattoreGlow;

  const canvas = document.createElement("canvas");
  canvas.width = larghezza;
  canvas.height = altezza;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas non disponibile.");
  }

  // Sfondo scuro con bagliori rosso e blu.
  const sfondo = context.createLinearGradient(
    0,
    0,
    larghezza,
    altezza
  );
  sfondo.addColorStop(0, "#090d1e");
  sfondo.addColorStop(0.55, "#12102a");
  sfondo.addColorStop(1, "#1a0d20");
  context.fillStyle = sfondo;
  context.fillRect(0, 0, larghezza, altezza);

  const baglioreRosso = context.createRadialGradient(
    920 * g,
    80 * g,
    0,
    920 * g,
    80 * g,
    520 * g
  );
  baglioreRosso.addColorStop(0, "rgba(237, 51, 69, 0.34)");
  baglioreRosso.addColorStop(1, "rgba(237, 51, 69, 0)");
  context.fillStyle = baglioreRosso;
  context.fillRect(0, 0, larghezza, altezza);

  const baglioreBlu = context.createRadialGradient(
    90 * g,
    1240 * g,
    0,
    90 * g,
    1240 * g,
    520 * g
  );
  baglioreBlu.addColorStop(0, "rgba(56, 189, 248, 0.24)");
  baglioreBlu.addColorStop(1, "rgba(56, 189, 248, 0)");
  context.fillStyle = baglioreBlu;
  context.fillRect(0, 0, larghezza, altezza);

  // Griglia leggera da mappa.
  context.save();
  context.strokeStyle = "rgba(148, 163, 184, 0.06)";
  context.lineWidth = 2;
  for (let x = 60 * g; x < larghezza; x += stile.grigliaPasso) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, altezza);
    context.stroke();
  }
  for (let y = 60 * g; y < altezza; y += stile.grigliaPasso) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(larghezza, y);
    context.stroke();
  }
  context.restore();

  const dataTesto = (
    formattaDataIso(iso, true) || iso || ""
  ).toUpperCase();

  disegnaIntestazione(context, stile, dataTesto);

  /* Filo sottile sotto l'intestazione. */
  context.save();
  context.strokeStyle = "rgba(255, 255, 255, 0.12)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(stile.margine, stile.intestazioneLineaY);
  context.lineTo(
    larghezza - stile.margine,
    stile.intestazioneLineaY
  );
  context.stroke();
  context.restore();

  // Righe degli eventi.
  const margine = stile.margine;
  const larghezzaRiga = larghezza - margine * 2;
  const altezzaRiga = stile.altezzaRiga;
  const spazioRiga = stile.spazioRiga;
  const inizioRighe = stile.inizioRighe;

  eventi.slice(0, stile.eventiPerSlide).forEach((evento, indice) => {
    const y = inizioRighe + indice * (altezzaRiga + spazioRiga);

    context.save();
    disegnaRettangoloArrotondato(
      context,
      margine,
      y,
      larghezzaRiga,
      altezzaRiga,
      stile.raggioRiga
    );
    context.fillStyle = "rgba(255, 255, 255, 0.07)";
    context.fill();
    context.strokeStyle = "rgba(244, 197, 66, 0.22)";
    context.lineWidth = 2;
    context.stroke();

    // Accento colorato a sinistra.
    disegnaRettangoloArrotondato(
      context,
      margine + stile.accentoX,
      y + stile.accentoY,
      stile.accentoLarghezza,
      altezzaRiga - stile.accentoY * 2,
      stile.accentoRaggio
    );
    context.fillStyle = indice % 2 === 0 ? "#f4c542" : "#38bdf8";
    context.fill();

    const testoX = margine + stile.testoX;
    const larghezzaTesto = larghezzaRiga - stile.testoMargine;

    /*
     * Locale, emoji + titolo e orari/prezzo scorrono sulla stessa
     * riga e vanno a capo insieme quando lo spazio finisce.
     */
    const parole = [
      ...paroleDaTesto(
        nomeLocaleEvento(evento).toUpperCase(),
        `700 ${stile.localeFont}px ${FONT_TESTO}`,
        "#f4c542"
      ),
      ...paroleDaTesto(
        `${emojiEvento(evento)} ${evento.titolo || "Evento"}`,
        `600 ${stile.titoloFont}px ${FONT_TESTO}`,
        "#ffffff"
      )
    ];
    const partiMeta = [];
    const orario = orarioEvento(evento);
    const prezzo = estraiPrezzoEvento(evento);

    if (orario) partiMeta.push(`Ore ${orario}`);
    if (prezzo) partiMeta.push(`Prezzo: ${prezzo}`);

    if (partiMeta.length > 0) {
      parole.push(
        ...paroleDaTesto(
          partiMeta.join(" · "),
          `500 ${stile.metaFont}px ${FONT_TESTO}`,
          "#cbd5e1"
        )
      );
    }

    disegnaParoleInlinea({
      context,
      parole,
      x: testoX,
      y,
      altezzaRiga,
      lineaAltezza: stile.lineaRigaAltezza,
      maxRighe: 2,
      maxWidth: larghezzaTesto
    });

    context.restore();
  });

  // Piede.
  context.save();
  context.textAlign = "center";
  context.strokeStyle = "rgba(255, 255, 255, 0.12)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(margine, stile.piedeLineaY);
  context.lineTo(larghezza - margine, stile.piedeLineaY);
  context.stroke();

  context.fillStyle = "rgba(244, 241, 255, 0.86)";
  context.font = `600 ${stile.piedeTestoFont}px ${FONT_TESTO}`;
  context.fillText(
    "Tutti gli eventi di Bologna, ogni giorno",
    larghezza / 2,
    stile.piedeTestoY
  );

  context.fillStyle = "rgba(244, 241, 255, 0.55)";
  context.font = `400 ${stile.piedeMarcaFont}px ${FONT_TESTO}`;
  scriviSpaziato(
    context,
    "SPOTTED BOLOGNA OFFICIAL",
    larghezza / 2,
    stile.piedeMarcaY,
    stile.piedeMarcaSpazio
  );
  context.restore();

  return canvas;
};

export const FORMATI_IMMAGINE = Object.entries(FORMATI).map(
  ([id, stile]) => ({
    id,
    etichetta: stile.etichetta,
    dimensioni: stile.dimensioni
  })
);

export const eventiPerImmagine = (formato = "verticale") =>
  stileFormato(formato).eventiPerSlide;

export const EVENTI_PER_IMMAGINE = FORMATI.verticale.eventiPerSlide;

export const scaricaCanvasEventi = (canvas, nomeFile) => {
  if (!canvas) return;

  const url = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeFile || "spotted-bologna-eventi.png";
  document.body.appendChild(link);
  link.click();
  link.remove();
};
