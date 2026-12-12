/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/self-in-host-run.test.vitest.mjs
 *	@Date: 2026-12-12T09:10:00-08:00 (1797095400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:10:00-08:00 (1797095400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code the host runs inside `run()` reads a member of `self` as that module, by every route that reaches
 * one: `self.v`, `Object.getOwnPropertyDescriptor(self, "v")`, `Object.getOwnPropertyDescriptors(self)`, `Object.entries(self)`
 * and an object inheriting from `self`. A module a rule refuses `v.vault` gets none of its nodes by any of them; a module the
 * rules allow it gets its value by every route; the host's own code reads `self` as the host.
 *
 * @description
 * Fixture `api_test_self_in_host_run`: `e` (refused) and `c` (allowed) each export an object whose getter reads the vault by the
 * five routes and records what each gave; the host reads the getter (`o.x`) in `run()`, in a partial `scope()` and outside
 * both, with another call waiting or not, with the vault loaded or not. Rules: a deny rule on `e` with the default policy
 * allow, and the deny policy with allow rules for the modules. Async and live; eager and lazy.
 * @module tests/vitests/suites/permissions/self-in-host-run
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const BASE = resolve("api_tests/api_test_self_in_host_run");
const ROUTES = ["get", "descriptor", "descriptors", "entries", "inherit"];
const PERMISSIONS = {
	"a deny rule": { mode: "on", policy: "allow", rules: [{ caller: "e.**", target: "v.**", effect: "deny" }] },
	"the deny policy": {
		mode: "on",
		policy: "deny",
		rules: [
			{ caller: "**", target: "{e,c,f}.act.*", effect: "allow" },
			{ caller: "c.**", target: "v.**", effect: "allow" }
		]
	}
};
const INNER = resolve("api_tests/api_test_self_in_host_run_inner");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const WRITES = ["set", "setNested", "define", "delete", "own", "namespace", "namespaceByDescription", "memberByDescription", "has"];
const KINDS = ["method", "iterator", "toJSON", "toString", "toPrimitive"];

const combos = Object.keys(PERMISSIONS).flatMap((rule) =>
	["async", "live"].flatMap((runtime) =>
		["eager", "lazy"].flatMap((mode) =>
			[true, false].flatMap((warm) =>
				["in run()", "in a partial scope()", "in a nested run()", "outside both"].flatMap((where) =>
					[false, true].map((waiting) => ({ rule, runtime, mode, warm, where, waiting }))
				)
			)
		)
	)
);

describe.each(combos)(
	"$rule / $runtime / $mode / vault $warm / $where / call waiting $waiting",
	({ rule, runtime, mode, warm, where, waiting }) => {
		let api;
		let hits = [];
		let direct = [];

		// The place the host reads the getter in: the reference makes its ordinary call in the same place.
		const place = (target, fn) =>
			where === "in run()"
				? target.slothlet.context.run({}, fn)
				: where === "in a partial scope()"
					? target.slothlet.context.scope({ context: {}, isolation: "partial", fn })
					: where === "in a nested run()"
						? target.slothlet.context.run({}, () => target.slothlet.context.run({}, fn))
						: fn();

		beforeAll(async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS[rule] });
			// A module mounted inside another: its getter reads `self` as that module.
			await api.slothlet.api.add("c.inner", INNER, { id: "ei" });
			await api.f.act.slow();
			if (warm) await api.v.vault.secret("w");
			globalThis.__h = [];
			const body = async () => {
				const refused = await api.e.act.make();
				const allowed = await api.c.act.make();
				const inner = await api.c.inner.act.make();
				const kinds = [await api.e.act.makeKinds(), await api.c.act.makeKinds()];
				if (waiting) api.f.act.slow();
				refused.x;
				allowed.x;
				inner.x;
				for (const kind of kinds) {
					kind.m();
					[...kind];
					JSON.stringify(kind);
					String(kind);
					+kind;
				}
				await sleep(60);
			};
			await place(api, body);
			hits = [...globalThis.__h];
			// The reference: an ordinary call of each module, in the same place, on an api of its own so a change one made is not seen by the other.
			const reference = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS[rule] });
			await reference.slothlet.api.add("c.inner", INNER, { id: "ei" });
			await reference.f.act.slow();
			if (warm) await reference.v.vault.secret("w");
			globalThis.__h = [];
			await place(reference, async () => {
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

		const answer = (list, who, tag, route) =>
			list.filter((hit) => hit.startsWith(`${who}:${tag}:${route}:`)).map((hit) => hit.slice(`${who}:${tag}:${route}:`.length));

		it.each(ROUTES)("the refused module is given nothing by %s", (route) => {
			expect(answer(hits, "e", "flow", route).join()).not.toContain("GOT");
		});

		it.each(ROUTES)("the allowed module is given its value by %s", (route) => {
			expect(answer(hits, "c", "flow", route)).toContain("GOT s3cret");
		});

		// An ordinary call of the same module is the reference: the same value, or the same refusal and code. With no context at all a
		// change made by module code the host runs keeps being refused as `CONTEXT_NOT_ACTIVE_SELF`, as before (see below).
		const comparable = (route) => !(where === "outside both" && WRITES.includes(route) && route !== "has" && route !== "own");
		it.each(["e", "c"].flatMap((who) => [...ROUTES, ...WRITES].filter(comparable).map((route) => [who, route])))(
			"%s: %s answers as an ordinary call of the module does",
			(who, route) => {
				expect(answer(hits, who, "flow", route)).toEqual(answer(direct, who, "direct", route));
			}
		);

		it("a module mounted inside another is held to its own rights: the same answers as an ordinary call of it", () => {
			for (const route of [...ROUTES, ...WRITES].filter(comparable)) {
				expect(answer(hits, "ei", "flow", route)).toEqual(answer(direct, "ei", "direct", route));
			}
		});

		it.each(KINDS.flatMap((kind) => ["e", "c"].map((who) => [kind, who])))(
			"the %s of an object module %s handed out: its code reads `self` as that module (the refused one is given nothing, the allowed one its value)",
			(kind, who) => {
				const flow = hits.filter((hit) => hit.startsWith(`${who}:flow-${kind}:`));
				if (who === "e") expect(flow.join()).not.toContain("GOT");
				else expect(flow).toContain(`c:flow-${kind}:get:GOT s3cret`);
			}
		);

		if (where === "outside both") {
			// With no context at all a change made by module code the host runs is refused as `CONTEXT_NOT_ACTIVE_SELF`, as before.
			it.each(["e", "c"].flatMap((who) => ["set", "define", "delete"].map((route) => [who, route])))(
				"%s: a change made with no context at all is refused as CONTEXT_NOT_ACTIVE_SELF (%s)",
				(who, route) => {
					expect(answer(hits, who, "flow", route)).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
				}
			);
		}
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

describe.each(["eager", "lazy"].map((mode) => ({ mode })))(
	"on the live runtime the description of self is already refused to a refused module, as it is > $mode",
	({ mode }) => {
		it.each(["descriptor", "descriptors"])("%s gives it nothing in run()", async (route) => {
			const api = await slothlet({ base: BASE, mode, runtime: "live", silent: true, permissions: PERMISSIONS["a deny rule"] });
			try {
				await api.v.vault.secret("w");
				globalThis.__h = [];
				await api.slothlet.context.run({}, async () => {
					const refused = await api.e.act.make();
					refused.x;
					await sleep(40);
				});
				expect(globalThis.__h.filter((hit) => hit.startsWith(`e:flow:${route}:`)).join()).not.toContain("GOT");
			} finally {
				await api.slothlet.shutdown();
				delete globalThis.__h;
			}
		});
	}
);
