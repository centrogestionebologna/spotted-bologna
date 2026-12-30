/*
 * Tema della chat: i colori vengono dall'immagine del gruppo.
 * Se il gruppo non ha un'immagine (o non si riesce a leggerla) si usa
 * il tema verde/teal di base, ispirato a WhatsApp ma più vivo.
 */

const hsl = (h, s, l, a = 1) =>
  a === 1 ? `hsl(${h} ${s}% ${l}%)` : `hsl(${h} ${s}% ${l}% / ${a})`;

export const costruisciTemaChat = (h1, h2) => ({
  "--chat-accent": hsl(h1, 82, 56),
  "--chat-accent-2": hsl(h2, 78, 48),
  "--chat-accent-scuro": hsl(h1, 72, 34),
  "--chat-sfondo": hsl(h1, 30, 7),
  "--chat-pannello": hsl(h1, 32, 11),
  "--chat-pannello-2": hsl(h1, 28, 16),
  "--chat-bolla-mia": `linear-gradient(135deg, ${hsl(
    h1,
    70,
    32
  )}, ${hsl(h2, 66, 25)})`,
  "--chat-bolla-mia-solido": hsl(h1, 58, 30),
  "--chat-bolla-altrui": hsl(h1, 24, 15),
  "--chat-input": hsl(h1, 26, 17),
  "--chat-testo": "#f4f7f6",
  "--chat-testo-2": hsl(h1, 20, 74),
  "--chat-bordo": hsl(h1, 80, 62, 0.24),
  "--chat-glow": hsl(h1, 90, 56, 0.2),
  "--chat-glow-2": hsl(h2, 90, 52, 0.16)
});

export const TEMA_CHAT_DEFAULT = costruisciTemaChat(152, 172);

const rgbToHsl = (r, g, b) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) return { h: 0, s: 0, l };

  const s =
    l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;

  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;

  return { h: Math.round(h * 60), s, l };
};

const temaDaImmagineCaricata = (img) => {
  const lato = 44;
  const canvas = document.createElement("canvas");

  canvas.width = lato;
  canvas.height = lato;

  const ctx = canvas.getContext("2d");

  ctx.drawImage(img, 0, 0, lato, lato);

  let pixel;

  try {
    pixel = ctx.getImageData(0, 0, lato, lato).data;
  } catch (errore) {
    return null;
  }

  const gruppi = new Map();
  let saturazioneMedia = 0;
  let campioni = 0;

  for (let i = 0; i < pixel.length; i += 4) {
    const a = pixel[i + 3];

    if (a < 128) continue;

    const { h, s, l } = rgbToHsl(
      pixel[i],
      pixel[i + 1],
      pixel[i + 2]
    );

    if (l < 0.12 || l > 0.92) continue;

    saturazioneMedia += s;
    campioni += 1;

    const fascia = Math.round(h / 24) % 15;
    const peso = (s + 0.05) * (1 - Math.abs(l - 0.5));
    const corrente = gruppi.get(fascia) || {
      peso: 0,
      somma: 0,
      conteggio: 0
    };

    corrente.peso += peso;
    corrente.somma += h;
    corrente.conteggio += 1;
    gruppi.set(fascia, corrente);
  }

  if (campioni === 0) return null;

  const mediaSaturazione = saturazioneMedia / campioni;

  /* Foto quasi in bianco e nero: il tema resta quello di base. */
  if (mediaSaturazione < 0.12) return null;

  const ordinati = [...gruppi.values()].sort(
    (a, b) => b.peso - a.peso
  );

  const primo = ordinati[0];

  if (!primo) return null;

  const h1 = Math.round(primo.somma / primo.conteggio);
  const secondo = ordinati.find(
    (voce) => Math.abs(
      Math.round(voce.somma / voce.conteggio) - h1
    ) >= 24
  );
  const h2 = secondo
    ? Math.round(secondo.somma / secondo.conteggio)
    : (h1 + 28) % 360;

  return costruisciTemaChat(h1, h2);
};

/*
 * Restituisce una Promise con il tema preso dall'immagine.
 * In caso di errore restituisce sempre il tema di base.
 */
export const temaChatDaImmagine = (src) =>
  new Promise((resolve) => {
    if (!src) {
      resolve(TEMA_CHAT_DEFAULT);
      return;
    }

    const img = new Image();

    img.onload = () => {
      try {
        resolve(temaDaImmagineCaricata(img) || TEMA_CHAT_DEFAULT);
      } catch (errore) {
        resolve(TEMA_CHAT_DEFAULT);
      }
    };

    img.onerror = () => resolve(TEMA_CHAT_DEFAULT);

    if (!String(src).startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }

    img.src = src;
  });

export default temaChatDaImmagine;
