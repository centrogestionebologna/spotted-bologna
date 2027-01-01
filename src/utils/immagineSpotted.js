import { scegliModelloVerticale } from "./modelliSpottedVerticale";

const FONT_TESTO =
  '"Poppins", "Segoe UI", Arial, sans-serif';

let promessaFontSpotted = null;

/*
 * Una proposta gruppo non e' uno spotted normale: nell'immagine deve
 * leggersi subito. Qui stanno etichetta e invito da stampare sulla card.
 */
const infoPropostaGruppo = (post) => {
  if (!post || post.type !== "groupProposal") {
    return null;
  }

  const nome = String(post.groupName || "").trim();
  const likeRichiesti = Math.max(
    3,
    Math.floor(Number(post.requiredLikes ?? 10)) || 10
  );

  return {
    etichetta: "PROPOSTA GRUPPO",
    nome: nome.slice(0, 70),
    invito:
      post.groupKind === "interno"
        ? `Gruppo interno · ${likeRichiesti} like per aprire la chat`
        : `Link del gruppo · ${likeRichiesti} like per sbloccarlo`,
    parola: "GRUPPO"
  };
};

const basePubblico = () => {
  if (typeof process === "undefined" || !process.env) {
    return "";
  }

  return String(
    process.env.PUBLIC_URL || ""
  ).replace(/\/$/, "");
};

const caricaFontSpotted = () => {
  if (promessaFontSpotted) {
    return promessaFontSpotted;
  }

  if (
    typeof document === "undefined" ||
    !document.fonts ||
    typeof FontFace === "undefined"
  ) {
    promessaFontSpotted = Promise.resolve();
    return promessaFontSpotted;
  }

  const base = basePubblico();
  const definizioni = [
    ["400", "Poppins-Regular.ttf"],
    ["600", "Poppins-SemiBold.ttf"],
    ["700", "Poppins-Bold.ttf"]
  ];

  promessaFontSpotted = Promise.all(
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
        // Se il font non si carica si continua con Arial.
      }
    })
  );

  return promessaFontSpotted;
};

const spezzaTestoInRighe = (
  context,
  testo,
  maxWidth
) => {
  const righe = [];

  String(testo || "")
    .split("\n")
    .forEach((paragrafo) => {
      let riga = "";

      const aggiungiParola = (parola) => {
        const candidata = riga
          ? `${riga} ${parola}`
          : parola;

        if (
          context.measureText(candidata).width <= maxWidth
        ) {
          riga = candidata;
          return;
        }

        if (riga) {
          righe.push(riga);
          riga = "";
        }

        if (
          context.measureText(parola).width <= maxWidth
        ) {
          riga = parola;
          return;
        }

        /* Parola piu' larga della riga: si divide carattere per carattere. */
        let pezzo = "";
        Array.from(parola).forEach((carattere) => {
          const tentativo = pezzo + carattere;

          if (
            pezzo &&
            context.measureText(tentativo).width > maxWidth
          ) {
            righe.push(pezzo);
            pezzo = carattere;
          } else {
            pezzo = tentativo;
          }
        });
        riga = pezzo;
      };

      paragrafo.split(/\s+/).forEach(aggiungiParola);
      righe.push(riga);
    });

  return righe;
};

const troncaRiga = (
  context,
  riga,
  maxWidth
) => {
  let risultato = String(riga || "").trim();

  while (
    risultato.length > 0 &&
    context.measureText(`${risultato}…`).width >
      maxWidth
  ) {
    risultato = risultato
      .slice(0, -1)
      .trimEnd();
  }

  return `${risultato}…`;
};

/*
 * Adatta il testo all'area disponibile: sceglie la dimensione piu'
 * grande per cui tutte le righe entrano, senza tagliare nessuna
 * parola. Con ancoraggio "alto" maxHeight e' lo spazio tra la prima
 * e l'ultima base; con ancoraggio "basso" e' l'altezza totale del
 * blocco, compresa l'altezza del carattere.
 */
const adattaTesto = (
  context,
  testo,
  {
    maxWidth,
    maxHeight,
    maxFont,
    minFont = 10,
    fattoreInterlinea = 1.32,
    peso = 700,
    ancoraggio = "alto"
  }
) => {
  const pulito = String(testo || "").trim();
  const massima = Math.max(6, Math.floor(maxFont));
  const minima = Math.min(
    massima,
    Math.max(6, Math.floor(minFont))
  );
  let risultato = {
    dimensione: massima,
    interlinea: Math.max(1, Math.round(massima * fattoreInterlinea)),
    righe: []
  };

  if (!pulito) return risultato;

  for (let dimensione = massima; dimensione >= minima; dimensione -= 1) {
    const interlinea = Math.max(
      dimensione + 1,
      Math.round(dimensione * fattoreInterlinea)
    );

    context.font = `${peso} ${dimensione}px ${FONT_TESTO}`;
    const righe = spezzaTestoInRighe(
      context,
      pulito,
      maxWidth
    );
    const altezza =
      (righe.length - 1) * interlinea +
      (ancoraggio === "basso" ? dimensione : 0);

    risultato = { dimensione, interlinea, righe };

    if (altezza <= maxHeight) break;
  }

  return risultato;
};

export async function creaImmagineSpotted(
  post,
  likesCount = 0,
  formato = "verticale"
) {
  if (formato === "instagram") {
    return creaImmagineSpottedInstagram(
      post,
      likesCount
    );
  }

  if (formato === "foto") {
    return creaImmagineSpottedFoto(post);
  }

  return creaImmagineSpottedVerticale(post);
}

const disegnaCuore = (
  context,
  centroX,
  centroY,
  larghezza,
  colore
) => {
  const scala = larghezza / 34;

  context.save();
  context.beginPath();

  for (let passo = 0; passo <= 360; passo += 3) {
    const t = (passo * Math.PI) / 180;
    const x = 16 * Math.sin(t) ** 3;
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);
    const puntoX = centroX + x * scala;
    const puntoY = centroY - y * scala;

    if (passo === 0) {
      context.moveTo(puntoX, puntoY);
    } else {
      context.lineTo(puntoX, puntoY);
    }
  }

  context.closePath();
  context.fillStyle = colore;
  context.fill();
  context.restore();
};

/*
 * Badge gialla con il nome del gruppo: si disegna sopra la card, cosi'
 * anche chi riceve solo l'immagine capisce che si tratta di una
 * proposta gruppo.
 */
