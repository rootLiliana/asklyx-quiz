// Reporte por alumna de un grupo: asistencia, Lilihoot en vivo y prácticas,
// con una calificación "con la mano" (criterios generosos, siempre explicados).
// Solo lo arma el Control Center (host/admin) con datos que ya protege el servidor.
import type { AttendanceStatus, GroupAttendanceMatrix } from "../types/Host";
import type { SessionResultDetail } from "../types/Results";

// --- Criterios (si cambian, se actualiza el texto de criteria()) ---
// Retardo y falta justificada cuentan como asistencia.
const ATTENDED: AttendanceStatus[] = ["PRESENT", "LATE", "JUSTIFIED"];
// Con 2 o más Lilihoot jugados, no cuenta el más bajo.
const DROP_LOWEST_FROM = 2;
// Pesos de la calificación; si falta un dato (p. ej. no hubo prácticas) se reparte entre los demás.
const WEIGHTS = { attendance: 0.4, live: 0.4, practice: 0.2 };
// Puntos extra parejos para todas, sin pasar de 100.
const BONUS = 5;

// Texto de los criterios, según si el reporte incluye prácticas o no.
export function criteria(includePractice: boolean): string[] {
  const pct = (value: number) => Math.round(value * 100);
  const withoutPractice = WEIGHTS.attendance + WEIGHTS.live;
  return [
    "Asistencia: el retardo y la falta justificada cuentan como asistencia. Solo cuentan las clases que ya pasaron.",
    `Lilihoot en vivo: cuenta el % de aciertos (no los puntos, que dependen de la velocidad). Con ${DROP_LOWEST_FROM} o más jugados, no cuenta el más bajo. Si faltó a una clase, ese Lilihoot no cuenta como 0.`,
    ...(includePractice ? ["Prácticas: cuenta su mejor intento de cada práctica que hizo."] : []),
    includePractice
      ? `Calificación: ${pct(WEIGHTS.attendance)}% asistencia, ${pct(WEIGHTS.live)}% Lilihoot y ${pct(WEIGHTS.practice)}% prácticas (si alguna parte no tiene datos, su peso se reparte), +${BONUS} puntos para todas, redondeado hacia arriba y sin pasar de 100.`
      : `Calificación (sin prácticas): ${pct(WEIGHTS.attendance / withoutPractice)}% asistencia y ${pct(WEIGHTS.live / withoutPractice)}% Lilihoot, +${BONUS} puntos para todas, redondeado hacia arriba y sin pasar de 100.`,
  ];
}

export interface PracticeBest {
  quizId: string;
  studentId: string;
  bestPercentage: number;
}

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Asistió",
  LATE: "Retardo",
  JUSTIFIED: "Justificada",
  ABSENT: "Faltó",
};

export type Tier = "excellent" | "good" | "growing" | "support";

export const TIER_LABEL: Record<Tier, string> = {
  excellent: "🌟 ¡Va excelente!",
  good: "💪 Va muy bien",
  growing: "🌱 Va avanzando",
  support: "🤝 Le echamos la mano",
};

export interface StudentReportRow {
  studentId: string;
  name: string;
  nickname: string;
  classesHeld: number;
  classesAttended: number;
  // Solo cuando el reporte es de UNA clase: cómo le fue en la asistencia.
  classStatus: string | null;
  attendancePct: number | null;
  livePlayed: number;
  liveSessions: number;
  livePoints: number;
  liveAvgRaw: number | null;
  liveAvgKind: number | null;
  practiceDone: number;
  practiceTotal: number;
  practiceAvg: number | null;
  grade: number | null;
  tier: Tier | null;
  note: string;
}

export interface GroupReport {
  rows: StudentReportRow[];
  classesHeld: number;
  liveSessions: number;
  practiceTotal: number;
}

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const round = (value: number | null) => (value === null ? null : Math.round(value));

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function tierOf(grade: number): Tier {
  if (grade >= 90) return "excellent";
  if (grade >= 75) return "good";
  if (grade >= 60) return "growing";
  return "support";
}

