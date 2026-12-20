/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-refusal.test.vitest.mjs
 *	@Date: 2026-12-19T10:39:20-08:00 (1797705560)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:31:28-08:00 (1797766288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1705 — a call a deny rule refuses during an `api.add` refuses the add, and nothing reports afterwards.
 *
 * @description
 * With permissions on and a deny rule on the target, an add whose walk reads through a module's own Proxy runs that
 * module's code, and the code's outbound call reaches a denied module while the add runs. Eager runs the call inline,
 * so the refusal throws out of the read and the add rejects. Lazy queued the call behind the target's materialization:
 * the add finished first, and the refusal landed on a promise nothing awaited — an unhandled rejection in vitest, a
 * dead process in plain Node. The add settles the calls its walk queued before it settles, so the refusal rejects the
 * add in every runtime, and nothing reports afterwards:
 *
 * - A trap that calls the denied module refuses the add in all four configurations, with the refusal the eager answer
 *   carries (caller `data2`, target `secret.peek`), and no rejection of the queued call is left unhandled.
 * - A trap that reads the denied module's getter refuses the add in the eager runtimes, with that read's own refusal
 *   (caller `data2.deep.l5`, target `secret.vault`). In the lazy runtimes the read is answered by the stand-in of the
 *   node that has not loaded and never runs the getter, so there is no refusal to settle: the mount lands and nothing
 *   reports. Gating a read whose accessor never runs is the read gate's own question, not this one.
 * - A host call made while the add waits on its own module's gate — the gated mod file's top level awaits it — does
 *   not refuse the add: the add refuses with the denial of the call its own walk made, and the host call's refusal
 *   stays the host call's.
 * - A host call made while the add's own walk waits on a load it started — the walk's window is open across the
 *   wait — does not refuse the add either: the window collects only the calls the walk's own execution made, and
 *   the add resolves. A second add whose walk call is refused refuses with the denial of the call its walk made,
 *   never with the denial of the call the host made while it waited.
 * - A refused add leaves the state eager's refusal leaves in every runtime: no metadata registered, no history
 *   recorded (a reload does not replay the add), and the mount it assigned rolled back off the tree.
 * - Every branch of that rollback leaves the state as it was: the prior value a replace took off the api is put
 *   back under its owner, or back itself when no owner is registered under it; an alias the mount merged through
 *   stays as it was; the ancestors the add created are pruned with its mount; and a root add refused midway leaves
 *   the keys that had already succeeded as they were.
 * - A failed add changes nothing whatever fails it: a collision throw and an import that fails partway through
 *   roll the mount back exactly as a permission refusal does.
 *
 * @module tests/vitests/suites/permissions/lazy-add-refusal
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWrapper } from "#handlers/unified-wrapper";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");
const GATED = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods-gated");
const BAD = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods-bad");
const DENIED = "PERMISSION_DENIED";
const COLLIDED = "API_PATH_INVALID";

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
	delete globalThis.__lazyAddRefusalGate;
	delete globalThis.__lazyAddRefusalGate2;
	delete globalThis.__lazyAddRefusalGateStarted;
	delete globalThis.__lazyAddRefusalGateStarted2;
	delete globalThis.__walkTriggerArmed;
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }, permissions = true, extra = {}) => {
	api = await slothlet({
		base: API,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions: { policy: "allow", rules: [{ caller: "**", target: "secret.**", effect: "deny" }] } } : {}),
		...extra
	});
};

// The ownership registry of the instance, read off a composed leaf's wrapper: a leaf of another module than the
// one under test, so reading it never materializes the module the rows mount through.
const ownerOf = async (apiPath) =>
	resolveWrapper(await api.secret).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;

// The lifecycle events the instance announces from the moment of the call, as `name@apiPath`.
const hearEvents = () => {
	const heard = [];
	for (const name of ["impl:created", "impl:changed", "impl:removed"]) {
		api.slothlet.lifecycle.on(name, (data) => heard.push(`${name}@${JSON.stringify(data?.apiPath ?? data?.path ?? data)}`));
	}
	return heard;
};

const eventAt = (heard, name, apiPath) => heard.includes(`${name}@${JSON.stringify(apiPath)}`);

// The content the rows that are refused after their mount has gone live mount: a member whose value is a Proxy
// whose descriptor trap calls the denied module while the test has armed it — the read of the mounted subtree
// the add's own bookkeeping makes after the mount has gone live runs the trap, whose call the rules deny. Eager
// throws it out of the read, lazy queues it behind the denied module's load and the add settles it before it
// settles.
const probedContent = () => ({
	hello: () => "hello",
	probed: new Proxy(
		{ v: 1 },
		{
			getOwnPropertyDescriptor(target, key) {
				if (globalThis.__walkTriggerArmed) void api.secret.peek();
				return Reflect.getOwnPropertyDescriptor(target, key);
			}
		}
	)
});

