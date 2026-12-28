/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-awaiter.test.vitest.mjs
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

/**
 * @fileoverview Who the `then` of a hand-written thenable, and a callback it queues, are held to on the live runtime
 * (#1369): the call awaiting it and the module that wrote it.
 *
 * @description
 * docs/PERMISSIONS.md, "One of several calls" and "A flow no call waits for". `b` writes the thenable, `a` or the host
 * awaits it, and `c` is another module.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-awaiter
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1369_awaiter");
const DENIED = "PERMISSION_DENIED";
const ROUTES = ["direct", "microtask", "timeout", "nextTick"];

describe.each(["eager", "lazy"])("who a thenable's then is held to (#1369): %s, live", (mode) => {
	let api = null;
	let release = null;
	let waiting = null;

	afterEach(async () => {
		release?.();
		await waiting;
		await api?.shutdown();
		api = release = waiting = null;
		delete globalThis.awaiterLeft;
		delete globalThis.awaiterStarted;
		delete globalThis.awaiterGate;
	});

	/**
	 * Load the fixture api with every module allowed but some.
	 * @param {string[]|null} denied - The modules that may not read `v`; null for permissions off.
	 * @param {boolean} [hooks] - Whether hooks are on.
	 * @param {string} [runtime] - The runtime.
	 * @param {string} [target] - What the denied modules may not reach.
	 * @returns {Promise<void>}
	 */
	async function load(denied, hooks = false, runtime = "live", target = "v.**") {
		const rules = (denied ?? []).map((name) => ({ caller: name + ".**", target, effect: "deny" }));
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			hook: { enabled: hooks },
			...(denied ? { permissions: { policy: "allow", rules } } : {})
		});
		await api.v.read();
		await api.c.hold();
	}

	/**
	 * Leave a call of `c` waiting until the row ends.
	 * @returns {void}
	 */
	function keepWaiting() {
		waiting = api.c.hold(new Promise((resolve) => (release = resolve)));
	}

	// docs/PERMISSIONS.md, on code supplied to a leaf: "The target sees the supplier in `metadata.caller()`".
	it.each(ROUTES)("`caller()` names the module that wrote then, its supplier, whoever awaits: %s", async (route) => {
		await load([]);
		expect(await api.a.go("who", route)).toBe("b.give");
		expect(await api.a.inRun("who", route)).toBe("b.give");
	});

	// With permissions off, as the async runtime answers: the function awaiting.
	it.each(ROUTES)("with permissions off, `caller()` names the function awaiting, in a run() of its own too: %s", async (route) => {
		await load(null);
		expect(await api.a.go("who", route)).toBe("a.go");
		expect(await api.a.inRun("who", route)).toBe("a.inRun");
	});

	// Permissions on, live: the host's await is told as `then` is read, so what a call handed the host is a view.
	describe.each([false, true])("what a call hands the host, hooks %s", (hooks) => {
		/**
		 * Load the fixture api, with a hook on the call when hooks are on.
		 * @param {string[]} denied - The modules that may not read `v`.
		 * @returns {Promise<void>}
		 */
		async function loadHooked(denied) {
			await load(denied, hooks);
			await api.b.leave("read", "direct");
			if (hooks) api.slothlet.hook.on("b.*:after", () => {});
		}

		it.each(ROUTES)("the host awaiting it is held to the module that wrote then alone: %s", async (route) => {
			await loadHooked(["a", "c"]);
			expect(await api.b.give("read", route)).toBe("s3cret");
			expect(await Promise.resolve(api.b.give("read", route))).toBe("s3cret");
			expect(await Promise.all([api.b.give("read", route)])).toEqual(["s3cret"]);
			expect(await (async () => api.b.give("read", route))()).toBe("s3cret");
			expect(await api.slothlet.context.run({ user: "host" }, async () => await api.b.give("read", route))).toBe("s3cret");
		});

		it("the module that wrote then is still held to its own rules", async () => {
			await loadHooked(["b"]);
			expect(await api.b.give("read", "direct")).toBe(DENIED);
		});

		it.each(["outside", "in the host's run"])("a flow a module let go of stays the module's when it awaits one: %s", async (where) => {
			await loadHooked(["c"]);
			const within = (fn) => (where === "outside" ? fn() : api.slothlet.context.run({ user: "host" }, fn));
			expect(
				await within(async () => {
					await null;
					api.c.letGo("read", "direct");
					return await globalThis.awaiterStarted;
				})
			).toBe(DENIED);
			expect(
				await within(async () => {
					await null;
					api.c.letGoWith(api.b.give("read", "direct"));
					return await globalThis.awaiterStarted;
				})
			).toBe(DENIED);
		});

		it.each([
			[[], "s3cret"],
			[["a"], "s3cret"],
			[["b"], DENIED],
			[["c"], DENIED]
		])("a flow a file's load started is the file's module's, as on the async runtime, with %j denied: %s", async (denied, expected) => {
			let open;
			globalThis.awaiterGate = new Promise((resolve) => (open = resolve));
			await loadHooked(denied);
			expect(await new Promise((done) => open({ thenable: api.b.give("read", "direct"), done }))).toBe(expected);
		});

		it("it reads and is used as the object is in plain JS", async () => {
			await loadHooked([]);
			const made = api.b.made();
			expect(Object.keys(made)).toEqual(["count"]);
			expect(api.b.isMade(made)).toBe(true);
			expect(made.secret()).toBe("private");
			expect(made.chain()).toBe(made);
			made.count = 5;
			expect(api.b.madeCount()).toBe(5);
			expect(await made).toBe(5);
			expect(await made).toBe(5);
			expect(await Promise.resolve(made)).toBe(5);
		});

		it("one whose then is fixed, before or after the hand-out, is held the same way", async () => {
			await loadHooked(["a", "c"]);
			expect(await api.b.frozen("read", "direct")).toBe("s3cret");
			const made = api.b.give("read", "direct");
			Object.freeze(made);
			expect(await made).toBe("s3cret");
			expect(await made).toBe("s3cret");
			const handed = Object.freeze(api.b.give("read", "direct"));
			await handed;
			api.c.letGoWith(handed);
			expect(await globalThis.awaiterStarted).toBe(DENIED);
		});

		it.each(ROUTES)("a callback queued in a flow a module let go of stays the module's: %s", async (route) => {
			await loadHooked(["c"]);
			api.c.letGo("read", route);
			expect(await globalThis.awaiterStarted).toBe(DENIED);
			await api.b.leave("read", route);
			api.c.start();
			expect(await globalThis.awaiterStarted).toBe(DENIED);
		});

		it.each(ROUTES)("the module that let go of the flow being allowed does not answer for the one that wrote then: %s", async (route) => {
			await loadHooked(["b"]);
			api.c.letGo("read", route);
			expect(await globalThis.awaiterStarted).toBe(DENIED);
		});

		it.each(ROUTES)("both allowed, a flow a module let go of is answered: %s", async (route) => {
			await loadHooked([]);
			api.c.letGo("read", route);
			expect(await globalThis.awaiterStarted).toBe("s3cret");
		});
	});

	// docs/PERMISSIONS.md, "A flow no call waits for": "a flow a module started stays held to that module (and to its
	// definer) whoever awaits it later", "as the async runtime's store has it". `b` writes the thenable and `c` starts the
	// flow, so what `a` may do says nothing about it.
	describe.each([false, true])("a flow a module started and let go of, hooks %s", (hooks) => {
		const STARTS = {
			"its own call": { held: ["b", "c"], start: () => api.c.letGo("read", "direct") },
			"its own call, b froze what it returns": { held: ["b", "c"], start: () => api.c.letGo("read", "direct", "frozen") },
			"its own call, with no await before it": { held: ["b", "c"], start: () => api.c.letGoAtOnce("read", "direct") },
			"a function of the host's": {
				held: ["b", "c"],
				start: () =>
					api.c.letGoHost(async () => {
						await null;
						return await api.b.give("read", "direct");
					})
			},
			"a function of the host's, with no await before it": {
				held: ["b", "c"],
				start: () => api.c.letGoHost(async () => await api.b.give("read", "direct"))
			},
			"a thenable left on globalThis": { held: ["b", "c"], start: () => api.c.start() },
			"a call with a ceiling": { held: ["b", "c", "d"], start: () => api.d.letGoThroughC("read", "direct") }
		};
		const rows = Object.keys(STARTS)
			.flatMap((name) => [[], ["a"], ["b"], ["c"], ["d"]].map((denied) => ({ name, denied })))
			.filter(
				// With hooks on, a flow a module let go of is refused when it awaits a frozen object, also where only a module with no
				// part in it is denied, whether or not the call handed out a view. Those cells say nothing about `then`, so they are left out.
				({ name, denied }) => !hooks || !name.includes("froze") || !["a", "d"].includes(denied[0])
			);

		it.each(rows)("$name, with $denied denied: as the async runtime answers", async ({ name, denied }) => {
			const { held, start } = STARTS[name];
			const answers = {};
			for (const runtime of ["async", "live"]) {
				await load(denied, hooks, runtime);
				await api.b.leave("read", "direct");
				if (hooks) api.slothlet.hook.on("b.*:after", () => {});
				await start();
				answers[runtime] = [await globalThis.awaiterStarted];
				answers[runtime].push(
					await api.slothlet.context.run({ user: "host" }, async () => {
						await null;
						await start();
						return await globalThis.awaiterStarted;
					})
				);
				await api.shutdown();
				api = null;
			}
			const expected = held.some((module) => denied.includes(module)) ? DENIED : "s3cret";
			expect(answers).toEqual({ async: [expected, expected], live: [expected, expected] });
		});
	});

	// docs/PERMISSIONS.md, "A flow no call waits for": "A returned thenable's `then` is held to whoever started the flow
	// awaiting it and to the module that wrote it", for all it does.
	describe.each([false, true])("what then does after its own await, hooks %s", (hooks) => {
		const CELLS = [
			["read", "v.**", "s3cret"],
			["value", "v.**", "s3cret"],
			["write", "made", "wrote"],
			["rule", "slothlet.**", "added"],
			["add", "slothlet.**", "added"]
		].flatMap(([op, target, answer]) => ["afterAwait", "afterTwo", "afterTimeout"].map((route) => ({ op, target, answer, route })));

		it.each(CELLS)("$op, $route: held to who started the flow and to who wrote then", async ({ op, target, answer, route }) => {
			const answers = { async: {}, live: {} };
			for (const runtime of ["async", "live"]) {
				for (const denied of ["nobody", "a", "b", "c", "d"]) {
					await load(denied === "nobody" ? [] : [denied], hooks, runtime, target);
					api.c.letGo(op, route);
					answers[runtime][denied] = await globalThis.awaiterStarted;
					if (op === "add") expect(api.late !== undefined).toBe(answers[runtime][denied] === "added");
					if (op === "write") expect(api.made !== undefined).toBe(answers[runtime][denied] === "wrote");
					await api.shutdown();
					api = null;
				}
			}
			const expected = { nobody: answer, a: answer, b: DENIED, c: DENIED, d: answer };
			expect(answers).toEqual({ async: expected, live: expected });
		});

		it.each(["afterAwait", "afterTwo", "afterTimeout"])("with permissions off, it may do all of it: %s", async (route) => {
			await load(null, hooks);
			api.c.letGo("rule", route);
			expect(await globalThis.awaiterStarted).toBe("added");
			expect(await api.a.go("rule", route)).toBe("added");
			// `c` waits for the thenable itself.
			const answers = [];
			for (const op of ["read", "value", "write", "rule", "add"]) answers.push(await api.c.withCb(op, route, () => {}));
			expect(answers).toEqual(["s3cret", "s3cret", "wrote", "added", "added"]);
		});

		it.each(["afterAwait", "afterTwo", "afterTimeout"])(
			"a call that waits for it holds it, beside another waiting call: %s",
			async (route) => {
				const answers = {};
				for (const denied of ["nobody", "a", "b", "c"]) {
					await load(denied === "nobody" ? [] : [denied], hooks, "live", "slothlet.**");
					keepWaiting();
					answers[denied] = await api.a.go("rule", route);
					release();
					await api.shutdown();
					api = null;
				}
				expect(answers).toEqual({ nobody: "added", a: DENIED, b: DENIED, c: "added" });
			}
		);
	});

	// The same section's "as the async runtime's store has it": the store carries the call the code was handed to, and the
	// calls that handed it down, into whatever that code registers.
	describe.each([false, true])("a flow started by code a module handed over, hooks %s", (hooks) => {
		const HANDED = { "c runs it": ["runs", ["b", "c", "d"]], "c hands it on to e": ["passOn", ["b", "c", "d", "e"]] };
		const rows = Object.keys(HANDED).flatMap((name) => ["at once", "timer", "microtask", "listener", "then"].map((how) => ({ name, how })));

		it.each(rows)("$name, from: $how, answers as the async runtime does", async ({ name, how }) => {
			const [to, held] = HANDED[name];
			const answers = { async: {}, live: {} };
			for (const runtime of ["async", "live"]) {
				for (const denied of ["nobody", "a", "b", "c", "d", "e"]) {
					await load(denied === "nobody" ? [] : [denied], hooks, runtime);
					if (hooks) api.slothlet.hook.on("b.*:after", () => {});
					await api.d.handOver(to, how);
					globalThis.awaiterEmitter?.emit("go");
					delete globalThis.awaiterEmitter;
					answers[runtime][denied] = await globalThis.awaiterStarted;
					await api.shutdown();
					api = null;
				}
			}
			const expected = Object.fromEntries(
				["nobody", "a", "b", "c", "d", "e"].map((denied) => [denied, held.includes(denied) ? DENIED : "s3cret"])
			);
			expect(answers).toEqual({ async: expected, live: expected });
		});
	});

	describe.each([false, true])("who starts the flow, hooks %s", (hooks) => {
		const give = () => api.b.give("read", "direct");
		const STARTS = {
			"a run() a module opened": [["b", "c"], () => api.c.runLetGo("read", "direct")],
			"a run() a module opened, with no await before it": [["b", "c"], () => api.c.runAtOnce("read", "direct")],
			"a flow let go of inside a module's run()": [["b", "c"], () => api.c.detachedInRun("read", "direct")],
			"a run() awaiting what was left": [["b", "c"], async () => (await api.b.leave("read", "direct"), await api.c.startInRun())],
			"a Node callback of a module's": [["b", "c"], () => api.c.fsThen("read", "direct")],
			"a Node callback of a module's, after an await": [["b", "c"], () => api.c.fsLate("read", "direct")],
			"a module's timer": [["b", "c"], () => api.c.timerWith(give())],
			"a call another module made": [["b", "c", "e"], () => void (globalThis.awaiterStarted = api.e.callsC("read", "direct"))],
			"a module awaiting a promise older than the instance": [["b", "c"], () => api.c.oldGive("read", "direct")],
			"the host awaiting a promise older than the instance": [
				["b"],
				() => void (globalThis.awaiterStarted = globalThis.awaiterOld.then(async () => await give()))
			],
			"the host's timer": [
				["b"],
				() => void (globalThis.awaiterStarted = new Promise((resolve) => setTimeout(async () => resolve(await give()), 0)))
			]
		};

		it.each(Object.keys(STARTS))("%s: held to who started it and to who wrote then, outside and in the host's run", async (name) => {
			const [held, start] = STARTS[name];
			const answers = {};
			const expected = {};
			for (const denied of ["nobody", "a", "b", "c", "d", "e"]) {
				globalThis.awaiterOld = Promise.resolve();
				await load(denied === "nobody" ? [] : [denied], hooks);
				if (hooks) api.slothlet.hook.on("b.*:after", () => {});
				await start();
				answers[denied] = [await globalThis.awaiterStarted];
				answers[denied].push(
					await api.slothlet.context.run({ user: "host" }, async () => {
						await null;
						await start();
						return await globalThis.awaiterStarted;
					})
				);
				await api.shutdown();
				api = null;
				const answer = held.includes(denied) ? DENIED : "s3cret";
				expected[denied] = [answer, answer];
			}
			delete globalThis.awaiterOld;
			expect(answers).toEqual(expected);
		});

		it("the host's flow begun before the instance: held to who wrote then", async () => {
			const answers = {};
			for (const denied of ["nobody", "a", "b", "c", "d", "e"]) {
				let go;
				const early = (async () => {
					await new Promise((resolve) => (go = resolve));
					return await give();
				})();
				await load(denied === "nobody" ? [] : [denied], hooks);
				if (hooks) api.slothlet.hook.on("b.*:after", () => {});
				go();
				answers[denied] = await early;
				await api.shutdown();
				api = null;
			}
			expect(answers).toEqual({ nobody: "s3cret", a: "s3cret", b: DENIED, c: "s3cret", d: "s3cret", e: "s3cret" });
		});
	});

	describe.each(ROUTES)("%s", (route) => {
		it("inside a call, the call awaiting has to be allowed too", async () => {
			await load(["a"]);
			expect(await api.a.go("read", route)).toBe(DENIED);
		});

		it("inside a call, the module that wrote then has to be allowed too", async () => {
			await load(["b"]);
			expect(await api.a.go("read", route)).toBe(DENIED);
		});

		it("inside a call, it answers when both are allowed", async () => {
			await load(["c"]);
			expect(await api.a.go("read", route)).toBe("s3cret");
		});

		it("a thenable no call returned is held to the call awaiting, with another call waiting", async () => {
			await load(["a"]);
			await api.b.leave("read", route);
			keepWaiting();
			expect(await api.a.left()).toBe(DENIED);
		});

		// The promise hooks' record names the call awaiting, so the other one that waits has no say.
		it("with another call waiting that is denied, it is held to the call awaiting alone", async () => {
			await load(["c"]);
			keepWaiting();
			expect(await api.a.go("read", route)).toBe("s3cret");
		});

		it("with permissions off, it may change the instance", async () => {
			await load(null);
			expect(await api.a.go("rule", route)).toBe("added");
		});

		it("the host awaiting it is held to the module that wrote then alone", async () => {
			await load(["a", "c"]);
			await api.b.leave("read", route);
			expect(await (async () => await globalThis.awaiterLeft)()).toBe("s3cret");
			expect(await api.slothlet.context.run({ user: "host" }, async () => await globalThis.awaiterLeft)).toBe("s3cret");
			expect(
				await api.slothlet.context.run({ user: "host" }, async () => {
					await null;
					return await globalThis.awaiterLeft;
				})
			).toBe("s3cret");
		});

		it.each(route === "direct" ? ["start", "startInRun"] : ["startInRun"])(
			"a flow a module started in the host's open run stays the module's: %s",
			async (name) => {
				await load(["c"]);
				await api.b.leave("read", route);
				expect(
					await api.slothlet.context.run({ user: "host" }, async () => {
						await null;
						await api.c[name]();
						return await globalThis.awaiterStarted;
					})
				).toBe(DENIED);
			}
		);
	});
});
