/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-walk-window.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:33:53-08:00 (1797820433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1705 — the walk window of an `api.add` waits for what its calls were, not for what they return.
 *
 * @description
 * An add's walk queues the outbound calls of the module code its reads run through, and the window's close answers
 * for each of them: the call was applied — allowed, refused, or thrown at the call itself — and what its body returns
 * afterwards is the caller's own. So a trap that calls a leaf whose promise never settles does not hold the add, and a
 * leaf whose body rejects does not refuse it: eager's inline run of the same call neither waits for the body nor
 * refuses on it, and the rejection reports unhandled, as it does on next:
 *
 * - A call whose promise never settles is applied and released; the add mounts, and the instance keeps answering.
 * - A call whose body rejects — late, at once, or as an already-rejected promise — is applied and released; the add
 *   mounts, and the body's rejection reports unhandled.
 * - A call the rules refuse still refuses the add, and one that throws synchronously still refuses it with the throw.
 * - A maker's own reaction decides what a refusal is the maker's to record. A `.then` or a `.finally` without a
 *   catch does not keep the add from being refused — the refusal reaches a promise nobody reacted to — while a
 *   `.catch` attached at once, and an `await`, keep the add mounted. A catch attached later does not keep it from
 *   being refused either: the reactions are read when the refusal is known, not after. A `Promise.all` of the call
 *   passes the refusal on into its combined promise the way a `.then` without a rejection handler does, so it is
 *   the walk's own too, and the add refuses in every runtime. A `finally` that throws its own error leaves the
 *   add refused and the error reported, and a catch that rethrows keeps the add mounted and reports the rethrow —
 *   the same answers plain JavaScript gives, and the plain-JS twins of the shapes pin those.
 * - Two adds asked from timer callbacks, where no flow of the instance's is active, each get their own answer
 *   in both release orders, and two adds whose walks both make denied calls refuse each with its own call's
 *   denial.
 * - Two adds made by module code each get their own walk window: the one whose walk made the refused call refuses,
 *   and the other mounts, whoever's code made them and in whichever order they finish.
 * - A call its maker reacted to that the walk refused before its body ran neither keeps the add from being
 *   refused nor masks the walk's own refusal: the maker's reaction records its own, and the walk's refusal — a
 *   second call's — is the add's answer.
 *
 * @module tests/vitests/suites/permissions/lazy-add-walk-window
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");
const PAIR = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods-pair");
const REFUSED_DIR = path.resolve(PAIR, "refused.mjs");
const PLAIN_DIR = path.resolve(PAIR, "plain.mjs");
const DENIED = "PERMISSION_DENIED";

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
	delete globalThis.__walkShape;
	delete globalThis.__walkArmed;
	delete globalThis.__walkShot;
	delete globalThis.__walkHoldMaker;
	delete globalThis.__walkHoldActive;
	delete globalThis.__pairGateA;
	delete globalThis.__pairGateB;
	delete globalThis.__pairStartedA;
	delete globalThis.__pairStartedB;
	delete globalThis.__svcTaken;
	delete globalThis.__walkTriggerArmed;
	delete globalThis.__lazyAddRefusalGate;
	delete globalThis.__lazyAddRefusalGate2;
	delete globalThis.__lazyAddRefusalGateStarted;
	delete globalThis.__lazyAddRefusalGateStarted2;
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }) => {
	api = await slothlet({
		base: API,
		mode,
		runtime,
		silent: true,
		permissions: { policy: "allow", rules: [{ caller: "**", target: "secret.**", effect: "deny" }] }
	});
	globalThis.self = api;
};

// The calls the svc module's leaves recorded: a leaf whose call was applied has run.
const taken = () => globalThis.__svcTaken ?? [];

