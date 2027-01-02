import { bus } from "../lib/bus.mjs";
globalThis.__d2074q ??= [];
globalThis.__d2074h ??= [];
const fires = [];
setInterval(() => {
	const job = globalThis.__d2074q.shift();
	if (job) { try { job.resolve(job.fn()); } catch (error) { job.resolve(error?.code ?? String(error)); } }
	const handed = globalThis.__d2074h.shift();
	if (handed) queueMicrotask(handed);
	// One job of sup's own firing every listener on the bus.
	const fire = fires.shift();
	if (fire) { bus.emit("ping"); fire({ ...globalThis.__d2074heard }); }
}, 1).unref();
export const ping = () => "pong";
export const fire = () => new Promise((resolve) => fires.push(resolve));
