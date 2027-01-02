import "../lib/arrived2.mjs";
import "../lib/shared2.mjs";
import { self } from "@cldmv/slothlet/runtime";
const tryRead = (fn) => { try { return fn(); } catch (error) { return error?.code ?? String(error?.message ?? error); } };
const jobs = [];
setInterval(() => jobs.shift()?.(), 1).unref();
export const viaTimer = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.get()))));
