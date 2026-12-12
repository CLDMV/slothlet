/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/returned-thenable-then-reads.test.vitest.mjs
 *	@Date: 2026-12-11T22:06:48-08:00 (1797055608)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:57:50-08:00 (1797065870)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A returned thenable's `then` is read as often as plain JavaScript reads it (#1341).
 *
 * @description
 * A leaf returns a thenable whose `then` is a getter that counts its reads; the caller awaits the call. Plain
 * JavaScript reads `then` once for that await, and every read runs the getter, so the count is observable. The rows
 * assert the plain-JS count (1) literally — eager and lazy, the async and live runtime, the call awaited directly,
 * through an async function's return chain, from an async leaf that returns another leaf's thenable, and with before,
 * after, always and error hooks on the path. The issue's snippet with the counter inside `give.mjs` is held to the
 * same count through a second export. Further rows hold the settle to the first answer a getter that answers twice
 * gives, the rejection a throwing getter raises to plain JS's, and `this` inside `then` to the thenable, and hold
 * hooked calls (around, async before, async after) to their wrapper twins. A Promise subclass isn't covered here.
 * Reported on next after #1326: next read it twice where plain JS reads it once, so the count rows fail until the
 * reads match.
 * @module tests/vitests/suites/proxies/returned-thenable-then-reads
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "returned-thenable-then-reads-base");

const STAMP = "2026-12-12T00:00:00-08:00 (1797062400)";

