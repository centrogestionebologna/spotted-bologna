import {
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
  '"Poppins", "Segoe UI", Arial, sans-serif';

const LARGHEZZA = 1080;
const ALTEZZA = 1350;
const EVENTI_PER_SLIDE = 6;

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
          const oraPrima = String(primo.ora || "99:99");
          const oraSeconda = String(secondo.ora || "99:99");
          return (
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

const disegnaMarca = (context) => {
  context.save();
  context.textAlign = "center";
  context.textBaseline = "alphabetic";

  context.fillStyle = "#ed3345";
  context.font = `700 52px ${FONT_TESTO}`;
  context.fillText("♥", LARGHEZZA / 2, 78);

  context.fillStyle = "#ffffff";
  context.font = `700 30px ${FONT_TESTO}`;
  scriviSpaziato(
    context,
    "SPOTTED BOLOGNA",
    LARGHEZZA / 2,
    120,
    4
  );

  context.fillStyle = "rgba(255,255,255,0.72)";
  context.font = `400 16px ${FONT_TESTO}`;
  scriviSpaziato(
    context,
    "OFFICIAL",
    LARGHEZZA / 2,
    148,
    9
  );

  context.restore();
};

export const creaSlideEventi = async ({
  iso,
  eventi = [],
  parte = 1,
  parti = 1
}) => {
  await caricaFont();

  const canvas = document.createElement("canvas");
  canvas.width = LARGHEZZA;
  canvas.height = ALTEZZA;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas non disponibile.");
  }

  // Sfondo scuro con bagliori rosso e blu.
  const sfondo = context.createLinearGradient(
    0,
    0,
    LARGHEZZA,
    ALTEZZA
  );
  sfondo.addColorStop(0, "#090d1e");
  sfondo.addColorStop(0.55, "#12102a");
  sfondo.addColorStop(1, "#1a0d20");
  context.fillStyle = sfondo;
  context.fillRect(0, 0, LARGHEZZA, ALTEZZA);

  const baglioreRosso = context.createRadialGradient(
    920,
    80,
    0,
    920,
    80,
    520
  );
  baglioreRosso.addColorStop(0, "rgba(237, 51, 69, 0.34)");
  baglioreRosso.addColorStop(1, "rgba(237, 51, 69, 0)");
  context.fillStyle = baglioreRosso;
  context.fillRect(0, 0, LARGHEZZA, ALTEZZA);

  const baglioreBlu = context.createRadialGradient(
    90,
    1240,
    0,
    90,
    1240,
    520
  );
  baglioreBlu.addColorStop(0, "rgba(56, 189, 248, 0.24)");
  baglioreBlu.addColorStop(1, "rgba(56, 189, 248, 0)");
  context.fillStyle = baglioreBlu;
  context.fillRect(0, 0, LARGHEZZA, ALTEZZA);

  // Griglia leggera da mappa.
  context.save();
  context.strokeStyle = "rgba(148, 163, 184, 0.06)";
  context.lineWidth = 2;
  for (let x = 60; x < LARGHEZZA; x += 90) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, ALTEZZA);
    context.stroke();
  }
  for (let y = 60; y < ALTEZZA; y += 90) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(LARGHEZZA, y);
    context.stroke();
  }
  context.restore();

  disegnaMarca(context);

  const dataTesto = (
    formattaDataIso(iso, true) || iso || ""
  ).toUpperCase();

  context.save();
  context.textAlign = "center";

  // Etichetta sopra la data.
  context.font = `700 22px ${FONT_TESTO}`;
  const etichetta = "EVENTI DEL GIORNO";
  const larghezzaEtichetta =
    context.measureText(etichetta).width + 70;
  const xEtichetta = (LARGHEZZA - larghezzaEtichetta) / 2;
  disegnaRettangoloArrotondato(
    context,
    xEtichetta,
    190,
    larghezzaEtichetta,
    48,
    24
  );
  context.fillStyle = "rgba(244, 197, 66, 0.16)";
  context.fill();
  context.strokeStyle = "rgba(244, 197, 66, 0.55)";
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = "#f4d77a";
  context.textBaseline = "middle";
  context.fillText(etichetta, LARGHEZZA / 2, 215);

  context.textBaseline = "alphabetic";
  context.fillStyle = "#ffffff";
  context.font = `700 54px ${FONT_TESTO}`;
  context.fillText(
    troncaTesto(context, dataTesto, LARGHEZZA - 120),
    LARGHEZZA / 2,
    292
  );

  const totale = eventi.length;
  const sottotitolo = `${totale} ${
    totale === 1 ? "evento in programma" : "eventi in programma"
  }${parti > 1 ? ` · ${parte}/${parti}` : ""}`;
  context.fillStyle = "rgba(244, 241, 255, 0.78)";
  context.font = `400 22px ${FONT_TESTO}`;
  context.fillText(sottotitolo, LARGHEZZA / 2, 326);
  context.restore();

  // Righe degli eventi.
  const margine = 58;
  const larghezzaRiga = LARGHEZZA - margine * 2;
  const altezzaRiga = 140;
  const spazioRiga = 9;
  const inizioRighe = 356;

  eventi.slice(0, EVENTI_PER_SLIDE).forEach((evento, indice) => {
    const y = inizioRighe + indice * (altezzaRiga + spazioRiga);

    context.save();
    disegnaRettangoloArrotondato(
      context,
      margine,
      y,
      larghezzaRiga,
      altezzaRiga,
      18
    );
    context.fillStyle = "rgba(255, 255, 255, 0.07)";
    context.fill();
    context.strokeStyle = "rgba(244, 197, 66, 0.22)";
    context.lineWidth = 2;
    context.stroke();

    // Accento colorato a sinistra.
    disegnaRettangoloArrotondato(
      context,
      margine + 12,
      y + 20,
      6,
      altezzaRiga - 40,
      3
    );
    context.fillStyle = indice % 2 === 0 ? "#f4c542" : "#38bdf8";
    context.fill();

    const testoX = margine + 34;
    const larghezzaTesto = larghezzaRiga - 56;

    // Nome del locale in grassetto.
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.fillStyle = "#f4c542";
    context.font = `700 27px ${FONT_TESTO}`;
    context.fillText(
      troncaTesto(
        context,
        nomeLocaleEvento(evento).toUpperCase(),
        larghezzaTesto
      ),
      testoX,
      y + 34
    );

    // Titolo evento, massimo due righe.
    context.fillStyle = "#ffffff";
    context.font = `600 26px ${FONT_TESTO}`;
    const righeTitolo = spezzaRiga(
      context,
      evento.titolo || "Evento",
      larghezzaTesto
    );
    const titolo1 = righeTitolo[0] || "Evento";
    const titolo2 = righeTitolo[1] || "";
    context.fillText(titolo1, testoX, y + 67);

    if (titolo2) {
      const resto = righeTitolo.slice(2).join(" ");
      const seconda = resto
        ? troncaTesto(
            context,
            `${titolo2} ${resto}`,
            larghezzaTesto
          )
        : troncaTesto(context, titolo2, larghezzaTesto);
      context.fillText(seconda, testoX, y + 97);
    }

    // Orario e prezzo.
    const partiMeta = [];
    const orario = orarioEvento(evento);
    const prezzo = estraiPrezzoEvento(evento);

    if (orario) partiMeta.push(`Ore ${orario}`);
    if (prezzo) partiMeta.push(`Prezzo: ${prezzo}`);

    if (partiMeta.length > 0) {
      context.fillStyle = "#cbd5e1";
      context.font = `500 20px ${FONT_TESTO}`;
      context.fillText(
        troncaTesto(
          context,
          partiMeta.join("  ·  "),
          larghezzaTesto
        ),
        testoX,
        y + 126
      );
    }

    context.restore();
  });

  // Piede.
  context.save();
  context.textAlign = "center";
  context.strokeStyle = "rgba(255, 255, 255, 0.12)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(margine, 1258);
  context.lineTo(LARGHEZZA - margine, 1258);
  context.stroke();

  context.fillStyle = "rgba(244, 241, 255, 0.86)";
  context.font = `600 22px ${FONT_TESTO}`;
  context.fillText(
    "Tutti gli eventi di Bologna, ogni giorno",
    LARGHEZZA / 2,
    1294
  );

  context.fillStyle = "rgba(244, 241, 255, 0.55)";
  context.font = `400 17px ${FONT_TESTO}`;
  scriviSpaziato(
    context,
    "SPOTTED BOLOGNA OFFICIAL",
    LARGHEZZA / 2,
    1324,
    4
  );
  context.restore();

  return canvas;
};

export const EVENTI_PER_IMMAGINE = EVENTI_PER_SLIDE;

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
