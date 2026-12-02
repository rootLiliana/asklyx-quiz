import { useEffect, useMemo, useState } from "react";
import { useClassCatalog } from "../../hooks/useClassCatalog";
import { fieldClass, labelClass, panelClass } from "../../lib/hostStyles";
import { percentageTextClass } from "../../lib/percentage";
import { getTodayGroupName } from "../../lib/studentGroup";
import {
  CRITERIA, TIER_LABEL, buildGroupReport, reportToCsv,
  type GroupReport, type PracticeBest, type Tier,
} from "../../lib/studentReport";
import { Button } from "../ui";
import type { GroupAttendanceMatrix, HostFetch } from "../../types/Host";
import type { PracticeQuizSummary, PracticeStudentStat } from "../../types/Practice";
import type { SessionResultDetail, SessionResultSummary } from "../../types/Results";

async function getJson<T>(api: HostFetch, path: string): Promise<T> {
  const response = await api(path);
  if (!response.ok) throw new Error(`${path}: status ${response.status}`);
  return response.json() as Promise<T>;
}

// Junta todo lo del grupo con los endpoints de host (ya protegidos en el servidor).
async function loadGroupReport(api: HostFetch, groupId: string): Promise<GroupReport> {
  const [matrix, sessions] = await Promise.all([
    getJson<GroupAttendanceMatrix>(api, `/groups/${groupId}/attendance`),
    getJson<SessionResultSummary[]>(api, `/host/results/sessions?groupId=${groupId}`),
  ]);

  const details = await Promise.all(
    sessions.map((session) => getJson<SessionResultDetail>(api, `/host/results/sessions/${session.sessionId}`)),
  );

  const practiceLists = await Promise.all(
    matrix.classes.map((c) => getJson<PracticeQuizSummary[]>(api, `/classes/${c.id}/practice`).catch(() => [])),
  );
  const published = practiceLists.flat().filter((quiz) => quiz.publishedAt);
  const stats = await Promise.all(
    published.map((quiz) =>
      getJson<PracticeStudentStat[]>(api, `/practice/${quiz.id}/results`)
        .then((rows) => rows.map((row): PracticeBest => ({ quizId: quiz.id, studentId: row.studentId, bestPercentage: row.bestPercentage })))
        .catch(() => []),
    ),
  );

  return buildGroupReport(matrix, details, stats.flat(), published.map((quiz) => quiz.id));
}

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