// The walk shape the walker module's trap makes for the read the add's walk does.
const arm = (shape, config) => {
	globalThis.__walkShape = shape;
	globalThis.__walkArmed = true;
	globalThis.__walkShot = false;
	// In lazy the adds of the maker rows start from module code: the reads their own path resolution
	// make run inside that call's application, before any walk window opens, and a call queued there is
	// nobody's to collect until its application happens to land in a window. Holding the trap through
	// the maker's own calls leaves the firing to the walk's own windowed read. Eager's inline run throws
	// at the call line inside the maker's application, which is its refusal.
	globalThis.__walkHoldMaker = config?.mode === "lazy";
};

// The add's answer, raced against a cut so a window that never closes fails the row instead of hanging it.
const answer = async (add, ms = 2000) => {
	const floats = [];
	const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
	process.on("unhandledRejection", onFloat);
	try {
		const settled = await Promise.race([
			add.then(
				(value) => ({ resolved: value }),
				(error) => ({ rejected: error })
			),
			new Promise((resolve) => setTimeout(() => resolve({ hung: true }), ms))
		]);
		// The queue drains on the engine's own turns; a rejection nothing awaited lands within a few.
		for (let turns = 0; turns < 10; turns++) await new Promise((settle) => setTimeout(settle, 0));
		return { ...settled, floats };
	} finally {
		process.off("unhandledRejection", onFloat);
	}
};

// Drives the adds of the shared-window rows: the plain add's module pauses at the gate the row holds,
// so its window stays open while the refused shape's walk runs. Eager loads the plain module with the
// gate already resolved — the adds simply run to their own answers there.
const holdPlainGate = (config) => {
	const gate = Promise.withResolvers();
	if (config.mode !== "lazy") gate.resolve();
	globalThis.__pairGateB = gate.promise;
	const paused = new Promise((resolve) => {
		globalThis.__pairStartedB = resolve;
	});
	return { gate, paused };
};

// The add's own answer, without racing: the rows await one add before they let the other's gate go.
const settled = (add) =>
	add.then(
		(value) => ({ resolved: value }),
		(error) => ({ rejected: error })
	);

// The lifecycle events the instance announces from the moment of the call, as `name@apiPath`.
const hearEvents = () => {
	const heard = [];
	for (const name of ["impl:created", "impl:changed", "impl:removed"]) {
		api.slothlet.lifecycle.on(name, (data) => heard.push(`${name}@${JSON.stringify(data?.apiPath ?? data?.path ?? data)}`));
	}
	return heard;
};

// Starts an add from a timer callback of the test's own, where no flow of the instance's is active: the add's
// walk runs exactly as a host call's does, with nothing of a module's context around it.
const fromTimer = (start) => new Promise((resolve) => setTimeout(() => resolve(start()), 0));