// Frase corta y en positivo: qué reconocer y qué reforzar.
function noteFor(row: Omit<StudentReportRow, "note">): string {
  if (row.grade === null) return "Todavía no hay datos suyos en este grupo.";
  if (row.classesAttended === 0 && row.livePlayed === 0) return "No ha venido a clase todavía; vale la pena buscarla y darle la bienvenida.";
  const parts: { key: string; value: number }[] = [];
  // Con una sola clase, "constancia" no dice nada: el comentario se fija en lo demás.
  if (row.attendancePct !== null && row.classesHeld >= 2) parts.push({ key: "attendance", value: row.attendancePct });
  if (row.liveAvgKind !== null) parts.push({ key: "live", value: row.liveAvgKind });
  if (row.practiceAvg !== null) parts.push({ key: "practice", value: row.practiceAvg });
  const best = [...parts].sort((a, b) => b.value - a.value)[0];
  const weakest = [...parts].sort((a, b) => a.value - b.value)[0];

  const praise: Record<string, string> = {
    attendance: "Es muy constante viniendo a clase",
    live: "Le va muy bien en los Lilihoot",
    practice: "Se esfuerza en las prácticas",
  };
  const boost: Record<string, string> = {
    attendance: "invitarla a no faltar (cuando viene, aprovecha)",
    live: "repasar los temas de los Lilihoot con ella",
    practice: "animarla a hacer las prácticas en casa",
  };

  if (row.tier === "excellent") return `${praise[best?.key ?? "live"]}. ¡Sigue así!`;
  if (!weakest) return row.classStatus === "Faltó" ? "Faltó a esta clase; vale la pena compartirle el material." : "Va por buen camino.";
  if (weakest.value >= 80) return `${praise[best?.key ?? "live"]}. Va por buen camino.`;
  if (row.practiceDone === 0 && row.practiceTotal > 0 && weakest.key === "practice") {
    return `${praise[best?.key ?? "attendance"]}. Le ayudaría empezar con las prácticas.`;
  }
  if (best && best.key !== weakest.key && best.value >= 80) return `${praise[best.key]}; para subir, ${boost[weakest.key]}.`;
  if (row.tier === "good" || row.tier === "growing") return `Va avanzando a su ritmo; para subir, ${boost[weakest.key]}.`;
  return `Vale la pena acompañarla de cerca; ayudaría ${boost[weakest.key]}.`;
}

