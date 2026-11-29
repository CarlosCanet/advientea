/** Lower case and without accents, so "jose" finds "José". */
export function toSearchable(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");
}
