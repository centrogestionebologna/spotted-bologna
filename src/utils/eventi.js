/*
 * Centro eventi: categorie predefinite, date leggibili e calcolo delle
 * ripetizioni personalizzate (piu' regole anche nello stesso evento).
 */

export const CATEGORIE_PREDEFINITE = [
  {
    id: "karaoke",
    nome: "Karaoke",
    emoji: "🎤",
    descrizione: "karaoke e open mic"
  },
  {
    id: "serate-a-tema",
    nome: "Serate a tema",
    emoji: "🎲",
    descrizione:
      "quiz, giochi da tavolo, escape room, giochi, meetup, tandem linguistici, cabaret e stand up comedy"
  },
  {
    id: "dj-set",
    nome: "Dj set",
    emoji: "🪩",
    descrizione:
      "serate in discoteca e club, feste e party, DJ set in locali e beach bar, serate elettronica/techno/house/reggaeton, feste di Capodanno e Halloween in locale"
  },
  {
    id: "musica-live",
    nome: "Musica live",
    emoji: "🎸",
    descrizione:
      "concerti di ogni genere: pop, rock, jazz, classica, indie, folk, metal, rap/hip hop; festival musicali, opera e lirica, musica dal vivo nei locali, serate con band e cantautori, concerti nelle piazze e nei parchi"
  },
  {
    id: "arte-e-cultura",
    nome: "Arte e cultura",
    emoji: "🎨",
    descrizione:
      "mostre, musei e aperture speciali, gallerie e vernissage, fotografia, teatro e musical, danza e balletto, circo e arti di strada, presentazioni di libri e reading, poesia, fumetti e illustrazione, architettura e design, visite guidate e tour storici, rievocazioni storiche, conferenze, talk, dibattiti, festival della scienza, astronomia"
  },
  {
    id: "cinema",
    nome: "Cinema",
    emoji: "🎬",
    descrizione:
      "anteprime, rassegne, cinema all'aperto, festival del cinema, proiezioni speciali, cineforum, documentari"
  },
  {
    id: "cibo",
    nome: "Cibo",
    emoji: "🍕",
    descrizione:
      "street food, festival gastronomici, degustazioni di vino, birra, olio, formaggi e cioccolato, corsi di cucina, cene evento e chef ospiti, mercati contadini e dei produttori, brunch, pranzo, cene, dolci"
  },
  {
    id: "aperitivo",
    nome: "Aperitivo",
    emoji: "🍹",
    descrizione:
      "aperitivi a tema, aperitivi con musica, serate nei locali con drink, wine bar, happy hour, serate di cocktail"
  },
  {
    id: "sport",
    nome: "Sport",
    emoji: "⚽",
    descrizione:
      "partite e eventi sportivi come calcio, basket, pallavolo e rugby, tornei amatoriali, ciclismo e cicloturismo, sport acquatici, arti marziali, yoga, pilates e meditazione, fitness all'aperto, eSport e gaming"
  },
  {
    id: "corsa",
    nome: "Corsa",
    emoji: "🏃",
    descrizione:
      "maratone e mezze maratone, corse non competitive e camminate di beneficenza, corse in notturna, trail running, staffette, gruppi di corsa"
  },
  {
    id: "trekking",
    nome: "Trekking",
    emoji: "🥾",
    descrizione:
      "escursioni e passeggiate guidate, gite in natura, birdwatching, eventi nei parchi e in montagna, picnic all'aperto, eventi in spiaggia o al lago"
  },
  {
    id: "festivita-mercatini-fiere-e-sagre",
    nome: "Festività, mercatini, fiere e sagre",
    emoji: "🎉",
    descrizione:
      "Natale e Capodanno, Carnevale, Pasqua, Halloween, feste patronali, eventi religiosi e tradizionali, mercatini di Natale, vintage, antiquariato e artigianato, fiere di settore, libri e hobby, sagre e feste di paese, swap party e mercatini dell'usato, eventi di quartiere"
  }
];

const EMOJI_CATEGORIA = new Map(
  CATEGORIE_PREDEFINITE.map((categoria) => [
    categoria.id,
    categoria.emoji
  ])
);

/* Emoji del segnaposto sulla mappa per una categoria. */
export const emojiCategoria = (id) =>
  EMOJI_CATEGORIA.get(String(id || "")) || "📍";

export const GIORNI_SETTIMANA = [
  { valore: 1, breve: "Lun", nome: "Lunedì" },
  { valore: 2, breve: "Mar", nome: "Martedì" },
  { valore: 3, breve: "Mer", nome: "Mercoledì" },
  { valore: 4, breve: "Gio", nome: "Giovedì" },
  { valore: 5, breve: "Ven", nome: "Venerdì" },
  { valore: 6, breve: "Sab", nome: "Sabato" },
  { valore: 0, breve: "Dom", nome: "Domenica" }
];