const disegnaBadgeGruppo = (
  context,
  {
    centroX,
    y,
    etichetta = "PROPOSTA GRUPPO",
    nome = "",
    altezza = 56,
    fontNome = "",
    larghezzaMassima = 960
  }
) => {
  const font = `700 ${Math.round(altezza * 0.52)}px ${FONT_TESTO}`;
  const traccia = 2;
  const paddingX = 30;
  context.save();
  context.font = font;

  const etichettaMostrata =
    misuraTracciato(context, etichetta, font, traccia) >
    larghezzaMassima - paddingX * 2
      ? troncaRiga(context, etichetta, larghezzaMassima - paddingX * 2)
      : etichetta;
  const larghezzaTesto = misuraTracciato(
    context,
    etichettaMostrata,
    font,
    traccia
  );
  const larghezza = Math.min(
    larghezzaMassima,
    larghezzaTesto + paddingX * 2
  );
  const sinistra = centroX - larghezza / 2;

  context.beginPath();
  context.roundRect(
    sinistra,
    y,
    larghezza,
    altezza,
    altezza / 2
  );
  context.fillStyle = "#f5d02b";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "rgba(20,16,24,0.55)";
  context.stroke();

  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = "#141018";
  scriviTracciato(
    context,
    etichettaMostrata,
    sinistra + paddingX,
    y + altezza / 2,
    font,
    traccia
  );

  let fondo = y + altezza;

  /* Sotto la pillola gialla, il nome del gruppo in chiaro. */
  if (nome) {
    const fontN =
      fontNome ||
      `700 ${Math.round(altezza * 0.56)}px ${FONT_TESTO}`;
    const trovataDimensione = /(\d+)px/.exec(fontN);
    let dimensioneNome = trovataDimensione
      ? Number(trovataDimensione[1])
      : Math.round(altezza * 0.56);
    const maxNome = larghezzaMassima - 48;

    context.font = `700 ${dimensioneNome}px ${FONT_TESTO}`;

    while (
      dimensioneNome > 14 &&
      context.measureText(nome).width > maxNome
    ) {
      dimensioneNome -= 1;
      context.font = `700 ${dimensioneNome}px ${FONT_TESTO}`;
    }

    const nomeMostrato =
      context.measureText(nome).width > maxNome
        ? troncaRiga(context, nome, maxNome)
        : nome;
    const altezzaNome = Math.round(altezza * 0.74);
    const larghezzaNome = Math.min(
      larghezzaMassima,
      context.measureText(nomeMostrato).width + 48
    );
    const yNome = y + altezza + Math.round(altezza * 0.2);

    context.beginPath();
    context.roundRect(
      centroX - larghezzaNome / 2,
      yNome,
      larghezzaNome,
      altezzaNome,
      altezzaNome / 2
    );
    context.fillStyle = "rgba(10,8,14,0.78)";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "rgba(255,255,255,0.45)";
    context.stroke();

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#ffffff";
    context.font = fontN;
    context.fillText(
      nomeMostrato,
      centroX,
      yNome + altezzaNome / 2 + 1
    );

    fondo = yNome + altezzaNome;
  }

  context.restore();

  return fondo;
};

const scriviTracciato = (
  context,
  testo,
  x,
  y,
  font,
  traccia,
  scalaX = 1
) => {
  const fontPrecedente = context.font;
  const caratteri = Array.from(testo);
  let larghezza = 0;

  context.font = font;
  caratteri.forEach((carattere, indice) => {
    larghezza += context.measureText(carattere).width;

    if (indice < caratteri.length - 1) {
      larghezza += traccia;
    }
  });

  context.save();
  context.translate(x, y);
  context.scale(scalaX, 1);
  context.font = font;

  let cursore = 0;

  caratteri.forEach((carattere) => {
    context.fillText(carattere, cursore, 0);
    cursore +=
      context.measureText(carattere).width + traccia;
  });

  context.restore();
  context.font = fontPrecedente;

  return larghezza * scalaX;
};

const misuraTracciato = (
  context,
  testo,
  font,
  traccia
) => {
  const fontPrecedente = context.font;
  const caratteri = Array.from(testo);
  let larghezza = 0;

  context.font = font;
  caratteri.forEach((carattere, indice) => {
    larghezza += context.measureText(carattere).width;

    if (indice < caratteri.length - 1) {
      larghezza += traccia;
    }
  });
  context.font = fontPrecedente;

  return larghezza;
};

const disegnaTestoSuArco = (
  context,
  testo,
  centroX,
  centroY,
  raggio,
  angoloCentro,
  verso,
  font,
  colore,
  traccia
) => {
  context.save();
  context.font = font;
  context.fillStyle = colore;
  context.textAlign = "center";
  context.textBaseline = "middle";

  const caratteri = Array.from(testo);
  const larghezze = caratteri.map(
    (carattere) =>
      context.measureText(carattere).width + traccia
  );
  const totale = larghezze.reduce(
    (somma, larghezza) => somma + larghezza,
    0
  );
  const ampiezza = totale / raggio;
  let angolo =
    angoloCentro - (ampiezza / 2) * verso;

  caratteri.forEach((carattere, indice) => {
    const larghezza = larghezze[indice];
    const angoloCarattere =
      angolo + (larghezza / raggio / 2) * verso;
    const x =
      centroX + Math.cos(angoloCarattere) * raggio;
    const y =
      centroY + Math.sin(angoloCarattere) * raggio;

    context.save();
    context.translate(x, y);
    context.rotate(
      angoloCarattere + (Math.PI / 2) * verso
    );
    context.fillText(carattere, 0, 0);
    context.restore();

    angolo += (larghezza / raggio) * verso;
  });

  context.restore();
};

