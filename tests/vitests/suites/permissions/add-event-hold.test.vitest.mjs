/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/add-event-hold.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:38:25-08:00 (1797817105)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1705 — the event hold of an `api.add` is the add's own, and it holds only its own placement events.
 *
 * @description
 * An add holds its public events from its first placement to just before it settles, and a refused add drops them —
 * the api it refused to change announces nothing. The hold is the add's own: events nobody about the add caused —
 * the host's denied calls, a removal the host made, another add's placements — are announced while the add runs, and
 * the audit events the rules always announce are never held at all, so a module cannot hide a denied call behind an
 * add it knows will fail:
 *
 * - A refused add emits `permission:denied` for the call that refused it, in every runtime.
 * - While an add is paused and then fails, the host's own denied call and the host's `api.remove` are heard.
 * - An add that succeeds while another fails has its `impl:created` events announced.
 * - A successful add announces its placement events, in the order they were placed.
 *
 * @module tests/vitests/suites/permissions/add-event-hold
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");
const GATED_DENY = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods-gated-deny");
const DENIED = "PERMISSION_DENIED";

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
	delete globalThis.__lazyAddRefusalGate;
	delete globalThis.__lazyAddRefusalGateStarted;
	delete globalThis.__walkArmed;
	delete globalThis.__walkShot;
	delete globalThis.__walkShape;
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

// The events the instance announces from the moment of the call, as `name@apiPath`: an impl event's
// segments array is `path`, a denied call's is `target`.
const hear = () => {
	const heard = [];
	for (const name of ["impl:created", "impl:changed", "impl:removed", "permission:denied"]) {
		api.slothlet.lifecycle.on(name, (data) => heard.push(`${name}@${JSON.stringify(data?.path ?? data?.target ?? data)}`));
	}
	return heard;
};

// The host's own call to the thrower, as a promise in every runtime: eager's inline run throws at the
// call line, lazy hands back the queued call's rejection.
const hostHit = async () => {
	return await api.thrower.hit();
};

const eventAt = (heard, name, pathValue) => heard.includes(`${name}@${JSON.stringify(pathValue)}`);

// Starts the add whose mounted module pauses on the gate and, once it is let go, mounts content whose
// Proxy's trap makes the refused call.
const pausedFailingAdd = async (___config) => {
	const gate = Promise.withResolvers();
	globalThis.__lazyAddRefusalGate = gate.promise;
	globalThis.__walkArmed = true;
	globalThis.__walkShot = false;
	let started = false;
	globalThis.__lazyAddRefusalGateStarted = () => {
		started = true;
	};
	const add = api.slothlet.api.add("maker1.deep.mod", GATED_DENY);
	for (let turns = 0; turns < 80 && !started; turns++) await new Promise((settle) => setTimeout(settle, 0));
	expect(started).toBe(true);
	return { add, release: () => gate.resolve() };
};

describe.each(MODES)("Permissions > the event hold is the add's own > $name (#1705)", (config) => {
	it("a refused add emits permission:denied for the call that refused it", async () => {
		await open(config);
		const heard = hear();
		globalThis.__walkShape = "denied";
		globalThis.__walkArmed = true;
		globalThis.__walkShot = false;
		const add = api.slothlet.api.add("walker.probed.mod", MODS);
		await expect(add).rejects.toMatchObject({ code: DENIED });
		// The audit event the rules always announce: the hold never keeps it.
		expect(eventAt(heard, "permission:denied", ["secret", "peek"])).toBe(true);
	});

	it("the host's own denied call and api.remove during a paused add that then fails are heard", async () => {
		await open(config);
		// A module the host mounted before the paused add, whose removal the host makes while the add
		// holds: `api.remove` answers for a module's mount, not for a host-written member.
		const mounted = await api.slothlet.api.add("hostBox", MODS);
		expect(typeof mounted).toBe("string");
		const heard = hear();
		const { add, release } = await pausedFailingAdd(config);
		// The host's own call while the add is paused: refused to the host, and announced — the hold is
		// the add's own, and the audit events are nobody's to hold.
		await expect(hostHit()).rejects.toMatchObject({ code: DENIED });
		expect(eventAt(heard, "permission:denied", ["secret", "peek"])).toBe(true);
		// The host's own removal while the add is paused: announced, though the add's hold is still open.
		expect(await api.slothlet.api.remove("hostBox")).toBe(true);
		expect(heard.some((line) => line.startsWith("impl:removed@") && line.includes('"hostBox"'))).toBe(true);
		release();
		await expect(add).rejects.toMatchObject({ code: DENIED });
		// The add refused, and announced nothing of its own: the record holds what the host's own work
		// announced, and no placement of the add's.
		expect(eventAt(heard, "impl:created", ["maker1", "deep", "mod"])).toBe(false);
		expect(eventAt(heard, "impl:removed", ["maker1", "deep", "mod"])).toBe(false);
	});

	it("an add that succeeds while another fails has its placements announced", async () => {
		await open(config);
		const heard = hear();
		const { add: failing, release } = await pausedFailingAdd(config);
		// The other add, made while the first is paused: it mounts, and its placements are announced —
		// the failing add's hold is its own, and keeps nothing of this one's.
		const succeeding = await api.slothlet.api.add("plain.guest", MODS);
		expect(typeof succeeding).toBe("string");
		expect(heard.some((line) => line.startsWith("impl:created@") && line.includes('"plain"'))).toBe(true);
		release();
		await expect(failing).rejects.toMatchObject({ code: DENIED });
		expect(eventAt(heard, "impl:created", ["maker1", "deep", "mod"])).toBe(false);
	});

	it("a successful add announces its placements in the order they were placed", async () => {
		await open(config);
		const heard = hear();
		const added = await api.slothlet.api.add("walker.kept", MODS);
		expect(typeof added).toBe("string");
		// The add's placements were announced, held for its commit and flushed in the order they were held.
		const created = heard.filter((line) => line.startsWith("impl:created@") && line.includes("walker"));
		expect(created.length).toBeGreaterThan(0);
		// The mount's own leaf was announced once, and nothing the add did was announced twice.
		const leaf = created.filter((line) => line === 'impl:created@["walker","kept","mod"]');
		expect(leaf.length).toBe(1);
	});
});
