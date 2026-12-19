/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/held-fronted-agree.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A kept held handle answers as the same kept direct handle, and an explicit write deny at the fronted
 * path refuses every route (#1394 round 5).
 *
 * @description
 * A module grabs a handle to the node it fronts (`held`, which fronts `m.def`, the module's own Proxy) and a handle to
 * that node itself (`direct`), and the host calls the grabbed ops later, outside any call. Whatever the fronted node's
 * own answers are, the held handle must answer the same: a write through the held path is the fronted node's write, and
 * the fronted node's traps make every check the direct path makes, with the writer the held-path check passed. Each
 * route runs on an api of its own, so one route's answer never feeds another's. Under a deny policy that grants the
 * held path only and reads the fronted node, the writes the direct handle is refused, the held handle is refused too.
 * Under a policy that explicitly denies the fronted path's writes, every change-shaped op is refused through every
 * route, held and direct, kept and live.
 *
 * Fixture: `api_tests/api_test_own_proxy_run` — `m.def` the module's own Proxy with logged write-shaped traps,
 * `m.wr` the grabbing module, `held` the host's member fronting `m.def`.
 * @module tests/vitests/suites/run/held-fronted-agree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_own_proxy_run/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The ops the grabbed handles make, over the node each was grabbed from. */
const OPS = ["setOld", "setNew", "defNew", "defOld", "del", "proto", "pe"];

/**
 * The op the fronted path's own answers refuse through the traps, as the direct handle is: a preventExtensions is
 * refused after its trap ran (the round-5 review's LOW 5, its own issue). A set, a definition, a removal and a
 * prototype set on the module's own Proxy are allowed through the traps under any policy (the round-5 ruling), so
 * only an explicit deny at the fronted path refuses them.
 * @type {string[]}
 */
const REFUSED_OPS = ["pe"];

/** The module's Proxy's state before any row wrote it (the `v` getter answers as JSON.stringify reads it). */
const cleanDef = JSON.stringify({ n: 0, b: 0, v: 0 });

/** The rules that grant the grabbing module the held path and a read of the fronted node, with no write of it. */
const readFronted = (policy) => ({
	mode: "on",
	policy,
	rules: [
		{ caller: "m.wr.**", target: "held", effect: "allow" },
		{ caller: "m.wr.**", target: "held.**", effect: "allow" },
		{ caller: "m.wr.**", target: "m.def:read", effect: "allow" },
		{ caller: "m.wr.**", target: "m.def.**:read", effect: "allow" }
	]
});

/** The same, with the fronted path's writes explicitly denied. */
const denyFronted = (policy) => ({
	mode: "on",
	policy,
	rules: [
		...readFronted(policy).rules,
		{ caller: "m.wr.**", target: "m.def:write", effect: "deny" },
		{ caller: "m.wr.**", target: "m.def.**:write", effect: "deny" }
	]
});

describe.each(CONFIGS)("a kept held handle answers as the same kept direct handle ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api under a deny policy whose only write grant is the held path, and front `m.def` with the host's
	 * own `held` member.
	 * @returns {Promise<object>} The api.
	 */
	async function boot() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: readFronted("deny") });
		opened.push(api);
		await api.m.def;
		await api.m.wr;
		api.held = api.m.def;
		return api;
	}

	/**
	 * What an op through a route answered, on an api of the route's own.
	 * @param {"held"|"direct"} which - The member grabbed.
	 * @param {"grab"|"live"} how - Kept (grabbed, called later) or live (the module runs the op in its own call).
	 * @param {string} name - The op's name.
	 * @returns {Promise<string>} What the op answered, or the error's code.
	 */
	async function outcome(which, how, name) {
		const api = await boot();
		let out;
		try {
			out = how === "grab" ? String(await (await api.m.wr.grab(which))[name]()) : String(await api.m.wr.live(which, name));
		} catch (error) {
			out = `threw ${error.code ?? error.name}`;
		}
		await api.slothlet.shutdown();
		return out;
	}

	it.each(OPS)("%s answers the same through the kept held handle as through the kept direct handle", async (name) => {
		const heldOut = await outcome("held", "grab", name);
		const directOut = await outcome("direct", "grab", name);
		expect(heldOut).toBe(directOut);
		if (runtime === "live" && REFUSED_OPS.includes(name)) expect(directOut).toBe("threw PERMISSION_DENIED");
	});

	it.each(OPS)("%s answers the same through a live held call as through a live direct call", async (name) => {
		const heldOut = await outcome("held", "live", name);
		const directOut = await outcome("direct", "live", name);
		expect(heldOut).toBe(directOut);
		if (runtime === "live" && REFUSED_OPS.includes(name)) {
			expect(directOut).toBe("threw PERMISSION_DENIED");
			expect(heldOut).toBe("threw PERMISSION_DENIED");
		}
	});
});