const disegnaTorri = (
  context,
  centroX,
  centroY,
  raggio
) => {
  const terra = centroY + 54;

  context.save();
  context.beginPath();
  context.arc(
    centroX,
    centroY,
    raggio,
    0,
    Math.PI * 2
  );
  context.clip();
  context.strokeStyle = "rgba(255,255,255,0.94)";
  context.fillStyle = "rgba(255,255,255,0.94)";
  context.lineWidth = 1.7;
  context.lineCap = "round";
  context.lineJoin = "round";

  const linea = (x1, y1, x2, y2) => {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  };

  const arco = (
    x,
    y,
    larghezza,
    altezza
  ) => {
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x, y - altezza);
    context.arc(
      x + larghezza / 2,
      y - altezza,
      larghezza / 2,
      Math.PI,
      0
    );
    context.lineTo(x + larghezza, y);
    context.stroke();
  };

  const finestra = (x, y, larghezza, altezza) => {
    context.strokeRect(
      x,
      y,
      larghezza,
      altezza
    );
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + larghezza / 2, y - 2);
    context.lineTo(x + larghezza, y);
    context.stroke();
  };

  // Basamento della città.
  linea(centroX - 90, terra, centroX + 90, terra);

  // Duomo al centro, con rosone e portale.
  const duomoLarghezza = 58;
  const duomoX = centroX - duomoLarghezza / 2;
  const duomoTop = terra - 78;

  context.strokeRect(
    duomoX,
    duomoTop,
    duomoLarghezza,
    78
  );

  context.beginPath();
  context.moveTo(duomoX - 4, duomoTop);
  context.lineTo(centroX, duomoTop - 16);
  context.lineTo(
    duomoX + duomoLarghezza + 4,
    duomoTop
  );
  context.closePath();
  context.stroke();

  context.beginPath();
  context.arc(
    centroX,
    duomoTop + 21,
    9,
    0,
    Math.PI * 2
  );
  context.stroke();
  linea(
    centroX,
    duomoTop + 12,
    centroX,
    duomoTop + 30
  );
  linea(
    centroX - 9,
    duomoTop + 21,
    centroX + 9,
    duomoTop + 21
  );

  arco(centroX - 9, terra, 18, 15);
  linea(
    duomoX + 7,
    duomoTop + 4,
    duomoX + 7,
    terra
  );
  linea(
    duomoX + duomoLarghezza - 7,
    duomoTop + 4,
    duomoX + duomoLarghezza - 7,
    terra
  );

  // Torre degli Asinelli, alta e con la guglia.
  const asinelliX = centroX - 72;
  const asinelliLarghezza = 28;
  const asinelliTop = terra - 132;

  context.strokeRect(
    asinelliX,
    asinelliTop,
    asinelliLarghezza,
    terra - asinelliTop
  );

  linea(
    asinelliX - 3,
    asinelliTop,
    asinelliX + asinelliLarghezza + 3,
    asinelliTop
  );

  context.beginPath();
  context.moveTo(
    asinelliX + asinelliLarghezza / 2,
    asinelliTop - 24
  );
  context.lineTo(asinelliX - 3, asinelliTop);
  context.lineTo(
    asinelliX + asinelliLarghezza + 3,
    asinelliTop
  );
  context.closePath();
  context.stroke();

  context.beginPath();
  context.arc(
    asinelliX + asinelliLarghezza / 2,
    asinelliTop - 26,
    1.5,
    0,
    Math.PI * 2
  );
  context.fill();

  for (
    let riga = 0;
    riga < 5;
    riga += 1
  ) {
    linea(
      asinelliX + 4,
      asinelliTop + 22 + riga * 21,
      asinelliX + asinelliLarghezza - 4,
      asinelliTop + 22 + riga * 21
    );

    for (let colonna = 0; colonna < 2; colonna += 1) {
      finestra(
        asinelliX + 6 + colonna * 11,
        asinelliTop + 27 + riga * 21,
        4,
        6
      );
    }
  }

  arco(
    asinelliX + 9,
    terra,
    10,
    13
  );

  // Torre della Garisenda, più bassa e pendente.
  context.save();
  context.translate(centroX + 56, terra);
  context.rotate(0.055);

  const garisendaLarghezza = 22;
  const garisendaAltezza = 102;

  context.strokeRect(
    -garisendaLarghezza / 2,
    -garisendaAltezza,
    garisendaLarghezza,
    garisendaAltezza
  );

  for (let indice = 0; indice < 3; indice += 1) {
    context.strokeRect(
      -garisendaLarghezza / 2 + 2 + indice * 7,
      -garisendaAltezza - 4,
      4,
      4
    );
  }

  for (
    let riga = 0;
    riga < 4;
    riga += 1
  ) {
    linea(
      -garisendaLarghezza / 2 + 3,
      -garisendaAltezza + 18 + riga * 20,
      garisendaLarghezza / 2 - 3,
      -garisendaAltezza + 18 + riga * 20
    );

    for (let colonna = 0; colonna < 2; colonna += 1) {
      finestra(
        -garisendaLarghezza / 2 + 5 + colonna * 8,
        -garisendaAltezza + 23 + riga * 20,
        3,
        5
      );
    }
  }

  arco(-5, 0, 10, 11);
  context.restore();

  // Portico in primo piano.
  const porticoTop = terra - 28;

  linea(
    centroX - 88,
    porticoTop,
    centroX + 88,
    porticoTop
  );

  for (let indice = 0; indice < 5; indice += 1) {
    const centroArco = centroX - 68 + indice * 34;

    arco(
      centroArco - 13,
      terra,
      26,
      18
    );
  }

  // Piccole figure sotto il portico.
  const figura = (x, altezza) => {
    context.beginPath();
    context.arc(
      x,
      terra - altezza,
      1.8,
      0,
      Math.PI * 2
    );
    context.stroke();
    linea(
      x,
      terra - altezza + 2,
      x,
      terra - 3
    );
    linea(x, terra - 3, x - 2, terra);
    linea(x, terra - 3, x + 2, terra);
  };

  figura(centroX - 52, 10);
  figura(centroX, 11);
  figura(centroX + 52, 9);

  // Scudo tra le due torri.
  context.beginPath();
  context.moveTo(centroX, terra - 116);
  context.lineTo(centroX - 9, terra - 111);
  context.lineTo(centroX - 7, terra - 99);
  context.lineTo(centroX, terra - 94);
  context.lineTo(centroX + 7, terra - 99);
  context.lineTo(centroX + 9, terra - 111);
  context.closePath();
  context.stroke();
  linea(
    centroX,
    terra - 112,
    centroX,
    terra - 98
  );
  linea(
    centroX - 6,
    terra - 106,
    centroX + 6,
    terra - 106
  );

  context.restore();
};

const disegnaSigillo = (
  context,
  centroX,
  centroY,
  raggio
) => {
  context.save();

  // Alone morbido attorno al sigillo.
  context.save();
  context.shadowColor = "rgba(255,255,255,0.35)";
  context.shadowBlur = 12;
  context.strokeStyle = "rgba(255,255,255,0.96)";
  context.lineWidth = 2.2;
  context.beginPath();
  context.arc(
    centroX,
    centroY,
    raggio,
    0,
    Math.PI * 2
  );
  context.stroke();
  context.restore();

  context.strokeStyle = "rgba(255,255,255,0.95)";
  context.lineWidth = 1.2;
  context.beginPath();
  context.arc(
    centroX,
    centroY,
    raggio - 6,
    0,
    Math.PI * 2
  );
  context.stroke();

  context.lineWidth = 1.6;
  context.beginPath();
  context.arc(
    centroX,
    centroY,
    raggio - 38,
    0,
    Math.PI * 2
  );
  context.stroke();

  disegnaTestoSuArco(
    context,
    "SPOTTED BOLOGNA OFFICIAL",
    centroX,
    centroY,
    raggio - 19,
    -Math.PI / 2,
    1,
    `600 16px ${FONT_TESTO}`,
    "rgba(255,255,255,0.97)",
    2.4
  );

  disegnaTestoSuArco(
    context,
    "UNIVERSITÀ DI BOLOGNA",
    centroX,
    centroY,
    raggio - 19,
    Math.PI / 2,
    -1,
    `600 12px ${FONT_TESTO}`,
    "rgba(255,255,255,0.95)",
    3
  );

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "rgba(255,255,255,0.96)";
  context.font = `600 17px ${FONT_TESTO}`;
  context.letterSpacing = "1.5px";
  context.fillText(
    "A.D. 2026",
    centroX,
    centroY + 86
  );
  context.letterSpacing = "0px";

  const interno = context.createRadialGradient(
    centroX,
    centroY,
    0,
    centroX,
    centroY,
    raggio - 38
  );

  interno.addColorStop(0, "rgba(255,255,255,0.10)");
  interno.addColorStop(1, "rgba(255,255,255,0)");

  context.fillStyle = interno;
  context.beginPath();
  context.arc(
    centroX,
    centroY,
    raggio - 38,
    0,
    Math.PI * 2
  );
  context.fill();

  disegnaTorri(
    context,
    centroX,
    centroY,
    raggio - 38
  );
  context.restore();
};

const disegnaIntestazione = (context) => {
  context.save();
  disegnaSigillo(context, 350, 242, 146);

  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = "#ffffff";
  context.shadowColor = "rgba(0,0,0,0.30)";
  context.shadowBlur = 12;
  const larghezzaSpotted = scriviTracciato(
    context,
    "SPOTTED",
    546,
    208,
    "800 86px Arial, sans-serif",
    -3,
    0.67
  );
  scriviTracciato(
    context,
    "BOLOGNA",
    546,
    288,
    "800 86px Arial, sans-serif",
    -3,
    0.67
  );
  context.shadowBlur = 0;
  context.fillStyle = "rgba(255,255,255,0.92)";
  scriviTracciato(
    context,
    "OFFICIAL",
    546,
    332,
    `400 27px ${FONT_TESTO}`,
    18
  );
  disegnaCuore(
    context,
    546 + larghezzaSpotted / 2,
    96,
    50,
    "#f01c3c"
  );
  context.restore();
};

let granaVerticale = null;

