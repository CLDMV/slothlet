import { self } from "@cldmv/slothlet/runtime";
const tryRead = (fn) => { try { return fn(); } catch (error) { return error?.code ?? String(error?.message ?? error); } };
globalThis.__d2074q ??= [];
globalThis.__d2074h ??= [];
// Written at the file's top level, outside every export.
const pluginRead = () => self.vault.get();
// Probe H: sup's load-time timer runs plugin's own closure.
export const viaSup = () => new Promise((resolve) => globalThis.__d2074q.push({ fn: pluginRead, resolve }));
// H2: sup's load-time timer queues plugin's function as a job of its own (queueMicrotask(fn)).
export const viaDirect = () => new Promise((resolve) => globalThis.__d2074h.push(() => resolve(tryRead(pluginRead))));
// H3: sup's load-time timer queues plugin's own top-level function as a job of its own.
const pendingTop = [];
const pluginJob = () => pendingTop.shift()?.(tryRead(pluginRead));
export const viaDirectTop = () => new Promise((resolve) => { pendingTop.push(resolve); globalThis.__d2074h.push(pluginJob); });
// H4 (shared helper): hub, which imported lib/util.mjs first, queues plugin's own top-level function as its job.
import "../lib/util.mjs";
globalThis.__d2074hub ??= [];
const pendingHub = [];
const hubJob = () => pendingHub.shift()?.(tryRead(pluginRead));
export const viaHub = () => new Promise((resolve) => { pendingHub.push(resolve); globalThis.__d2074hub.push(hubJob); });
