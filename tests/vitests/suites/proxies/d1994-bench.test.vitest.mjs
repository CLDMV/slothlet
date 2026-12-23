/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/d1994-bench.test.vitest.mjs
 *	@Date: 2026-12-22T09:00:00-08:00 (1797958800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T09:00:00-08:00 (1797958800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A scratch bench, not committed: the median cost of serializing the owner's 50-member object, per
 * `JSON.stringify`, in a run under both attributions, for the host in a run, for a module outside a run, and with the
 * permission system off.
 * @module tests/vitests/suites/proxies/d1994-bench
 */

import { describe, it } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_d1994_bench");
const BATCHES = 9;
const PER = 200;

/**
 * The microseconds one stringify of the owner's object takes, from the module's median batch.
 * @param {*} api - The instance.
 * @returns {Promise<number>} The microseconds per stringify.
 */
const perOp = async (api) => (await api.bench.time(BATCHES, PER)) / PER;

/**
 * The microseconds one stringify of the owner's object takes for the host, from batches it runs itself.
 * @param {*} api - The instance.
 * @returns {Promise<number>} The microseconds per stringify.
 */
const hostPerOp = async (api) => {
	const times = [];
	for (let batch = 0; batch < BATCHES; batch++) {
		const started = process.hrtime.bigint();
		for (let i = 0; i < PER; i++) JSON.stringify(api.owner.big);
		times.push(Number(process.hrtime.bigint() - started) / 1000 / PER);
	}
	times.sort((one, other) => one - other);
	return times[Math.floor(BATCHES / 2)];
};

describe("d1994 bench", () => {
	it("answers the cost table", async () => {
		const rows = [];
		const build = (attribution) =>
			slothlet({
				base: resolve("api_tests/api_test_d1994_bench"),
				mode: "eager",
				runtime: "async",
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: "bench.**", target: "owner.big.hidden", effect: "deny" }]
				}
			});

		for (const attribution of ["precise", "fast"]) {
			const api = await build(attribution);
			await api.slothlet.api.add("owner", join(FIXTURE, "owner"), { id: "owner" });
			await api.slothlet.api.add("bench", join(FIXTURE, "bench"), { id: "bench" });
			await api.owner;
			await api.bench;
			rows.push([
				"module, in a run",
				attribution,
				(await api.slothlet.context.run({ tag: "x" }, () => api.bench.time(BATCHES, PER))) / PER
			]);
			rows.push(["module, outside a run", attribution, await perOp(api)]);
			rows.push(["host, in a run", attribution, await api.slothlet.context.run({ tag: "x" }, () => hostPerOp(api))]);
			rows.push(["host, outside a run", attribution, await hostPerOp(api)]);
			await api.shutdown?.();
		}

		const off = await slothlet({
			base: resolve("api_tests/api_test_d1994_bench"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { enabled: false }
		});
		await off.slothlet.api.add("owner", join(FIXTURE, "owner"), { id: "owner" });
		await off.slothlet.api.add("bench", join(FIXTURE, "bench"), { id: "bench" });
		await off.owner;
		await off.bench;
		rows.push([
			"module, in a run, permissions off",
			"-",
			(await off.slothlet.context.run({ tag: "x" }, () => off.bench.time(BATCHES, PER))) / PER
		]);
		await off.shutdown?.();

		for (const [name, attribution, us] of rows) {
			console.log(`BENCH ${name} | ${attribution} | ${us.toFixed(1)} us per stringify`);
		}
	}, 600000);
});
