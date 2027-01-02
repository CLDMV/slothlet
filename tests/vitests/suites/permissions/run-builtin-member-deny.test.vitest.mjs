/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-builtin-member-deny.test.vitest.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:29:37-08:00 (1798349377)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on a member of a `Map` subclass a file exports as its default holds in a full run as it holds
 * outside one (#2353). The run's view hands out the run's copy of such an object, and the copy answers the object's own
 * members and the members its class defines as plain JavaScript does — no rule is asked. The member surface is the
 * node's: its reads, calls and writes are decided by the node's gates, at the member's path, in a run as outside one.
 *
 * Fixture: `api_tests/api_test_run_builtin_member_deny`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_builtin_member_deny/api");

const DENIED = "PERMISSION_DENIED";

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/**
 * What a call answered, as the code of the error it threw when it was refused.
 * @param {function(): *} call - The call.
 * @returns {Promise<string>} The answer, or the code thrown.
 */
async function probe(call) {
	try {
		return String(await call());
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

describe.each(CONFIGS)("a deny on a member of a Map subclass exported as default — $mode / $runtime", ({ mode, runtime }) => {
	let api = null;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the rules the issue holds: the caller `m` is denied the member `reg.box` and the member
	 * `reg.hi`, with no level, so each deny covers the member and everything it holds.
	 * @returns {Promise<object>} The api.
	 */
	async function loaded() {
		const rules = [
			{ caller: "m.**", target: "reg.box", effect: "deny" },
			{ caller: "m.**", target: "reg.hi", effect: "deny" }
		];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		return api;
	}

	it("refuses the denied reads, calls and writes outside a run", async () => {
		const instance = await loaded();
		expect(await probe(() => instance.m.read())).toBe(DENIED);
		expect(await probe(() => instance.m.call())).toBe(DENIED);
		expect(await probe(() => instance.m.write("W"))).toBe(DENIED);
		// The member itself reads: a deny on it is about the member, so reading it is traversal.
		expect(await instance.m.holder()).toBe("object");
	});

	it("refuses the denied reads, calls and writes in a full run as outside one", async () => {
		const instance = await loaded();
		const answers = await instance.slothlet.context.run({}, async () => ({
			read: await probe(() => instance.m.read()),
			call: await probe(() => instance.m.call()),
			write: await probe(() => instance.m.write("W")),
			holder: await instance.m.holder()
		}));
		expect(answers.read).toBe(DENIED);
		expect(answers.call).toBe(DENIED);
		expect(answers.write).toBe(DENIED);
		// The member itself reads in the run as it does outside one.
		expect(answers.holder).toBe("object");
	});
});
