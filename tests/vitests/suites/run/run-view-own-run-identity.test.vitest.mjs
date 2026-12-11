/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-own-run-identity.test.vitest.mjs
 *	@Date: 2026-12-10T02:00:00-08:00 (1796896800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T06:26:16-08:00 (1796912776)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A view acts for its own run, and the caller stays who it was (#1277).
 *
 * @description
 * Using a run's view changes whose world and context the code acts in, never who the caller is for permissions: the caller's
 * leaf, its trust and the attribution a call carries stay the caller's. Each row uses a view of a run from a module leaf
 * (now, from a promise callback and a timer, and inside a resource the host adopted), from the host, and from a sibling
 * run, with permissions on and a rule keyed on the caller leaf (`agentb` is denied the target, `agenta` is allowed). Each
 * answer is what the same row gave before views acted for their own run (allow or deny, the caller `metadata.caller()` names, the leaf `metadata.self()` names), with the run the
 * code acted in added where a view gives it.
 *
 * Fixture: `api_tests/api_test_run_view_r4b`.
 * @module tests/vitests/suites/run/run-view-own-run-identity
 */

import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r4b/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const DENIED = { code: "PERMISSION_DENIED" };
const ping = (caller) => ({ caller, self: "target.ping" });
const NOW = (leaf) => ({ agenta: ping(`agenta.${leaf}`), agentb: DENIED });
const LATER = (leaf) => ({
	agenta: { promise: ping(`agenta.${leaf}`), timer: ping(`agenta.${leaf}`) },
	agentb: { promise: DENIED, timer: DENIED }
});
// The member's own call names the member as the caller of the target's `ping`.
const MEMBERS = {
	agenta: {
		accessor: ping("target.acc"),
		generator: [ping("target.gen"), ping("target.gen")],
		symbol: ping("target.prim.Symbol(Symbol.toPrimitive)")
	},
	agentb: DENIED
};
// What each row answered before views acted for their own run: the caller's leaf decides, wherever the code runs.
const EXPECTED = {
	leaf: NOW("call"),
	later: LATER("later"),
	host: ping(null),
	members: MEMBERS,
	nested: NOW("call"),
	sibling: NOW("call"),
	own: NOW("call"),
	adopted: LATER("enter")
};
const rule = { caller: "agentb.**", target: "target.**", effect: "deny" };

/**
 * A promise settled from outside.
 * @returns {{promise: Promise<void>, resolve: function(): void}} The latch.
 */
function latch() {
	let resolve;
	const promise = new Promise((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

/**
 * Reduce an answer to what a denial or a caller attribution says.
 * @param {*} answer - What a leaf reported.
 * @returns {*} The answer, with the run left out.
 */
function strip(answer) {
	if (answer === null || typeof answer !== "object") return answer;
	if (Array.isArray(answer)) return answer.map(strip);
	if ("code" in answer) return { code: answer.code };
	if ("caller" in answer) return { caller: answer.caller, self: answer.self };
	return Object.fromEntries(Object.entries(answer).map(([key, value]) => [key, strip(value)]));
}

describe.each(CONFIGS)("a view's caller stays who it was ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * The instance, permissions on.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", rules: [rule] } });
		opened.push(api);
		return api;
	}

	/**
	 * Run `body` in a run, with its view.
	 * @param {object} api - The api.
	 * @param {string} who - The run's context.
	 * @param {function(object): Promise<*>} body - Gets the view.
	 * @returns {Promise<*>} What it answered.
	 */
	const inRun = (api, who, body) => api.slothlet.context.run.self({ who }, body);

	/**
	 * What each of the two leaves answers for `use`.
	 * @param {function(string): Promise<*>} use - Runs the row for a leaf name.
	 * @returns {Promise<object>} The answers by leaf, stripped.
	 */
	async function both(use) {
		return { agenta: strip(await use("agenta")), agentb: strip(await use("agentb")) };
	}

	it("a module leaf using another run's view, from the host's code", async () => {
		const api = await make();
		const answers = await inRun(api, "A", (view) => both(async (leaf) => api[leaf].call(view)));
		expect(answers).toEqual(EXPECTED.leaf);
	});

	it("a module leaf using another run's view, from its own promise callback and timer", async () => {
		const api = await make();
		const answers = await inRun(api, "A", (view) => both(async (leaf) => api[leaf].later(view)));
		expect(answers).toEqual(EXPECTED.later);
	});

	it("a module leaf using another run's view through a getter, a generator and a symbol-keyed method", async () => {
		const api = await make();
		const answers = await inRun(api, "A", (view) => both(async (leaf) => api[leaf].members(view)));
		expect(answers).toEqual(EXPECTED.members);
	});

	it("the host using a run's view directly", async () => {
		const api = await make();
		const answers = await inRun(api, "A", async (view) => strip(await view.target.ping()));
		expect(answers).toEqual(EXPECTED.host);
	});

	it("a module leaf in a run using another run's view (a nested run)", async () => {
		const api = await make();
		const answers = await inRun(api, "A", (viewA) => inRun(api, "B", (viewB) => both(async (leaf) => viewB[leaf].call(viewA))));
		expect(answers).toEqual(EXPECTED.nested);
	});

	it("a module leaf in a sibling run using a run's view", async () => {
		const api = await make();
		const aReady = latch();
		const bDone = latch();
		let aView;
		const a = inRun(api, "A", async (view) => {
			aView = view;
			aReady.resolve();
			await bDone.promise;
		});
		const b = (async () => {
			await aReady.promise;
			const out = await inRun(api, "B", (viewB) => both(async (leaf) => viewB[leaf].call(aView)));
			bDone.resolve();
			return out;
		})();
		const [, answers] = await Promise.all([a, b]);
		expect(answers).toEqual(EXPECTED.sibling);
	});

	it("a module leaf using a run's view while in its own run", async () => {
		const api = await make();
		const answers = await inRun(api, "A", (view) => both(async (leaf) => view[leaf].call(view)));
		expect(answers).toEqual(EXPECTED.own);
	});

	it.runIf(runtime === "async")("a module leaf using a run's view inside a resource the host adopted", async () => {
		const api = await make();
		let resource;
		await api.slothlet.context.run({ who: "root" }, () => {
			resource = new AsyncResource("host");
		});
		const answers = await inRun(api, "A", (view) => both(async (leaf) => api[leaf].enter(resource, view)));
		expect(answers).toEqual(EXPECTED.adopted);
	});

	it.runIf(runtime === "async")("code inside an adopted resource gets the view's run, as the same caller", async () => {
		const api = await make();
		let resource;
		await api.slothlet.context.run({ who: "root" }, () => {
			resource = new AsyncResource("host");
		});
		const answers = await inRun(api, "A", async (view) => {
			view.x = 99;
			return api.agenta.adopted(resource, view);
		});
		// The caller leaf is the leaf that entered the resource, whichever way the code runs there; agenta is allowed, so the
		// target reports the run's context and the run's world is the view's.
		for (const key of ["sync", "promise", "timer"]) {
			expect(answers[key].x).toBe(99);
			expect(answers[key].answer.who).toBe("A");
			expect(answers[key].answer.self).toBe("target.ping");
			expect(answers[key].answer.caller).toBe("agenta.adopted");
		}
	});

	it.runIf(runtime === "async")("a caller-leaf deny rule still refuses code inside an adopted resource using a view", async () => {
		const api = await make();
		let resource;
		await api.slothlet.context.run({ who: "root" }, () => {
			resource = new AsyncResource("host");
		});
		const answers = await inRun(api, "A", (view) => api.agentb.adopted(resource, view));
		for (const key of ["sync", "promise", "timer"]) expect(answers[key].answer).toEqual(DENIED);
	});
});
