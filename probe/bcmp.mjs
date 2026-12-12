import { readFileSync } from "node:fs"; const N = JSON.parse(readFileSync("/tmp/nb.json")), B = JSON.parse(readFileSync("/tmp/bb.json")); const g = new Map();
for (const k of new Set([...Object.keys(N), ...Object.keys(B)])) { const [row, c] = k.split(" | "); const s = `${row} :: next=${N[k]}${N[k] === B[k] ? " (same)" : `  BASE=${B[k]}`}`; (g.get(s) ?? g.set(s, []).get(s)).push(c); }
for (const [s, c] of [...g].sort()) console.log(s, c.length === 8 ? "" : "  <" + c.join(" ").replaceAll("eager", "e").replaceAll("lazy", "l") + ">");
