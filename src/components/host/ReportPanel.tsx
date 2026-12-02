import { useEffect, useMemo, useRef, useState } from "react";
import { useClassCatalog } from "../../hooks/useClassCatalog";
import { fieldClass, labelClass, panelClass } from "../../lib/hostStyles";
import { percentageTextClass } from "../../lib/percentage";
import { formatClassDate } from "../../lib/classDates";
import {
  TIER_LABEL, buildScopedReport, criteria, reportsToCsv,
  type GroupData, type GroupReport, type Tier,
} from "../../lib/studentReport";
import { Button } from "../ui";
import type { GroupAttendanceMatrix, HostFetch, ModuleSummary } from "../../types/Host";
import type { PracticeQuizSummary, PracticeStudentStat } from "../../types/Practice";
import type { SessionResultDetail, SessionResultSummary } from "../../types/Results";

async function getJson<T>(api: HostFetch, path: string): Promise<T> {
  const response = await api(path);
  if (!response.ok) throw new Error(`${path}: status ${response.status}`);
  return response.json() as Promise<T>;
}

// Junta todo lo del grupo con los endpoints de host (ya protegidos en el servidor).
async function loadGroupData(api: HostFetch, groupId: string): Promise<GroupData> {
  const [matrix, sessions] = await Promise.all([
    getJson<GroupAttendanceMatrix>(api, `/groups/${groupId}/attendance`),
    getJson<SessionResultSummary[]>(api, `/host/results/sessions?groupId=${groupId}`),
  ]);

  const details = await Promise.all(
    sessions.map((session) => getJson<SessionResultDetail>(api, `/host/results/sessions/${session.sessionId}`)),
  );

  const practiceLists = await Promise.all(
    matrix.classes.map((c) =>
      getJson<PracticeQuizSummary[]>(api, `/classes/${c.id}/practice`)
        .then((quizzes) => quizzes.filter((quiz) => quiz.publishedAt).map((quiz) => ({ id: quiz.id, classId: c.id })))
        .catch(() => []),
    ),
  );
  const practiceQuizzes = practiceLists.flat();
  const stats = await Promise.all(
    practiceQuizzes.map((quiz) =>
      getJson<PracticeStudentStat[]>(api, `/practice/${quiz.id}/results`)
        .then((rows) => rows.map((row) => ({ quizId: quiz.id, classId: quiz.classId, studentId: row.studentId, bestPercentage: row.bestPercentage })))
        .catch(() => []),
    ),
  );

  return { matrix, sessions: details, practice: stats.flat(), practiceQuizzes };
}

// Alcance del reporte: todo, un módulo o una clase. Una clase se identifica
// por su sesión (lessonKey), que es la misma en los dos grupos.
type Scope = { kind: "all" } | { kind: "module"; id: string } | { kind: "class"; id: string };
const scopeKey = (scope: Scope) => (scope.kind === "all" ? "all" : `${scope.kind}:${scope.id}`);
function parseScope(key: string): Scope {
  const separator = key.indexOf(":");
  const kind = key.slice(0, separator);
  const id = key.slice(separator + 1);
  return kind === "module" || kind === "class" ? { kind, id } : { kind: "all" };
}

const ALL_GROUPS = "all";

const TIER_CLASS: Record<Tier, string> = {
  excellent: "bg-green-500/15 text-green-300",
  good: "bg-mint/15 text-teal-200",
  growing: "bg-yellow-400/15 text-yellow-200",
  support: "bg-fuchsia-500/15 text-fuchsia-200",
};

function Pct({ value }: { value: number | null }) {
  if (value === null) return <span className="text-slate-500">—</span>;
  return <span className={`font-bold ${percentageTextClass(value)}`}>{value}%</span>;
}

function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

interface ReportClass {
  id: string;
  name: string;
  classDate: string | null;
  moduleId: string;
  lessonKey: string;
}