// Drives an add whose walk pauses on the gate the gatedwalk module's top level awaits: the add is started, the
// test waits for the module's own signal that its top level has begun and is paused at the gate — not for a
// count of engine turns (#1724 r3) — arms the walk trigger, and lets the gate go. Eager loads its base when the
// instance builds, so there is no pause to arm at; the trigger is armed before the add starts instead, and the
// walk's own read runs the call inline.
const gatedAdd = async (config, start) => {
	const lazy = config.mode === "lazy";
	const gate = Promise.withResolvers();
	if (!lazy) gate.resolve();
	globalThis.__lazyAddRefusalGate = gate.promise;
	globalThis.__walkTriggerArmed = !lazy;
	// The fixture's signal that this module's top level has begun and is paused at its gate.
	let started = false;
	globalThis.__lazyAddRefusalGateStarted = () => {
		started = true;
	};
	try {
		const add = start();
		if (lazy) {
			for (let turns = 0; turns < 40 && !started; turns++) await new Promise((settle) => setTimeout(settle, 0));
			// The add is suspended inside its own walk, on the gate the gatedwalk module's top level awaits.
			expect(started).toBe(true);
			let settled = false;
			void add.then(
				() => {
					settled = true;
				},
				() => {
					settled = true;
				}
			);
			await new Promise((settle) => setTimeout(settle, 0));
			expect(settled).toBe(false);
			globalThis.__walkTriggerArmed = true;
			gate.resolve();
		}
		// Boxed: returning the promise from an async function would chain the add's own settlement through
		// this one, and the caller's await would take the add's answer instead of holding the promise to
		// drive — an eager refusal would throw out of the harness, not reach the row's assertions.
		return { add };
	} finally {
		delete globalThis.__lazyAddRefusalGate;
		delete globalThis.__lazyAddRefusalGateStarted;
	}
};

// The calls the walk queued settle on turns of the engine's own, so a settlement that reached nobody would land
// within a few. No wall-clock wait: these are queue drains, not delays.
const drain = async () => {
	for (let turns = 0; turns < 10; turns++) await new Promise((settle) => setTimeout(settle, 0));
};

// Drive the add with the process's unhandled-rejection recorder on, so a settlement nothing awaits is seen here and
// now, in the same assertions as the add's own answer, rather than as the runner's own failure after the fact.
const drive = async (add) => {
	const floats = [];
	const onFloat = (reason) => floats.push(reason);
	process.on("unhandledRejection", onFloat);
	try {
		const settled = await add.then(
			(value) => ({ resolved: value }),
			(error) => ({ rejected: error })
		);
		await drain();
		return { ...settled, floats };
	} finally {
		process.off("unhandledRejection", onFloat);
	}
};