// Reporte por alumna para la host/admin: en pantalla y descargable.
export default function ReportPanel({ api }: { api: HostFetch }) {
  const catalog = useClassCatalog();
  const [groupChoice, setGroupChoice] = useState<string | null>(null);
  const [state, setState] = useState<{ groupId: string; report: GroupReport | null; error: boolean } | null>(null);
  const [sortBy, setSortBy] = useState<"name" | "grade">("name");

  const todayGroupName = getTodayGroupName();
  const groupId = groupChoice ?? catalog.groups.find((group) => group.name === todayGroupName)?.id ?? catalog.groups[0]?.id ?? "";
  const groupName = catalog.groups.find((group) => group.id === groupId)?.name ?? "";

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    loadGroupReport(api, groupId)
      .then((report) => { if (!cancelled) setState({ groupId, report, error: false }); })
      .catch((error: unknown) => {
        console.error("Error armando el reporte", error);
        if (!cancelled) setState({ groupId, report: null, error: true });
      });
    return () => { cancelled = true; };
  }, [api, groupId]);

  const current = state?.groupId === groupId ? state : null;
  const report = current?.report ?? null;
  const loading = Boolean(groupId) && !current;

  const rows = useMemo(() => {
    const list = [...(report?.rows ?? [])];
    if (sortBy === "grade") list.sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1));
    return list;
  }, [report, sortBy]);

  const summary = useMemo(() => {
    const avg = (values: (number | null)[]) => {
      const nums = values.filter((v): v is number => v !== null);
      return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
    };
    const tiers = { excellent: 0, good: 0, growing: 0, support: 0 } as Record<Tier, number>;
    for (const row of report?.rows ?? []) if (row.tier) tiers[row.tier] += 1;
    return {
      attendance: avg(report?.rows.map((r) => r.attendancePct) ?? []),
      live: avg(report?.rows.map((r) => r.liveAvgKind) ?? []),
      grade: avg(report?.rows.map((r) => r.grade) ?? []),
      tiers,
    };
  }, [report]);

  const onDownload = () => {
    if (!report) return;
    const date = new Date().toISOString().slice(0, 10);
    download(`reporte-${slug(groupName) || "grupo"}-${date}.csv`, reportToCsv(report, groupName));
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <section className={panelClass}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full md:max-w-sm">
            <label className={labelClass}>Grupo</label>
            <select value={groupId} onChange={(e) => setGroupChoice(e.target.value)} className={fieldClass}>
              {catalog.groups.map((group) => (
                <option key={group.id} value={group.id}>{group.name}</option>
              ))}
            </select>
          </div>
          <Button variant="gold" onClick={onDownload} disabled={!report || report.rows.length === 0}>
            ⬇ Descargar para Excel
          </Button>
        </div>
        <details className="mt-4 rounded-xl bg-black/20 p-3 text-sm text-slate-300">
          <summary className="cursor-pointer font-semibold text-fuchsia-200">¿Cómo se calcula? (le echamos la mano)</summary>
          <ul className="mt-2 grid list-disc gap-1 pl-5">
            {CRITERIA.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </section>

      {(loading || catalog.loading) && <section className={panelClass}><p className="text-slate-400">Armando el reporte…</p></section>}
      {current?.error && <section className={panelClass}><p className="text-red-300">No pudimos armar el reporte de este grupo.</p></section>}

      {report && report.rows.length === 0 && (
        <section className={panelClass}><p className="py-6 text-center text-slate-400">Este grupo todavía no tiene alumnas inscritas.</p></section>
      )}

      {report && report.rows.length > 0 && (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: "Alumnas", value: String(report.rows.length), hint: `${report.classesHeld} clases · ${report.liveSessions} Lilihoot` },
              { label: "Asistencia promedio", value: summary.attendance === null ? "—" : `${summary.attendance}%` },
              { label: "Aciertos Lilihoot", value: summary.live === null ? "—" : `${summary.live}%`, hint: "sin el más bajo" },
              { label: "Calificación promedio", value: summary.grade === null ? "—" : String(summary.grade), hint: "con la mano" },
            ].map((card) => (
              <div key={card.label} className={`${panelClass} !p-4`}>
                <p className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">{card.label}</p>
                <p className="m-0 mt-1 font-display text-3xl font-semibold">{card.value}</p>
                {card.hint && <p className="m-0 text-xs text-slate-400">{card.hint}</p>}
              </div>
            ))}
          </section>

          <section className={panelClass}>
            <div className="mb-4 flex flex-wrap gap-2">
              {(Object.keys(TIER_LABEL) as Tier[]).map((tier) => (
                <span key={tier} className={`rounded-full px-3 py-1 text-sm font-bold ${TIER_CLASS[tier]}`}>
                  {TIER_LABEL[tier]} · {summary.tiers[tier]}
                </span>
              ))}
            </div>

            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="m-0 text-xl font-bold">Por alumna</h3>
              <div className="flex gap-1 text-sm">
                {(["name", "grade"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortBy(key)}
                    className={`rounded-lg px-3 py-1 font-semibold ${sortBy === key ? "bg-pearl text-fuchsia-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}
                  >
                    {key === "name" ? "Por nombre" : "Por calificación"}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-slate-400">
                  <tr className="border-b border-white/10">
                    <th className="py-2 pr-3">Alumna</th>
                    <th className="py-2 pr-3 text-center">Asistencia</th>
                    <th className="py-2 pr-3 text-center">Lilihoot</th>
                    <th className="py-2 pr-3 text-center">Prácticas</th>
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
                        <Pct value={row.attendancePct} />
                        <span className="block text-xs text-slate-400">{row.classesAttended} de {row.classesHeld}</span>
                      </td>
                      <td className="py-3 pr-3 text-center">
                        <Pct value={row.liveAvgKind} />
                        <span className="block text-xs text-slate-400">
                          {row.livePlayed} de {row.liveSessions} · {row.livePoints.toLocaleString("es-MX")} pts
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-center">
                        <Pct value={row.practiceAvg} />
                        <span className="block text-xs text-slate-400">{row.practiceDone} de {row.practiceTotal}</span>
                      </td>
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
          </section>
        </>
      )}
    </div>
  );
}
