/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-load-attribution.test.vitest.mjs
 *	@Date: 2026-12-12T06:51:24-08:00 (1797087084)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T06:51:24-08:00 (1797087084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own async function that resumes after an `await` while a lazy folder is loading is that
 * module's code, whoever started the load.
 *
 * @description
 * Fixture `api_test_live_load_attribution`. The root module holds `near` (loaded before each row), `cold` and `slow`
 * (not loaded; `slow/item.mjs` waits 40 ms at its top level), two files in each folder. Modules `e` and `f` are
 * mounted with `api.slothlet.api.add()`. `e` is denied `near` and `cold` under policy `allow`; `f` is allowed them
 * under policy `deny`. The host awaits the call to the module directly. Each row runs once with the module's own read
 * starting the load and once with the host's read, just before the call.
 *
 * The expected values are what an eager tree answers, and what a lazy tree answers with no load in flight: the first
 * group runs over the live runtime in lazy mode, and over live/eager, async/lazy and async/eager as the reference. The
 * second group is live and lazy only: other loads in flight (two at once, one that waits for another folder, one that
 * fails, another instance's), and the host's own calls meanwhile.
 *
 * @module tests/vitests/suites/context/live-load-attribution
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_live_load_attribution");
const PAUSE = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const DENIED = "!PERMISSION_DENIED";
const NOT_OWNED = "!LOOSE_SET_NOT_OWNED";
const HOST_CALL = "RESULT by null";
/** What `near` holds when nothing wrote to it. */
const UNCHANGED = { x: 0, added: undefined, gone: 1 };
/** The answer of `near`'s call to a caller that is the module's own leaf. */
const answeredTo = (module, leaf) => `RESULT by ${JSON.stringify([module, leaf])}`;

const NEAR_COLD = ["near", "near.**", "cold", "cold.**"];
const rulesFor = (caller, targets, effect) => targets.map((target) => ({ caller, target, effect }));

/** The permission sets: the policy, the rules, and the module that acts. */
const SETS = {
	denyRule: { policy: "allow", rules: rulesFor("e.**", NEAR_COLD, "deny"), who: "e" },
	policyDeny: { policy: "deny", rules: [], who: "e" },
	permitted: { policy: "deny", rules: rulesFor("f.**", [...NEAR_COLD, "slow", "slow.**"], "allow"), who: "f" }
};

const FLOWS = {
	plain: (api, fn) => fn(),
	run: (api, fn) => api.slothlet.context.run({ k: 1 }, fn),
	scope: (api, fn) => api.slothlet.context.scope({ context: { k: 1 }, fn })
};

/**
 * Compose an instance of the fixture's root, mount the modules `e` and `f`, and use them once so none is loading.
 * @param {object} options - The instance's options.
 * @param {string} options.runtime - The runtime.
 * @param {string} options.mode - The mode.
 * @param {string} options.policy - The permission policy.
 * @param {Array<object>} options.rules - The permission rules.
 * @param {string} [options.root] - The fixture's folder for the root module.
 * @returns {Promise<object>} The api.
 */
async function boot({ runtime, mode, policy, rules, root = "api" }) {
	const api = await slothlet({ base: path.join(FIXTURE, root), mode, runtime, silent: true, permissions: { policy, rules } });
	for (const id of ["e", "f"]) await api.slothlet.api.add(id, path.join(FIXTURE, "modules", id), { id });
	await api.near.plain.call();
	await api.e.sync("none", "get", "near");
	await api.f.sync("none", "get", "near");
	return api;
}

/**
 * Start something whose promise nobody waits for, and keep its rejection from being reported.
 * @param {function(): *} fn - What starts it.
 * @returns {void}
 */
function quiet(fn) {
	try {
		const result = fn();
		result?.then?.(
			() => {},
			() => {}
		);
	} catch {
		// the start itself was refused
	}
}

/**
 * What `near` holds now, read by the host.
 * @param {object} api - The api.
 * @returns {Promise<object>} The members the rows watch.
 */
async function stateOf(api) {
	return { x: await api.near.plain.bag.x, added: api.near.plain.added, gone: api.near.plain.gone };
}

/**
 * Run one row: a load is started by the module's own read (`own`) or by the host's read just before the call (`host`),
 * the host awaits the body, and the answer and what `near` holds afterwards are returned.
 * @param {{runtime: string, mode: string}} config - The runtime and the mode.
 * @param {string} set - A key of SETS.
 * @param {string} flow - A key of FLOWS.
 * @param {string} starter - "own", "host", or "target" (the module's read of `cold`, a folder the body acts on).
 * @param {function(object, object, string): *} body - The call, given the api, the module and what starts the load.
 * @returns {Promise<{result: *, state: object}>} The answer and the state.
 */
async function row(config, set, flow, starter, body) {
	const { policy, rules, who } = SETS[set];
	const api = await boot({ ...config, policy, rules });
	try {
		if (starter === "host") quiet(() => api.slow.item.v);
		let result;
		try {
			result = await FLOWS[flow](api, async () => await body(api, api[who], starter === "host" ? "none" : starter));
		} catch (error) {
			result = `!!${error?.code ?? error?.name}`;
		}
		const state = await stateOf(api);
		await PAUSE(80);
		return { result, state };
	} finally {
		await api.shutdown();
	}
}

const CONFIGS = [
	{ runtime: "live", mode: "lazy" },
	{ runtime: "live", mode: "eager" },
	{ runtime: "async", mode: "lazy" },
	{ runtime: "async", mode: "eager" }
];

/** The rows of the first group: a set, a flow, the starters, the call, and the answer. */
const ROWS = [];
for (const wait of ["tick", "timer"]) {
	ROWS.push(["a call of `near` after " + wait, "denyRule", "plain", (a, m, how) => m.go(how, wait, "call", "near"), DENIED]);
	ROWS.push(["a read of `near` after " + wait, "denyRule", "plain", (a, m, how) => m.go(how, wait, "get", "near"), DENIED]);
	ROWS.push([
		"a call of `near` by the permitted module after " + wait,
		"permitted",
		"plain",
		(a, m, how) => m.go(how, wait, "call", "near"),
		answeredTo("f", "go")
	]);
}
ROWS.push(["a call of `near` in run()", "denyRule", "run", (a, m, how) => m.go(how, "tick", "call", "near"), DENIED]);
ROWS.push(["a call of `near` in scope()", "denyRule", "scope", (a, m, how) => m.go(how, "tick", "call", "near"), DENIED]);
ROWS.push(["a write to `near`", "denyRule", "plain", (a, m, how) => m.go(how, "tick", "set", "near"), NOT_OWNED]);
ROWS.push(["a member added to `near`", "denyRule", "plain", (a, m, how) => m.go(how, "tick", "put", "near"), NOT_OWNED]);
ROWS.push(["a member deleted from `near`", "denyRule", "plain", (a, m, how) => m.go(how, "tick", "del", "near"), NOT_OWNED]);
ROWS.push(["a call of `near` under policy deny", "policyDeny", "plain", (a, m, how) => m.go(how, "tick", "call", "near"), DENIED]);
ROWS.push([
	"a member added to `near` under policy deny",
	"policyDeny",
	"plain",
	(a, m, how) => m.go(how, "tick", "put", "near"),
	NOT_OWNED
]);
ROWS.push(["a read of `near` by the permitted module", "permitted", "plain", (a, m, how) => m.go(how, "tick", "get", "near"), "TOKEN"]);
ROWS.push([
	"a call of `near` by the permitted module in run()",
	"permitted",
	"run",
	(a, m, how) => m.go(how, "tick", "call", "near"),
	answeredTo("f", "go")
]);
ROWS.push(["the permitted module's write to its own state", "permitted", "plain", (a, m, how) => m.own(how), "wrote own"]);
ROWS.push(["the module's own identity after the await", "denyRule", "plain", (a, m, how) => m.who(how), "e.who"]);
ROWS.push([
	"the host's own call meanwhile",
	"denyRule",
	"plain",
	async (a, m, how) => {
		if (how === "own") await m.open();
		await 0;
		return a.near.plain.call();
	},
	HOST_CALL
]);

describe.each(CONFIGS)("Context > Resumed Calls While A Load Is In Flight > $runtime / $mode", (config) => {
	describe.each(["own", "host"])("the load is started by the %s read", (starter) => {
		it.each(ROWS)("%s", async (title, set, flow, body, expected) => {
			const out = await row(config, set, flow, starter, body);
			expect(out.result).toBe(expected);
			expect(out.state).toEqual(UNCHANGED);
		});
	});

	describe("the target is a folder that is not loaded yet", () => {
		it.each(["call", "get"])("a %s of `cold` after the module's own read started its load", async (op) => {
			const out = await row(config, "denyRule", "plain", "target", (a, m, how) => m.go(how, "tick", op, "cold"));
			expect(out.result).toBe(DENIED);
		});
	});
});

/** The second group's rows: the loads in flight and the answer of each module to a call of `near` meanwhile. */
const refused = (who, leaf) => (who === "e" ? DENIED : answeredTo("f", leaf));
const MANY = [
	["no load in flight", (a, b, w) => a[w].go("none", "timer", "call", "near"), "go"],
	[
		"one load, started by the host",
		(a, b, w) => {
			quiet(() => a.slow.item.v);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	["one load, started by the module's own call", (a, b, w) => a[w].startThenGo("slow"), "startThenGo"],
	[
		"two loads at once",
		(a, b, w) => {
			quiet(() => a.slow.item.v);
			quiet(() => a.slow2.item.v);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	[
		"a load that waits for another folder",
		(a, b, w) => {
			quiet(() => a.outer.item.v);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	[
		"a failing load, while it runs",
		(a, b, w) => {
			quiet(() => a.bad.item.go());
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	[
		"a failing load, afterwards",
		async (a, b, w) => {
			quiet(() => a.bad.item.go());
			await PAUSE(80);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	["a failing load, started by the module's own call", (a, b, w) => a[w].startThenGo("bad"), "startThenGo"],
	[
		"another instance loading the same folder",
		(a, b, w) => {
			quiet(() => b.slow.item.v);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	],
	[
		"both instances loading the same folder",
		(a, b, w) => {
			quiet(() => b.slow.item.v);
			quiet(() => a.slow.item.v);
			return a[w].go("none", "timer", "call", "near");
		},
		"go"
	]
];

describe.each(["e", "f"])("Context > Resumed Calls While Other Loads Are In Flight > live / lazy > module %s", (who) => {
	const set = who === "e" ? { policy: "allow", rules: rulesFor("e.**", ["near", "near.**"], "deny") } : null;
	const permitted = {
		policy: "deny",
		rules: rulesFor(
			"f.**",
			["near", "near.**", "slow", "slow.**", "slow2", "slow2.**", "outer", "outer.**", "inner", "inner.**", "bad", "bad.**"],
			"allow"
		)
	};

	it.each(MANY)("%s", async (title, body, leaf) => {
		const options = { runtime: "live", mode: "lazy", root: "multi", ...(set ?? permitted) };
		const a = await boot(options);
		const b = await boot(options);
		globalThis.__liveLoadAttribution = a;
		try {
			let result;
			try {
				result = await body(a, b, who);
			} catch (error) {
				result = `!!${error?.code ?? error?.name}`;
			}
			expect(result).toBe(refused(who, leaf));
			await PAUSE(100);
		} finally {
			delete globalThis.__liveLoadAttribution;
			await a.shutdown();
			await b.shutdown();
		}
	});

	it("the host's own call meanwhile runs as the host", async () => {
		const a = await boot({ runtime: "live", mode: "lazy", root: "multi", ...(set ?? permitted) });
		try {
			quiet(() => a.slow.item.v);
			await 0;
			expect(await a.near.plain.call()).toBe(HOST_CALL);
			await PAUSE(80);
		} finally {
			await a.shutdown();
		}
	});
});
