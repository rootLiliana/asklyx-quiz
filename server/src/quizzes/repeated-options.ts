// Dos opciones con el mismo texto en una pregunta confunden a las alumnas:
// pueden elegir la copia que no está marcada como correcta.
// Se comparan sin espacios de sobra, respetando mayúsculas ("True" ≠ "true").
// Espejo de src/lib/repeatedOptions.ts.
export function findRepeatedOption(options: string[]): string | null {
  const seen = new Set<string>();
  for (const option of options) {
    const key = option.trim().replace(/\s+/g, " ");
    if (!key) continue;
    if (seen.has(key)) return key;
    seen.add(key);
  }
  return null;
}