const creaGrana = () => {
  if (granaVerticale) {
    return granaVerticale;
  }

  const tela = document.createElement("canvas");
  tela.width = 180;
  tela.height = 320;

  const context = tela.getContext("2d");

  if (context) {
    const dati = context.createImageData(
      tela.width,
      tela.height
    );

    for (
      let indice = 0;
      indice < dati.data.length;
      indice += 4
    ) {
      const valore =
        120 + Math.floor(Math.random() * 136);

      dati.data[indice] = valore;
      dati.data[indice + 1] = valore;
      dati.data[indice + 2] = valore;
      dati.data[indice + 3] = 22;
    }

    context.putImageData(dati, 0, 0);
  }

  granaVerticale = tela;

  return tela;
};

const disegnaSfondoModello = (
  context,
  width,
  height,
  modello
) => {
  const gradiente = modello.sfondo.diagonale
    ? context.createLinearGradient(0, 0, width, height)
    : context.createLinearGradient(0, 0, 0, height);

  modello.sfondo.stop.forEach(([posizione, colore]) => {
    gradiente.addColorStop(posizione, colore);
  });

  context.fillStyle = gradiente;
  context.fillRect(0, 0, width, height);

  context.save();

  if (modello.mescola) {
    context.globalCompositeOperation = modello.mescola;
  }

  (modello.bagliori || []).forEach((bagliore) => {
    const raggio = bagliore.raggio * height;
    const centroX = bagliore.x * width;
    const centroY = bagliore.y * height;
    const alone = context.createRadialGradient(
      centroX,
      centroY,
      0,
      centroX,
      centroY,
      raggio
    );

    alone.addColorStop(0, bagliore.colore);
    alone.addColorStop(1, "rgba(0,0,0,0)");

    context.fillStyle = alone;
    context.fillRect(0, 0, width, height);
  });

  context.restore();

  const vignetta = context.createRadialGradient(
    width / 2,
    height * 0.45,
    height * 0.2,
    width / 2,
    height * 0.45,
    height * 0.85
  );

  vignetta.addColorStop(0, "rgba(0,0,0,0)");
  vignetta.addColorStop(1, "rgba(0,0,0,0.10)");

  context.fillStyle = vignetta;
  context.fillRect(0, 0, width, height);

  context.save();
  context.globalAlpha = 0.35;
  context.globalCompositeOperation = "overlay";
  context.drawImage(
    creaGrana(),
    0,
    0,
    width,
    height
  );
  context.restore();
};

const disegnaParolaAdattata = (
  context,
  testo,
  larghezzaTarget,
  x,
  y,
  allineamento,
  scalaX
) => {
  context.font = "900 200px Arial, sans-serif";
  const larghezza =
    context.measureText(testo).width || 1;
  const dimensione = Math.round(
    (200 * (larghezzaTarget / scalaX)) / larghezza
  );

  context.save();
  context.translate(x, y);
  context.scale(scalaX, 1);
  context.font = `900 ${dimensione}px Arial, sans-serif`;
  context.textAlign = allineamento;
  context.fillText(testo, 0, 0);
  context.restore();
};

const disegnaParoleGiganti = (
  context,
  width,
  height,
  parola = "SPOTTED"
) => {
  context.save();
  context.fillStyle = "rgba(0,0,0,0.18)";
  context.textBaseline = "alphabetic";

  disegnaParolaAdattata(
    context,
    parola,
    1010,
    width / 2,
    600,
    "center",
    0.88
  );

  disegnaParolaAdattata(
    context,
    "BOLOGNA",
    1010,
    width / 2,
    900,
    "center",
    0.88
  );

  const fontOfficial =
    "700 72px Arial, sans-serif";
  const larghezzaOfficial =
    misuraTracciato(
      context,
      "OFFICIAL",
      fontOfficial,
      14
    ) * 0.9;

  scriviTracciato(
    context,
    "OFFICIAL",
    (width - larghezzaOfficial) / 2,
    1080,
    fontOfficial,
    14,
    0.9
  );

  context.restore();
};

const disegnaCard = (
  context,
  x,
  y,
  larghezza,
  altezza
) => {
  const gradiente = context.createLinearGradient(
    x,
    y,
    x + larghezza,
    y + altezza
  );

  gradiente.addColorStop(0, "rgba(8,6,12,0.70)");
  gradiente.addColorStop(
    0.55,
    "rgba(12,8,16,0.62)"
  );
  gradiente.addColorStop(1, "rgba(18,10,24,0.58)");

  context.save();
  context.beginPath();
  context.roundRect(x, y, larghezza, altezza, 52);
  context.fillStyle = gradiente;
  context.fill();

  context.strokeStyle = "rgba(255,255,255,0.55)";
  context.lineWidth = 2;
  context.stroke();
  context.restore();
};

const caricaFotoSpotted = (sorgente) =>
  new Promise((resolve) => {
    if (
      !sorgente ||
      typeof Image === "undefined"
    ) {
      resolve(null);
      return;
    }

    const immagine = new Image();

    immagine.onload = () => resolve(immagine);
    immagine.onerror = () => resolve(null);
    immagine.src = sorgente;
  });

const finalizzaImmagine = async (canvas, tema) => {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((immagine) => {
      if (immagine) {
        resolve(immagine);
      } else {
        reject(
          new Error(
            "Creazione immagine non riuscita"
          )
        );
      }
    }, "image/png");
  });

  return { blob, canvas, tema };
};

/*
 * Card di uno spotted con foto: la foto riempie il riquadro (ritaglio
 * centrale), un velo scuro in basso rende leggibile la didascalia che
 * resta ancorata al fondo, con data e invito ai commenti.
 */