describe.each(CONFIGS)("an explicit write deny at the fronted path refuses every route ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api under the given policy with the held path granted and the fronted node's writes explicitly
	 * denied, and front `m.def` with the host's own `held` member.
	 * @param {"allow"|"deny"} policy - The policy.
	 * @returns {Promise<object>} The api.
	 */
	async function boot(policy) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: denyFronted(policy) });
		opened.push(api);
		await api.m.def;
		await api.m.wr;
		api.held = api.m.def;
		return api;
	}

	/**
	 * What an op through a route answered, on an api of the route's own.
	 * @param {"allow"|"deny"} policy - The policy to boot under.
	 * @param {"held"|"direct"} which - The member grabbed.
	 * @param {"grab"|"live"} how - Kept (grabbed, called later) or live (the module runs the op in its own call).
	 * @param {string} name - The op's name.
	 * @returns {Promise<string>} What the op answered, or the error's code.
	 */
	async function outcome(policy, which, how, name) {
		const api = await boot(policy);
		let out;
		try {
			out = how === "grab" ? String(await (await api.m.wr.grab(which))[name]()) : String(await api.m.wr.live(which, name));
		} catch (error) {
			out = `threw ${error.code ?? error.name}`;
		}
		await api.slothlet.shutdown();
		return out;
	}

	it.each(OPS)("%s is refused through the kept held handle and the kept direct handle", async (name) => {
		const heldOut = await outcome("allow", "held", "grab", name);
		const directOut = await outcome("allow", "direct", "grab", name);
		expect(heldOut).toBe("threw PERMISSION_DENIED");
		expect(directOut).toBe("threw PERMISSION_DENIED");
	});

	it.each(OPS)("%s is refused through a live held call and a live direct call", async (name) => {
		const liveHeldOut = await outcome("allow", "held", "live", name);
		const liveDirectOut = await outcome("allow", "direct", "live", name);
		expect(liveHeldOut).toBe("threw PERMISSION_DENIED");
		expect(liveDirectOut).toBe("threw PERMISSION_DENIED");
	});

	it.each(OPS)("%s is refused through every route under the deny policy too", async (name) => {
		const heldOut = await outcome("deny", "held", "grab", name);
		const directOut = await outcome("deny", "direct", "grab", name);
		const liveHeldOut = await outcome("deny", "held", "live", name);
		const liveDirectOut = await outcome("deny", "direct", "live", name);
		expect(heldOut).toBe("threw PERMISSION_DENIED");
		expect(directOut).toBe("threw PERMISSION_DENIED");
		expect(liveHeldOut).toBe("threw PERMISSION_DENIED");
		expect(liveDirectOut).toBe("threw PERMISSION_DENIED");
	});

	it("a set through the kept handles leaves the module's state and its traps alone", async () => {
		const api = await boot("allow");
		globalThis.PXCALLS.length = 0;
		const grabbed = await api.m.wr.grab("held");
		let heldOut;
		try {
			heldOut = String(await grabbed.setOld());
		} catch (error) {
			heldOut = `threw ${error.code ?? error.name}`;
		}
		expect(heldOut).toBe("threw PERMISSION_DENIED");
		expect(JSON.stringify(globalThis.PXT.def)).toBe(cleanDef);
		expect(globalThis.PXCALLS).toEqual([]);
	});
});
