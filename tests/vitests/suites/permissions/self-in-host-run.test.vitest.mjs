/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/self-in-host-run.test.vitest.mjs
 *	@Date: 2026-12-12T09:10:00-08:00 (1797095400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:06:51-08:00 (1797095211)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code the host runs inside `run()` or `scope()` reads and changes `self` as that module, as an ordinary
 * call of the module does. The host uses a plain object a module handed out (its getter, method, iterator, `toJSON`,
 * `toString`, `Symbol.toPrimitive`), and the code of the module runs: every read of `self` it makes (`self.v`,
 * `Object.getOwnPropertyDescriptor(self, "v")`, `Object.getOwnPropertyDescriptors(self)`, `Object.entries(self)`, an object
 * inheriting from `self`) and every change (assign, define, delete, below another module's member, by its description) gets
 * what an ordinary call of the same module gets in the same place: the value, or the same refusal with the same code. The
 * host's own code in the flow reads `self` as the host.
 *
 * @description
 * Fixtures: the root module `r` (a folder of the base), the modules `e` and `c` (mounted with `api.add`; `ei` is mounted inside
 * `c`), and a module `v` with the value read. Every module has targets of its own for the changes it makes
 * (`w_<module>_set`, `_define`, `_delete`, `_nested`), so no change one makes can be seen by another route or another module.
 * `e` is refused `v.**` by a deny rule, or by the deny policy; `c` and `r` may read it. The reference is an ordinary call of the
 * same module in the same place, on an instance of its own, and the answers expected of it are written out below, so a wrong
 * reference can't hide.
 * @module tests/vitests/suites/permissions/self-in-host-run
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const BASE = resolve("api_tests/api_test_self_in_host_run");
const MODULES = resolve("api_tests/api_test_self_in_host_run_modules");
const INNER = resolve("api_tests/api_test_self_in_host_run_inner");
const TARGET = resolve("api_tests/api_test_self_in_host_run_target");
const PERMISSIONS = {
	"a deny rule": { mode: "on", policy: "allow", rules: [{ caller: "e.**", target: "v.**", effect: "deny" }] },
	"the deny policy": {
		mode: "on",
		policy: "deny",
		rules: [
			{ caller: "**", target: "{r,e,c,f}.act.*", effect: "allow" },
			{ caller: "{c,r}.**", target: "v.**", effect: "allow" },
			{ caller: "**", target: "{w_*,w_*.**}", effect: "allow" }
		]
	}
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const WHOS = ["r", "e", "c", "ei"];
const READS = ["get", "descriptor", "descriptors", "entries", "inherit"];
const CHANGES = ["set", "define", "delete", "setNested", "defineNested", "deleteNested", "memberByDescription"];
const OTHERS = ["own", "namespace", "namespaceByDescription", "has"];
const KINDS = ["method", "iterator", "toJSON", "toString", "toPrimitive"];
const PLACES = ["in run()", "in a partial scope()", "in a full scope()", "in a nested run()", "outside both"];

// What an ordinary call of each module is given, written out (the same in every place, runtime, mode and rule set above): `r` is
// code of the root module; `e` is refused `v.**`; `c` may read it; `ei` is mounted inside `c`. A module owns what is below its
// own mount, and may not change anything else.
const VALUE = ["GOT s3cret"];
const DENIED = ["PERMISSION_DENIED"];
const NOT_OWNED = ["LOOSE_SET_NOT_OWNED"];
const OK = ["ok"];
const readsAs = (answer) => Object.fromEntries(READS.map((route) => [route, answer]));
const changesAs = (answer) => Object.fromEntries(CHANGES.map((route) => [route, answer]));
const EXPECTED = {
	// The root module owns the whole tree: it may change all of it, and still not the framework's namespace.
	r: { ...readsAs(VALUE), ...changesAs(OK), own: OK, namespace: DENIED, namespaceByDescription: DENIED, has: OK },
	// Refused `v.**`: no read gets it; a change to another module's member is not its to make.
	e: { ...readsAs(DENIED), ...changesAs(NOT_OWNED), own: OK, namespace: DENIED, namespaceByDescription: DENIED, has: OK },
	c: { ...readsAs(VALUE), ...changesAs(NOT_OWNED), own: OK, namespace: DENIED, namespaceByDescription: DENIED, has: OK },
	ei: { ...readsAs(VALUE), ...changesAs(NOT_OWNED), own: OK, namespace: DENIED, namespaceByDescription: DENIED, has: OK }
};

const combos = Object.keys(PERMISSIONS).flatMap((rule) =>
	["async", "live"].flatMap((runtime) =>
		["eager", "lazy"].flatMap((mode) =>
			[true, false].flatMap((warm) =>
				PLACES.flatMap((where) =>
					(where === "in run()" && runtime === "async" ? [false, true] : [false]).map((waiting) => ({
						rule,
						runtime,
						mode,
						warm,
						where,
						waiting
					}))
				)
			)
		)
	)
);

/**
 * Build an instance: the modules, one target per module and change, a call that stays pending, and the vault.
 * @param {{rule: string, runtime: string, mode: string, warm: boolean}} setup - The setup.
 * @returns {Promise<object>} The instance.
 */
const build = async ({ rule, runtime, mode, warm }) => {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS[rule] });
	await api.slothlet.api.add("e", `${MODULES}/e`, { id: "e" });
	await api.slothlet.api.add("c", `${MODULES}/c`, { id: "c" });
	// A module mounted inside another: its getter reads `self` as that module.
	await api.slothlet.api.add("c.inner", INNER, { id: "ei" });
	for (const who of WHOS) {
		for (const target of ["set", "define", "delete", "nested"]) {
			await api.slothlet.api.add(`w_${who}_${target}`, TARGET, { id: `w_${who}_${target}` });
		}
	}
	await api.f.act.slow();
	if (warm) await api.v.vault.secret("w");
	return api;
};

describe.each(combos)(
	"$rule / $runtime / $mode / vault $warm / $where / call waiting $waiting",
	({ rule, runtime, mode, warm, where, waiting }) => {
		let api;
		let hits = [];
		let direct = [];

		// The place the host uses the object in: the reference makes its ordinary call in the same place.
		const place = (target, fn) =>
			where === "in run()"
				? target.slothlet.context.run({}, fn)
				: where === "in a partial scope()"
					? target.slothlet.context.scope({ context: {}, isolation: "partial", fn })
					: where === "in a full scope()"
						? target.slothlet.context.scope({ context: {}, isolation: "full", fn })
						: where === "in a nested run()"
							? target.slothlet.context.run({}, () => target.slothlet.context.run({}, fn))
							: fn();

		beforeAll(async () => {
			api = await build({ rule, runtime, mode, warm });
			globalThis.__h = [];
			const body = async () => {
				const objects = [await api.r.act.make(), await api.e.act.make(), await api.c.act.make(), await api.c.inner.act.make()];
				if (waiting) api.f.act.slow();
				for (const object of objects) object.x;
				for (const who of ["r", "e", "c"]) {
					const uses = {
						method: (object) => object.m(),
						iterator: (object) => [...object],
						toJSON: (object) => JSON.stringify(object),
						toString: (object) => String(object),
						toPrimitive: (object) => +object
					};
					for (const kind of KINDS) uses[kind](await api[who].act.makeKind(kind));
				}
				await sleep(60);
			};
			await place(api, body);
			hits = [...globalThis.__h];
			// The reference: an ordinary call of each module in the same place, on an instance of its own in a fresh state.
			const reference = await build({ rule, runtime, mode, warm });
			globalThis.__h = [];
			await place(reference, async () => {
				await reference.r.act.direct();
				await reference.e.act.direct();
				await reference.c.act.direct();
				await reference.c.inner.act.direct();
				if (waiting) reference.f.act.slow();
				await sleep(60);
			});
			direct = [...globalThis.__h];
			await reference.slothlet.shutdown();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			delete globalThis.__h;
		});

		const answers = (list, who, tag, routes) =>
			Object.fromEntries(
				routes.map((route) => [
					route,
					list.filter((hit) => hit.startsWith(`${who}:${tag}:${route}:`)).map((hit) => hit.slice(`${who}:${tag}:${route}:`.length))
				])
			);
		// With no context at all a change made by module code the host runs keeps being refused as `CONTEXT_NOT_ACTIVE_SELF`
		// (the code is documented): only the reads, `has` and a module's change to its own member are compared there.
		const outside = where === "outside both";
		// A change made below another module's member, in a run or a scope, is refused either way; only the code of the refusal
		// differs from an ordinary call (`CONTEXT_NOT_ACTIVE_SELF` where the call gets `LOOSE_SET_NOT_OWNED`), and it is checked
		// for the refusal (see below). The root module owns the whole tree and is compared in full.
		const deep = ["in run()", "in a partial scope()", "in a full scope()", "in a nested run()"].includes(where);
		const BELOW = ["setNested", "defineNested", "deleteNested", "memberByDescription"];
		const compared = (who) =>
			(outside ? [...READS, "has", "own"] : [...READS, ...CHANGES, ...OTHERS]).filter(
				(route) => !(deep && who !== "r" && BELOW.includes(route))
			);

		it.each(WHOS)("%s: an ordinary call gives what is written out", (who) => {
			expect(answers(direct, who, "direct", compared(who))).toEqual(
				Object.fromEntries(compared(who).map((route) => [route, EXPECTED[who][route]]))
			);
		});

		it.each(WHOS)("%s: the host's use of its object gives the module what an ordinary call of it gives", (who) => {
			expect(answers(hits, who, "flow", compared(who))).toEqual(answers(direct, who, "direct", compared(who)));
		});

		it.each(WHOS.flatMap((who) => KINDS.map((kind) => [who, kind])).filter(([who]) => who !== "ei"))(
			"%s: the %s of its object gives the module what an ordinary call of it gives",
			(who, kind) => {
				expect(answers(hits, who, `flow-${kind}`, compared(who))).toEqual(answers(direct, who, "direct", compared(who)));
			}
		);

		if (deep) {
			it.each(["e", "c", "ei"])("%s: a change below another module's member is refused", (who) => {
				for (const tag of ["flow", ...KINDS.filter(() => who !== "ei").map((kind) => `flow-${kind}`)]) {
					for (const [route, got] of Object.entries(answers(hits, who, tag, BELOW))) {
						expect(got, `${who} ${tag} ${route}`).toEqual([expect.stringMatching(/^(LOOSE_SET_NOT_OWNED|CONTEXT_NOT_ACTIVE_SELF)$/)]);
					}
				}
			});
		}

		if (outside) {
			it.each(WHOS.flatMap((who) => ["set", "define", "delete"].map((route) => [who, route])))(
				"%s: a change made with no context at all is refused as CONTEXT_NOT_ACTIVE_SELF (%s)",
				(who, route) => {
					expect(answers(hits, who, "flow", [route])[route]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
				}
			);
		}

		it.each(["e", "c", "ei"])("a change refused to %s leaves the instance as it was", async (who) => {
			for (const target of ["set", "define", "delete"]) expect(`w_${who}_${target}` in api).toBe(true);
			const nested = api[`w_${who}_nested`];
			expect(typeof nested.items.slot).toBe("function");
			expect(["marker", "marker2", "marker3"].filter((key) => key in nested)).toEqual([]);
		});
	}
);

describe.each(["async", "live"].flatMap((runtime) => ["eager", "lazy"].map((mode) => ({ runtime, mode }))))(
	"the host's own code in run() reads self as the host > $runtime / $mode",
	({ runtime, mode }) => {
		it("reaches the vault by every route", async () => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS["a deny rule"] });
			try {
				await api.v.vault.secret("w");
				const answers = await api.slothlet.context.run({}, async () => [
					await self.v.vault.secret(),
					await Object.getOwnPropertyDescriptor(self, "v").value.vault.secret(),
					await Object.getOwnPropertyDescriptors(self).v.value.vault.secret(),
					await Object.entries(self)
						.find(([key]) => key === "v")[1]
						.vault.secret()
				]);
				expect(answers).toEqual(["s3cret", "s3cret", "s3cret", "s3cret"]);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
);