const disegnaCardConFoto = (
  context,
  {
    foto,
    x,
    y,
    larghezza,
    altezza: altezzaBase,
    altezzaMassima = altezzaBase,
    raggio,
    padding,
    testo,
    data,
    dimensioneTesto = 42,
    fattoreInterlinea = 1.32,
    minFont = 10,
    fontData,
    fontCta,
    invito = "Commenti e like nel link in Bio"
  }
) => {
  const rapportoFoto = foto.width / foto.height;

  /*
   * La foto deve vedersi tutta: il riquadro si allunga per le foto
   * verticali, fino al massimo spazio disponibile nella card.
   */
  const altezza = Math.min(
    Math.max(altezzaBase, larghezza / rapportoFoto),
    Math.max(altezzaBase, altezzaMassima)
  );

  /*
   * Sfondo: la stessa foto ingrandita e sfocata riempie il riquadro,
   * cosi' le bande ai lati non restano vuote.
   */
  const rapportoRiquadro = larghezza / altezza;

  let sx = 0;
  let sy = 0;
  let sw = foto.width;
  let sh = foto.height;

  if (rapportoFoto > rapportoRiquadro) {
    sw = foto.height * rapportoRiquadro;
    sx = (foto.width - sw) / 2;
  } else {
    sh = foto.width / rapportoRiquadro;
    sy = (foto.height - sh) / 2;
  }

  context.save();
  context.beginPath();
  context.roundRect(x, y, larghezza, altezza, raggio);
  context.clip();

  const filtriDisponibili =
    typeof context.filter === "string";

  if (filtriDisponibili) {
    context.filter = "blur(42px) brightness(0.55)";
  }

  context.drawImage(
    foto,
    sx,
    sy,
    sw,
    sh,
    x - 40,
    y - 40,
    larghezza + 80,
    altezza + 80
  );

  if (filtriDisponibili) {
    context.filter = "none";
  }

  /* La foto intera dentro il riquadro: nessun ritaglio. */
  const scala = Math.min(
    larghezza / foto.width,
    altezza / foto.height
  );
  const fotoLarghezza = foto.width * scala;
  const fotoAltezza = foto.height * scala;

  context.drawImage(
    foto,
    x + (larghezza - fotoLarghezza) / 2,
    y + (altezza - fotoAltezza) / 2,
    fotoLarghezza,
    fotoAltezza
  );

  const velo = context.createLinearGradient(
    0,
    y + altezza * 0.32,
    0,
    y + altezza
  );

  velo.addColorStop(0, "rgba(6,6,12,0)");
  velo.addColorStop(0.55, "rgba(6,6,12,0.58)");
  velo.addColorStop(1, "rgba(6,6,12,0.94)");

  context.fillStyle = velo;
  context.fillRect(x, y, larghezza, altezza);
  context.restore();

  context.save();
  context.beginPath();
  context.roundRect(x, y, larghezza, altezza, raggio);
  context.strokeStyle = "rgba(255,255,255,0.55)";
  context.lineWidth = 2;
  context.stroke();
  context.restore();

  const textX = x + padding;
  const maxWidth = larghezza - padding * 2;
  const ctaY = y + altezza - padding;
  const dateY = ctaY - 44;
  const textBottom = dateY - 46;
  const pulito = String(testo || "").trim();

  context.save();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  if (pulito) {
    const topLimit = y + 56;
    const adattato = adattaTesto(context, pulito, {
      maxWidth,
      maxHeight: Math.max(1, textBottom - topLimit),
      maxFont: dimensioneTesto,
      minFont,
      fattoreInterlinea,
      peso: 700,
      ancoraggio: "basso"
    });
    const righe = adattato.righe;
    const interlinea = adattato.interlinea;
    const inizioY =
      textBottom - (righe.length - 1) * interlinea;

    context.font = `700 ${adattato.dimensione}px ${FONT_TESTO}`;
    context.fillStyle = "#ffffff";
    context.shadowColor = "rgba(0,0,0,0.45)";
    context.shadowBlur = 10;

    righe.forEach((riga, indice) => {
      context.fillText(
        riga,
        textX,
        inizioY + indice * interlinea
      );
    });

    context.shadowBlur = 0;
  }

  context.fillStyle = "rgba(255,255,255,0.72)";
  context.font = fontData;
  context.fillText(data, textX, dateY);

  context.fillStyle = "#f5d02b";
  context.font = fontCta;
  context.fillText(
    invito,
    textX,
    ctaY
  );

  context.restore();
};

async function creaImmagineSpottedVerticale(post) {
  await caricaFontSpotted();

  const canvas = document.createElement("canvas");
  const width = 1080;
  const height = 1920;

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas non disponibile");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const modello = scegliModelloVerticale();
  const testo = String(post.text || "").trim();
  const gruppo = infoPropostaGruppo(post);

  disegnaSfondoModello(
    context,
    width,
    height,
    modello
  );
  disegnaParoleGiganti(
    context,
    width,
    height,
    gruppo ? gruppo.parola : "SPOTTED"
  );
  disegnaIntestazione(context);

  if (gruppo) {
    disegnaBadgeGruppo(context, {
      centroX: width / 2,
      y: 508,
      etichetta: gruppo.etichetta,
      nome: gruppo.nome,
      altezza: 58
    });
  }

  const tema = {
    chiave: modello.chiave,
    etichetta: modello.etichetta
  };

  const dataPost = post.createdAt
    ? new Date(post.createdAt)
    : null;
  const data =
    dataPost && !Number.isNaN(dataPost.getTime())
      ? dataPost.toLocaleDateString("it-IT")
      : "";

  const foto = await caricaFotoSpotted(post.photo);

  /*
   * Con una foto la card e' la foto stessa: testo, data e invito ai
   * commenti stanno sul velo scuro in basso.
   */
  if (foto) {
    disegnaCardConFoto(context, {
      foto,
      x: 114,
      y: 690,
      larghezza: 856,
      altezza: 810,
      altezzaMassima: 1000,
      raggio: 52,
      padding: 52,
      testo,
      data,
      dimensioneTesto: gruppo ? 32 : 46,
      fattoreInterlinea: gruppo ? 1.32 : 1.44,
      minFont: 10,
      fontData: `400 33px ${FONT_TESTO}`,
      fontCta: `600 34px ${FONT_TESTO}`,
      invito: gruppo
        ? gruppo.invito
        : "Commenti e like nel link in Bio"
    });

    context.textAlign = "right";
    context.fillStyle = "rgba(255,255,255,0.88)";
    context.font = `400 25px ${FONT_TESTO}`;
    context.shadowColor = "rgba(0,0,0,0.35)";
    context.shadowBlur = 6;
    context.fillText(
      "@spotted.bologna.official",
      1022,
      1880
    );
    context.shadowBlur = 0;

    return finalizzaImmagine(canvas, tema);
  }

  const cardX = 114;
  const cardWidth = 856;
  const cardY = 690;
  const padding = 52;
  const textX = cardX + padding;
  const maxTextWidth = cardWidth - padding * 2;
  const cardBottomMassimo = gruppo ? 1670 : 1600;

  const domanda = String(post.questionText || "").trim();
  const isQuestionAnswer =
    post.type === "questionAnswer" || Boolean(domanda);

  let fontSize = gruppo ? 44 : 48;
  let lineHeight = gruppo ? 60 : 72;
  let righe = [];
  let textStartY = cardY + (gruppo ? 98 : 120);
  let bloccoDomanda = null;
  const ultimaBaseMassima =
    cardBottomMassimo -
    (gruppo ? 96 : 120) -
    (gruppo ? 70 : 90) -
    (gruppo ? 88 : 110);

  if (isQuestionAnswer) {
    const domandaEtichettaY = cardY + 96;
    const domandaInizioY = domandaEtichettaY + 46;
    const domandaTesto =
      domanda || "Domanda della community";
    let adattataDomanda = null;
    let adattataRisposta = null;

    for (let dimensione = 44; dimensione >= 10; dimensione -= 1) {
      const dimensioneDomanda = Math.min(
        34,
        Math.max(10, Math.round(dimensione * 0.74))
      );
      const domandaInterlinea = Math.max(
        dimensioneDomanda + 1,
        Math.round(dimensioneDomanda * 1.32)
      );

      context.font = `600 ${dimensioneDomanda}px ${FONT_TESTO}`;
      const righeDomanda = spezzaTestoInRighe(
        context,
        domandaTesto,
        maxTextWidth
      );
      const domandaFineY =
        domandaInizioY +
        Math.max(0, righeDomanda.length - 1) *
          domandaInterlinea;
      const rispostaEtichettaY = domandaFineY + 60;
      const inizioRisposta = rispostaEtichettaY + 50;
      const interlineaRisposta = Math.max(
        dimensione + 1,
        Math.round(dimensione * 1.45)
      );

      context.font = `700 ${dimensione}px ${FONT_TESTO}`;
      const righeRisposta = spezzaTestoInRighe(
        context,
        testo,
        maxTextWidth
      );
      const ultimaRisposta =
        inizioRisposta +
        Math.max(0, righeRisposta.length - 1) *
          interlineaRisposta;

      adattataDomanda = {
        etichettaY: domandaEtichettaY,
        righe: righeDomanda,
        inizioY: domandaInizioY,
        interlinea: domandaInterlinea,
        dimensione: dimensioneDomanda,
        rispostaEtichettaY
      };
      adattataRisposta = {
        dimensione,
        interlinea: interlineaRisposta,
        righe: righeRisposta
      };
      textStartY = inizioRisposta;

      if (ultimaRisposta <= ultimaBaseMassima) break;
    }

    righe = adattataRisposta.righe;
    fontSize = adattataRisposta.dimensione;
    lineHeight = adattataRisposta.interlinea;
    bloccoDomanda = adattataDomanda;
  } else {
    const spazioRighe = ultimaBaseMassima - textStartY;
    const adattato = adattaTesto(context, testo, {
      maxWidth: maxTextWidth,
      maxHeight: spazioRighe,
      maxFont: gruppo ? 44 : 48,
      minFont: 10,
      fattoreInterlinea: gruppo ? 1.32 : 1.5,
      peso: 700,
      ancoraggio: "alto"
    });

    fontSize = adattato.dimensione;
    lineHeight = adattato.interlinea;
    righe = adattato.righe;
  }

  const ultimaRigaY =
    textStartY +
    Math.max(0, righe.length - 1) * lineHeight;
  const dateY = Math.max(
    cardY + (gruppo ? 240 : 320),
    ultimaRigaY + (gruppo ? 96 : 120)
  );
  const ctaY = dateY + (gruppo ? 70 : 90);
  const cardHeight = Math.max(
    gruppo ? 360 : 500,
    Math.min(
      cardBottomMassimo,
      ctaY + (gruppo ? 88 : 110)
    ) - cardY
  );

  disegnaCard(
    context,
    cardX,
    cardY,
    cardWidth,
    cardHeight
  );

  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  if (bloccoDomanda) {
    context.fillStyle = "rgba(245,208,43,0.95)";
    context.font = `700 24px ${FONT_TESTO}`;
    context.fillText(
      "DOMANDA",
      textX,
      bloccoDomanda.etichettaY
    );

    context.fillStyle = "rgba(255,255,255,0.88)";
    context.font = `600 ${bloccoDomanda.dimensione}px ${FONT_TESTO}`;
    context.shadowColor = "rgba(0,0,0,0.35)";
    context.shadowBlur = 8;

    bloccoDomanda.righe.forEach((riga, indice) => {
      context.fillText(
        riga,
        textX,
        bloccoDomanda.inizioY +
          indice * bloccoDomanda.interlinea
      );
    });

    context.shadowBlur = 0;

    context.fillStyle = "rgba(245,208,43,0.95)";
    context.font = `700 24px ${FONT_TESTO}`;
    context.fillText(
      "RISPOSTA",
      textX,
      bloccoDomanda.rispostaEtichettaY
    );
  }

  context.font = `700 ${fontSize}px ${FONT_TESTO}`;
  context.fillStyle = "#ffffff";
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 8;

  righe.forEach((riga, indice) => {
    context.fillText(
      riga,
      textX,
      textStartY + indice * lineHeight
    );
  });

  context.shadowBlur = 0;

  context.fillStyle = "rgba(255,255,255,0.55)";
  context.font = `400 33px ${FONT_TESTO}`;
  context.fillText(data, textX, dateY);

  context.fillStyle = "#f5d02b";
  context.font = `600 34px ${FONT_TESTO}`;
  context.fillText(
    gruppo
      ? gruppo.invito
      : "Commenti e like nel link in Bio",
    textX,
    ctaY
  );

  context.textAlign = "right";
  context.fillStyle = "rgba(255,255,255,0.88)";
  context.font = `400 25px ${FONT_TESTO}`;
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 6;
  context.fillText(
    "@spotted.bologna.official",
    1022,
    1880
  );
  context.shadowBlur = 0;

  return finalizzaImmagine(canvas, tema);
}