describe.each(MODES)("Permissions > a deny-refused call during an add > $name (#1705)", (config) => {
	it("the add under a Proxy whose trap calls the denied module is refused, and nothing reports afterwards", async () => {
		await open(config);
		const { rejected, floats } = await drive(api.slothlet.api.add("data2.deep.l4.mod", MODS));
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("data2");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(floats).toEqual([]);
	});

	it("the add under a Proxy whose trap reads the denied module's getter is refused in eager, and lands in lazy", async () => {
		await open(config);
		const { resolved, rejected, floats } = await drive(api.slothlet.api.add("data2.deep.l5.mod", MODS));
		if (config.mode === "eager") {
			expect(rejected?.code).toBe(DENIED);
			expect(rejected?.details.caller).toBe("data2.deep.l5");
			expect(rejected?.details.target).toEqual(["secret", "vault"]);
		} else {
			// The trap's read is answered by the stand-in of the node that has not loaded and never runs the
			// getter, so there is no refusal to settle: the mount lands and answers, and nothing reports.
			expect(typeof resolved).toBe("string");
			expect(await api.data2.deep.l5.mod.hello()).toBe("hello");
		}
		expect(floats).toEqual([]);
	});

	it("a host call made while the add waits on its module's gate does not refuse the add", async () => {
		await open(config);
		const gate = Promise.withResolvers();
		globalThis.__lazyAddRefusalGate = gate.promise;
		try {
			// The add pauses inside its own build, on the gate the gated mod file's top level awaits.
			const add = api.slothlet.api.add("data2.deep.l4.mod", GATED);
			// The host's own call while the add is paused: its refusal is the host call's answer, and it
			// must not become the add's — the add refuses with the denial of the call its own walk made.
			// Eager runs the call inline, so the call itself throws; lazy queues it and the promise rejects.
			await expect(async () => api.thrower.hit()).rejects.toMatchObject({ code: DENIED });
			gate.resolve();
			const { rejected, floats } = await drive(add);
			expect(rejected?.code).toBe(DENIED);
			expect(rejected?.details.caller).toBe("data2");
			expect(rejected?.details.target).toEqual(["secret", "peek"]);
			expect(floats).toEqual([]);
		} finally {
			delete globalThis.__lazyAddRefusalGate;
		}
	});

	it("a refused add leaves the state eager's refusal leaves, in every runtime", async () => {
		await open(config);
		const { rejected, floats } = await drive(api.slothlet.api.add("data2.deep.l4.mod", MODS, { metadata: { tag: "refused" } }));
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// Nothing of the add is registered: not its metadata, ...
		expect(await api.slothlet.metadata.get("data2")).toEqual({});
		// ... and not its history: a reload does not replay the add it refused — it rebuilds without
		// throwing, and the tree it rebuilds holds no mount of it.
		await api.slothlet.reload();
		expect(Object.keys(await api.data2.deep.l4)).toEqual(["a"]);
	});

	it("a refused add rolls the mount it assigned back, in every runtime", async () => {
		await open(config);
		const { rejected, floats } = await drive(api.slothlet.api.add("data2.deep.l4.mod", MODS));
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The mount the add placed is gone; the member the walked Proxy held of its own is as it was.
		expect(Object.keys(await api.data2.deep.l4)).toEqual(["a"]);
		expect(await api.data2.deep.l4.a).toBe(1);
	});

	it("a host call made while the add's own walk waits on a load it started does not refuse the add", async () => {
		await open(config);
		const heard = hearEvents();
		// The add's mount path reaches the gatedwalk module, whose top level awaits the gate: the add pauses
		// inside its own walk — the walk window open across the wait — and the host's call queues then.
		const { add } = await gatedAdd(config, () => api.slothlet.api.add("gatedwalk.plain.mod", MODS));
		// The host's own call while the add is paused: its refusal is the host call's answer, and it must not
		// become the add's — the walk made no call of its own here, so there is nothing for the add to refuse
		// with. Eager runs the call inline, so the call itself throws; lazy queues it and the promise rejects.
		await expect(async () => api.thrower.hit()).rejects.toMatchObject({ code: DENIED, details: { caller: "thrower.hit" } });
		const { resolved, floats } = await drive(add);
		globalThis.__walkTriggerArmed = false;
		// The add resolves — nothing it did was refused — and the mount it placed answers.
		expect(typeof resolved).toBe("string");
		expect(await api.gatedwalk.plain.mod.hello()).toBe("hello");
		expect(floats).toEqual([]);
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "plain", "mod"])).toBe(false);
	});

	it("a second add whose walk call is refused refuses with the denial of the call its walk made, not the host call's", async () => {
		await open(config);
		// The add's mount path descends through the gatedwalk module's Proxy under `deep`, whose trap calls
		// the denied module for the member the walk reads (`mod`) while the test has armed it: the add's own
		// walk makes a refused call, and the host's call made while the add waited on its module's load
		// queues before it.
		const { add } = await gatedAdd(config, () => api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS));
		await expect(async () => api.thrower.hit()).rejects.toMatchObject({ code: DENIED, details: { caller: "thrower.hit" } });
		const { rejected, floats } = await drive(add);
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		// The add refuses with the denial of the call its own walk made — the host's call, queued while the add
		// was suspended, never becomes the add's.
		expect(rejected?.details.caller).toBe("gatedwalk");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(floats).toEqual([]);
	});

	it("a second add running while the first's walk call is refused resolves and mounts, and the first refuses with its own denial", async () => {
		await open(config);
		const floats = [];
		const onFloat = (reason) => floats.push(reason);
		process.on("unhandledRejection", onFloat);
		const lazy = config.mode === "lazy";
		const gate1 = Promise.withResolvers();
		const gate2 = Promise.withResolvers();
		if (!lazy) {
			gate1.resolve();
			gate2.resolve();
		}
		globalThis.__lazyAddRefusalGate = gate1.promise;
		globalThis.__lazyAddRefusalGate2 = gate2.promise;
		globalThis.__walkTriggerArmed = !lazy;
		// Each gated base module signals that its own top level has begun and is paused at its gate.
		let started1 = false;
		let started2 = false;
		globalThis.__lazyAddRefusalGateStarted = () => {
			started1 = true;
		};
		globalThis.__lazyAddRefusalGateStarted2 = () => {
			started2 = true;
		};
		try {
			// Two concurrent adds, each on its own gated base module: the first's mount path reaches the module
			// whose Proxy calls the denied module when armed, the second's reaches a plain container and makes
			// no refused call of its own. Each is suspended inside its own walk — with its own walk window
			// open — before the gates are let go.
			const addA = api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS);
			const addB = api.slothlet.api.add("gatedwalk2.plain.mod", MODS);
			if (lazy) {
				for (let turns = 0; turns < 40 && !(started1 && started2); turns++) await new Promise((settle) => setTimeout(settle, 0));
				expect(started1).toBe(true);
				expect(started2).toBe(true);
				let settledA = false;
				let settledB = false;
				void addA.then(
					() => {
						settledA = true;
					},
					() => {
						settledA = true;
					}
				);
				void addB.then(
					() => {
						settledB = true;
					},
					() => {
						settledB = true;
					}
				);
				await new Promise((settle) => setTimeout(settle, 0));
				expect(settledA).toBe(false);
				expect(settledB).toBe(false);
				globalThis.__walkTriggerArmed = true;
				gate1.resolve();
				gate2.resolve();
			}
			const [a, b] = await Promise.all([
				addA.then(
					(value) => ({ resolved: value }),
					(error) => ({ rejected: error })
				),
				addB.then(
					(value) => ({ resolved: value }),
					(error) => ({ rejected: error })
				)
			]);
			globalThis.__walkTriggerArmed = false;
			await drain();
			// The first add refuses with the denial of the call its own walk made, and the second — whose walk
			// made no refused call — resolves and mounts: a call one add's walk queues behind a load collects
			// into that add's own window, never into the other's (#1724).
			expect(a.rejected?.code).toBe(DENIED);
			expect(a.rejected?.details.caller).toBe("gatedwalk");
			expect(a.rejected?.details.target).toEqual(["secret", "peek"]);
			expect(typeof b.resolved).toBe("string");
			expect(await api.gatedwalk2.plain.mod.hello()).toBe("hello");
			expect(floats).toEqual([]);
		} finally {
			process.off("unhandledRejection", onFloat);
			delete globalThis.__lazyAddRefusalGate;
			delete globalThis.__lazyAddRefusalGate2;
			delete globalThis.__lazyAddRefusalGateStarted;
			delete globalThis.__lazyAddRefusalGateStarted2;
		}
	});

	it("a walk whose refused call is made from deeper than the frame capture reads is still collected", async () => {
		await open(config);
		const heard = hearEvents();
		// The mount path reaches `deep.l6`, whose trap makes the denied call from 120 frames below the read the
		// walk made: the frame capture the collection decides on is cut before the walk's own frames are
		// reached, and the call is collected because the cut says so, not because a frame was seen (#1724).
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.deep.l6.mod", MODS));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("gatedwalk");
		expect(rejected?.details.target).toEqual(["secret", "peek"]);
		expect(floats).toEqual([]);
		// The mount is rolled back, as every refused add's is, and the refused add announced nothing (#1724 r3).
		expect(Object.keys(await api.gatedwalk.deep.l6)).toEqual(["a"]);
		expect(heard).toEqual([]);
	});

	it("a call an application of an entry no window collected fails closed into the one walk running", async () => {
		await open(config);
		const floats = [];
		const onFloat = (reason) => floats.push(reason);
		process.on("unhandledRejection", onFloat);
		const lazy = config.mode === "lazy";
		const gate = Promise.withResolvers();
		if (!lazy) gate.resolve();
		globalThis.__lazyAddRefusalGate = gate.promise;
		// The fixture's signal that this module's top level has begun and is paused at its gate.
		let started = false;
		globalThis.__lazyAddRefusalGateStarted = () => {
			started = true;
		};
		try {
			const add = api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS);
			if (lazy) {
				for (let turns = 0; turns < 40 && !started; turns++) await new Promise((settle) => setTimeout(settle, 0));
				expect(started).toBe(true);
			}
			// The host's own call to the thrower is nothing about the add's, and no window collects it: in lazy it
			// queues behind the thrower's own load carrying no window, in eager it runs inline and is denied to the
			// host. Either way the denial is the host's call's own to settle.
			const hostCall = (async () => api.thrower.hit())();
			const hostCallRejected = hostCall.then(
				() => {
					throw new Error("the host's own call to the thrower was not denied");
				},
				(error) => {
					expect(error?.code).toBe(DENIED);
					expect(error?.details?.caller).toBe("thrower.hit");
				}
			);
			if (lazy) {
				// The call's application runs while the walk window is open — the read here brings the thrower up —
				// and the call its own code makes cannot be told whose it is: no window holds it, its entry carries
				// none, and a walk is running. It fails closed into that walk's window (#1724, the #1718 decision):
				// the walk settles it before its own close, and refuses with the denial of a call its own read never
				// made, rather than leave the call to report unhandled after the add resolved.
				await api.thrower;
				gate.resolve();
				await expect(add).rejects.toMatchObject({ code: DENIED, details: { caller: "thrower.hit" } });
				// The mount the add placed is rolled back, as every refused add's is.
				expect(Object.keys(await api.gatedwalk.deep.l4).sort()).toEqual(["a"]);
			} else {
				gate.resolve();
				expect(typeof (await add)).toBe("string");
				// Eager ran the thrower's call inline: the add mounted and kept it.
				expect(Object.keys(await api.gatedwalk.deep.l4).sort()).toEqual(["a", "mod"]);
			}
			await hostCallRejected;
			expect(floats).toEqual([]);
		} finally {
			process.off("unhandledRejection", onFloat);
			delete globalThis.__lazyAddRefusalGate;
			delete globalThis.__lazyAddRefusalGateStarted;
		}
	});

	it("a call whose walk window cannot be told refuses every walk running rather than guessing", async () => {
		await open(config);
		const floats = [];
		const onFloat = (reason) => floats.push(reason);
		process.on("unhandledRejection", onFloat);
		const lazy = config.mode === "lazy";
		const gate1 = Promise.withResolvers();
		const gate2 = Promise.withResolvers();
		if (!lazy) {
			gate1.resolve();
			gate2.resolve();
		}
		globalThis.__lazyAddRefusalGate = gate1.promise;
		globalThis.__lazyAddRefusalGate2 = gate2.promise;
		let started1 = false;
		let started2 = false;
		globalThis.__lazyAddRefusalGateStarted = () => {
			started1 = true;
		};
		globalThis.__lazyAddRefusalGateStarted2 = () => {
			started2 = true;
		};
		try {
			const addA = api.slothlet.api.add("gatedwalk.deep.l4.mod", MODS);
			const addB = api.slothlet.api.add("gatedwalk2.plain.mod", MODS);
			if (lazy) {
				for (let turns = 0; turns < 40 && !(started1 && started2); turns++) await new Promise((settle) => setTimeout(settle, 0));
				expect(started1).toBe(true);
				expect(started2).toBe(true);
			}
			// The host's own call to the thrower queues with no window of either walk's on it, and its application
			// runs while both walk windows are open. The call its own code makes cannot be told whose it is, and no
			// one window can be picked: every walk running refuses, rather than one of them taking the call's
			// denial for its own (#1724). Eager runs the call inline, denied to the host alone.
			const expectedCode = lazy ? "WALK_WINDOW_AMBIGUOUS" : DENIED;
			const hostCall = (async () => api.thrower.hit())();
			const hostCallRejected = hostCall.then(
				() => {
					throw new Error("the host's own call to the thrower was not refused");
				},
				(error) => {
					expect(error?.code).toBe(expectedCode);
				}
			);
			if (lazy) {
				await api.thrower;
				gate1.resolve();
				gate2.resolve();
				await expect(addA).rejects.toMatchObject({ code: "WALK_WINDOW_AMBIGUOUS" });
				await expect(addB).rejects.toMatchObject({ code: "WALK_WINDOW_AMBIGUOUS" });
				// Both mounts are rolled back, as every refused add's is.
				expect(Object.keys(await api.gatedwalk.deep.l4).sort()).toEqual(["a"]);
				expect(Object.keys(await api.gatedwalk2.plain).sort()).toEqual(["held"]);
			} else {
				gate1.resolve();
				gate2.resolve();
				expect(typeof (await addA)).toBe("string");
				expect(typeof (await addB)).toBe("string");
				// Eager ran the thrower's call inline: neither walk saw it, and both adds mounted.
				expect(Object.keys(await api.gatedwalk.deep.l4).sort()).toEqual(["a", "mod"]);
				expect(Object.keys(await api.gatedwalk2.plain).sort()).toEqual(["held", "mod"]);
			}
			await hostCallRejected;
			expect(floats).toEqual([]);
		} finally {
			process.off("unhandledRejection", onFloat);
			delete globalThis.__lazyAddRefusalGate;
			delete globalThis.__lazyAddRefusalGate2;
			delete globalThis.__lazyAddRefusalGateStarted;
			delete globalThis.__lazyAddRefusalGateStarted2;
		}
	});

	it("a refused add puts the prior value it replaced back under its owner", async () => {
		await open(config);
		const heard = hearEvents();
		// A first, successful add places a module at `gatedwalk.held.owned`, so the member there is held under
		// its owner. The second add replaces it under forceOverwrite with content whose member is a Proxy whose
		// descriptor trap calls the denied module — the read of the mounted subtree the add's own bookkeeping
		// makes after the replace has gone live runs the trap, whose call the rules deny.
		await api.slothlet.api.add("gatedwalk.held.owned", MODS);
		const prior = await api.gatedwalk.held.owned;
		const owner = await ownerOf("gatedwalk.held.owned");
		// The first add's own record, before the refused add runs: the refused add is held to announce nothing
		// of its own (#1724 r3).
		const afterFirst = heard.length;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.held.owned", probedContent(), { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The prior value is back — the very member the add took off the api — under the owner it was under,
		// the module the first add mounted.
		expect(await api.gatedwalk.held.owned).toBe(prior);
		expect(await ownerOf("gatedwalk.held.owned")).toBe(owner);
		// The refused add announced nothing (#1724 r3): its placement events were held for its commit, and the
		// drop takes them — the record still holds only what the first, successful add announced, with no
		// removal naming the member.
		expect(heard.length).toBe(afterFirst);
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "held", "owned"])).toBe(false);
	});

	it("a refused add prunes the ancestors it created with its mount", async () => {
		await open(config);
		const heard = hearEvents();
		// The mount path holds no member until the add creates its containers: `fresh1` and `fresh2` are the
		// ancestors the add created, and its walk's read of `fresh1` off the module's armed Proxy queues the
		// refused call.
		// The gatedwalk module materializes when the add's walk first reads through it, and its members'
		// initial ownership registers then, under the instance's base module — so the row materializes it
		// and captures the owner after, the way any read of the tree before the add would have. With the
		// module loaded the add no longer pauses on its gate, so the walk trigger is armed before the add
		// runs: the walk's own read of `fresh1` is what the refusal collects either way.
		await api.gatedwalk.heldIs;
		const owner = await ownerOf("gatedwalk.deep.p");
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.deep.p.fresh1.fresh2.leaf", MODS));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("gatedwalk");
		expect(floats).toEqual([]);
		// The mount and the ancestors it created are all gone, deepest first; the member the walked Proxy held
		// of its own is as it was, under the owner it was under — the module whose member `p` is.
		expect(Object.keys(await api.gatedwalk.deep.p)).toEqual(["mod"]);
		expect(await api.gatedwalk.heldIs(await api.gatedwalk.deep.p.mod)).toBe(true);
		expect(await ownerOf("gatedwalk.deep.p")).toBe(owner);
		// The prune itself announces nothing: no removal of the mount or of an ancestor it created.
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "deep", "p", "fresh1", "fresh2", "leaf"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "deep", "p", "fresh1", "fresh2"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "deep", "p", "fresh1"])).toBe(false);
	});

	it("a refused add puts a prior value no owner is registered under back itself", async () => {
		await open(config);
		const heard = hearEvents();
		// The prior value is the host's own, in a container the host made: the ownership registry holds no
		// owner for its path. The add replaces it under forceOverwrite with content of its own whose member
		// is a Proxy whose descriptor trap calls the denied module — the read of the mounted subtree the
		// add's own bookkeeping makes after the replace has gone live runs the trap, whose call the rules
		// deny: eager throws it out of the read, lazy queues it behind the denied module's load and the add
		// settles it before it settles.
		const hostValue = { host: 1 };
		api.hostBox = { mod: hostValue };
		const before = await api.hostBox.mod;
		// The denied module is materialized before the add runs: in lazy the trap's call would otherwise
		// queue behind its load during the materialization the add's own mount put in flight — a firing of
		// the detached materialization task, outside any window. With the module loaded, the call applies
		// where it is made and the add refuses on it cleanly (#1705).
		await api.secret;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("hostBox.mod", probedContent(), { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The host's own value is back, the very member the add took off the api, and still under no owner.
		expect(await api.hostBox.mod).toBe(before);
		expect(await ownerOf("hostBox.mod")).toBe(null);
		// The restore itself announces nothing: no event names the member the add replaced.
		expect(eventAt(heard, "impl:changed", ["hostBox", "mod"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["hostBox", "mod"])).toBe(false);
	});

	it("a refused add puts a prior value no owner is registered under back itself, with the denied module not loaded", async () => {
		await open(config);
		const heard = hearEvents();
		// The prior value is the host's own, in a container the host made, and the denied module has never
		// loaded: in lazy the trap's call queues behind its load during the materialization the add's own
		// mount put in flight. That materialization is part of the add's own flow (#1724), so its call is
		// collected into the add's window the way the walk's own call is, and the add refuses on it cleanly,
		// with the prior put back and no rejection left unhandled.
		const hostValue = { host: 1 };
		api.hostBox = { mod: hostValue };
		const before = await api.hostBox.mod;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("hostBox.mod", probedContent(), { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The host's own value is back, the very member the add took off the api, and still under no owner.
		expect(await api.hostBox.mod).toBe(before);
		expect(await ownerOf("hostBox.mod")).toBe(null);
		// The refused add announced nothing (#1724 r3): its placement events were held for its commit, and the
		// drop takes them.
		expect(heard).toEqual([]);
	});

	it("a refused add puts a prior value behind a module's own Proxy back itself, with the denied module not loaded", async () => {
		await open(config);
		const heard = hearEvents();
		// The prior value is the gatedwalk module's own, held behind the module's own Proxy at `deep.p` — the
		// member a read of `deep.p.mod` answers from the module's traps. The add replaces it under
		// forceOverwrite, and two denied calls run while it mounts: the read of the mounted subtree the add's own
		// bookkeeping makes runs the content's own member trap (`probed`), and the walk's read of the mount path
		// runs the module's cross-module call. Both queue behind the denied module's load — it has never loaded —
		// and the add's own flow collects both (#1724): the add refuses with the denial of the call that queued
		// first, the content's own, the same call eager's inline run throws into the walk.
		await api.gatedwalk.heldIs;
		const owner = await ownerOf("gatedwalk.deep.p.mod");
		// The record the row's own setup holds, before the refused add runs: lazy's first read of the module
		// materializes it, and that announces what it creates — the refused add is held to announce nothing of
		// its own (#1724 r3).
		const afterSetup = heard.length;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.deep.p.mod", probedContent(), { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(rejected?.details.caller).toBe("gatedwalk.deep.p.mod.probed");
		expect(floats).toEqual([]);
		expect(await api.gatedwalk.heldIs(await api.gatedwalk.deep.p.mod)).toBe(true);
		expect(await ownerOf("gatedwalk.deep.p.mod")).toBe(owner);
		// The refused add announced nothing (#1724 r3): its placement events were held for its commit, and the
		// drop takes them.
		expect(heard.length).toBe(afterSetup);
	});

	it("a refused add leaves the alias the mount merged through as it was", async () => {
		await open(config);
		const heard = hearEvents();
		// A first, successful add places a node at `gatedwalk.held.node`; the module's own code then stores that
		// node at `gatedwalk.held.alias` — the member the second add mounts through is an alias of it. The add
		// merges through the alias into the node it stands for, and its own bookkeeping's read of the mounted
		// subtree runs the content Proxy's descriptor trap, whose call the rules deny: the add is refused after
		// the merge has gone live, and its rollback leaves the alias member as it was — the mount ran through an
		// alias, so the member at the path was there before, and stays.
		await api.slothlet.api.add("gatedwalk.held.node", MODS);
		await api.gatedwalk.storeAlias("gatedwalk.held", "alias", "gatedwalk.held.node");
		const aliased = await api.gatedwalk.held.alias;
		// The denied module is materialized before the add runs: in lazy the trap's call would otherwise
		// queue behind its load during the materialization the add's own mount put in flight — a firing of
		// the detached materialization task, outside any window. With the module loaded, the call applies
		// where it is made and the add refuses on it cleanly (#1705).
		await api.secret;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.held.alias", probedContent()));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The alias member is the very node it held before the add, and it still stands for the node it held:
		// the member answers with the module the first add mounted, through the alias and at the node itself.
		// (The node's own wrapper is the add's to rebuild — a refused add invalidates the wrappers it handed
		// out — so the row holds the member and what it answers, not the wrapper object's identity.)
		expect(await api.gatedwalk.held.alias).toBe(aliased);
		expect(await api.gatedwalk.held.alias.mod.hello()).toBe("hello");
		expect(await api.gatedwalk.held.node.mod.hello()).toBe("hello");
		// The skip announces nothing: no event names the alias member or the node it stands for.
		expect(eventAt(heard, "impl:changed", ["gatedwalk", "held", "alias"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["gatedwalk", "held", "alias"])).toBe(false);
	});

	it("a refused add leaves the alias the mount merged through as it was, with the denied module not loaded", async () => {
		await open(config);
		const heard = hearEvents();
		// A first, successful add places a node at `gatedwalk.held.node`, and the module's own code stores that
		// node at `gatedwalk.held.alias`. The second add merges through the alias with the denied module never
		// loaded: the mounted content's own read queues behind its load during the materialization the add's
		// own mount put in flight, which the add's own flow collects (#1724). The add refuses, and the rollback
		// leaves the alias member as it was.
		await api.slothlet.api.add("gatedwalk.held.node", MODS);
		await api.gatedwalk.storeAlias("gatedwalk.held", "alias", "gatedwalk.held.node");
		const aliased = await api.gatedwalk.held.alias;
		const afterFirst = heard.length;
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("gatedwalk.held.alias", probedContent()));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		expect(await api.gatedwalk.held.alias).toBe(aliased);
		expect(await api.gatedwalk.held.alias.mod.hello()).toBe("hello");
		expect(await api.gatedwalk.held.node.mod.hello()).toBe("hello");
		// The refused add announced nothing (#1724 r3): the record still holds only what the first add announced.
		expect(heard.length).toBe(afterFirst);
	});

	it("a root add refused midway leaves the keys that had succeeded as they were", async () => {
		await open(config);
		const heard = hearEvents();
		// A root add carries a new key and, under forceOverwrite, a replacement for a key the host already
		// holds at the root. The replacement's own value is a Proxy whose trap calls the denied module — the
		// trigger a root add has, with no module's tree to walk through — so the add is refused after the keys
		// before it have gone live, and its rollback takes the keys it placed back off the root.
		const held = { prior: 1 };
		api.held = held;
		// The member as the api holds it, read back before the add runs: the row compares against what the
		// tree held, not against the local the host wrote through.
		const before = await api.held;
		// The denied module is materialized before the add runs: in lazy the trap's call would otherwise
		// queue behind its load during the materialization the add's own mount put in flight — a firing of
		// the detached materialization task, outside any window. With the module loaded, the call applies
		// where it is made and the add refuses on it cleanly (#1705).
		await api.secret;
		const probed = new Proxy(
			{ n: 2 },
			{
				get(target, key) {
					if (globalThis.__walkTriggerArmed) void api.secret.peek();
					return Reflect.get(target, key);
				}
			}
		);
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("", { keep: { n: 1 }, held: probed }, { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The keys the add had succeeded come back off the root: the new key is gone, and the key it replaced
		// under forceOverwrite is the very value the host had put there, still under no owner.
		expect(api.keep).toBeUndefined();
		expect(await api.held).toBe(before);
		expect(await ownerOf("held")).toBe(null);
		// The rollback announces nothing: no removal of a key it took back, no change of the one it restored.
		expect(eventAt(heard, "impl:removed", ["keep"])).toBe(false);
		expect(eventAt(heard, "impl:changed", ["held"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["held"])).toBe(false);
	});

	it("a root add refused midway leaves the keys that had succeeded as they were, with the denied module not loaded", async () => {
		await open(config);
		const heard = hearEvents();
		// The replacement's own value is a Proxy whose trap calls the denied module, and the denied module has
		// never loaded: the trap's call queues behind its load during the materialization the add's own mount
		// put in flight, which the add's own flow collects (#1724). The add is refused after the keys before it
		// have gone live, its rollback takes the keys it placed back off the root, and it announces nothing.
		const held = { prior: 1 };
		api.held = held;
		const before = await api.held;
		const probed = new Proxy(
			{ n: 2 },
			{
				get(target, key) {
					if (globalThis.__walkTriggerArmed) void api.secret.peek();
					return Reflect.get(target, key);
				}
			}
		);
		globalThis.__walkTriggerArmed = true;
		const { rejected, floats } = await drive(api.slothlet.api.add("", { keep: { n: 1 }, held: probed }, { collision: { force: true } }));
		globalThis.__walkTriggerArmed = false;
		expect(rejected?.code).toBe(DENIED);
		expect(floats).toEqual([]);
		// The keys the add had succeeded come back off the root: the new key is gone, and the key it replaced
		// under forceOverwrite is the very value the host had put there, still under no owner.
		expect(api.keep).toBeUndefined();
		expect(await api.held).toBe(before);
		expect(await ownerOf("held")).toBe(null);
		// The refused add announced nothing (#1724 r3).
		expect(heard).toEqual([]);
	});
});

describe.each(MODES)("Permissions > a failed add changes nothing > $name (#1705)", (config) => {
	it("a root add a collision throw fails midway leaves the keys that had succeeded as they were", async () => {
		// The per-call `collision.mode` is locked unless the instance opts in, so this row opens with the
		// override on: the error mode throws once the key it collides with is met.
		await open(config, false, { api: { collision: { override: true } } });
		const heard = hearEvents();
		// `clash` is already at the root; the add carries a new key that lands first and `clash`, whose
		// collision under the error mode throws once the new key has gone live.
		const clash = { old: 1 };
		api.clash = clash;
		// The member as the api holds it, read back before the add runs: the row compares against what the
		// tree held, not against the local the host wrote through.
		const before = await api.clash;
		const { rejected, floats } = await drive(
			api.slothlet.api.add("", { keep: { n: 1 }, clash: { n: 2 } }, { collision: { mode: "error" } })
		);
		expect(rejected?.code).toBe(COLLIDED);
		expect(floats).toEqual([]);
		// The key that had succeeded is rolled back off the root; the key the add collided with is as it was.
		expect(api.keep).toBeUndefined();
		expect(await api.clash).toBe(before);
		// The rollback announces nothing: no removal of the key it took back off the root.
		expect(eventAt(heard, "impl:removed", ["keep"])).toBe(false);
	});

	it("an add whose import fails partway through leaves nothing it placed", async () => {
		await open(config, false);
		const heard = hearEvents();
		// The folder holds a module that imports fine and one that throws as it is imported: the add lands
		// the first before the second's import fails, so the failure meets an add that has placed something.
		const { rejected, floats } = await drive(api.slothlet.api.add("plain", BAD));
		expect(rejected?.code).toBe("MODULE_IMPORT_FAILED");
		expect(floats).toEqual([]);
		// Nothing of the add is on the tree — the module that had landed is rolled back with the rest — and
		// nothing was announced for it.
		expect(api.plain).toBeUndefined();
		expect(heard).toEqual([]);
	});
});
