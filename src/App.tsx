import { useState, useCallback, useMemo, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from "recharts";

const MONTH_NAMES = [
  "Janvier","Février","Mars","Avril","Mai","Juin",
  "Juillet","Août","Septembre","Octobre","Novembre","Décembre",
];

const MAX_MONTHS = 60;
const LS_KEY = "simulateur-ca-data";

/* ── helpers ─────────────────────────────────────── */
interface MonthKey { year: number; month: number; }
function addMonths(k: MonthKey, n: number): MonthKey {
  let y = k.year, m = k.month + n;
  while (m < 0)  { m += 12; y -= 1; }
  while (m > 11) { m -= 12; y += 1; }
  return { year: y, month: m };
}
function monthsBetween(a: MonthKey, b: MonthKey): number {
  return (b.year - a.year) * 12 + (b.month - a.month) + 1;
}
function mk(y: number, m: number): MonthKey { return { year: y, month: m }; }
function label(k: MonthKey): string { return `${MONTH_NAMES[k.month]} ${k.year}`; }

/* ── data types ──────────────────────────────────── */
interface RowData {
  ventesA: number; ventesB: number;
  depensesPro: number; depensesPerso: number;
}
interface DataRow extends RowData {
  ca: number; net: number; key: MonthKey; lbl: string;
}

interface PersistState {
  start: MonthKey;
  end: MonthKey;
  rows: RowData[];
  report: boolean;
  priceA?: number;
  durationA?: number;
  priceB?: number;
  durationB?: number;
}

/* ── empty row ───────────────────────────────────── */
function emptyRow(): RowData {
  return { ventesA: 0, ventesB: 0, depensesPro: 0, depensesPerso: 0 };
}

/* ── example rows (used only when no saved data) ── */
function exampleRow(i: number): RowData {
  const d: Record<number, [number, number]> = { 0: [2, 1], 1: [1, 0], 2: [0, 2] };
  const [a, b] = d[i] ?? [0, 0];
  return { ventesA: a, ventesB: b, depensesPro: 0, depensesPerso: 0 };
}

/* ── persistence ─────────────────────────────────── */
function loadState(): PersistState | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistState;
  } catch { return null; }
}
function saveState(state: PersistState) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch {}
}
function clearState() {
  try { localStorage.removeItem(LS_KEY); } catch {}
}

