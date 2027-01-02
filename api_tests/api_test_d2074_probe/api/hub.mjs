// Imports lib/util.mjs before plugin does (loads first), then runs what plugin queues as its own jobs.
import "../lib/util.mjs";
globalThis.__d2074hub ??= [];
setInterval(() => {
	const handed = globalThis.__d2074hub.shift();
	if (handed) queueMicrotask(handed);
}, 1).unref();
export const ping = () => "pong";