const disegnaParoleGigantiQuadrate = (
  context,
  width,
  parola = "SPOTTED"
) => {
  context.save();
  context.fillStyle = "rgba(0,0,0,0.18)";
  context.textBaseline = "alphabetic";

  disegnaParolaAdattata(
    context,
    parola,
    880,
    width / 2,
    415,
    "center",
    0.88
  );

  disegnaParolaAdattata(
    context,
    "BOLOGNA",
    880,
    width / 2,
    620,
    "center",
    0.88
  );

  const fontOfficial =
    "700 54px Arial, sans-serif";
  const larghezzaOfficial =
    misuraTracciato(
      context,
      "OFFICIAL",
      fontOfficial,
      12
    ) * 0.9;

  scriviTracciato(
    context,
    "OFFICIAL",
    (width - larghezzaOfficial) / 2,
    720,
    fontOfficial,
    12,
    0.9
  );

  context.restore();
};

const disegnaIntestazioneQuadrata = (
  context,
  width = 1080
) => {
  context.save();

  /*
   * Sigillo e marchio sono un blocco unico: si misura la larghezza
   * reale di ogni riga e si centra tutto sull'asse dell'immagine,
   * altrimenti il gruppo resta spostato a sinistra.
   */
  const raggioSigillo = 105;
  const spazio = 36;
  const fontMarchio = "800 62px Arial, sans-serif";
  const scalaMarchio = 0.67;
  const tracciaMarchio = -2.2;
  const fontOfficial = `400 19px ${FONT_TESTO}`;
  const tracciaOfficial = 10;

  const larghezzaSpotted =
    misuraTracciato(
      context,
      "SPOTTED",
      fontMarchio,
      tracciaMarchio
    ) * scalaMarchio;
  const larghezzaBologna =
    misuraTracciato(
      context,
      "BOLOGNA",
      fontMarchio,
      tracciaMarchio
    ) * scalaMarchio;
  const larghezzaOfficial = misuraTracciato(
    context,
    "OFFICIAL",
    fontOfficial,
    tracciaOfficial
  );

  const larghezzaBlocco = Math.max(
    larghezzaSpotted,
    larghezzaBologna,
    larghezzaOfficial
  );
  const larghezzaTotale =
    raggioSigillo * 2 + spazio + larghezzaBlocco;
  const sinistra = (width - larghezzaTotale) / 2;

  const centroSigilloX = sinistra + raggioSigillo;
  const centroSigilloY = 158;
  const inizioTesto =
    sinistra + raggioSigillo * 2 + spazio;

  disegnaSigillo(
    context,
    centroSigilloX,
    centroSigilloY,
    raggioSigillo
  );

  const spottedX =
    inizioTesto +
    (larghezzaBlocco - larghezzaSpotted) / 2;
  const bolognaX =
    inizioTesto +
    (larghezzaBlocco - larghezzaBologna) / 2;
  const officialX =
    inizioTesto +
    (larghezzaBlocco - larghezzaOfficial) / 2;

  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = "#ffffff";
  context.shadowColor = "rgba(0,0,0,0.30)";
  context.shadowBlur = 10;

  scriviTracciato(
    context,
    "SPOTTED",
    spottedX,
    129,
    fontMarchio,
    tracciaMarchio,
    scalaMarchio
  );
  scriviTracciato(
    context,
    "BOLOGNA",
    bolognaX,
    189,
    fontMarchio,
    tracciaMarchio,
    scalaMarchio
  );

  context.shadowBlur = 0;
  context.fillStyle = "rgba(255,255,255,0.92)";
  scriviTracciato(
    context,
    "OFFICIAL",
    officialX,
    226,
    fontOfficial,
    tracciaOfficial
  );

  disegnaCuore(
    context,
    spottedX + larghezzaSpotted / 2,
    58,
    40,
    "#f01c3c"
  );

  context.restore();
};