/* ── component ───────────────────────────────────── */
export function App() {
  // Démarre la période par défaut en Janvier 2026
  const [start, setStart]   = useState<MonthKey>(mk(2026, 0));
  const [end,   setEnd]     = useState<MonthKey>(mk(2026, 11));
  const [rows,  setRows]    = useState<RowData[]>(() => Array.from({ length: 12 }, (_, i) => exampleRow(i)));
  const [report, setReport] = useState(true);

  // Paramétrage des offres A et B
  const [priceA, setPriceA]       = useState(157);
  const [durationA, setDurationA] = useState(12);
  const [priceB, setPriceB]       = useState(350);
  const [durationB, setDurationB] = useState(4);

  /* ── load from localStorage on mount ── */
  useEffect(() => {
    const saved = loadState();
    if (saved) {
      if (saved.start) setStart(saved.start);
      if (saved.end) setEnd(saved.end);
      if (saved.rows) setRows(saved.rows);
      if (saved.report !== undefined) setReport(saved.report);
      if (saved.priceA !== undefined) setPriceA(saved.priceA);
      if (saved.durationA !== undefined) setDurationA(saved.durationA);
      if (saved.priceB !== undefined) setPriceB(saved.priceB);
      if (saved.durationB !== undefined) setDurationB(saved.durationB);
    }
  }, []);

  /* ── save to localStorage whenever data changes ── */
  useEffect(() => {
    const n = monthsBetween(start, end);
    // Only save when rows are in sync with the period length
    if (rows.length === n || n === 0) {
      saveState({ start, end, rows, report, priceA, durationA, priceB, durationB });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, rows, report, priceA, durationA, priceB, durationB]);

  const keys  = useMemo(() => { const n = monthsBetween(start, end); return Array.from({ length: n }, (_, i) => addMonths(start, i)); }, [start, end]);
  const count = keys.length;

  /* sync rows length when period changes */
  useEffect(() => {
    setRows((p) => {
      if (p.length === count) return p;
      // Keep existing values, fill rest with empty
      const n = Array.from({ length: count }, (_, i) => p[i] ?? emptyRow());
      return n;
    });
  }, [count]);

  /* ── compute CA avec paramètres personnalisables ── */
  const caArr = useMemo(() => keys.map((_, ci) => {
    let s = 0;
    for (let si = 0; si <= ci; si++) {
      const age = ci - si;
      const rowSi = rows[si] ?? emptyRow();
      if (age < durationA) s += rowSi.ventesA * priceA;
      if (age < durationB) s += rowSi.ventesB * priceB;
    }
    return s;
  }), [keys, rows, priceA, durationA, priceB, durationB]);

  const data = useMemo<DataRow[]>(() => keys.map((k, i) => {
    const r = rows[i] ?? emptyRow();
    const currentCa = caArr[i] ?? 0;
    return {
      ...r,
      ca: currentCa,
      net: currentCa - r.depensesPro - r.depensesPerso,
      key: k,
      lbl: label(k),
    };
  }), [keys, rows, caArr]);

  const T = useMemo(() => {
    let c = 0, dp = 0, dr = 0;
    data.forEach((d) => { c += d.ca; dp += d.depensesPro; dr += d.depensesPerso; });
    return { ca: c, depPro: dp, depPerso: dr, net: c - dp - dr };
  }, [data]);

  /* ── handlers ── */
  const sf = useCallback((i: number, f: keyof RowData, v: number) => {
    setRows((p) => { const n = [...p]; n[i] = { ...n[i], [f]: v }; return n; });
  }, []);

  const reset = useCallback(() => {
    clearState();
    setStart(mk(2026, 0));
    setEnd(mk(2026, 11));
    setRows(Array.from({ length: 12 }, () => emptyRow()));
    setReport(true);
    setPriceA(157);
    setDurationA(12);
    setPriceB(350);
    setDurationB(4);
  }, []);

  const toggleReport = useCallback((v: boolean) => {
    setReport(v);
  }, []);

  /* ── formatting ── */
  const fmt = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 });

  /* ── period controls ── */
  const yrs = Array.from({ length: 8 }, (_, i) => 2024 + i);

  const onStart = useCallback((k: MonthKey) => {
    setStart(k);
    if (monthsBetween(k, end) < 1) setEnd(addMonths(k, 11));
  }, [end]);

  const onEnd = useCallback((k: MonthKey) => {
    const g = monthsBetween(start, k);
    if (g >= 1 && g <= MAX_MONTHS) setEnd(k);
  }, [start]);

  const onCount = useCallback((c: number) => {
    c = Math.max(1, Math.min(MAX_MONTHS, c));
    setEnd(addMonths(start, c - 1));
  }, [start]);

  /* ── chart ── */
  const chartData = useMemo(() => data.map((d) => ({
    mois: `${MONTH_NAMES[d.key.month].substring(0, 3)} ${d.key.year}`,
    ca: d.ca, dp: d.depensesPro, dr: d.depensesPerso, net: d.net,
  })), [data]);

  /* ── yearly ── */
  const yearly = useMemo(() => {
    const m = new Map<number, { ca: number; dp: number; dr: number; net: number }>();
    data.forEach((d) => {
      if (!m.has(d.key.year)) m.set(d.key.year, { ca: 0, dp: 0, dr: 0, net: 0 });
      const e = m.get(d.key.year)!;
      e.ca += d.ca; e.dp += d.depensesPro; e.dr += d.depensesPerso;
    });
    m.forEach((v) => { v.net = v.ca - v.dp - v.dr; });
    return Array.from(m.entries()).map(([y, v]) => ({ year: y, ...v }));
  }, [data]);

  /* ── style constants ── */
  const selStyle: React.CSSProperties = {
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Cpath d='M5 7L1 3h8z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center',
  };
  const inputCls = "w-full bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-center text-gray-700 text-sm focus:outline-none focus:ring-2 focus:border-transparent transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";
  const paramInputCls = "bg-white border border-gray-200 rounded-md px-2 py-1 text-center text-gray-800 text-sm font-semibold focus:outline-none focus:ring-2 focus:border-transparent transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ═══════ HEADER ═══════ */}
      <header className="bg-white/80 backdrop-blur-md border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-[1400px] mx-auto px-6 py-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white text-base font-bold shadow-sm">
                €
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-800 leading-tight">Simulateur CA & Résultat Net</h1>
                <p className="text-xs text-gray-400 leading-tight">Commercial · Auto-entrepreneur</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none bg-gray-100 hover:bg-gray-200/70 px-3 py-2 rounded-lg transition-colors">
                <input type="checkbox" checked={report} onChange={(e) => toggleReport(e.target.checked)} className="w-4 h-4 accent-emerald-500 rounded" />
                Reporter les dépenses
              </label>
              <button onClick={reset} className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Réinitialiser les ventes, les dépenses, les dates et les paramètres des offres">
                ↺ Réinitialiser
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-6 space-y-5">

        {/* ═══════ PERIOD ═══════ */}
        <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Période de simulation</h2>
          <div className="flex flex-col lg:flex-row items-start lg:items-end gap-4">
            <div>
              <label className="text-[11px] text-gray-400 block mb-1">Début</label>
              <div className="flex gap-1">
                <select value={start.month} onChange={(e) => onStart({ year: start.year, month: +e.target.value })} className="bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 appearance-none pr-6" style={selStyle}>
                  {MONTH_NAMES.map((m, i) => <option key={i} value={i}>{m}</option>)}
                </select>
                <select value={start.year} onChange={(e) => onStart({ year: +e.target.value, month: start.month })} className="bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 appearance-none pr-6" style={selStyle}>
                  {yrs.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            </div>
            <span className="text-gray-300 text-lg pb-2 hidden lg:block">→</span>
            <div>
              <label className="text-[11px] text-gray-400 block mb-1">Fin</label>
              <div className="flex gap-1">
                <select value={end.month} onChange={(e) => onEnd({ year: end.year, month: +e.target.value })} className="bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-teal-500/40 appearance-none pr-6" style={selStyle}>
                  {MONTH_NAMES.map((m, i) => <option key={i} value={i}>{m}</option>)}
                </select>
                <select value={end.year} onChange={(e) => onEnd({ year: +e.target.value, month: end.month })} className="bg-white border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-teal-500/40 appearance-none pr-6" style={selStyle}>
                  {yrs.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            </div>
            <span className="text-gray-300 text-lg pb-2 hidden lg:block">=</span>
            <div className="flex-1 min-w-[140px]">
              <label className="text-[11px] text-gray-400 block mb-1">
                <span className="text-emerald-600 font-bold">{count} mois</span>
                <span className="text-gray-300"> ({(count / 12).toFixed(1)} an{count > 12 ? "s" : ""})</span>
              </label>
              <input type="range" min={1} max={MAX_MONTHS} value={count} onChange={(e) => onCount(+e.target.value)} className="w-full accent-emerald-500 h-1.5 rounded cursor-pointer" />
              <div className="flex justify-between text-[10px] text-gray-300 mt-0.5"><span>1 mois</span><span>5 ans</span></div>
            </div>
          </div>
          <div className="mt-2 text-xs text-gray-400">{label(start)} → {label(end)} · {count} mois · max 60 mois</div>
        </section>

        {/* ═══════ KPI & PARAMÉTRAGE DES OFFRES ═══════ */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          
          {/* Carte Offre A (Paramétrable) */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Offre A – Abonnement</span>
              </div>
              <div className="flex items-center gap-1.5 mt-2">
                <input
                  type="number"
                  min={0}
                  value={priceA}
                  onChange={(e) => setPriceA(Math.max(0, parseInt(e.target.value) || 0))}
                  className={`${paramInputCls} w-20 focus:ring-emerald-500/30 border-emerald-200 bg-emerald-50/20`}
                  title="Coût de l'offre A par mois"
                />
                <span className="text-sm font-bold text-gray-700">€ <span className="font-normal text-xs text-gray-400">/ mois</span></span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-gray-100">
              <span className="text-xs text-gray-500">Durée :</span>
              <input
                type="number"
                min={1}
                max={120}
                value={durationA}
                onChange={(e) => setDurationA(Math.max(1, parseInt(e.target.value) || 1))}
                className={`${paramInputCls} w-14 focus:ring-emerald-500/30 text-xs py-0.5`}
                title="Nombre de mois de récurrence pour l'offre A"
              />
              <span className="text-xs text-gray-400">mois de récurrence</span>
            </div>
          </div>

          {/* Carte Offre B (Paramétrable) */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Offre B – Prestation</span>
              </div>
              <div className="flex items-center gap-1.5 mt-2">
                <input
                  type="number"
                  min={0}
                  value={priceB}
                  onChange={(e) => setPriceB(Math.max(0, parseInt(e.target.value) || 0))}
                  className={`${paramInputCls} w-20 focus:ring-sky-500/30 border-sky-200 bg-sky-50/20`}
                  title="Coût de l'offre B par mois"
                />
                <span className="text-sm font-bold text-gray-700">€ <span className="font-normal text-xs text-gray-400">/ mois</span></span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-gray-100">
              <span className="text-xs text-gray-500">Durée :</span>
              <input
                type="number"
                min={1}
                max={120}
                value={durationB}
                onChange={(e) => setDurationB(Math.max(1, parseInt(e.target.value) || 1))}
                className={`${paramInputCls} w-14 focus:ring-sky-500/30 text-xs py-0.5`}
                title="Nombre de mois de récurrence pour l'offre B"
              />
              <span className="text-xs text-gray-400">mois de récurrence</span>
            </div>
          </div>

          {/* Carte CA Total */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">CA total ({count} mois)</span>
              </div>
              <div className="text-2xl font-bold text-amber-600 mt-2">{fmt(T.ca)}</div>
            </div>
            <div className="text-[11px] text-gray-400 mt-3 pt-2 border-t border-gray-50">Cumul généré sur la période</div>
          </div>

          {/* Carte Résultat Net */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className={`w-2 h-2 rounded-full ${T.net >= 0 ? "bg-emerald-500" : "bg-red-500"}`} />
                <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Résultat net ({count} mois)</span>
              </div>
              <div className={`text-2xl font-bold mt-2 ${T.net >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(T.net)}</div>
            </div>
            <div className="text-[11px] text-gray-400 mt-3 pt-2 border-t border-gray-50">CA − toutes dépenses</div>
          </div>

        </div>

        {/* ═══════ CHART ═══════ */}
        <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Évolution mensuelle sur {count} mois</h2>
          <div className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="mois" stroke="#9ca3af" fontSize={10} tickLine={false} angle={-45} textAnchor="end" height={55} />
                <YAxis stroke="#9ca3af" fontSize={11} tickLine={false} tickFormatter={(v: number) => `${v}€`} axisLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", color: "#1f2937", fontSize: "12px", boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }}
                  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
                  formatter={(val: any) => [fmt(Number(val)), ""]}
                />
                <Legend wrapperStyle={{ color: "#6b7280", fontSize: "12px" }} />
                <ReferenceLine y={0} stroke="#e5e7eb" />
                <Bar dataKey="ca" fill="#34d399" radius={[4, 4, 0, 0]} maxBarSize={24} name="CA mensuel" />
                <Bar dataKey="dp" fill="#f87171" radius={[4, 4, 0, 0]} maxBarSize={24} name="Dép. pro" />
                <Bar dataKey="dr" fill="#fbbf24" radius={[4, 4, 0, 0]} maxBarSize={24} name="Dép. perso" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* ═══════ TABLE ═══════ */}
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-gray-700">Tableau détaillé — {count} mois</h2>
              <p className="text-[11px] text-gray-400">Offre A = {durationA} mois de récurrence · Offre B = {durationB} mois de récurrence</p>
            </div>
            <div className="flex gap-4 text-xs text-gray-500">
              <span>CA : <b className="text-emerald-600">{fmt(T.ca)}</b></span>
              <span>Net : <b className={T.net >= 0 ? "text-emerald-600" : "text-red-500"}>{fmt(T.net)}</b></span>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="bg-gray-50 text-gray-500 text-[10px] uppercase tracking-wider">
                  <th className="px-2 py-2.5 text-left font-semibold w-28">Mois</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-16 text-emerald-600">Offre A</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-16 text-sky-600">Offre B</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-24">CA</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-20 text-red-500">Dép. Pro</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-20 text-amber-500">Dép. Perso</th>
                  <th className="px-2 py-2.5 text-center font-semibold w-24">Résultat</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r, i) => (
                  <tr key={i} className={`border-t border-gray-50 transition-colors hover:bg-gray-50/80 ${i % 2 === 0 ? "" : "bg-gray-50/40"}`}>
                    <td className="px-2 py-2 text-gray-600 whitespace-nowrap text-xs font-medium">{r.lbl}</td>
                    <td className="px-2 py-2 text-center">
                      <input type="number" min={0} value={r.ventesA} onChange={(e) => sf(i, "ventesA", Math.max(0, parseInt(e.target.value) || 0))}
                        className={`${inputCls} focus:ring-emerald-500/30`} />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input type="number" min={0} value={r.ventesB} onChange={(e) => sf(i, "ventesB", Math.max(0, parseInt(e.target.value) || 0))}
                        className={`${inputCls} focus:ring-sky-500/30`} />
                    </td>
                    <td className="px-2 py-2 text-center font-semibold text-emerald-600 text-xs whitespace-nowrap">{fmt(r.ca)}</td>
                    <td className="px-2 py-2 text-center">
                      <input type="number" min={0} value={r.depensesPro} onChange={(e) => sf(i, "depensesPro", Math.max(0, parseInt(e.target.value) || 0))}
                        className={`${inputCls} focus:ring-red-500/30`} />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input type="number" min={0} value={r.depensesPerso} onChange={(e) => sf(i, "depensesPerso", Math.max(0, parseInt(e.target.value) || 0))}
                        className={`${inputCls} focus:ring-amber-500/30`} />
                    </td>
                    <td className={`px-2 py-2 text-center font-semibold text-xs whitespace-nowrap ${r.net >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(r.net)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold text-xs">
                  <td className="px-2 py-3 text-gray-700">TOTAL</td>
                  <td className="px-2 py-3 text-center text-gray-400">{rows.reduce((s, r) => s + r.ventesA, 0)} vtes</td>
                  <td className="px-2 py-3 text-center text-gray-400">{rows.reduce((s, r) => s + r.ventesB, 0)} vtes</td>
                  <td className="px-2 py-3 text-center text-emerald-600">{fmt(T.ca)}</td>
                  <td className="px-2 py-3 text-center text-red-500">{fmt(T.depPro)}</td>
                  <td className="px-2 py-3 text-center text-amber-500">{fmt(T.depPerso)}</td>
                  <td className={`px-2 py-3 text-center ${T.net >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(T.net)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* ═══════ YEARLY ═══════ */}
        {yearly.length > 1 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Ventilation par année</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {yearly.map((y) => (
                <div key={y.year} className={`rounded-xl p-4 ${y.net >= 0 ? "bg-emerald-50 border border-emerald-100" : "bg-red-50 border border-red-100"}`}>
                  <div className="text-xs text-gray-400 mb-1 font-medium">{y.year}</div>
                  <div className="text-lg font-bold text-emerald-600">{fmt(y.ca)}</div>
                  <div className="text-[11px] text-gray-400">Pro : {fmt(y.dp)}</div>
                  <div className="text-[11px] text-gray-400">Perso : {fmt(y.dr)}</div>
                  <div className={`text-sm font-bold mt-1.5 ${y.net >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(y.net)}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ═══════ SUMMARY ═══════ */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-100 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-base">💰</div>
              <div>
                <div className="text-[10px] text-emerald-500 uppercase tracking-wider font-semibold">Chiffre d'affaires</div>
                <div className="text-xl font-bold text-emerald-700">{fmt(T.ca)}</div>
              </div>
            </div>
            <div className="text-xs text-gray-500 space-y-1">
              {yearly.slice(0, 3).map((y) => (
                <div key={y.year} className="flex justify-between"><span>{y.year}</span><span className="text-emerald-600 font-semibold">{fmt(y.ca)}</span></div>
              ))}
              <div className="border-t border-emerald-100 pt-1 mt-1 flex justify-between"><span>Ventes A</span><span className="text-emerald-600">{rows.reduce((s, r) => s + r.ventesA, 0)} vtes</span></div>
              <div className="flex justify-between"><span>Ventes B</span><span className="text-sky-600">{rows.reduce((s, r) => s + r.ventesB, 0)} vtes</span></div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-red-50 to-orange-50 rounded-2xl border border-red-100 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center text-base">📉</div>
              <div>
                <div className="text-[10px] text-red-400 uppercase tracking-wider font-semibold">Dépenses totales</div>
                <div className="text-xl font-bold text-red-600">{fmt(T.depPro + T.depPerso)}</div>
              </div>
            </div>
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex justify-between"><span>Dépenses pro</span><span className="text-red-500 font-semibold">{fmt(T.depPro)}</span></div>
              <div className="flex justify-between"><span>Dépenses perso</span><span className="text-amber-500 font-semibold">{fmt(T.depPerso)}</span></div>
            </div>
          </div>

          <div className={`bg-gradient-to-br ${T.net >= 0 ? "from-emerald-50 to-sky-50 border-emerald-100" : "from-red-50 to-orange-50 border-red-100"} rounded-2xl border p-5 shadow-sm`}>
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-base ${T.net >= 0 ? "bg-emerald-100" : "bg-red-100"}`}>{T.net >= 0 ? "✅" : "⚠️"}</div>
              <div>
                <div className={`text-[10px] uppercase tracking-wider font-semibold ${T.net >= 0 ? "text-emerald-500" : "text-red-400"}`}>Résultat net</div>
                <div className={`text-xl font-bold ${T.net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{fmt(T.net)}</div>
              </div>
            </div>
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex justify-between"><span>Moyenne/mois</span><span className={`font-semibold ${T.net >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(Math.round(T.net / count))}</span></div>
              <div className="flex justify-between"><span>Meilleur mois</span><span className="text-emerald-600 font-semibold">{fmt(Math.max(...data.map((d) => d.net)))}</span></div>
              <div className="flex justify-between"><span>Pire mois</span><span className="text-red-500 font-semibold">{fmt(Math.min(...data.map((d) => d.net)))}</span></div>
            </div>
          </div>
        </div>

        {/* ═══════ HELP ═══════ */}
        <section className="bg-gray-50 rounded-2xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-600 mb-2">Comment ça marche ?</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-gray-500">
            <div>
              <p><b className="text-emerald-600">Offre A</b> ({fmt(priceA)}/mois) : chaque vente génère {durationA} mois de revenus récurrents.</p>
              <p className="mt-1"><b className="text-sky-600">Offre B</b> ({fmt(priceB)}/mois) : chaque vente génère {durationB} mois de revenus récurrents.</p>
            </div>
            <div>
              <p><b className="text-emerald-600">Résultat net</b> = CA mensuel − dép. pro − dép. perso.</p>
              <p className="mt-1">Modifiez directement les coûts ou le nombre de mois dans les cartes ci-dessus. Tout est sauvegardé automatiquement.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-gray-200 mt-8 py-5 text-center text-[11px] text-gray-400">
        Simulateur CA & Résultat Net — Période par défaut : Janvier 2026. Données sauvegardées localement.
      </footer>
    </div>
  );
}