// Reporte por alumna para la host/admin: en pantalla y descargable.
export default function ReportPanel({ api }: { api: HostFetch }) {
  const catalog = useClassCatalog();
  const [groupChoice, setGroupChoice] = useState(ALL_GROUPS);
  const [loaded, setLoaded] = useState<Record<string, { data: GroupData | null; error: boolean }>>({});
  const [scope, setScope] = useState<Scope>({ kind: "all" });
  const [modules, setModules] = useState<ModuleSummary[]>([]);
  const [wantsPractice, setWantsPractice] = useState(true);
  const [sortBy, setSortBy] = useState<"name" | "grade">("name");

  const groups = useMemo(
    () => (groupChoice === ALL_GROUPS ? catalog.groups : catalog.groups.filter((group) => group.id === groupChoice)),
    [catalog.groups, groupChoice],
  );

  useEffect(() => {
    let cancelled = false;
    getJson<ModuleSummary[]>(api, "/modules")
      .then((list) => { if (!cancelled) setModules([...list].sort((a, b) => a.orderNumber - b.orderNumber)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [api]);

  // Carga cada grupo una sola vez (queda guardado al cambiar de grupo o de alcance).
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const group of groups) {
      if (requested.current.has(group.id)) continue;
      requested.current.add(group.id);
      loadGroupData(api, group.id)
        .then((data) => setLoaded((prev) => ({ ...prev, [group.id]: { data, error: false } })))
        .catch((error: unknown) => {
          console.error("Error armando el reporte", error);
          requested.current.delete(group.id); // se reintenta al volver a elegirlo
          setLoaded((prev) => ({ ...prev, [group.id]: { data: null, error: true } }));
        });
    }
  }, [api, groups]);

  const loading = catalog.loading || groups.some((group) => !loaded[group.id]);

  // Clases de cada grupo con su módulo y su sesión (vienen en el catálogo).
  const classesByGroup = useMemo(() => {
    const byGroup = new Map<string, ReportClass[]>();
    for (const group of groups) {
      const data = loaded[group.id]?.data;
      byGroup.set(group.id, (data?.matrix.classes ?? []).map((c) => {
        const info = catalog.classes.find((item) => item.id === c.id);
        const moduleId = info?.moduleId ?? "";
        return { ...c, moduleId, lessonKey: info?.lessonId ?? `${moduleId}|${c.name}` };
      }));
    }
    return byGroup;
  }, [groups, loaded, catalog.classes]);

  const allClasses = [...classesByGroup.values()].flat();
  const scopeModules = modules.filter((m) => allClasses.some((c) => c.moduleId === m.id));
  // Una opción por sesión (en "ambos grupos" junta la clase de cada grupo).
  const lessons = [...new Map(allClasses.map((c) => [c.lessonKey, c])).values()];
  const lessonLabel = (c: ReportClass) => (groups.length === 1 ? `${formatClassDate(c.classDate)} — ${c.name}` : c.name);

  const classIdsFor = (groupId: string): Set<string> | null => {
    if (scope.kind === "all") return null;
    const classes = classesByGroup.get(groupId) ?? [];
    return new Set(classes.filter((c) => (scope.kind === "module" ? c.moduleId === scope.id : c.lessonKey === scope.id)).map((c) => c.id));
  };

  // Prácticas: solo si hay alguna publicada en lo que se está viendo (en el módulo 2 no hay).
  const practiceAvailable = groups.some((group) => {
    const data = loaded[group.id]?.data;
    const ids = classIdsFor(group.id);
    return Boolean(data?.practiceQuizzes.some((quiz) => !ids || ids.has(quiz.classId)));
  });
  const includePractice = wantsPractice && practiceAvailable;

  const sections = groups.flatMap((group) => {
    const data = loaded[group.id]?.data;
    if (!data) return [];
    return [{ id: group.id, group: group.name, report: buildScopedReport(data, classIdsFor(group.id), includePractice) }];
  });
  const failed = groups.filter((group) => loaded[group.id]?.error);

  const scopeName = scope.kind === "module"
    ? scopeModules.find((m) => m.id === scope.id)?.name ?? "Módulo"
    : scope.kind === "class"
      ? (() => {
          const c = lessons.find((item) => item.lessonKey === scope.id);
          return c ? lessonLabel(c) : "Clase";
        })()
      : "Todo";
  const groupsName = groups.length === 1 ? groups[0]?.name ?? "" : "Ambos grupos";
  const title = `${groupsName} · ${scopeName}`;

  const onDownload = () => {
    if (sections.length === 0) return;
    const date = new Date().toISOString().slice(0, 10);
    download(`reporte-${slug(groupsName) || "grupo"}-${slug(scopeName)}-${date}.csv`, reportsToCsv(sections, title, includePractice));
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <section className={panelClass}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelClass}>Grupo</label>
            <select value={groupChoice} onChange={(e) => { setGroupChoice(e.target.value); setScope({ kind: "all" }); }} className={fieldClass}>
              {catalog.groups.length > 1 && <option value={ALL_GROUPS}>Ambos grupos (por separado)</option>}
              {catalog.groups.map((group) => (
                <option key={group.id} value={group.id}>{group.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Qué incluir</label>
            <select value={scopeKey(scope)} onChange={(e) => setScope(parseScope(e.target.value))} className={fieldClass} disabled={loading}>
              <option value="all">Todas las clases</option>
              {scopeModules.length > 0 && (
                <optgroup label="Por módulo">
                  {scopeModules.map((m) => <option key={m.id} value={`module:${m.id}`}>{m.name}</option>)}
                </optgroup>
              )}
              {scopeModules.map((m) => (
                <optgroup key={m.id} label={`Por clase · ${m.name}`}>
                  {lessons.filter((c) => c.moduleId === m.id).map((c) => (
                    <option key={c.lessonKey} value={`class:${c.lessonKey}`}>{lessonLabel(c)}</option>
                  ))}
                </optgroup>
              ))}
              {lessons.some((c) => !scopeModules.some((m) => m.id === c.moduleId)) && (
                <optgroup label="Por clase">
                  {lessons.filter((c) => !scopeModules.some((m) => m.id === c.moduleId)).map((c) => (
                    <option key={c.lessonKey} value={`class:${c.lessonKey}`}>{lessonLabel(c)}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <label className={`flex items-center gap-2 text-sm font-semibold ${practiceAvailable ? "cursor-pointer" : "text-slate-500"}`}>
            <input
              type="checkbox"
              checked={includePractice}
              disabled={!practiceAvailable}
              onChange={(e) => setWantsPractice(e.target.checked)}
              className="size-4 accent-fuchsia-400"
            />
            Incluir prácticas
            {!practiceAvailable && !loading && <span className="font-normal">(no hay prácticas en lo seleccionado)</span>}
          </label>
          <Button variant="gold" onClick={onDownload} disabled={loading || sections.every((section) => section.report.rows.length === 0)}>
            ⬇ Descargar para Excel
          </Button>
        </div>

        <details className="mt-4 rounded-xl bg-black/20 p-3 text-sm text-slate-300">
          <summary className="cursor-pointer font-semibold text-fuchsia-200">¿Cómo se calcula? (le echamos la mano)</summary>
          <ul className="mt-2 grid list-disc gap-1 pl-5">
            {criteria(includePractice).map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </section>

      {loading && <section className={panelClass}><p className="text-slate-400">Armando el reporte…</p></section>}
      {failed.map((group) => (
        <section key={group.id} className={panelClass}><p className="text-red-300">No pudimos armar el reporte de {group.name}.</p></section>
      ))}

      {!loading && sections.map((section) => (
        <GroupSection
          key={section.id}
          group={section.group}
          report={section.report}
          scopeName={scopeName}
          includePractice={includePractice}
          sortBy={sortBy}
          onSort={setSortBy}
        />
      ))}
    </div>
  );
}

function GroupSection({ group, report, scopeName, includePractice, sortBy, onSort }: {
  group: string;
  report: GroupReport;
  scopeName: string;
  includePractice: boolean;
  sortBy: "name" | "grade";
  onSort: (value: "name" | "grade") => void;
}) {
  const rows = useMemo(() => {
    const list = [...report.rows];
    if (sortBy === "grade") list.sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1));
    return list;
  }, [report, sortBy]);

  const avg = (values: (number | null)[]) => {
    const nums = values.filter((v): v is number => v !== null);
    return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
  };
  const tiers = { excellent: 0, good: 0, growing: 0, support: 0 } as Record<Tier, number>;
  for (const row of report.rows) if (row.tier) tiers[row.tier] += 1;
  const attendance = avg(report.rows.map((r) => r.attendancePct));
  const live = avg(report.rows.map((r) => r.liveAvgKind));
  const grade = avg(report.rows.map((r) => r.grade));

  return (
    <section className={`${panelClass} grid gap-5`}>
      <div>
        <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">Grupo</p>
        <h3 className="m-0 font-display text-2xl font-semibold">{group}</h3>
        <p className="m-0 text-sm text-slate-400">
          {scopeName} · {report.classesHeld} {report.classesHeld === 1 ? "clase" : "clases"} · {report.liveSessions} Lilihoot
          {includePractice ? ` · ${report.practiceTotal} prácticas` : ""}
        </p>
      </div>

      {report.rows.length === 0 ? (
        <p className="py-4 text-center text-slate-400">Este grupo todavía no tiene alumnas inscritas.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: "Alumnas", value: String(report.rows.length) },
              { label: "Asistencia promedio", value: attendance === null ? "—" : `${attendance}%` },
              { label: "Aciertos Lilihoot", value: live === null ? "—" : `${live}%`, hint: "sin el más bajo" },
              { label: "Calificación promedio", value: grade === null ? "—" : String(grade), hint: "con la mano" },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">{card.label}</p>
                <p className="m-0 mt-1 font-display text-3xl font-semibold">{card.value}</p>
                {card.hint && <p className="m-0 text-xs text-slate-400">{card.hint}</p>}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(TIER_LABEL) as Tier[]).map((tier) => (
                <span key={tier} className={`rounded-full px-3 py-1 text-sm font-bold ${TIER_CLASS[tier]}`}>
                  {TIER_LABEL[tier]} · {tiers[tier]}
                </span>
              ))}
            </div>
            <div className="flex gap-1 text-sm">
              {(["name", "grade"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSort(key)}
                  className={`rounded-lg px-3 py-1 font-semibold ${sortBy === key ? "bg-pearl text-fuchsia-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}
                >
                  {key === "name" ? "Por nombre" : "Por calificación"}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr className="border-b border-white/10">
                  <th className="py-2 pr-3">Alumna</th>
                  <th className="py-2 pr-3 text-center">Asistencia</th>
                  <th className="py-2 pr-3 text-center">Lilihoot</th>
                  {includePractice && <th className="py-2 pr-3 text-center">Prácticas</th>}
                  <th className="py-2 pr-3 text-center">Calificación</th>
                  <th className="py-2">Cómo va</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.studentId} className="border-b border-white/5 align-top">
                    <td className="py-3 pr-3">
                      <span className="block font-semibold">{row.name}</span>
                      {row.nickname && <span className="block text-xs text-slate-400">@{row.nickname}</span>}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      {row.classStatus !== null ? (
                        <span className="font-bold">{row.classStatus}</span>
                      ) : (
                        <>
                          <Pct value={row.attendancePct} />
                          <span className="block text-xs text-slate-400">{row.classesAttended} de {row.classesHeld}</span>
                        </>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      <Pct value={row.liveAvgKind} />
                      <span className="block text-xs text-slate-400">
                        {row.livePlayed} de {row.liveSessions} · {row.livePoints.toLocaleString("es-MX")} pts
                      </span>
                    </td>
                    {includePractice && (
                      <td className="py-3 pr-3 text-center">
                        <Pct value={row.practiceAvg} />
                        <span className="block text-xs text-slate-400">{row.practiceDone} de {row.practiceTotal}</span>
                      </td>
                    )}
                    <td className="py-3 pr-3 text-center font-display text-2xl font-semibold">{row.grade ?? "—"}</td>
                    <td className="py-3">
                      {row.tier && <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${TIER_CLASS[row.tier]}`}>{TIER_LABEL[row.tier]}</span>}
                      <span className="mt-1 block max-w-xs text-xs text-slate-300">{row.note}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