async function creaImmagineSpottedInstagram(post) {
  await caricaFontSpotted();

  const canvas = document.createElement("canvas");
  const width = 1080;
  const height = 1080;

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas non disponibile");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const modello = scegliModelloVerticale();
  const testo = String(post.text || "").trim();
  const gruppo = infoPropostaGruppo(post);

  disegnaSfondoModello(
    context,
    width,
    height,
    modello
  );
  disegnaParoleGigantiQuadrate(
    context,
    width,
    gruppo ? gruppo.parola : "SPOTTED"
  );
  disegnaIntestazioneQuadrata(context, width);

  if (gruppo) {
    disegnaBadgeGruppo(context, {
      centroX: width / 2,
      y: 282,
      etichetta: gruppo.etichetta,
      nome: gruppo.nome,
      altezza: 46,
      fontNome: `700 26px ${FONT_TESTO}`
    });
  }

  const tema = {
    chiave: modello.chiave,
    etichetta: modello.etichetta
  };

  const dataPost = post.createdAt
    ? new Date(post.createdAt)
    : null;
  const data =
    dataPost && !Number.isNaN(dataPost.getTime())
      ? dataPost.toLocaleDateString("it-IT")
      : "";

  const foto = await caricaFotoSpotted(post.photo);

  if (foto) {
    disegnaCardConFoto(context, {
      foto,
      x: 85,
      y: 410,
      larghezza: 910,
      altezza: 590,
      raggio: 52,
      padding: 48,
      testo,
      data,
      dimensioneTesto: gruppo ? 26 : 38,
      fattoreInterlinea: gruppo ? 1.3 : 1.42,
      minFont: 10,
      fontData: `400 28px ${FONT_TESTO}`,
      fontCta: `600 30px ${FONT_TESTO}`,
      invito: gruppo
        ? gruppo.invito
        : "Commenti e like nel link in Bio"
    });

    context.textAlign = "right";
    context.fillStyle = "rgba(255,255,255,0.88)";
    context.font = `400 23px ${FONT_TESTO}`;
    context.shadowColor = "rgba(0,0,0,0.35)";
    context.shadowBlur = 6;
    context.fillText(
      "@spotted.bologna.official",
      1010,
      1035
    );
    context.shadowBlur = 0;

    return finalizzaImmagine(canvas, tema);
  }

  const cardX = 85;
  const cardWidth = 910;
  const cardY = 410;
  const padding = 48;
  const textX = cardX + padding;
  const maxTextWidth = cardWidth - padding * 2;
  const cardBottomMassimo = gruppo ? 1015 : 1010;


  const domanda = String(post.questionText || "").trim();
  const isQuestionAnswer =
    post.type === "questionAnswer" || Boolean(domanda);

  let fontSize = gruppo ? 38 : 44;
  let lineHeight = gruppo ? 50 : 60;
  let righe = [];
  let textStartY = cardY + (gruppo ? 70 : 80);
  let bloccoDomanda = null;
  const ultimaBaseMassima =
    cardBottomMassimo -
    (gruppo ? 64 : 90) -
    (gruppo ? 46 : 62) -
    (gruppo ? 62 : 100);

  if (isQuestionAnswer) {
    const domandaEtichettaY = cardY + 74;
    const domandaInizioY = domandaEtichettaY + 38;
    const domandaTesto =
      domanda || "Domanda della community";
    let adattataDomanda = null;
    let adattataRisposta = null;

    for (let dimensione = 38; dimensione >= 10; dimensione -= 1) {
      const dimensioneDomanda = Math.min(
        26,
        Math.max(10, Math.round(dimensione * 0.72))
      );
      const domandaInterlinea = Math.max(
        dimensioneDomanda + 1,
        Math.round(dimensioneDomanda * 1.3)
      );

      context.font = `600 ${dimensioneDomanda}px ${FONT_TESTO}`;
      const righeDomanda = spezzaTestoInRighe(
        context,
        domandaTesto,
        maxTextWidth
      );
      const domandaFineY =
        domandaInizioY +
        Math.max(0, righeDomanda.length - 1) *
          domandaInterlinea;
      const rispostaEtichettaY = domandaFineY + 56;
      const inizioRisposta = rispostaEtichettaY + 42;
      const interlineaRisposta = Math.max(
        dimensione + 1,
        Math.round(dimensione * 1.36)
      );

      context.font = `700 ${dimensione}px ${FONT_TESTO}`;
      const righeRisposta = spezzaTestoInRighe(
        context,
        testo,
        maxTextWidth
      );
      const ultimaRisposta =
        inizioRisposta +
        Math.max(0, righeRisposta.length - 1) *
          interlineaRisposta;

      adattataDomanda = {
        etichettaY: domandaEtichettaY,
        righe: righeDomanda,
        inizioY: domandaInizioY,
        interlinea: domandaInterlinea,
        dimensione: dimensioneDomanda,
        rispostaEtichettaY
      };
      adattataRisposta = {
        dimensione,
        interlinea: interlineaRisposta,
        righe: righeRisposta
      };
      textStartY = inizioRisposta;

      if (ultimaRisposta <= ultimaBaseMassima) break;
    }

    righe = adattataRisposta.righe;
    fontSize = adattataRisposta.dimensione;
    lineHeight = adattataRisposta.interlinea;
    bloccoDomanda = adattataDomanda;
  } else {
    const spazioRighe = ultimaBaseMassima - textStartY;
    const adattato = adattaTesto(context, testo, {
      maxWidth: maxTextWidth,
      maxHeight: spazioRighe,
      maxFont: gruppo ? 38 : 44,
      minFont: 10,
      fattoreInterlinea: gruppo ? 1.3 : 1.36,
      peso: 700,
      ancoraggio: "alto"
    });

    fontSize = adattato.dimensione;
    lineHeight = adattato.interlinea;
    righe = adattato.righe;
  }

  const ultimaRigaY =
    textStartY +
    Math.max(0, righe.length - 1) * lineHeight;
  const dateY = Math.max(
    cardY + (gruppo ? 170 : 240),
    ultimaRigaY + (gruppo ? 64 : 90)
  );
  const ctaY = dateY + (gruppo ? 46 : 62);
  const cardHeight = Math.max(
    gruppo ? 320 : 380,
    Math.min(
      cardBottomMassimo,
      ctaY + (gruppo ? 62 : 100)
    ) - cardY
  );

  disegnaCard(
    context,
    cardX,
    cardY,
    cardWidth,
    cardHeight
  );

  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  if (bloccoDomanda) {
    context.fillStyle = "rgba(245,208,43,0.95)";
    context.font = `700 21px ${FONT_TESTO}`;
    context.fillText(
      "DOMANDA",
      textX,
      bloccoDomanda.etichettaY
    );

    context.fillStyle = "rgba(255,255,255,0.88)";
    context.font = `600 ${bloccoDomanda.dimensione}px ${FONT_TESTO}`;
    context.shadowColor = "rgba(0,0,0,0.35)";
    context.shadowBlur = 8;

    bloccoDomanda.righe.forEach((riga, indice) => {
      context.fillText(
        riga,
        textX,
        bloccoDomanda.inizioY +
          indice * bloccoDomanda.interlinea
      );
    });

    context.shadowBlur = 0;

    context.fillStyle = "rgba(245,208,43,0.95)";
    context.font = `700 21px ${FONT_TESTO}`;
    context.fillText(
      "RISPOSTA",
      textX,
      bloccoDomanda.rispostaEtichettaY
    );
  }

  context.font = `700 ${fontSize}px ${FONT_TESTO}`;
  context.fillStyle = "#ffffff";
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 8;

  righe.forEach((riga, indice) => {
    context.fillText(
      riga,
      textX,
      textStartY + indice * lineHeight
    );
  });

  context.shadowBlur = 0;

  context.fillStyle = "rgba(255,255,255,0.55)";
  context.font = `400 30px ${FONT_TESTO}`;
  context.fillText(data, textX, dateY);

  context.fillStyle = "#f5d02b";
  context.font = `600 31px ${FONT_TESTO}`;
  context.fillText(
    gruppo
      ? gruppo.invito
      : "Commenti e like nel link in Bio",
    textX,
    ctaY
  );

  context.textAlign = "right";
  context.fillStyle = "rgba(255,255,255,0.88)";
  context.font = `400 23px ${FONT_TESTO}`;
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 6;
  context.fillText(
    "@spotted.bologna.official",
    1010,
    1035
  );
  context.shadowBlur = 0;

  return finalizzaImmagine(canvas, tema);
}

