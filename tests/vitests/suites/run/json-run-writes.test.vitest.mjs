/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/json-run-writes.test.vitest.mjs
 *	@Date: 2026-12-12T23:29:21-08:00 (1797146961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:12:00-08:00 (1797772320)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of a node in a run shows what the run wrote (#1367).
 *
 * @description
 * Each row makes one write through the module's `self` inside a full-isolation run and serializes the node there.
 * The twin is the same code over a plain object. R1-R7: an added key, a changed member, a removal, a member of a
 * held object, a push, an element write, and the serialization of the held object itself — each shows the run's
 * write. Guards: the serialization of the array node (which already answers right), the host's write through `api`
 * inside the run reading its start, the run's writes staying in the run, and a module's own `toJSON` handed out as
 * it is.
 *
 * Fixture: `api_tests/api_test_run_json`.
 * @module tests/vitests/suites/run/json-run-writes
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_json/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The writes a row makes, and the node each serializes. */
const KINDS = ["add", "change", "remove", "deep", "push", "element", "deepOnly", "list", "none"];

/**
 * The plain-JS twin: the same write over a plain object, then the same serialization.
 * @param {string} kind - The write.
 * @returns {string} The serialization.
 */
function twin(kind) {
	const data = { x: 7, deep: { a: 1 }, list: [1, 2] };
	if (kind === "add") data.z = 1;
	else if (kind === "change") data.x = 9;
	else if (kind === "remove") delete data.x;
	else if (kind === "deep") data.deep.b = 2;
	else if (kind === "push") data.list.push(3);
	else if (kind === "element") data.list[0] = 9;
	if (kind === "list") return JSON.stringify(data.list);
	if (kind === "deepOnly") {
		data.deep.b = 2;
		return JSON.stringify(data.deep);
	}
	return JSON.stringify(data);
}

describe.each(CONFIGS)("JSON.stringify of a node in a run shows the run's writes ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.shutdown();
	});

	it.each(KINDS)("R: %s", { timeout: 60000 }, async (kind) => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.user.write("none");
		const got = await api.slothlet.context.run({}, () => api.user.write(kind));
		expect(got).toBe(twin(kind));
	});

	it("R: the host's write through api inside the run reaches the instance, and the run reads its start", async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.user.write("none");
		const got = await api.slothlet.context.run({}, () => {
			// A full-isolation run reads the instance as of its start, so a member's value the host changes while the
			// run is open stays out of its reads (a member of a module's own Proxy reads live instead, R9's shape).
			api.data.obj.x = 9;
			expect(api.data.obj.x).toBe(9);
			return api.user.write("none");
		});
		expect(got).toBe(twin("none"));
		expect(api.data.obj.x).toBe(9);
	});

	it("R: a module's own toJSON is handed out as it is", async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.user.write("none");
		const got = await api.slothlet.context.run({}, () => api.user.mark());
		expect(got).toBe(JSON.stringify({ n: 1, toJSON: () => ({ own: true }) }));
	});

	it("R: the run's writes stay in the run", async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.user.write("none");
		await api.slothlet.context.run({}, () => api.user.write("add"));
		expect(api.data.obj.z).toBeUndefined();
	});
});
