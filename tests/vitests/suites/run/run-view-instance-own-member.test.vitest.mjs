/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-instance-own-member.test.vitest.mjs
 *	@Date: 2026-12-19T14:35:59-08:00 (1797719759)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:53:48-08:00 (1797724428)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance's own member the node's store never learned of shadows the class's accessor at the same
 * key, in a run's view as outside one.
 *
 * @description
 * A module can reach its own instance directly — a constructor, a captured `this`, a named export holding the raw
 * value — and define a member on it that never crossed a node or a view, so the wrapper store holds nothing of it. A
 * member the instance holds itself is what plain JavaScript answers: a read of it never runs the class's getter, and a
 * write to it is a data write on the member, never the class's setter. A run's view answers the same: the read falls
 * through to the member, and the write stays a data write in the run. The flows are outside any run, in a full run the
 * host opens, in a run the module opens itself, and in a nested run; every flow boots its own api, so no flow sees what
 * another primed or wrote.
 * @module tests/vitests/suites/run/run-view-instance-own-member
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_run_own_member_shadow");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The flows the steps run in: outside any run, in a full run the host opens, in a run the module opens itself, and in
 * a nested run (that run inside a full run). Each hands the steps a writer bound to the flow.
 * @param {object} api - The api.
 * @param {object} who - The module whose writer runs.
 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps, handed one writer.
 * @returns {Promise<*>} What the steps answered.
 */
const FLOWS = {
	none: (api, who, fn) => fn((...args) => who.leaf(api).act(...args)),
	"a full run the host opens": (api, who, fn) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => fn((...args) => who.leaf(api).act(...args)) }),
	"a run the module opens itself": (api, who, fn) => who.leaf(api).inRunFlow(fn),
	"a nested run": (api, who, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => who.leaf(api).inRunFlow(fn) })
};

const FLOW_NAMES = ["none", "a full run the host opens", "a run the module opens itself", "a nested run"];

describe.each(matrix)(
	"an instance's own member the store never learned of shadows the class's accessor > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		/**
		 * Boot the fixture: the instance module (class accessor, raw-defining named export) and the writer module.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async () => {
			api = await slothlet({ base: `${FIXTURE}/mod`, mode, runtime, silent: true });
			await api.inst;
			await api.pxed;
			await api.act.act;
			return api;
		};

		/** The writer of the flows. */
		const who = { leaf: (api) => api.act };

		/**
		 * Boot a fresh api, run the steps in one flow, and shut the api down: every flow sees the instance as it loaded.
		 * @param {string} flow - The flow's key.
		 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps.
		 * @returns {Promise<Array<object>>} The answers.
		 */
		const runFlow = async (flow, fn) => {
			await boot();
			try {
				const out = await FLOWS[flow](api, who, fn);
				return (Array.isArray(out) ? out : [out]).map((line) => JSON.parse(line));
			} finally {
				await api.slothlet.shutdown();
				api = undefined;
			}
		};

		it("a run's read answers the instance's own member, not the class's getter", async () => {
			for (const flow of FLOW_NAMES) {
				const [primed, read] = await runFlow(flow, async (write) => [
					await write(["inst"], "late", "prime"),
					await write(["inst"], "late", "read")
				]);
				expect(primed.code).toBe("ok");
				// The getter answers the store (1); the own member the module defined holds 5, and that is what plain
				// JavaScript reads.
				expect(read.after).toBe(5);
			}
		});

		it("a run's write to it is a data write: the class's setter never runs", async () => {
			for (const flow of FLOW_NAMES) {
				const [primed, assigned, read, store] = await runFlow(flow, async (write) => [
					await write(["inst"], "late", "prime"),
					await write(["inst"], "late", "assign"),
					await write(["inst"], "late", "read"),
					await write(["inst"], "late", "read", "store")
				]);
				expect(primed.code).toBe("ok");
				expect(assigned.code).toBe("ok");
				// The write landed on the member: it reads what was written.
				expect(read.after).toBe(7);
				// The class setter would have written the store; a data write leaves the store as it booted.
				expect(store.after).toBe(1);
			}
		});

		it("a member a userland proxy's exported value answers reads as the module's own read answers", async () => {
			for (const flow of FLOW_NAMES) {
				const [primed, read, plain] = await runFlow(flow, async (write) => [
					await write(["pxed"], "late", "prime"),
					await write(["pxed"], "late", "read"),
					await write(["pxed"], "late", "plain")
				]);
				expect(primed.code).toBe("ok");
				// The proxy forwards to the target, where the module defined the member: the node answers what the
				// module's own read of its exported value answers, outside any run as in one.
				expect(read.after).toBe(plain.after);
			}
		});
	}
);
