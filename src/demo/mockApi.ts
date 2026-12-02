// API simulada para la vista previa: responde en el navegador lo mismo que
// respondería el servidor, para poder probar las pantallas sin backend.
import { API } from "../config/api";
import {
  CLASSES, DEMO_HOST, GROUPS, MEMBERSHIPS, MODULES, QUIZZES, STUDENTS, USERS,
  attendanceFor, resultDetail, resultSessions, studentHistory,
} from "./hostFixtures";
import {
  simCreate, simGet, simIcebreakerClose, simIcebreakerGet, simIcebreakerStart,
  simLeaderboard, simNext, simStart, simStats,
} from "./liveSim";

export type DemoPhase = "waiting" | "question" | "finished";

interface DemoQuestion {
  id: string;
  text: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

const DURATION_SECONDS = 20;

export const DEMO_QUESTIONS: DemoQuestion[] = [
  {
    id: "q1",
    text: "¿Qué JOIN muestra a todas las alumnas, aunque no tengan taller?",
    options: ["INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "JOIN sin ON"],
    correctAnswer: 1,
    explanation: "LEFT JOIN trae todas las filas de la tabla que va en el FROM (la izquierda), tengan pareja o no. Por eso Valeria aparece aunque no tenga taller: esa columna le sale en NULL. Con INNER JOIN, en cambio, se quedaría fuera.",
  },
  {
    id: "q2",
    text: "¿Qué regresa (SELECT AVG(calificacion) FROM alumnas)?",
    options: ["Una lista de calificaciones", "Un solo número", "Los nombres de las alumnas", "Un error"],
    correctAnswer: 1,
    explanation: "AVG suma las calificaciones y divide entre cuántas son: (9 + 7 + 10 + 8) / 4 = 8.5. Toda la subconsulta se convierte en ese solo número, que después puedes usar para comparar en un WHERE.",
  },
  {
    id: "q3",
    text: "Una celda dice “Robótica, Diseño web”. ¿Qué forma normal no se cumple?",
    options: ["1FN", "2FN", "3FN", "Las cumple todas"],
    correctAnswer: 0,
    explanation: "La 1FN pide un solo valor por celda. Con dos talleres juntos no puedes buscar fácil quién está en Diseño web, porque el dato está escondido dentro de un texto. La solución es una fila por cada taller.",
  },
];

const state = {
  phase: "waiting" as DemoPhase,
  index: 0,
  startedAt: Date.now(),
  score: 0,
  // Respuesta de Sofi por pregunta (para /me).
  answered: new Map<string, { optionIndex: number | null; correct: boolean; points: number }>(),
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export const demo = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  get phase() { return state.phase; },
  get index() { return state.index; },
  setPhase(phase: DemoPhase) {
    state.phase = phase;
    if (phase === "question") state.startedAt = Date.now();
    if (phase === "waiting") { state.index = 0; state.score = 0; state.answered.clear(); }
    emit();
  },
  goTo(index: number) {
    state.index = Math.max(0, Math.min(DEMO_QUESTIONS.length - 1, index));
    state.phase = "question";
    state.startedAt = Date.now();
    emit();
  },
  /** Repite la pregunta actual desde cero (borra la respuesta de esa pregunta). */
  restartQuestion() {
    const q = DEMO_QUESTIONS[state.index];
    if (q) state.answered.delete(q.id);
    // Un id nuevo hace que la pantalla del Quiz la trate como pregunta nueva.
    if (q) q.id = `${q.id.split("#")[0]}#${Date.now()}`;
    state.phase = "question";
    state.startedAt = Date.now();
    emit();
  },
};

const GRACE_MS = 1500;

// En la vista previa Sofi juega con alumnas imaginarias: se revela al acabar el tiempo.
function isRevealed() {
  return remainingMs() <= -GRACE_MS;
}

function remainingMs() {
  return DURATION_SECONDS * 1000 - (Date.now() - state.startedAt);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function handle(path: string, init?: RequestInit): Response {
  const current = DEMO_QUESTIONS[state.index];

  if (/^\/games\/[^/]+\/question$/.test(path)) {
    if (state.phase === "waiting") return json({ waiting: true });
    if (state.phase === "finished" || !current) return json({ finished: true });
    const base = {
      id: current.id,
      text: current.text,
      options: current.options,
      durationSeconds: DURATION_SECONDS,
      remainingSeconds: Math.max(0, Math.ceil(remainingMs() / 1000)),
    };
    // Igual que el servidor: la correcta solo cuando ya nadie puede contestar.
    return json(isRevealed()
      ? { ...base, revealed: true, correctAnswer: current.correctAnswer, explanation: current.explanation }
      : { ...base, revealed: false });
  }

  if (/^\/games\/[^/]+\/me$/.test(path) && current) {
    if (!isRevealed()) return json({ revealed: false });
    return json({ revealed: true, score: state.score, answer: state.answered.get(current.id) ?? null });
  }

  if (/^\/games\/[^/]+\/answer$/.test(path) && current) {
    const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { questionId?: string; answer?: number };
    if (body.questionId !== current.id) return json({ code: "STALE_QUESTION" }, 409);
    if (state.answered.has(current.id)) return json({ alreadyAnswered: true, timeUp: false });
    const remaining = remainingMs();
    const timeUp = remaining <= -GRACE_MS;
    const correct = !timeUp && body.answer === current.correctAnswer;
    const points = correct ? Math.max(0, Math.ceil(remaining / 1000)) * 100 : 0;
    state.score += points;
    state.answered.set(current.id, { optionIndex: timeUp ? null : body.answer ?? null, correct, points });
    // Solo el acuse; si acertó se sabe al revelar (/me).
    return json({ alreadyAnswered: false, timeUp });
  }

  if (/^\/games\/[^/]+\/leaderboard$/.test(path)) {
    const live = simLeaderboard();
    if (live) return json(live);
    return json([
      // Con empates, para ver cómo comparten lugar.
      { id: "1", name: "Sofi", score: state.score || 3400 },
      { id: "2", name: "Vale", score: 3400 },
      { id: "3", name: "Lucy", score: 2900 },
      { id: "4", name: "Ana", score: 2100 },
      { id: "5", name: "Regi", score: 2100 },
      { id: "6", name: "Cam", score: 2100 },
      { id: "7", name: "Mar", score: 1500 },
      { id: "8", name: "Fer", score: 1500 },
      { id: "9", name: "Ximena", score: 900 },
      { id: "10", name: "Andy", score: 0 },
    ]);
  }

  return handleHost(path, init) ?? json({ message: "No disponible en la vista previa" }, 404);
}

// Rutas del Control Center (con los datos inventados de hostFixtures).
function handleHost(path: string, init?: RequestInit): Response | null {
  const method = (init?.method ?? "GET").toUpperCase();
  const [pathname, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  let match: RegExpMatchArray | null;

  if (pathname === "/auth/me" || pathname === "/host/login") return json(pathname === "/auth/me" ? DEMO_HOST : { token: "demo-host", user: DEMO_HOST });
  if (pathname === "/auth/logout") return json({ ok: true });
  if (pathname === "/groups") return json(GROUPS);
  if (pathname === "/groups/members") return json(MEMBERSHIPS);
  if (pathname === "/classes" && method === "GET") return json(CLASSES);
  if (pathname === "/modules") return json(MODULES);
  if (pathname === "/users") return json(USERS);
  if (pathname === "/host/quizzes" && method === "GET") return json(QUIZZES);
  if ((match = pathname?.match(/^\/host\/quizzes\/([^/]+)$/) ?? null) && method === "GET") {
    const summary = QUIZZES.find((q) => q.id === match![1]);
    if (!summary) return null;
    return json({ id: summary.id, classId: summary.classId, title: summary.title, hasResults: summary.hasResults, questions: DEMO_QUESTIONS.map((q) => ({ ...q, id: q.id.split("#")[0] })) });
  }
  if ((match = pathname?.match(/^\/groups\/([^/]+)\/attendance$/) ?? null)) return json(attendanceFor(match[1] ?? ""));
  if (pathname === "/host/results/sessions") return json(resultSessions(params.get("groupId")));
  if ((match = pathname?.match(/^\/host\/results\/sessions\/([^/]+)$/) ?? null)) {
    const detail = resultDetail(match[1] ?? "");
    return detail ? json(detail) : null;
  }
  if ((match = pathname?.match(/^\/host\/results\/students\/([^/]+)$/) ?? null)) return json(studentHistory(match[1] ?? ""));
  // Prácticas de ejemplo (las 3 primeras clases de cada grupo) para el Reporte.
  if ((match = pathname?.match(/^\/classes\/([^/]+)\/practice$/) ?? null) && method === "GET") {
    const session = Number(match[1]?.split("-")[1]);
    if (!(session >= 1 && session <= 3)) return json([]);
    return json([{ id: `pr-${match[1]}`, title: `Práctica ${session}`, publishedAt: "2026-10-01T00:00:00.000Z", questionCount: 5, students: 0, attempts: 0, averageBestPercentage: null }]);
  }
  if ((match = pathname?.match(/^\/practice\/pr-([^/]+)\/results$/) ?? null)) {
    const classItem = CLASSES.find((c) => c.id === match![1]);
    const students = STUDENTS.filter((s) => s.groupId === classItem?.groupId);
    return json(students
      .filter((_, i) => (i + (match![1]?.length ?? 0)) % 4 !== 0) // algunas no la hicieron
      .map((s, i) => ({ studentId: s.id, name: s.name, lastNamePaternal: s.lastNamePaternal, nickname: s.nickname, attempts: 1 + (i % 3), bestPercentage: [60, 80, 100, 40, 90][i % 5], lastAttemptAt: null })));
  }
  if (pathname?.match(/^\/classes\/[^/]+\/(materials|practice)(\/views)?$/)) {
    return json(pathname.endsWith("/views") ? { students: [], views: [] } : []);
  }
  // Juego en vivo simulado (vista de la host).
  const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
  const orNotFound = (value: unknown) => (value ? json(value) : json({ message: "Game not found" }, 404));
  if (pathname === "/games" && method === "POST") return json(simCreate(typeof body.durationSeconds === "number" ? body.durationSeconds : 20));
  if ((match = pathname?.match(/^\/games\/[^/]+(\/start|\/next|\/stats|\/icebreaker(?:\/close)?)?$/) ?? null)) {
    switch (`${method} ${match[1] ?? ""}`) {
      case "GET ": return orNotFound(simGet());
      case "POST /start": return orNotFound(simStart());
      case "POST /next": return orNotFound(simNext());
      case "GET /stats": return orNotFound(simStats());
      case "POST /icebreaker": return orNotFound(simIcebreakerStart(typeof body.question === "string" ? body.question : ""));
      case "GET /icebreaker": return orNotFound(simIcebreakerGet());
      case "PUT /icebreaker/close": return orNotFound({ message: "ok", icebreaker: simIcebreakerClose() });
    }
  }
  if (method !== "GET") return json({ message: "En la vista previa no se guardan cambios." }, 400);
  return null;
}

export function installMockApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(API)) return realFetch(input, init);
    await new Promise((resolve) => setTimeout(resolve, 150)); // un poco de "red"
    const parsed = new URL(url);
    return handle(parsed.pathname + parsed.search, init);
  };
}
