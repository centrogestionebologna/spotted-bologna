import { addDoc, collection } from "firebase/firestore";

import { db } from "../firebase";

/*
 * Registro generale: ogni azione importante dell'app lascia una riga
 * qui, comprese quelle degli admin. La scrittura non blocca mai chi la
 * provoca: se Firestore rifiuta si annota in console e si prosegue.
 */
export const registraEvento = ({
  azione,
  dettaglio = "",
  autore = "",
  autoreId = "",
  categoria = "azione"
}) => {
  if (!azione) {
    return;
  }

  try {
    addDoc(collection(db, "registro"), {
      azione,
      dettaglio: String(dettaglio || "").slice(0, 600),
      autore: autore || "Ospite",
      autoreId: autoreId || "anonimo",
      categoria,
      createdAt: new Date().toISOString(),
      createdAtMs: Date.now()
    }).catch((errore) => {
      console.warn("Registro non aggiornato:", errore);
    });
  } catch (errore) {
    console.warn("Registro non aggiornato:", errore);
  }
};
