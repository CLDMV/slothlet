/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-walk-window.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:14:47-08:00 (1797819287)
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
 *   being refused either: the reactions are read when the window closes, not after. A `Promise.all` of the call is
 *   the follow's boundary: its combined promise is fed by the reaction's own handler, not by promise chaining, so
 *   lazy mounts and the combined promise's rejection reports unhandled, as it does on next, where eager refuses.
 * - Two adds made by module code each get their own walk window: the one whose walk made the refused call refuses,
 *   and the other mounts, whoever's code made them and in whichever order they finish.
 * - A call its maker reacted to that was never applied is neutralized with the rest of a refused walk's queue.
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

	it("a call its maker reacted to that was never applied is neutralized with the refused walk's queue", async () => {
		await open(config);
		arm("reactedRefused", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		expect(resolved).toBeUndefined();
		// The walk's own refusal is the add's answer — the maker-held call neither keeps the add mounted (as a
		// maker-held refusal alone would) nor is left to apply after the rollback: it is neutralized like every
		// never-applied entry of a refused window, and its maker's reaction records the refusal, so nothing reports.
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("walker");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(taken()).toEqual([]);
		expect(floats).toEqual([]);
	});

	it("a Promise.all of the call is the boundary of the follow: lazy mounts and the combined promise reports", async () => {
		await open(config);
		arm("all", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		if (config.mode === "eager") {
			// Eager's inline run throws at the call line, so the add refuses.
			expect(resolved).toBeUndefined();
			expect(rejected?.code).toBe(DENIED);
			expect(floats).toEqual([]);
		} else {
			// The combined promise is fed by the reaction's own handler, not by promise chaining: the promise the
			// reaction derived fulfils, and no promise the close follows rejects with the refusal — so the refusal
			// stays the maker's and the add mounts, the way it does on next, and the combined promise's rejection
			// reports unhandled. This is the one shape the follow cannot see.
			expect(rejected).toBeUndefined();
			expect(typeof resolved).toBe("string");
			expect(floats.length).toBe(1);
		}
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
		// The refusal names the module that made the add: the add's flow is its own for its walk windows only, and
		// its resting flow answers as the flow it was asked from's (#597) — the walk's calls answer as the asking
		// module's, not as the instance's resting host's and not as the walked module's.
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
		// The refusal names the module that made the add, as the first row's does: the add asked for by module code
		// rests as the flow it was asked from's (#597), and the caller its denial names is that module's.
		expect(refusedAnswer.rejected?.details.caller).toBe("maker2");
		// The refused add has had its answer; nothing later needs the trap, and a read the framework's
		// own tree walks make after it must not make the call outside every walk window.
		globalThis.__walkArmed = false;
		gate.resolve();
		const plainAnswer = await b;
		expect(plainAnswer.rejected).toBeUndefined();
		expect(typeof plainAnswer.resolved).toBe("string");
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
		// The refusal names the module that made the add, as the first row's does.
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
});