const HEADER = (name) =>
	[
		"/**",
		" *",
		" *\t@Project: @cldmv/slothlet",
		` *\t@Filename: tmp/returned-thenable-then-reads-base/${name}`,
		` *\t@Date: ${STAMP}`,
		" *\t@Author: Nate Corcoran <CLDMV>",
		" *\t@Email: <Shinrai@users.noreply.github.com>",
		" *\t-----",
		" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
		` *\t@Last modified time: ${STAMP}`,
		" *\t-----",
		" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
		" *",
		" */",
		""
	].join("\n");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "a"), { recursive: true });
	// The count and the traces live in a leaf of their own and are reached through `self`: a leaf may not import
	// another file of the tree (MODULE_LEAF_IMPORT_REFUSED) — the cross-leaf channel is `self.a.state`.
	writeFileSync(
		path.join(BASE, "a", "state.mjs"),
		[
			HEADER("a/state.mjs"),
			"/** The reads and the event order the rows share through the state leaf. */",
			"const state = { reads: 0, traces: [], order: [] };",
			"",
			"export default state;",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "count.mjs"),
		[
			HEADER("a/count.mjs"),
			"/** The leaf whose returned thenable counts every read of its `then`, with the read's stack. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"const thenable = {",
			"\tget then() {",
			"\t\tself.a.state.reads++;",
			"\t\tself.a.state.traces.push(new Error().stack);",
			"\t\treturn (resolve) => resolve(1);",
			"\t}",
			"};",
			"",
			"export function count() {",
			"\treturn thenable;",
			"}",
			""
		].join("\n")
	);
	// The issue's snippet, unchanged, with the counter inside `give.mjs` and a second export to read it back: the
	// snippet row holds this leaf to plain JS's count.
	writeFileSync(
		path.join(BASE, "a", "give.mjs"),
		[
			HEADER("a/give.mjs"),
			"/** The issue's snippet: the counter lives here, and `readCount` reads it back. */",
			"let reads = 0;",
			"const thenable = { get then() { reads++; return (r) => r(1); } };",
			"",
			"export function give() {",
			"\treturn thenable;",
			"}",
			"",
			"export function readCount() {",
			"\treturn reads;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "chain.mjs"),
		[
			HEADER("a/chain.mjs"),
			"/** The async leaf that returns another leaf's thenable — the issue's highest counts were there. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"export async function chain() {",
			"\treturn self.a.count();",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "flip.mjs"),
		[
			HEADER("a/flip.mjs"),
			"/** The leaf whose thenable answers a function the first read and something else the second. */",
			"const answers = [(resolve) => resolve('first'), 'not a function'];",
			"let n = 0;",
			"const thenable = {",
			"\tget then() {",
			"\t\treturn answers[n++];",
			"\t}",
			"};",
			"",
			"export function flip() {",
			"\treturn thenable;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "boom.mjs"),
		[
			HEADER("a/boom.mjs"),
			"/** The leaf whose thenable's `then` getter throws, as the comparison row's plain twin does. */",
			"export function boom() {",
			"\treturn {",
			"\t\tget then() {",
			'\t\t\tthrow new Error("boom from the getter");',
			"\t\t}",
			"\t};",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "order.mjs"),
		[
			HEADER("a/order.mjs"),
			"/** The leaf whose thenable logs the order its `then` is read and called in, and queues a microtask at the read. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"const thenable = {",
			"\tget then() {",
			"\t\tself.a.state.order.push('read');",
			"\t\tqueueMicrotask(() => self.a.state.order.push('microtask'));",
			"\t\treturn (resolve) => {",
			"\t\t\tself.a.state.order.push('then');",
			"\t\t\tresolve(1);",
			"\t\t};",
			"\t}",
			"};",
			"",
			"export function order() {",
			"\treturn thenable;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "throwing.mjs"),
		[
			HEADER("a/throwing.mjs"),
			"/** The leaf whose thenable's `then` logs the order and throws when it is called. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"const thenable = {",
			"\tget then() {",
			"\t\tself.a.state.order.push('read');",
			"\t\tqueueMicrotask(() => self.a.state.order.push('microtask'));",
			"\t\treturn () => {",
			"\t\t\tself.a.state.order.push('then');",
			'\t\t\tthrow new Error("throwing then");',
			"\t\t};",
			"\t}",
			"};",
			"",
			"export function throwing() {",
			"\treturn thenable;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "a", "thisy.mjs"),
		[
			HEADER("a/thisy.mjs"),
			"/** The leaf whose thenable records what `this` is inside its `then`, through the state leaf. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"const thenable = {",
			"\tthen(resolve) {",
			"\t\tself.a.state.thisEq = this === thenable;",
			"\t\tself.a.state.thisType = typeof this;",
			"\t\tself.a.state.thisStr = String(this);",
			"\t\tthenable.thisWasType = typeof this;",
			"\t\tthenable.thisWasStr = String(this);",
			"		return resolve('ok');",
			"\t}",
			"};",
			"",
			"export function thisy() {",
			"\treturn thenable;",
			"}",
			"",
			"export function thisTarget() {",
			"\treturn thenable;",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
});

/** The count plain JavaScript reaches: the rows hold the api to it. */
const PLAIN_READS = 1;

describe("as plain JavaScript does", () => {
	it("awaiting a thenable reads its then once", async () => {
		let reads = 0;
		const thenable = {
			get then() {
				reads++;
				return (resolve) => resolve(1);
			}
		};
		const settled = await thenable;
		expect(settled).toBe(1);
		expect(reads).toBe(PLAIN_READS);
	});
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a leaf's returned thenable has its then read as plain JS reads it — $mode/$runtime", ({ mode, runtime }) => {
	/** The instance under test. @type {object|null} */
	let api = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown();
		api = null;
	});

	const load = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		return api;
	};

	// A loader for the rows that put hooks on the path: hooks are off by default, so the row asserts the hooks it
	// registered actually ran.
	const loadHooked = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, hook: { enabled: true } });
		return api;
	};

	it("the call awaited directly reads then once", async () => {
		const instance = await load();
		const state = instance.a.state;
		state.reads = 0;
		state.traces.length = 0;
		await instance.a.count();
		// A failing row carries every read's stack, so the extra reads' sources are in the failure itself (#1341).
		expect(state.reads, `reads=${state.reads}\n${state.traces.map((t, i) => `--- read ${i + 1} ---\n${t}`).join("\n")}`).toBe(PLAIN_READS);
	});

	it("the call's result awaited through an async function's return chain reads then once", async () => {
		const instance = await load();
		const state = instance.a.state;
		state.reads = 0;
		state.traces.length = 0;
		const awaited = async () => instance.a.count();
		await awaited();
		expect(state.reads, `reads=${state.reads}\n${state.traces.map((t, i) => `--- read ${i + 1} ---\n${t}`).join("\n")}`).toBe(PLAIN_READS);
	});

	it("an async leaf returning another leaf's thenable reads then once (the issue's chain shape)", async () => {
		const instance = await load();
		const state = instance.a.state;
		state.reads = 0;
		state.traces.length = 0;
		await instance.a.chain();
		expect(state.reads, `reads=${state.reads}\n${state.traces.map((t, i) => `--- read ${i + 1} ---\n${t}`).join("\n")}`).toBe(PLAIN_READS);
	});

	it("with before, after, always and error hooks on the path reads then once", async () => {
		const instance = await loadHooked();
		const state = instance.a.state;
		state.reads = 0;
		state.traces.length = 0;
		const ran = { before: 0, after: 0, always: 0, error: 0 };
		instance.slothlet.hook.on("a.count:before", () => {
			ran.before++;
		});
		instance.slothlet.hook.on("a.count:after", () => {
			ran.after++;
		});
		instance.slothlet.hook.on("a.count:always", () => {
			ran.always++;
		});
		instance.slothlet.hook.on("a.count:error", () => {
			ran.error++;
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		// The hooks took effect: each of them ran, the error hook never (the call settled).
		expect(ran).toEqual({ before: 1, after: 1, always: 1, error: 0 });
		expect(state.reads, `reads=${state.reads}\n${state.traces.map((t, i) => `--- read ${i + 1} ---\n${t}`).join("\n")}`).toBe(PLAIN_READS);
	});

	it("the issue's snippet, counter inside give.mjs, reads then once", async () => {
		const instance = await load();
		await instance.a.give.give();
		// The snippet's counter read back through the second export: plain JS reaches 1 here.
		expect(instance.a.give.readCount()).toBe(PLAIN_READS);
	});

	it("a then getter answering a function first and something else second settles with the first answer", async () => {
		const instance = await load();
		const settled = await instance.a.flip();
		// The first answer is the one used: the settle reacts to the function the first read returned.
		expect(settled).toBe("first");
	});

	it("a then getter that throws rejects the await as plain JS's does", async () => {
		const instance = await load();
		let twin = null;
		try {
			await {
				get then() {
					throw new Error("boom from the getter");
				}
			};
		} catch (error) {
			twin = error;
		}
		expect(twin?.message).toBe("boom from the getter");
		let thrown = null;
		try {
			await instance.a.boom();
		} catch (error) {
			thrown = error;
		}
		// Held to the plain-JS twin: the getter's throw rejects the await with the same error.
		expect(thrown?.message, `thrown=${thrown && thrown.message}`).toBe("boom from the getter");
	});

	it("this inside then is the thenable, as plain JS calls it", async () => {
		const instance = await load();
		const settled = await instance.a.thisy.thisy();
		expect(settled).toBe("ok");
		// What it is today, reached through the state leaf (a property the module adds to its own thenable after the
		// call is not visible through the wrapper the caller got): `this` inside `then` is the thenable itself, as
		// plain JS's await calls it.
		expect(instance.a.state.thisEq).toBe(true);
	});
});

describe("hooked calls, held to their wrapper twins — eager/async", () => {
	/** The instance under test. @type {object|null} */
	let api = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown();
		api = null;
	});

	// A loader for the rows that put hooks on the path: hooks are off by default, so the row asserts the hooks it
	// registered actually ran.
	const loadHooked = async () => {
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, hook: { enabled: true } });
		return api;
	};

	const reset = (instance) => {
		const state = instance.a.state;
		state.reads = 0;
		state.traces.length = 0;
		return state;
	};

	const tracesOf = (state) => state.traces.map((t, i) => `--- read ${i + 1} ---\n${t}`).join("\n");

	it("with an around hook reads then as the wrapper twin does", async () => {
		const instance = await loadHooked();
		let twinReads = 0;
		const twinThenable = {
			get then() {
				twinReads++;
				return (resolve) => resolve(1);
			}
		};
		const twinSettled = await (({ next }) => next())({ next: () => twinThenable });
		expect(twinSettled).toBe(1);
		const state = reset(instance);
		let aroundRan = 0;
		instance.slothlet.hook.on("a.count:around", ({ next }) => {
			aroundRan++;
			return next();
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		expect(aroundRan).toBe(1);
		expect(state.reads, `twin=${twinReads} reads=${state.reads}\n${tracesOf(state)}`).toBe(twinReads);
	});

	it("with an around hook deriving from next's result reads then as the wrapper twin does", async () => {
		const instance = await loadHooked();
		let twinReads = 0;
		const twinThenable = {
			get then() {
				twinReads++;
				return (resolve) => resolve(1);
			}
		};
		// The twin: the wrapper calls the function and derives from its result with then, as the hook does.
		const twin = ({ next }) => next().then((value) => value);
		const twinSettled = await twin({ next: () => twinThenable });
		expect(twinSettled).toBe(1);
		const state = reset(instance);
		let aroundRan = 0;
		instance.slothlet.hook.on("a.count:around", ({ next }) => {
			aroundRan++;
			return next().then((value) => value);
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		expect(aroundRan).toBe(1);
		expect(state.reads, `twin=${twinReads} reads=${state.reads}\n${tracesOf(state)}`).toBe(twinReads);
	});

	it("with an async around hook reads then as the wrapper twin does", async () => {
		const instance = await loadHooked();
		let twinReads = 0;
		const twinThenable = {
			get then() {
				twinReads++;
				return (resolve) => resolve(1);
			}
		};
		const twin = async ({ next }) => next();
		const twinSettled = await twin({ next: () => twinThenable });
		expect(twinSettled).toBe(1);
		const state = reset(instance);
		let aroundRan = 0;
		instance.slothlet.hook.on("a.count:around", async ({ next }) => {
			aroundRan++;
			return next();
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		expect(aroundRan).toBe(1);
		expect(state.reads, `twin=${twinReads} reads=${state.reads}\n${tracesOf(state)}`).toBe(twinReads);
	});

	it("with an async before hook alone reads then as the wrapper twin does", async () => {
		const instance = await loadHooked();
		let beforeRan = 0;
		let twinReads = 0;
		const twinThenable = {
			get then() {
				twinReads++;
				return (resolve) => resolve(1);
			}
		};
		const before = async () => {};
		const twin = async () => {
			await before();
			return twinThenable;
		};
		const twinSettled = await twin();
		expect(twinSettled).toBe(1);
		const state = reset(instance);
		instance.slothlet.hook.on("a.count:before", async () => {
			beforeRan++;
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		expect(beforeRan).toBe(1);
		expect(state.reads, `twin=${twinReads} reads=${state.reads}\n${tracesOf(state)}`).toBe(twinReads);
	});

	it("with an async after hook alone reads then as the wrapper twin does", async () => {
		const instance = await loadHooked();
		let afterRan = 0;
		let twinReads = 0;
		const twinThenable = {
			get then() {
				twinReads++;
				return (resolve) => resolve(1);
			}
		};
		const after = async () => {};
		const twin = async () => {
			const result = twinThenable;
			await after(result);
			return result;
		};
		const twinSettled = await twin();
		expect(twinSettled).toBe(1);
		const state = reset(instance);
		instance.slothlet.hook.on("a.count:after", async () => {
			afterRan++;
		});
		const settled = await instance.a.count();
		expect(settled).toBe(1);
		expect(afterRan).toBe(1);
		expect(state.reads, `twin=${twinReads} reads=${state.reads}\n${tracesOf(state)}`).toBe(twinReads);
	});
});

const ORDER_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ORDER_HOOKS = [
	{ name: "an async around hook", kind: "async-around" },
	{ name: "an async before hook", kind: "async-before" },
	{ name: "an async after hook", kind: "async-after" }
];

/**
 * The plain-JS twin of the hooked call: a wrapper that calls the function and hands on what it returns, the way each
 * hook kind wraps it. `ran` counts the twin's own hook-equivalent runs, so a row holds the instance's hook runs to
 * the twin's.
 * @param {string} kind - The hook kind the row stands for.
 * @param {() => *} impl - The call.
 * @param {{around: number, before: number, after: number}} ran - The twin's hook-run counters.
 * @returns {Promise<*>} What the twin's await settles with.
 */
const twinCall = async (kind, impl, ran) => {
	if (kind === "async-around") {
		ran.around++;
		return (async ({ next }) => next())({ next: impl });
	}
	const before = async () => {};
	const after = async () => {};
	if (kind === "async-before") {
		await before();
		ran.before++;
		return impl();
	}
	const result = impl();
	// The after stage sees the resolved value, as the pipeline's after hooks do: a thenable whose `then` throws
	// never delivers one, so the twin's after does not run either.
	const settled = await result;
	await after(settled);
	ran.after++;
	return settled;
};

describe.each(ORDER_CONFIGS)("the then is called in a later job than its read, as plain JS keeps — $mode/$runtime", ({ mode, runtime }) => {
	/** The instance under test. @type {object|null} */
	let api = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown();
		api = null;
	});

	const load = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, hook: { enabled: true } });
		return api;
	};

	// Hooks are off by default, so each row asserts the hook it registered ran — held to the twin's own count.
	const hookOn = (instance, leaf, kind, hookRan) => {
		const path = `a.${leaf}`;
		if (kind === "async-around")
			instance.slothlet.hook.on(`${path}:around`, async ({ next }) => {
				hookRan.around++;
				return next();
			});
		else if (kind === "async-before")
			instance.slothlet.hook.on(`${path}:before`, async () => {
				hookRan.before++;
			});
		else
			instance.slothlet.hook.on(`${path}:after`, async () => {
				hookRan.after++;
			});
	};

	it.each(ORDER_HOOKS)("$name: the thenable's order matches the wrapper twin's", async ({ kind }) => {
		// The twin: the wrapper awaits what the call returns, so the engine reads `then` at once and calls it in a
		// later job.
		const twinOrder = [];
		const twinThenable = {
			get then() {
				twinOrder.push("read");
				queueMicrotask(() => twinOrder.push("microtask"));
				return (resolve) => {
					twinOrder.push("then");
					resolve(1);
				};
			}
		};
		const twinRan = { around: 0, before: 0, after: 0 };
		const twinSettled = await twinCall(kind, () => twinThenable, twinRan);
		expect(twinSettled).toBe(1);
		expect(twinOrder).toEqual(["read", "microtask", "then"]);
		const instance = await load();
		const state = instance.a.state;
		state.order = [];
		const hookRan = { around: 0, before: 0, after: 0 };
		hookOn(instance, "order", kind, hookRan);
		const settled = await instance.a.order();
		expect(settled).toBe(1);
		const ranKey = kind === "async-around" ? "around" : kind === "async-before" ? "before" : "after";
		expect(hookRan[ranKey], `hookRan=${JSON.stringify(hookRan)}`).toBeGreaterThanOrEqual(1);
		expect(hookRan[ranKey]).toBe(twinRan[ranKey]);
		// In lazy mode the row's call is the file's first: the leaf has not loaded before it.
		expect(state.order, `order=${JSON.stringify(state.order)}`).toEqual(["read", "microtask", "then"]);
	});

	it.each(ORDER_HOOKS)("$name: two such thenables one after the other keep the twin's order", async ({ kind }) => {
		const twinOrder = [];
		const twinThenable = () => ({
			get then() {
				twinOrder.push("read");
				queueMicrotask(() => twinOrder.push("microtask"));
				return (resolve) => {
					twinOrder.push("then");
					resolve(1);
				};
			}
		});
		const twinRan = { around: 0, before: 0, after: 0 };
		await twinCall(kind, () => twinThenable(), twinRan);
		await twinCall(kind, () => twinThenable(), twinRan);
		expect(twinOrder).toEqual(["read", "microtask", "then", "read", "microtask", "then"]);
		const instance = await load();
		const state = instance.a.state;
		state.order = [];
		const hookRan = { around: 0, before: 0, after: 0 };
		hookOn(instance, "order", kind, hookRan);
		await instance.a.order();
		await instance.a.order();
		const ranKey = kind === "async-around" ? "around" : kind === "async-before" ? "before" : "after";
		expect(hookRan[ranKey], `hookRan=${JSON.stringify(hookRan)}`).toBeGreaterThanOrEqual(1);
		expect(hookRan[ranKey]).toBe(twinRan[ranKey]);
		expect(state.order, `order=${JSON.stringify(state.order)}`).toEqual(["read", "microtask", "then", "read", "microtask", "then"]);
	});

	it.each(ORDER_HOOKS)("$name: a then that throws when called rejects as the twin's does, in the twin's order", async ({ kind }) => {
		const twinOrder = [];
		const twinRan = { around: 0, before: 0, after: 0 };
		let twinThrown = null;
		try {
			await twinCall(
				kind,
				() => ({
					get then() {
						twinOrder.push("read");
						queueMicrotask(() => twinOrder.push("microtask"));
						return () => {
							twinOrder.push("then");
							throw new Error("throwing then");
						};
					}
				}),
				twinRan
			);
		} catch (error) {
			twinThrown = error;
		}
		expect(twinThrown?.message).toBe("throwing then");
		expect(twinOrder).toEqual(["read", "microtask", "then"]);
		const instance = await load();
		const state = instance.a.state;
		state.order = [];
		const hookRan = { around: 0, before: 0, after: 0 };
		hookOn(instance, "throwing", kind, hookRan);
		let thrown = null;
		try {
			await instance.a.throwing();
		} catch (error) {
			thrown = error;
		}
		const ranKey = kind === "async-around" ? "around" : kind === "async-before" ? "before" : "after";
		// The after stage sees the resolved value, which a throwing `then` never delivers — there the twin's own
		// count is 0, and the row asserts the instance's against it; every other case ran its hook at least once.
		expect(hookRan[ranKey], `hookRan=${JSON.stringify(hookRan)}`).toBeGreaterThanOrEqual(Math.min(1, twinRan[ranKey]));
		expect(hookRan[ranKey]).toBe(twinRan[ranKey]);
		// Held to the plain-JS twin: the same rejection, in the same order.
		expect(thrown?.message, `thrown=${thrown && thrown.message}`).toBe("throwing then");
		expect(state.order, `order=${JSON.stringify(state.order)}`).toEqual(["read", "microtask", "then"]);
	});
});
