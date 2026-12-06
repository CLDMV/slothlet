/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_release/reload-slope.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T03:02:56-08:00 (1796554976)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Measures whether a reload keeps references it should drop (#1041): the instance is reloaded `count`
 * times, the heap is sampled with a forced collection after every batch, and the slope of the second half of the
 * samples is reported. A reload that releases what it replaces leaves the slope flat (within the tolerance the test
 * sets just above what Node's own ESM cache costs per reload); one that keeps replaced wrappers grows by their size
 * every reload.
 *
 * Usage: node --expose-gc --conditions=slothlet-dev reload-slope.mjs <eager|lazy> <module|full> [count]
 */
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [mode, kind, countArg] = process.argv.slice(2);
const count = Number(countArg ?? 150);
if (mode !== "eager" && mode !== "lazy") throw new Error("mode must be eager or lazy");
if (kind !== "module" && kind !== "full") throw new Error("kind must be module or full");
const root = fileURLToPath(new URL("../api_test_lazy_unloaded_write/", import.meta.url));
const api = await slothlet({ base: root + "base", mode, runtime: "async", silent: true });
await api.slothlet.api.add("holder", root + "holder", { id: "holder" });

const heap = async () => {
	for (let i = 0; i < 4; i++) {
		globalThis.gc();
		await new Promise((resolve) => setImmediate(resolve));
	}
	return process.memoryUsage().heapUsed;
};
const touch = () => typeof api.holder.writeOwnInner + typeof api.holder.deep;

touch();
const samples = [[0, await heap()]];
for (let i = 1; i <= count; i++) {
	if (kind === "module") await api.slothlet.api.reload("holder");
	else await api.slothlet.reload();
	touch();
	if (i % 10 === 0) samples.push([i, await heap()]);
}
await api.slothlet.shutdown();

// Least squares over the second half of the samples: a single endpoint pair tracks one GC boundary; the fit
// averages the sawtooth out.
const half = samples.slice(Math.floor(samples.length / 2));
const n = half.length;
const sumX = half.reduce((acc, [i]) => acc + i, 0);
const sumY = half.reduce((acc, [, h]) => acc + h, 0);
const sumXY = half.reduce((acc, [i, h]) => acc + i * h, 0);
const sumXX = half.reduce((acc, [i]) => acc + i * i, 0);
const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
const slopeKB = slope / 1024;
const mb = (bytes) => (bytes / 1048576).toFixed(2);
console.log(
	JSON.stringify({
		mode,
		kind,
		count,
		samples: samples.map(([i, h]) => [i, Number(mb(h))]),
		slopeKB: Number(slopeKB.toFixed(2))
	})
);