describe.each(MODES)("Permissions > a walk window waits for what its calls were > $name (#1705)", (config) => {
	it("a walk call whose promise never settles does not hold the add", async () => {
		await open(config);
		arm("forever", config);
		const { resolved, hung, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(hung).toBeUndefined();
		expect(typeof resolved).toBe("string");
		expect(taken()).toEqual(["forever"]);
		// The window is closed: the instance keeps answering, and nothing of the walk's own is left waiting.
		expect(await api.walker.probed.mod.hello()).toBe("hello");
		expect(floats).toEqual([]);
	});

	it("a walk call whose body rejects late is applied and released, and the rejection is the caller's", async () => {
		await open(config);
		arm("boomLate", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(rejected).toBeUndefined();
		expect(typeof resolved).toBe("string");
		expect(taken()).toEqual(["boomLate"]);
		// What the body returns later is the caller's own: the rejection reports unhandled, as it does on next.
		expect(floats).toEqual(["boom-late"]);
	});

	it("a walk call whose body rejects at once is applied and released, and the rejection is the caller's", async () => {
		await open(config);
		arm("boomNow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(rejected).toBeUndefined();
		expect(typeof resolved).toBe("string");
		expect(taken()).toEqual(["boomNow"]);
		expect(floats).toEqual(["boom-now"]);
	});

	it("a walk call that hands back an already-rejected promise is applied and released", async () => {
		await open(config);
		arm("rejectNow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(rejected).toBeUndefined();
		expect(typeof resolved).toBe("string");
		expect(taken()).toEqual(["rejectNow"]);
		expect(floats).toEqual(["reject-now"]);
	});

	it("a walk call the rules refuse still refuses the add", async () => {
		await open(config);
		arm("denied", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("walker");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(taken()).toEqual([]);
		expect(floats).toEqual([]);
	});

	it("a walk call that throws synchronously refuses the add with the throw", async () => {
		await open(config);
		arm("syncThrow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.message).toBe("sync-throw");
		expect(taken()).toEqual(["syncThrow"]);
		expect(floats).toEqual([]);
	});
});

describe.each(MODES)("Permissions > a maker's own reaction decides what a refusal is > $name (#1705)", (config) => {
	it("a .then without a catch does not keep the add from being refused, and nothing reports", async () => {
		await open(config);
		arm("then", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
	});

	it("a .finally without a catch does not keep the add from being refused, and nothing reports", async () => {
		await open(config);
		arm("finally", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
	});

	it("a chain of thens without a catch does not keep the add from being refused", async () => {
		await open(config);
		arm("chain", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
	});

	it("a .catch attached at once keeps the add mounted, and nothing reports", async () => {
		await open(config);
		arm("thenCatch", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		if (config.mode === "eager") {
			// Eager's inline run throws at the call line, so the maker's reaction never runs.
			expect(resolved).toBeUndefined();
			expect(rejected?.code).toBe(DENIED);
		} else {
			expect(rejected).toBeUndefined();
			expect(typeof resolved).toBe("string");
		}
		expect(floats).toEqual([]);
	});

	it("a catch attached later does not keep the add from being refused", async () => {
		await open(config);
		arm("lateCatch", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
	});

	it("a maker-held call the walk refused before its body ran neither keeps the add mounted nor masks the walk's refusal", async () => {
		await open(config);
		arm("reactedRefused", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		// The walk's own refusal is the add's answer: the maker-held call neither keeps the add mounted (as a
		// maker-held refusal alone would) nor masks the walk's own refusal — the maker's reaction records its
		// own, and the second call's refusal is what the add rejects with, so nothing reports.
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("walker");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(taken()).toEqual([]);
		expect(floats).toEqual([]);
	});

	it("a Promise.all of the call passes the refusal on into its combined promise, and the add is refused", async () => {
		await open(config);
		arm("all", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		// A combinator feeds its combined promise with the call's rejection the way a `.then` without a rejection
		// handler passes it on, so the refusal reaches a promise nobody reacted to and is the walk's own — eager's
		// inline run of the call throws into the walk, and lazy refuses with it. The combined promise itself is
		// the maker's discarded promise: the walk quiets the leaves its own reactions reached, and the combined
		// promise — which no reaction of the walk's is attached to — reports the denial the way plain JavaScript
		// reports a combined promise nothing awaited.
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual(config.mode === "eager" ? [] : [rejected.message]);
	});

	it("a .finally whose own promise never settles does not hold the add, and nothing reports", async () => {
		await open(config);
		arm("finallyHang", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		// The refusal passes through the `finally` to a promise nothing reacts to, so the walk refuses with it;
		// the maker's own promise is never waited on, and its never settling holds nothing.
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
	});

	it("a .catch whose own promise never settles keeps the add mounted, and nothing reports", async () => {
		await open(config);
		arm("catchHang", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		if (config.mode === "eager") {
			// Eager's inline run throws at the call line, so the maker's reaction never runs.
			expect(resolved).toBeUndefined();
			expect(rejected?.code).toBe(DENIED);
		} else {
			// The maker's reaction records the refusal, and nothing of the maker's is waited on.
			expect(rejected).toBeUndefined();
			expect(typeof resolved).toBe("string");
		}
		expect(floats).toEqual([]);
	});

	it("a .finally that throws its own error leaves the add refused and the error reported", async () => {
		await open(config);
		arm("finallyThrow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		// The refusal is the walk's own — it passes through the `finally` to a promise nobody reacted to — and
		// the error the maker's own `finally` threw is the maker's, reported the way plain JavaScript reports it.
		expect(resolved).toBeUndefined();
		expect(rejected?.code).toBe(DENIED);
		if (config.mode === "eager") {
			// Eager's inline run throws at the call line, so the `finally` never runs.
			expect(floats).toEqual([]);
		} else {
			expect(floats).toEqual(["finally-x"]);
		}
	});

	it("a .catch that rethrows keeps the add mounted and reports the rethrow", async () => {
		await open(config);
		arm("catchRethrow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		if (config.mode === "eager") {
			// Eager's inline run throws at the call line, so the maker's reaction never runs.
			expect(resolved).toBeUndefined();
			expect(rejected?.code).toBe(DENIED);
			expect(floats).toEqual([]);
		} else {
			// The maker's reaction records the refusal, and the error it threw is the maker's own, reported the
			// way plain JavaScript reports it.
			expect(rejected).toBeUndefined();
			expect(typeof resolved).toBe("string");
			expect(floats).toEqual(["catch-x"]);
		}
	});
});

describe("Permissions > the same reaction shapes in plain JavaScript > (#1705)", () => {
	// The shapes' plain-JS answers, on a bare rejected promise: the twin each row above answers as. A rejection
	// nothing awaits is seen here and now, through the process's own recorder and one engine checkpoint — the
	// turn where Node processes pending rejections — with no wall-clock wait.
	const twin = async (run) => {
		const floats = [];
		const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
		process.on("unhandledRejection", onFloat);
		try {
			run();
			await new Promise((settle) => setImmediate(settle));
			return floats;
		} finally {
			process.off("unhandledRejection", onFloat);
		}
	};

	it("a .finally without a catch passes the rejection on to a promise nothing reacts to", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void call.finally(() => {});
		});
		// The promise the `finally` derived rejects with the same reason and nobody reacts to it: this is the
		// shape the walk takes the refusal for, so nothing of the add's reports afterwards.
		expect(floats).toEqual(["plain-denied"]);
	});

	it("a .finally that throws its own error reports the error it threw", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void call.finally(() => {
				throw new Error("finally-x");
			});
		});
		expect(floats).toEqual(["finally-x"]);
	});

	it("a .catch that rethrows reports the error it threw", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void call.catch(() => {
				throw new Error("catch-x");
			});
		});
		expect(floats).toEqual(["catch-x"]);
	});

	it("a .finally whose own promise never settles reports nothing", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void call.finally(() => new Promise(() => {}));
		});
		expect(floats).toEqual([]);
	});

	it("a .catch whose own promise never settles reports nothing", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void call.catch(() => new Promise(() => {}));
		});
		expect(floats).toEqual([]);
	});

	it("a Promise.all of the call reports the combined promise's rejection", async () => {
		const floats = await twin(() => {
			const call = Promise.reject(new Error("plain-denied"));
			void Promise.all([call]);
		});
		expect(floats).toEqual(["plain-denied"]);
	});
});

describe.each(MODES)("Permissions > two adds each get their own walk window > $name (#1705)", (config) => {
	it("two adds made by one module: the one whose walk made the refused call refuses, and the other mounts", async () => {
		await open(config);
		arm("denied", config);
		const { gate, paused } = holdPlainGate(config);
		// The maker's leaf call materializes the module in lazy, so it answers as a promise there and as a
		// plain object in eager; awaiting it takes both.
		const { refused, plain } = await api.maker1.startPair(REFUSED_DIR, PLAIN_DIR);
		// The answers are held from the moment the promises exist: eager's inline runs settle an add
		// inside the maker's call, and a rejection the row has not attached to yet would report unhandled.
		const a = settled(refused);
		const b = settled(plain);
		await paused;
		const refusedAnswer = await a;
		expect(refusedAnswer.rejected?.code).toBe(DENIED);
		// The refusal names the module whose code the walk's read ran: the walked Proxy is maker1's own, so its
		// trap is that module's code, and the call it makes answers as the code that made it (#726) — here also
		// the module that made the add, and never the instance's resting host.
		expect(refusedAnswer.rejected?.details.caller).toBe("maker1");
		// The refused add has had its answer; nothing later needs the trap, and a read the framework's
		// own tree walks make after it must not make the call outside every walk window.
		globalThis.__walkArmed = false;
		gate.resolve();
		const plainAnswer = await b;
		expect(plainAnswer.rejected).toBeUndefined();
		expect(typeof plainAnswer.resolved).toBe("string");
		expect(await api.maker1.pairB.hello()).toBe("hello");
	});

	it("two adds made by two modules: the one whose walk made the refused call refuses, and the other mounts", async () => {
		await open(config);
		arm("denied", config);
		const { gate, paused } = holdPlainGate(config);
		const plain = (await api.maker3.startPlain(PLAIN_DIR)).add;
		const b = settled(plain);
		await paused;
		const refused = (await api.maker2.startRefused(REFUSED_DIR)).add;
		const a = settled(refused);
		const refusedAnswer = await a;
		expect(refusedAnswer.rejected?.code).toBe(DENIED);
		// The refusal names the module whose code the walk's read ran, as the first row's does: the walked
		// Proxy is maker2's own, so its trap is that module's code — here also the module that made the add.
		expect(refusedAnswer.rejected?.details.caller).toBe("maker2");
		// The refused add has had its answer; nothing later needs the trap, and a read the framework's
		// own tree walks make after it must not make the call outside every walk window.
		globalThis.__walkArmed = false;
		gate.resolve();
		const plainAnswer = await b;
		expect(plainAnswer.rejected).toBeUndefined();
		expect(typeof plainAnswer.resolved).toBe("string");
	});

	it("a module asks for an add whose walk reads another module's Proxy: the refusal names the Proxy's module", async () => {
		await open(config);
		arm("denied", config);
		// maker3 asks for the add, and the walk's read runs maker1's Proxy's trap, whose code makes the denied
		// call. The call answers as the code that made it (#726) — maker1, not the module that asked for the add
		// and not the instance's resting host: the build a module asked for rests as the flow it was asked
		// from's (#597) for its own reads, and a call the read ran is still the code that made it.
		const refused = (await api.maker3.startRefusedUnder(REFUSED_DIR)).add;
		const refusedAnswer = await settled(refused);
		expect(refusedAnswer.rejected?.code).toBe(DENIED);
		expect(refusedAnswer.rejected?.details.caller).toBe("maker1");
		expect(refusedAnswer.rejected?.details.target).toEqual(["secret", "peek"]);
		expect(taken()).toEqual([]);
	});

	it("a host add inside a run next to one outside: the run's add refuses with its own denial", async () => {
		await open(config);
		arm("denied", config);
		const { gate, paused } = holdPlainGate(config);
		const plain = api.slothlet.api.add("outside.b", PLAIN_DIR);
		const b = settled(plain);
		await paused;
		// The run's own context flow: the add made inside it takes a walk window of its own, next to the
		// plain add's outside.
		let refused;
		await api.slothlet.context.run({ req: "r1" }, () => {
			refused = api.slothlet.api.add("walker.probed.mod", MODS);
		});
		const a = settled(refused);
		const refusedAnswer = await a;
		expect(refusedAnswer.rejected?.code).toBe(DENIED);
		// The refusal names the walked code's own, and the run's add names it differently by mode: eager's
		// inline read attributes the trap's code to the node the Proxy answers as (`walker.probed`), lazy's
		// windowed read's capture names the module (`walker`). Either way it is the walker's own — never the
		// run's context and never the instance's resting host — where the same arm outside a run names the
		// module in both modes.
		expect(refusedAnswer.rejected?.details.caller).toBe(config.mode === "eager" ? "walker.probed" : "walker");
		// The run's add has had its answer; nothing later needs the trap, and a read the framework's own
		// tree walks make after it must not make the call outside every walk window.
		globalThis.__walkArmed = false;
		gate.resolve();
		const plainAnswer = await b;
		expect(plainAnswer.rejected).toBeUndefined();
		expect(typeof plainAnswer.resolved).toBe("string");
	});

	it("three adds at once finish with their own answers, in whichever order they finish", async () => {
		await open(config);
		arm("denied", config);
		const { gate, paused } = holdPlainGate(config);
		const plain1 = (await api.maker3.startPlain(PLAIN_DIR)).add;
		const b1 = settled(plain1);
		await paused;
		const plain2 = api.slothlet.api.add("outside.c", PLAIN_DIR);
		const b2 = settled(plain2);
		const refused = (await api.maker2.startRefused(REFUSED_DIR)).add;
		const a = settled(refused);
		const refusedAnswer = await a;
		expect(refusedAnswer.rejected?.code).toBe(DENIED);
		// The refusal names the module whose code the walk's read ran, as the first row's does.
		expect(refusedAnswer.rejected?.details.caller).toBe("maker2");
		// The refused add has had its answer; nothing later needs the trap, and a read the framework's
		// own tree walks make after it must not make the call outside every walk window.
		globalThis.__walkArmed = false;
		gate.resolve();
		const [plainAnswer1, plainAnswer2] = await Promise.all([b1, b2]);
		expect(plainAnswer1.rejected).toBeUndefined();
		expect(plainAnswer2.rejected).toBeUndefined();
		expect(typeof plainAnswer1.resolved).toBe("string");
		expect(typeof plainAnswer2.resolved).toBe("string");
	});

	it("two adds asked with no active store, interleaved: each gets its own answer", async () => {
		await open(config);
		const lazy = config.mode === "lazy";
		// Each add is started from a timer callback of the test's own, so neither runs in a flow of the
		// instance's. A's walk pauses on the gate the gatedwalk module's top level awaits, and its trap calls
		// the denied module once the gate lets it go; B's walk pauses on its own gate, and its mount makes no
		// denied call. The gate released first is the one whose add answers first, in both release orders, and
		// each add's answer is its own: A refuses with the denial of the call its own walk made, and B mounts.
		const runCase = async (releaseAFirst) => {
			const heard = hearEvents();
			const gateA = Promise.withResolvers();
			const gateB = Promise.withResolvers();
			if (!lazy) {
				gateA.resolve();
				gateB.resolve();
			}
			globalThis.__lazyAddRefusalGate = gateA.promise;
			globalThis.__lazyAddRefusalGate2 = gateB.promise;
			globalThis.__walkTriggerArmed = true;
			let startedA = false;
			let startedB = false;
			globalThis.__lazyAddRefusalGateStarted = () => {
				startedA = true;
			};
			globalThis.__lazyAddRefusalGateStarted2 = () => {
				startedB = true;
			};
			const addA = fromTimer(() => api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS));
			const addB = fromTimer(() => api.slothlet.api.add("gatedwalk2.plain.mod", MODS));
			const a = settled(addA);
			const b = settled(addB);
			if (lazy) {
				for (let turns = 0; turns < 80 && !(startedA && startedB); turns++) await new Promise((settle) => setTimeout(settle, 0));
				expect(startedA).toBe(true);
				expect(startedB).toBe(true);
			}
			if (releaseAFirst) gateA.resolve();
			else gateB.resolve();
			const first = await (releaseAFirst ? a : b);
			if (releaseAFirst) gateB.resolve();
			else gateA.resolve();
			const second = await (releaseAFirst ? b : a);
			// A refuses with the denial of the call its own walk made — the walked Proxy is gatedwalk's own, so
			// its trap is that module's code — and its mount is rolled back. B mounts and answers, and its
			// placements are announced while A's hold stays silent: the hold and the window are each add's own.
			const answerA = releaseAFirst ? first : second;
			const answerB = releaseAFirst ? second : first;
			expect(answerA.rejected?.code).toBe(DENIED);
			expect(answerA.rejected?.details.caller).toBe("gatedwalk");
			expect(answerA.rejected?.details.target).toEqual(["secret", "peek"]);
			expect(answerB.rejected).toBeUndefined();
			expect(typeof answerB.resolved).toBe("string");
			expect(await api.gatedwalk2.plain.mod.hello()).toBe("hello");
			expect(await api.gatedwalk.deep.l4).toEqual({ a: 1 });
			// A's hold kept its own placements silent: the events the base's own lazy materialization of the
			// gatedwalk tree announces name the base module, so the check is the leaf the add itself mounts.
			expect(heard.some((line) => line.startsWith("impl:") && line.includes('"gatedwalk","deep","l4","mod"'))).toBe(false);
			expect(heard.some((line) => line.startsWith("impl:") && line.includes("gatedwalk2"))).toBe(true);
			// B's mount is taken back off between the cases, so the second case runs on the tree as it was.
			await api.slothlet.api.remove(answerB.resolved);
			globalThis.__walkTriggerArmed = false;
		};
		await runCase(true);
		await runCase(false);
	});

	it("two adds whose walks both make denied calls refuse each with its own call's denial", async () => {
		await open(config);
		const lazy = config.mode === "lazy";
		const gateA = Promise.withResolvers();
		const gateB = Promise.withResolvers();
		if (!lazy) {
			gateA.resolve();
			gateB.resolve();
		}
		globalThis.__lazyAddRefusalGate = gateA.promise;
		globalThis.__lazyAddRefusalGate2 = gateB.promise;
		globalThis.__walkTriggerArmed = true;
		let startedA = false;
		globalThis.__lazyAddRefusalGateStarted = () => {
			startedA = true;
		};
		// Both adds are started from timer callbacks, and both mounts descend through the gatedwalk module's own
		// Proxies: the module materializes once, its top level pauses on the one gate, and both walks join that
		// materialization — so only the one start is waited on, and both traps call the denied module once the
		// gate lets it go, each from the read its own add's walk made.
		const addA = fromTimer(() => api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS));
		const addB = fromTimer(() => api.slothlet.api.add("gatedwalk.deep.l6.mod", MODS));
		const a = settled(addA);
		const b = settled(addB);
		if (lazy) {
			for (let turns = 0; turns < 80 && !startedA; turns++) await new Promise((settle) => setTimeout(settle, 0));
			expect(startedA).toBe(true);
		}
		gateA.resolve();
		gateB.resolve();
		const first = await a;
		expect(first.rejected?.code).toBe(DENIED);
		gateB.resolve();
		const second = await b;
		globalThis.__walkTriggerArmed = false;
		// Each add refuses with the denial of the call its own walk made, and neither takes the other's for its
		// own: the two mounts are rolled back, and nothing reports afterwards.
		expect(second.rejected?.code).toBe(DENIED);
		expect(first.rejected?.details.caller).toBe("gatedwalk");
		expect(first.rejected?.details.target).toEqual(["secret", "peek"]);
		expect(second.rejected?.details.caller).toBe("gatedwalk");
		expect(second.rejected?.details.target).toEqual(["secret", "peek"]);
		expect(await api.gatedwalk.deep.l4).toEqual({ a: 1 });
		expect(await api.gatedwalk.deep.l6).toEqual({ a: 1 });
	});
});
