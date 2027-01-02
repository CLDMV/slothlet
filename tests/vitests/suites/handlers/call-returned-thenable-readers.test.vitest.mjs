/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-readers.test.vitest.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { afterEach, describe, expect, it } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1369_readers");
const DENIED = [[], ["c"], ["e"]];

// Each step: who, what, which thenable, and whether it throws right after. Every step runs in a job of its own, one
// straight after the other. `host` answers for no module, so what it awaits is held to `b` alone.
const ORDERS = {
	"two modules await": [
		["c", "await", "t"],
		["e", "await", "t"]
	],
	"the host and a module await": [
		["host", "await", "t"],
		["c", "await", "t"]
	],
	"a read, then an await": [
		["host", "read", "t"],
		["c", "await", "t"]
	],
	"a read, then an await of another": [
		["host", "read", "t"],
		["c", "await", "u"]
	],
	"a module's read, then the host's await": [
		["c", "read", "t"],
		["host", "await", "t"]
	],
	"a module's read, then the host's await of another": [
		["c", "read", "t"],
		["host", "await", "u"]
	],
	"a trap that reads": [
		["host", "await", "t"],
		["c", "await a trap that reads", "t"],
		["host", "await", "t"]
	],
	"the host's trap that reads": [
		["c", "await", "t"],
		["host", "await a trap that reads", "t"],
		["c", "await", "t"]
	],
	"a trap that answers with it": [
		["host", "await", "t"],
		["c", "await a trap that answers with", "t"]
	],
	"the host's trap that answers with it": [
		["host", "await a trap that answers with", "t"],
		["c", "await", "t"]
	],
	"a read in a callback": [
		["host", "await", "t"],
		["c", "read in a callback of", "t"]
	],
	"the host's read in a callback": [
		["host", "read in a callback of", "t"],
		["c", "await", "t"]
	],
	"a read that throws": [
		["host", "read", "t", true],
		["c", "await", "t"]
	],
	"an await that throws": [
		["host", "await", "t", true],
		["c", "await", "t"]
	],
	"a module's await that throws": [
		["c", "await", "t", true],
		["host", "await", "t"]
	],
	"a then kept from before, by the host's read": [
		["host", "read", "t"],
		["c", "await the kept then of", "t"]
	],
	"a then kept from before, by the host's await": [
		["host", "await", "t"],
		["c", "await the kept then of", "t"]
	],
	"a then the host kept, by a module's read": [
		["c", "read", "t"],
		["host", "await the kept then of", "t"]
	]
};

