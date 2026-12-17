/*
 * Centro eventi: categorie predefinite, date leggibili e calcolo delle
 * ripetizioni personalizzate (piu' regole anche nello stesso evento).
 */

export const CATEGORIE_PREDEFINITE = [
  { id: "corsa", nome: "Corsa" },
  { id: "pallavolo", nome: "Pallavolo" },
  { id: "cene-sociali", nome: "Cene sociali" },
  { id: "discoteca", nome: "Discoteca" },
  { id: "aperitivo", nome: "Aperitivo" },
  { id: "trekking", nome: "Trekking" },
  { id: "cinema", nome: "Cinema" },
  { id: "concerto", nome: "Concerto" }
];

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

export const oggiIso = () => isoDaData(new Date());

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

export const linkSicuro = (valore) => {
  const testo = String(valore || "").trim();
  if (!testo) return "";
  if (/^https?:\/\//i.test(testo)) return testo;
  return `https://${testo}`;
};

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