const PAD2 = (numero) => String(numero).padStart(2, "0");

export const isoDaData = (data) =>
  `${data.getFullYear()}-${PAD2(data.getMonth() + 1)}-${PAD2(data.getDate())}`;

/*
 * «Oggi» non inizia a mezzanotte ma alle 5 del mattino: tra
 * mezzanotte e le 5 vale ancora il giorno prima, così restano
 * visibili gli eventi delle serate che continuano dopo la mezzanotte.
 */
const ORA_INIZIO_OGGI = 5;

export const oggiIso = () => {
  const adesso = new Date();
  const data = new Date(
    adesso.getFullYear(),
    adesso.getMonth(),
    adesso.getDate(),
    12
  );

  if (adesso.getHours() < ORA_INIZIO_OGGI) {
    data.setDate(data.getDate() - 1);
  }

  return isoDaData(data);
};

export const dataDaIso = (valore) => {
  const trovata = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(valore || "")
  );

  if (!trovata) return null;

  const anno = Number(trovata[1]);
  const mese = Number(trovata[2]);
  const giorno = Number(trovata[3]);
  const data = new Date(anno, mese - 1, giorno, 12);

  if (
    data.getFullYear() !== anno ||
    data.getMonth() !== mese - 1 ||
    data.getDate() !== giorno
  ) {
    return null;
  }

  return data;
};

const FORMATO_GIORNO = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "numeric",
  month: "short"
});

const FORMATO_GIORNO_ANNO = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric"
});

export const formattaDataIso = (iso, conAnno = false) => {
  const data = dataDaIso(iso);

  if (!data) return "";

  const testo = (
    conAnno ? FORMATO_GIORNO_ANNO : FORMATO_GIORNO
  ).format(data);

  return testo.charAt(0).toUpperCase() + testo.slice(1);
};

export const giornoSettimana = (iso) => {
  const data = dataDaIso(iso);
  return data ? data.getDay() : 1;
};

export const slugCategoria = (nome) =>
  String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const nuovaRipetizione = (dataInizio = "") => ({
  tipo: "settimanale",
  ogni: 1,
  giorni: [giornoSettimana(dataInizio)],
  fine: "",
  volte: 0
});

const aggiungiGiorni = (data, giorni) =>
  new Date(
    data.getFullYear(),
    data.getMonth(),
    data.getDate() + giorni,
    12
  );

const differenzaGiorni = (prima, dopo) =>
  Math.round(
    (Date.UTC(
      dopo.getFullYear(),
      dopo.getMonth(),
      dopo.getDate()
    ) -
      Date.UTC(
        prima.getFullYear(),
        prima.getMonth(),
        prima.getDate()
      )) /
      86400000
  );

/* Il lunedì della settimana che contiene la data. */
const inizioSettimana = (data) => {
  const giorno = data.getDay();
  const spostamento = giorno === 0 ? -6 : 1 - giorno;
  return aggiungiGiorni(data, spostamento);
};

function occorrenzeDellaRegola(inizio, regola, limite) {
  if (!inizio || !regola) return [];

  const fineRegola = dataDaIso(regola.fine);
  const fine =
    fineRegola && fineRegola < limite ? fineRegola : limite;

  if (fine < inizio) return [];

  const tipo = regola.tipo || "giornaliera";
  const ogni = Math.min(
    365,
    Math.max(1, Math.trunc(Number(regola.ogni) || 1))
  );
  const volte = Math.max(
    0,
    Math.trunc(Number(regola.volte) || 0)
  );
  const risultati = [];

  const aggiungi = (data) => {
    if (
      data > inizio &&
      data <= fine &&
      (volte === 0 || risultati.length < volte)
    ) {
      risultati.push(isoDaData(data));
    }
  };

  if (tipo === "settimanale") {
    const giorni = new Set(
      (Array.isArray(regola.giorni) ? regola.giorni : []).map(
        Number
      )
    );

    if (giorni.size === 0) return [];

    const settimanaIniziale = inizioSettimana(inizio);
    let data = aggiungiGiorni(inizio, 1);

    for (
      let passo = 0;
      passo < 5000 &&
      data <= fine &&
      (volte === 0 || risultati.length < volte);
      passo += 1
    ) {
      if (giorni.has(data.getDay())) {
        const settimana = inizioSettimana(data);
        const differenzaSettimane = Math.round(
          differenzaGiorni(settimanaIniziale, settimana) / 7
        );

        if (
          differenzaSettimane >= 0 &&
          differenzaSettimane % ogni === 0
        ) {
          aggiungi(data);
        }
      }

      data = aggiungiGiorni(data, 1);
    }

    return risultati;
  }

  if (tipo === "mensile") {
    for (
      let passo = 1;
      passo < 600 && (volte === 0 || risultati.length < volte);
      passo += 1
    ) {
      const meseBase = new Date(
        inizio.getFullYear(),
        inizio.getMonth() + passo * ogni,
        1,
        12
      );
      const ultimoGiorno = new Date(
        meseBase.getFullYear(),
        meseBase.getMonth() + 1,
        0
      ).getDate();
      const giorno = Math.min(inizio.getDate(), ultimoGiorno);
      const data = new Date(
        meseBase.getFullYear(),
        meseBase.getMonth(),
        giorno,
        12
      );

      if (data > fine) break;

      aggiungi(data);
    }

    return risultati;
  }

  for (
    let passo = 1;
    passo < 5000 && (volte === 0 || risultati.length < volte);
    passo += 1
  ) {
    const data = aggiungiGiorni(inizio, passo * ogni);

    if (data > fine) break;

    aggiungi(data);
  }

  return risultati;
}