describe.each(["eager", "lazy"])("a read of a thenable's then answers for its own job alone (#1369): %s", (mode) => {
	let api = null;
	let kept = null;

	// The host's own versions of what the modules do.
	const HOST = {
		await: async (x) => await x,
		read: (x) => void typeof x.then,
		"await a trap that reads": async (x) =>
			await {
				get then() {
					return void typeof x.then;
				}
			},
		"await a trap that answers with": async (x) =>
			await {
				get then() {
					return x.then;
				}
			},
		"read in a callback of": (x) =>
			new Promise((resolve) => {
				x.then(() => {
					void typeof x.then;
					resolve(x);
				});
			}),
		keep: (x) => void (kept = x.then.bind(x)),
		"await the kept then of": async () => await { then: kept }
	};
	const hostAct = (op, x, out, key, fails) => {
		out[key] = HOST[op](x);
		if (fails) throw new Error("after the read");
	};

	/** @returns {{next: function(): Promise<Array|null>, put: function(Array|null): void}} A list one flow takes from. */
	function queue() {
		const items = [];
		const takers = [];
		return {
			next: () => (items.length ? Promise.resolve(items.shift()) : new Promise((resolve) => takers.push(resolve))),
			put: (item) => (takers.length ? takers.shift()(item) : items.push(item))
		};
	}

	/**
	 * Take what is put on a list, in the host's own flow.
	 * @param {function(): Promise<Array|null>} next - The list.
	 * @param {function(): function} act - What does it.
	 * @returns {Promise<void>}
	 */
	async function drain(next, act) {
		for (let task = await next(); task; task = await next()) {
			try {
				act()(...task);
			} catch {
				// The next task follows.
			}
		}
	}

	afterEach(async () => {
		await api?.shutdown();
		api = null;
		delete globalThis.readersQueue;
	});

	/**
	 * Load the api and give what runs an order in it.
	 * @param {string} runtime - The runtime.
	 * @param {{denied: string[], hooks: boolean, loads: boolean}} row - The row.
	 * @returns {Promise<{answers: function(Array, boolean): Promise<string[]>, end: function(): Promise<void>}>} What runs an
	 *   order's steps and tells what each gave, and what shuts the api down.
	 */
	async function open(runtime, { denied, hooks, loads }) {
		const lists = { c: queue(), e: queue(), host: queue() };
		if (loads) globalThis.readersQueue = { c: lists.c.next, e: lists.e.next };
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			hook: { enabled: hooks },
			permissions: { policy: "allow", rules: denied.map((name) => ({ caller: name + ".**", target: "v.**", effect: "deny" })) }
		});
		await api.v.read();
		await api.b.give();
		for (const name of ["c", "e"]) await api[name].act("read", {}, {}, "warm");
		if (hooks) api.slothlet.hook.on("b.*:after", () => {});
		drain(lists.host.next, () => hostAct);
		if (!loads) for (const name of ["c", "e"]) drain(lists[name].next, () => api[name].act);
		const idle = () => new Promise((resolve) => setTimeout(resolve, 0));
		return {
			answers: async (steps, frozen) => {
				const things = { t: api.b.give(), u: api.b.give() };
				if (frozen) Object.values(things).forEach(Object.freeze);
				const out = {};
				for (const name of ["c", "e", "host"]) lists[name].put(["keep", things.t, out, "kept"]);
				await idle();
				steps.forEach(([who, op, thing, fails], at) => lists[who].put([op, things[thing], out, "step" + at, fails]));
				await idle();
				const got = [];
				for (let at = 0; at < steps.length; at++) {
					const value = await Promise.race([out["step" + at], new Promise((resolve) => setTimeout(resolve, 200, "never"))]);
					got.push(typeof value === "string" ? value : "no answer");
				}
				return got;
			},
			end: async () => {
				for (const list of Object.values(lists)) list.put(null);
				await api.shutdown();
				api = null;
				delete globalThis.readersQueue;
			}
		};
	}

	const rows = [false, true].flatMap((hooks) => [false, true].flatMap((loads) => DENIED.map((denied) => ({ hooks, loads, denied }))));

	it.each(rows)("hooks $hooks, module flows from their load: $loads, $denied denied", async ({ hooks, loads, denied }) => {
		const answers = {};
		for (const runtime of ["async", "live"]) {
			const { answers: tell, end } = await open(runtime, { denied, hooks, loads });
			const got = (answers[runtime] = {});
			for (const [name, order] of Object.entries(ORDERS))
				for (const frozen of [true, false])
					for (const steps of [order, [...order].reverse()]) {
						const told = await tell(steps, frozen);
						steps.forEach(([who, op], at) => {
							const key = `${name}${steps === order ? "" : ", other way round"}, frozen ${frozen}, step ${at}: ${who} ${op}`;
							// A flow no call is recorded for is held to every module: refused where any is denied.
							const every = runtime === "async" && loads && who !== "host" && denied.length && told[at] === "s3cret";
							got[key] = every ? "PERMISSION_DENIED" : told[at];
						});
					}
			await end();
		}
		const wrong = Object.keys(answers.async).filter((key) => answers.live[key] !== answers.async[key]);
		expect(wrong.map((key) => `${key}: async ${answers.async[key]}, live ${answers.live[key]}`)).toEqual([]);
	});

	it.each([false, true])("Promise.all over two of them, a module reading and awaiting them in between, hooks %s", async (hooks) => {
		const answers = {};
		for (const runtime of ["async", "live"]) {
			answers[runtime] = [];
			for (const denied of [["c"], ["e"]]) {
				const { end } = await open(runtime, { denied, hooks, loads: false });
				const [t, u] = [Object.freeze(api.b.give()), Object.freeze(api.b.give())];
				for (const pair of [
					[t, u],
					[u, t],
					[t, t]
				]) {
					const out = {};
					const before = Promise.all(pair);
					api.c.act("read", t, out, "read");
					api.c.act("await", t, out, "own");
					const after = Promise.all(pair);
					answers[runtime].push(await before, await after, await out.own);
				}
				await end();
			}
		}
		expect(answers.live).toEqual(answers.async);
	});
});
