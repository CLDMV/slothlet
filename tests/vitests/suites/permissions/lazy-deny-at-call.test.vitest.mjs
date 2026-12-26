/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-deny-at-call.test.vitest.mjs
 *	@Date: 2026-12-21T22:52:16-08:00 (1797922336)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T07:58:52-08:00 (1797955132)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call the rules deny by the path the caller names throws at the call in lazy mode, whether or not the
 * node it names has loaded, as it does in eager mode.
 *
 * @description
 * Fixture `api_test_1705_deny_at_call`: `secret` (the denied module), `open` (an allowed one), `data2` (a Proxy in its
 * data that calls `secret` when a mount below it is read), `caller` (a module that calls `secret` at each read site).
 *
 * - A denied call throws `PERMISSION_DENIED` at the call, with the target loaded and not. Nothing is returned to react
 *   to, so `.catch` chained onto the call, `Promise.all`, `race`, `any` and `allSettled` around it never run.
 * - An add whose walk makes a denied call is refused with nothing placed and nothing reported afterwards.
 * - A call the rules allow to a node that has not loaded still waits for the load and resolves.
 * - With the permission system off or disabled nothing is refused.
 *
 * @module tests/vitests/suites/permissions/lazy-deny-at-call
 */
import { describe, expect, it, afterEach, beforeEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.resolve(HERE, "../../../../api_tests/api_test_1705_deny_at_call");
const API = path.join(FIXTURE, "api");
const MODS = path.join(FIXTURE, "mods");
const MODS_BUILD = path.join(FIXTURE, "mods-build");
const DENIED = "PERMISSION_DENIED";

const RULES = { policy: "allow", rules: [{ caller: "**", target: "secret.**", effect: "deny" }] };

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const attribution of ["precise", "fast"]) CONFIGS.push({ name: `${mode}/${runtime}/${attribution}`, mode, runtime, attribution });

let api = null;
beforeEach(() => {
	globalThis.__t1705 = { getter: 0, loads: 0, ran: 0 };
});
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime, attribution }, permissions = { ...RULES, caller: { attribution } }) => {
	api = await slothlet({ base: API, mode, runtime, silent: true, permissions });
	return api;
};