/*
 * Le prossime date dell'evento a partire dal giorno indicato: la data
 * dell'evento piu' le occorrenze di tutte le sue regole, senza doppioni.
 */
export const prossimeOccorrenze = (
  evento,
  daIso = oggiIso(),
  quante = 6
) => {
  const inizio = dataDaIso(evento?.data);

  if (!inizio) return [];

  const da = dataDaIso(daIso) || inizio;
  const baseLimite =
    inizio > da ? inizio : da;
  const limite = aggiungiGiorni(baseLimite, 400);
  const trovate = new Set();

  if (inizio >= da) {
    trovate.add(isoDaData(inizio));
  }

  const regole = Array.isArray(evento?.ripetizioni)
    ? evento.ripetizioni
    : [];

  regole.forEach((regola) => {
    occorrenzeDellaRegola(inizio, regola, limite).forEach(
      (iso) => {
        if (iso >= isoDaData(da) && iso <= isoDaData(limite)) {
          trovate.add(iso);
        }
      }
    );
  });

  return [...trovate].sort().slice(0, quante);
};

export const descriviRipetizione = (regola) => {
  if (!regola) return "";

  const ogni = Math.max(
    1,
    Math.trunc(Number(regola.ogni) || 1)
  );
  const parti = [];

  if (regola.tipo === "settimanale") {
    const giorni = (Array.isArray(regola.giorni)
      ? regola.giorni
      : []
    ).map(Number);
    const nomi = GIORNI_SETTIMANA.filter((giorno) =>
      giorni.includes(giorno.valore)
    ).map((giorno) => giorno.breve);

    parti.push(
      ogni === 1 ? "Ogni settimana" : `Ogni ${ogni} settimane`
    );

    if (nomi.length > 0) parti.push(nomi.join(", "));
  } else if (regola.tipo === "mensile") {
    parti.push(
      ogni === 1 ? "Ogni mese" : `Ogni ${ogni} mesi`
    );
  } else {
    parti.push(
      ogni === 1 ? "Ogni giorno" : `Ogni ${ogni} giorni`
    );
  }

  const volte = Math.max(
    0,
    Math.trunc(Number(regola.volte) || 0)
  );

  if (volte > 0) {
    parti.push(
      `${volte} ${volte === 1 ? "volta" : "volte"}`
    );
  }

  if (regola.fine) {
    const fine = formattaDataIso(regola.fine, true);
    if (fine) parti.push(`fino al ${fine}`);
  }

  return parti.join(" · ");
};

/*
 * Eventi nello stesso posto: due eventi con le stesse coordinate
 * (arrotondate a 5 decimali, circa un metro) finiscono nello stesso
 * gruppo. Serve alla mappa e alla lista del Centro eventi.
 */
export const raggruppaEventiPerPosto = (eventiConPosizione) => {
  const gruppi = new Map();

  (Array.isArray(eventiConPosizione) ? eventiConPosizione : []).forEach(
    ({ evento, posizione }) => {
      if (!evento || !posizione) return;

      const chiave = `${posizione.lat.toFixed(
        5
      )},${posizione.lon.toFixed(5)}`;
      const esistente = gruppi.get(chiave);

      if (esistente) {
        esistente.eventi.push(evento);
        return;
      }

      gruppi.set(chiave, {
        chiave,
        posizione,
        eventi: [evento]
      });
    }
  );

  return Array.from(gruppi.values());
};
