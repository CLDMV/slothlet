import "../lib/arrived.mjs";
import "../lib/shared.mjs";
import { performance } from "node:perf_hooks";
import { self } from "@cldmv/slothlet/runtime";
import("../lib/shared2.mjs");
import { bus } from "../lib/bus.mjs";
bus.on("ping", () => {
	try { globalThis.__d2074heard.beta = self.vault.get(); } catch (error) { globalThis.__d2074heard.beta = error?.code ?? String(error); }
});
const tryRead = (fn) => { try { return fn(); } catch (error) { return error?.code ?? String(error?.message ?? error); } };
const jobs = [];
setInterval(() => jobs.shift()?.(), 1).unref();
let release;
const later = new Promise((r) => (release = r));
const seen = {};
later.then(() => { seen.then = tryRead(() => self.vault.get()); });
(async () => { await later; seen.asyncFn = tryRead(() => self.vault.get()); })();
export const viaTimer = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.get()))));
export const viaTimerWho = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.who()))));
export const releaseLater = async () => { release(); await new Promise((r) => setTimeout(r, 5)); return { ...seen }; };
export const perfTimer = (count = 200) =>
	new Promise((resolve) =>
		jobs.push(() => {
			const start = performance.now();
			for (let index = 0; index < count; index++) tryRead(() => self.vault.get());
			resolve(performance.now() - start);
		})
	);
// Cost probe: µs per job made at this file's top level, which runs in alpha's flow while this file's load is pending.
const JOBS = Number(globalThis.process?.env?.D2074_JOBS ?? 0);
const jobCost = { timer: null, promise: null };
if (JOBS) {
	let start = performance.now();
	for (let index = 0; index < JOBS; index++) clearTimeout(setTimeout(() => {}, 0));
	jobCost.timer = ((performance.now() - start) * 1000) / JOBS;
	start = performance.now();
	for (let index = 0; index < JOBS; index++) Promise.resolve().then(() => {});
	jobCost.promise = ((performance.now() - start) * 1000) / JOBS;
}
export const loadJobCost = () => ({ ...jobCost });
