// Opciones repetidas dentro de una pregunta: si la correcta está dos veces,
// una alumna puede elegir la "otra" copia y se le cuenta como error.
// Se comparan sin espacios de sobra, pero respetando mayúsculas: en código
// "True" y "true" son respuestas distintas.
// Espejo de server/src/quizzes/repeated-options.ts.

export function normalizeOption(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

// Posiciones de las opciones que tienen el mismo texto que otra (vacías no cuentan).
export function repeatedOptionIndexes(options: string[]): Set<number> {
  const seen = new Map<string, number[]>();
  options.forEach((option, index) => {
    const key = normalizeOption(option);
    if (!key) return;
    seen.set(key, [...(seen.get(key) ?? []), index]);
  });
  return new Set([...seen.values()].filter((indexes) => indexes.length > 1).flat());
}

// Mensaje para la host, o "" si no hay repetidas.
export function repeatedOptionsProblem(options: string[], where: string): string {
  const repeated = repeatedOptionIndexes(options);
  if (repeated.size === 0) return "";
  const texts = [...new Set([...repeated].map((index) => normalizeOption(options[index] ?? "")))];
  return `${where}: la opción ${texts.map((text) => `"${text}"`).join(", ")} está repetida. Cambia o quita una para que no haya dos iguales.`;
}