/*
 * Formato "foto": la foto resta tutta visibile al centro, con un bordo
 * sottile e nessuna ombra. Marchio sopra, testo e data sotto: nessuna
 * scritta copre la foto.
 */
async function creaImmagineSpottedFoto(post) {
  await caricaFontSpotted();

  const canvas = document.createElement("canvas");
  const width = 1080;
  const height = 1920;

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas non disponibile");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const modello = scegliModelloVerticale();
  const testo = String(post.text || "").trim();
  const gruppo = infoPropostaGruppo(post);

  const tema = {
    chiave: modello.chiave,
    etichetta: modello.etichetta
  };

  const dataPost = post.createdAt
    ? new Date(post.createdAt)
    : null;
  const data =
    dataPost && !Number.isNaN(dataPost.getTime())
      ? dataPost.toLocaleDateString("it-IT")
      : "";

  const foto = await caricaFotoSpotted(post.photo);

  /*
   * La foto e' lo sfondo dell'immagine: si vede tutta, senza tagli.
   * Lo spazio libero resta nero.
   */
  if (foto) {
    context.fillStyle = "#000000";
    context.fillRect(0, 0, width, height);

    const scala = Math.min(
      width / foto.width,
      height / foto.height
    );
    const fotoLarghezza = Math.round(foto.width * scala);
    const fotoAltezza = Math.round(foto.height * scala);

    context.drawImage(
      foto,
      Math.round((width - fotoLarghezza) / 2),
      Math.round((height - fotoAltezza) / 2),
      fotoLarghezza,
      fotoAltezza
    );

    /* Veli leggeri: i loghi e le scritte restano leggibili. */
    const veloAlto = context.createLinearGradient(
      0,
      0,
      0,
      440
    );
    veloAlto.addColorStop(0, "rgba(0,0,0,0.50)");
    veloAlto.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = veloAlto;
    context.fillRect(0, 0, width, 440);

    const veloBasso = context.createLinearGradient(
      0,
      height * 0.58,
      0,
      height
    );
    veloBasso.addColorStop(0, "rgba(0,0,0,0)");
    veloBasso.addColorStop(0.5, "rgba(0,0,0,0.40)");
    veloBasso.addColorStop(1, "rgba(0,0,0,0.80)");
    context.fillStyle = veloBasso;
    context.fillRect(
      0,
      height * 0.58,
      width,
      height - height * 0.58
    );
  } else {
    disegnaSfondoModello(
      context,
      width,
      height,
      modello
    );
  }

  /* I due loghi: sigillo e scritta SPOTTED BOLOGNA. */
  disegnaIntestazione(context);

  const textX = 60;
  const maxWidth = width - 120;

  /* Senza foto la proposta gruppo ha il badge fisso sotto il logo. */
  if (gruppo && !foto) {
    disegnaBadgeGruppo(context, {
      centroX: width / 2,
      y: 396,
      etichetta: gruppo.etichetta,
      nome: gruppo.nome,
      altezza: 54,
      larghezzaMassima: maxWidth
    });
  }

  context.save();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  if (testo) {
    /*
     * Il testo si rimpicciolisce finché entra tutto nello spazio
     * libero, senza tagliare nessuna parola. Le proposte gruppo hanno
     * piu' spazio perche' partono sotto il badge.
     */
    const limiteAlto = gruppo
      ? foto
        ? 640
        : 585
      : 1120;
    const adattato = adattaTesto(context, testo, {
      maxWidth,
      maxHeight: 1716 - limiteAlto,
      maxFont: gruppo ? 42 : 44,
      minFont: 10,
      fattoreInterlinea: gruppo ? 1.26 : 1.3,
      peso: 700,
      ancoraggio: "basso"
    });
    const dimensioneTesto = adattato.dimensione;
    const interlineaTesto = adattato.interlinea;
    const righeTesto = adattato.righe;
    const inizioY =
      1716 - (righeTesto.length - 1) * interlineaTesto;

    /* Con la foto il badge si appoggia sopra il testo. */
    if (gruppo && foto) {
      const altezzaBadge = gruppo.nome
        ? Math.round(54 * 1.94)
        : 54;
      const badgeY = Math.max(
        410,
        inizioY - dimensioneTesto - 26 - altezzaBadge
      );

      disegnaBadgeGruppo(context, {
        centroX: width / 2,
        y: badgeY,
        etichetta: gruppo.etichetta,
        nome: gruppo.nome,
        altezza: 54,
        larghezzaMassima: maxWidth
      });
    }

    context.font = `700 ${dimensioneTesto}px ${FONT_TESTO}`;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.fillStyle = "#ffffff";
    context.shadowColor = "rgba(0,0,0,0.55)";
    context.shadowBlur = 14;

    righeTesto.forEach((riga, indice) => {
      context.fillText(
        riga,
        textX,
        inizioY + indice * interlineaTesto
      );
    });

    context.shadowBlur = 0;
  }

  /* In basso solo data e invito: il resto e' la foto. */
  context.fillStyle = "rgba(255,255,255,0.84)";
  context.font = `400 34px ${FONT_TESTO}`;
  context.shadowColor = "rgba(0,0,0,0.55)";
  context.shadowBlur = 10;
  context.fillText(data, textX, 1778);

  context.fillStyle = "#f5d02b";
  context.font = `700 38px ${FONT_TESTO}`;
  const invito =
    gruppo
      ? gruppo.invito
      : "Commenti e like nel link in Bio";

  context.fillText(
    context.measureText(invito).width > maxWidth
      ? troncaRiga(context, invito, maxWidth)
      : invito,
    textX,
    1838
  );
  context.shadowBlur = 0;

  context.restore();

  return finalizzaImmagine(canvas, tema);
}

export async function scaricaImmagineSpotted(
  post,
  likesCount = 0,
  formato = "verticale"
) {
  const { blob, tema } = await creaImmagineSpotted(
    post,
    likesCount,
    formato
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const prefisso =
    formato === "instagram"
      ? "instagram-"
      : formato === "foto"
      ? "foto-"
      : "";

  link.href = url;
  link.download = `spotted-bologna-${prefisso}${tema.chiave}-${
    post.id || "post"
  }.png`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
