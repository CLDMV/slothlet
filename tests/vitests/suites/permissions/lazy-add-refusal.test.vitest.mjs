/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-refusal.test.vitest.mjs
 *	@Date: 2026-12-19T10:39:20-08:00 (1797705560)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T11:05:40-08:00 (1797707140)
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
 * - A refused add leaves the state eager's refusal leaves in every runtime: no metadata registered, no history
 *   recorded (a reload does not replay the add), and the mount it assigned rolled back off the tree.
 *
 * @module tests/vitests/suites/permissions/lazy-add-refusal
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");
const GATED = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods-gated");
const DENIED = "PERMISSION_DENIED";

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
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
});