/** The code a call or add ends with, whether it threw at the call or rejected: `ok` when it did neither. */
const outcome = async (fn) => {
	try {
		await fn();
		return "ok";
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/** Wait for the target's load to finish, then give the event loop one turn, so anything a refused call left behind has run. */
const settled = async () => {
	await api.secret;
	await new Promise((resolve) => setImmediate(resolve));
};

/**
 * Run `fn`, wait for the target's load to finish, give the event loop one turn, and return what it ended with and every
 * rejection nothing handled. A refusal rejected again once the load finishes is caught by the row that caused it.
 */
const withReports = async (fn) => {
	const reports = [];
	const on = (reason) => reports.push(reason?.code ?? String(reason));
	process.on("unhandledRejection", on);
	try {
		const ended = await outcome(fn);
		await settled();
		return { ended, reports };
	} finally {
		process.off("unhandledRejection", on);
	}
};

describe.each(CONFIGS)("a denied call throws at the call: $name", (config) => {
	for (const loaded of [false, true]) {
		const when = loaded ? "target loaded" : "target not loaded";

		it(`a module's call throws at the call, so a .catch chained straight on it is never reached, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			const { ended, reports } = await withReports(() => api.caller.catchChained());
			expect(ended).toBe(DENIED);
			expect(reports).toEqual([]);
		});

		it(`a module's call throws inside its own try, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			expect(await api.caller.guarded()).toBe(DENIED);
		});

		for (const combinator of ["all", "allSettled", "race", "any"]) {
			it(`a module's Promise.${combinator}([call()]) throws while the array is built, ${when}`, async () => {
				await open(config);
				if (loaded) await api.secret;
				expect(await api.caller.inside(combinator)).toBe(DENIED);
				const { ended, reports } = await withReports(() => api.caller[combinator]());
				expect(ended).toBe(DENIED);
				expect(reports).toEqual([]);
			});
		}

		for (const site of [
			"dotted",
			"bracket",
			"destructured",
			"applied",
			"called",
			"reflectApply",
			"nested",
			"getterMember",
			"constructed"
		]) {
			it(`a module's ${site} call throws at the call, ${when}`, async () => {
				await open(config);
				if (loaded) await api.secret;
				expect(await api.caller.inside(site)).toBe(DENIED);
				const { ended, reports } = await withReports(() => api.caller[site]());
				expect(ended).toBe(DENIED);
				expect(reports).toEqual([]);
			});
		}

		it(`a denied call is never run, queued behind the load or not, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			expect(await api.caller.inside("dotted")).toBe(DENIED);
			// A call queued behind the load would have run by now.
			await settled();
			expect(globalThis.__t1705.ran).toBe(0);
		});

		it(`a call through a node kept inside returned data is refused at the call and runs nothing, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			const box = await api.caller.handBox();
			const { ended, reports } = await withReports(() => box.node.peek());
			expect(ended).toBe(DENIED);
			expect(reports).toEqual([]);
			expect(globalThis.__t1705.ran).toBe(0);
		});

		it(`a denied call runs no getter, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			expect(await api.caller.inside("getterMember")).toBe(DENIED);
			await settled();
			expect(globalThis.__t1705.getter).toBe(0);
		});

		it(`an add whose module evaluation makes a denied call is refused and nothing is placed, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			const { ended, reports } = await withReports(() => api.slothlet.api.add("built", MODS_BUILD));
			expect(ended).not.toBe("ok");
			expect(reports).toEqual([]);
			expect(api.built).toBeUndefined();
		});

		it(`the issue's shape, an add whose walk reaches a Proxy that calls the denied module, is refused, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			const { ended, reports } = await withReports(() => api.slothlet.api.add("data2.deep.l4.mod", MODS));
			expect(ended).toBe(DENIED);
			expect(reports).toEqual([]);
			expect(Object.keys(api.data2.deep.l4)).not.toContain("mod");
		});

		it(`a root add whose content member is a Proxy that calls the denied module places nothing, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			let armed = true;
			const probed = new Proxy(
				{ n: 2 },
				{
					get(target, key) {
						if (armed) void api.secret.peek();
						return Reflect.get(target, key);
					}
				}
			);
			const { ended, reports } = await withReports(() =>
				api.slothlet.api.add("", { keep: { n: 1 }, held: probed }, { collision: { force: true } })
			);
			armed = false;
			expect(ended).toBe(DENIED);
			expect(reports).toEqual([]);
			expect(api.keep).toBeUndefined();
		});

		it(`a nested add whose content member is a Proxy that calls the denied module on a descriptor read places nothing, ${when}`, async () => {
			await open(config);
			if (loaded) await api.secret;
			let armed = true;
			const content = {
				hello: () => "hello",
				probed: new Proxy(
					{ v: 1 },
					{
						getOwnPropertyDescriptor(target, key) {
							if (armed) void api.secret.peek();
							return Reflect.getOwnPropertyDescriptor(target, key);
						}
					}
				)
			};
			const { ended, reports } = await withReports(() => api.slothlet.api.add("box.inner", content));
			armed = false;
			expect(ended).toBe(DENIED);
			expect(reports).toEqual([]);
			expect(api.box).toBeUndefined();
		});
	}

	it("an allowed call to a node that has not loaded waits for the load and resolves", async () => {
		await open(config);
		expect(await api.open.ok()).toBe("ok");
	});

	it("an allowed call a module makes to a node that has not loaded resolves", async () => {
		await open(config);
		expect(await api.caller.allowed()).toBe("ok");
	});

	it("the host's call to a node nothing denies resolves after a denied call was refused", async () => {
		await open(config);
		expect(await outcome(() => api.caller.dotted())).toBe(DENIED);
		expect(await api.open.ok()).toBe("ok");
	});
});

describe.each(CONFIGS.filter((config) => config.attribution === "precise"))("no refusals without the rules: $name", (config) => {
	for (const mode of ["off", "disabled"]) {
		it(`permissions ${mode}: denied-by-rule calls are answered`, async () => {
			await open(config, { ...RULES, mode });
			expect(await api.secret.poke()).toBe("poke");
			expect(await api.caller.dotted()).toBe("peek");
			expect(await outcome(() => api.slothlet.api.add("data2.deep.l4.mod", MODS))).toBe("ok");
		});
	}

	it("no permissions config: calls are answered", async () => {
		await open(config, false);
		expect(await api.secret.peek()).toBe("peek");
	});
});