export function buildGroupReport(
  matrix: GroupAttendanceMatrix,
  sessions: SessionResultDetail[],
  practice: PracticeBest[],
  practiceQuizIds: string[],
  todayIso: string = today(),
): GroupReport {
  const heldClasses = matrix.classes.filter((c) => !c.classDate || c.classDate.slice(0, 10) <= todayIso);
  const status = new Map(matrix.records.map((r) => [`${r.classId}:${r.studentId}`, r.status]));

  const rows = matrix.students.map((student) => {
    const attended = heldClasses.filter((c) => {
      const s = status.get(`${c.id}:${student.id}`);
      return s !== undefined && ATTENDED.includes(s);
    }).length;
    const attendancePct = heldClasses.length ? (attended / heldClasses.length) * 100 : null;
    const onlyClass = matrix.classes.length === 1 ? matrix.classes[0] : undefined;
    const onlyStatus = onlyClass ? status.get(`${onlyClass.id}:${student.id}`) : undefined;
    const classStatus = !onlyClass ? null : onlyStatus ? STATUS_LABEL[onlyStatus] : heldClasses.length ? "Sin registro" : "Aún no es la clase";

    const live = sessions
      .map((session) => session.students.find((s) => s.studentId === student.id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    const livePcts = live.map((s) => s.percentage).sort((a, b) => a - b);
    const kindPcts = livePcts.length >= DROP_LOWEST_FROM ? livePcts.slice(1) : livePcts;

    const practiceBest = practice.filter((p) => p.studentId === student.id).map((p) => p.bestPercentage);

    const liveAvgKind = average(kindPcts);
    const practiceAvg = average(practiceBest);
    const parts: { weight: number; value: number }[] = [];
    if (attendancePct !== null) parts.push({ weight: WEIGHTS.attendance, value: attendancePct });
    if (liveAvgKind !== null) parts.push({ weight: WEIGHTS.live, value: liveAvgKind });
    // Si hubo prácticas y no hizo ninguna, cuenta 0 (pero con poco peso).
    if (practiceAvg !== null) parts.push({ weight: WEIGHTS.practice, value: practiceAvg });
    else if (practiceQuizIds.length > 0 && parts.length > 0) parts.push({ weight: WEIGHTS.practice, value: 0 });

    const totalWeight = parts.reduce((a, p) => a + p.weight, 0);
    const weighted = totalWeight > 0 ? parts.reduce((a, p) => a + p.weight * p.value, 0) / totalWeight : null;
    const grade = weighted === null ? null : Math.min(100, Math.ceil(weighted + BONUS));

    const row = {
      studentId: student.id,
      name: [student.name, student.lastNamePaternal].filter(Boolean).join(" "),
      nickname: student.nickname ?? "",
      classesHeld: heldClasses.length,
      classesAttended: attended,
      classStatus,
      attendancePct: round(attendancePct),
      livePlayed: live.length,
      liveSessions: sessions.length,
      livePoints: live.reduce((a, s) => a + s.score, 0),
      liveAvgRaw: round(average(livePcts)),
      liveAvgKind: round(liveAvgKind),
      practiceDone: practiceBest.length,
      practiceTotal: practiceQuizIds.length,
      practiceAvg: round(practiceAvg),
      grade,
      tier: grade === null ? null : tierOf(grade),
    };
    return { ...row, note: noteFor(row) };
  });

  rows.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { rows, classesHeld: heldClasses.length, liveSessions: sessions.length, practiceTotal: practiceQuizIds.length };
}

// Todo lo del grupo, cargado una vez; luego se filtra por módulo o clase.
export interface GroupData {
  matrix: GroupAttendanceMatrix;
  sessions: SessionResultDetail[];
  practice: (PracticeBest & { classId: string })[];
  practiceQuizzes: { id: string; classId: string }[];
}

// classIds null = todo el grupo. Sin prácticas, ni cuentan ni aparecen.
export function buildScopedReport(data: GroupData, classIds: Set<string> | null, includePractice = true, todayIso?: string): GroupReport {
  const inScope = (classId: string) => !classIds || classIds.has(classId);
  const matrix: GroupAttendanceMatrix = {
    ...data.matrix,
    classes: data.matrix.classes.filter((c) => inScope(c.id)),
    records: data.matrix.records.filter((r) => inScope(r.classId)),
  };
  return buildGroupReport(
    matrix,
    data.sessions.filter((s) => inScope(s.session.classId)),
    includePractice ? data.practice.filter((p) => inScope(p.classId)) : [],
    includePractice ? data.practiceQuizzes.filter((q) => inScope(q.classId)).map((q) => q.id) : [],
    todayIso,
  );
}

// CSV que Excel abre bien: el BOM hace que respete los acentos.
const BOM = String.fromCharCode(0xfeff);
// Un solo archivo con todos los grupos (columna "Grupo"); sin prácticas, sin sus columnas.
export function reportsToCsv(sections: { group: string; report: GroupReport }[], title: string, includePractice: boolean): string {
  const withStatus = sections.some(({ report }) => report.rows.some((r) => r.classStatus !== null));
  const header = [
    "Grupo", "Alumna", "Nickname",
    ...(withStatus ? ["Asistencia en la clase"] : []),
    "Clases asistidas", "Clases dadas", "% asistencia",
    "Lilihoot jugados", "Lilihoot del grupo", "Puntos Lilihoot (total)", "% aciertos Lilihoot", "% aciertos Lilihoot (sin el más bajo)",
    ...(includePractice ? ["Prácticas hechas", "Prácticas publicadas", "% prácticas (mejor intento)"] : []),
    "Calificación con la mano", "Cómo va", "Comentario",
  ];
  const cell = (value: string | number | null) => {
    const text = value === null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header.map(cell).join(",")];
  for (const { group, report } of sections) {
    for (const r of report.rows) {
      lines.push([
        group, r.name, r.nickname,
        ...(withStatus ? [r.classStatus] : []),
        r.classesAttended, r.classesHeld, r.attendancePct,
        r.livePlayed, r.liveSessions, r.livePoints, r.liveAvgRaw, r.liveAvgKind,
        ...(includePractice ? [r.practiceDone, r.practiceTotal, r.practiceAvg] : []),
        r.grade, r.tier ? TIER_LABEL[r.tier] : "", r.note,
      ].map(cell).join(","));
    }
  }
  lines.push("", cell(`Reporte: ${title}`), cell(`Generado: ${new Date().toLocaleString("es-MX")}`), "Criterios:");
  for (const c of criteria(includePractice)) lines.push(cell(c));
  return `${BOM}${lines.join("\r\n")}\r\n`;
}
