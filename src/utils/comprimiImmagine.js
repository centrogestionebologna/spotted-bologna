/*
 * Ridimensiona e comprime un'immagine in base64 (JPEG).
 * Restituisce una stringa "data:image/jpeg;base64,...".
 */
export const comprimiImmagine = (
  file,
  larghezzaMax = 800,
  qualita = 0.75
) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () =>
      reject(new Error("Lettura file fallita"));

    reader.onload = () => {
      const img = new Image();

      img.onerror = () =>
        reject(new Error("Immagine non valida"));

      img.onload = () => {
        const scala = Math.min(1, larghezzaMax / img.width);

        const canvas = document.createElement("canvas");

        canvas.width = Math.round(img.width * scala);
        canvas.height = Math.round(img.height * scala);

        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        resolve(canvas.toDataURL("image/jpeg", qualita));
      };

      img.src = reader.result;
    };

    reader.readAsDataURL(file);
  });

export default comprimiImmagine;
