import { readFileSync } from "node:fs";
const rd = (f) => new Map(readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((o) => [o.seed ?? Math.random(), o]));
const N = rd("/tmp/next.jsonl"), B = rd("/tmp/base.jsonl"); const LIM = +(process.argv[2] ?? 45);
const name = (s) => (s.k ? `${s.k}:${s.n ?? ""}` : `${s.w === "I" ? "I" : s.route === "x" ? "" : "R"}.${s.route}${s.heir ? "+heir" : ""}.${s.target}.${s.op}`);
const first = (o) => { if (!o?.mism) return null; const i = o.mism[0].idx; return o.mism.filter((m) => m.idx === i); };
const key = (o) => first(o) ? `${first(o)[0].idx}` + first(o).map((m) => m.at + JSON.stringify(m.diff)).join(";") : "ok";
const groups = { "NEXT wrong, BASE right at that step": new Map(), "both wrong, same": new Map(), "BASE wrong, NEXT later/ok": new Map(), "both wrong, differently": new Map() };
for (const seed of new Set([...N.keys(), ...B.keys()])) {
	const n = N.get(seed), b = B.get(seed); if (n?.unhandled || b?.unhandled) { console.log("UNHANDLED", n ? "next" : "base", JSON.stringify(n ?? b)); continue; }
	const fn = first(n), fb = first(b); const ni = fn ? fn[0].idx : 99, bi = fb ? fb[0].idx : 99;
	const g = ni < bi ? "NEXT wrong, BASE right at that step" : bi < ni ? "BASE wrong, NEXT later/ok" : key(n) === key(b) ? "both wrong, same" : "both wrong, differently";
	const o = ni <= bi ? n : b, f = ni <= bi ? fn : fb;
	const st = f[0].s; const w = f.map((m) => `${m.at.replace(/\/(root|data|obj|deep)$/, "")}:${Object.keys(m.diff).join(",")}`);
	const k = `${o.cfg.iso} ${o.sk}${o.cold ? " cold" : ""} ${st.w ?? ""} ${name(st)}`;
	const m = groups[g]; const e = m.get(k) ?? { c: 0, cf: new Set(), o, f }; e.c++; e.cf.add(`${o.cfg.mode[0]}${o.cfg.rt[0]}-${o.cfg.perm}`); if (o.steps.length < e.o.steps.length) { e.o = o; e.f = f; } m.set(k, e);
}
for (const [g, m] of Object.entries(groups)) { const L = [...m].sort((a, b) => b[1].c - a[1].c); console.log(`\n#### ${g}: cells ${L.length}, scenarios ${L.reduce((a, e) => a + e[1].c, 0)}`); for (const [k, e] of L.slice(0, LIM)) console.log(`${e.c}x [${k}] ${[...e.cf].join(" ")} #${e.o.seed} :: ${e.o.steps.map((s) => (s.w ?? "") + "~" + name(s)).join(" > ")} || ${e.f.slice(0, 3).map((m) => m.at + " " + JSON.stringify(m.diff).slice(0, 170)).join(" ; ")}`); }
