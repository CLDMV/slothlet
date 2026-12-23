/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-read-only-shapes.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The read-only namespace (#2034): `slothlet.diag` answers host code only, and the rest answers as plain JS.
 *
 * @description
 * `api.slothlet.diag` is a diagnostic endpoint for host code. For module code `slothlet.diag` isn't there, as with
 * `diagnostics: false`: a read gives `undefined`, and `in`, descriptions and listings leave it out. Every use of a `diag`
 * object or function the host passes it is refused with `SLOTHLET_NAMESPACE_HOST_ONLY`. This holds in every permissions
 * mode, outside a run, in a run it opens (through `self.slothlet` and its `run.self` view), when a host run calls it, in a
 * host function it calls or is lent, in a function of its own the host runs, and for values the host passes it or it keeps for later (`api.slothlet`, `api.slothlet.diag`, a function and
 * a nested object under it, the host's `run.self` view). No rule opens it. A change of `diag` is the namespace's refusal,
 * `SLOTHLET_NAMESPACE_READ_ONLY`, for every reader. The host's `reference` and `context` reach host code as they are (the
 * same objects, inside a run and out of one), and a value taken from them and passed to module code is plain JS there.
 *
 * Outside `diag`: a namespace function's `constructor` chain is `Function` for every reader and a change through its
 * `prototype` is refused; an inheritor of `slothlet.env` is refused a variable it holds and takes a name it doesn't hold;
 * a root `api.add` whose folder holds a `slothlet` folder is refused and places nothing. Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/permissions/namespace-read-only-shapes
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import {
	constructorChain,
	diagFromNamespace,
	inheritsEnv,
	passedUses
} from "../../../../api_tests/api_test_namespace_read_only_shapes/lib/shapes.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_namespace_read_only_shapes");

const MODES = ["on", "off", "disabled"];

const READ_ONLY = { threw: "SLOTHLET_NAMESPACE_READ_ONLY" };
const HOST_ONLY = { threw: "SLOTHLET_NAMESPACE_HOST_ONLY" };
/** Reading or calling a member of `undefined`, as with `diagnostics: false`. */
const NOT_THERE = { threw: "TypeError" };

/** What module code gets of `slothlet.diag` through a namespace object it holds: nothing, as with `diagnostics: false`. */
const MODULE_DIAG = {
	read: "undefined",
	reference: NOT_THERE,
	context: NOT_THERE,
	inspect: NOT_THERE,
	describe: NOT_THERE,
	api: NOT_THERE,
	owner: NOT_THERE,
	caches: NOT_THERE,
	keys: false,
	ownKeys: false,
	names: false,
	spread: false,
	entries: false,
	forIn: false,
	descriptors: false,
	has: false,
	hasOwn: false,
	described: false,
	shown: false
};

/** What host code gets of `slothlet.diag`: all of it, `reference` the host's own object. */
const HOST_DIAG = {
	read: "object",
	reference: true,
	context: "object",
	inspect: "object",
	describe: true,
	api: expect.any(String),
	owner: "function",
	caches: true,
	keys: true,
	ownKeys: true,
	names: true,
	spread: true,
	entries: true,
	forIn: true,
	descriptors: true,
	has: true,
	hasOwn: true,
	described: true,
	shown: true
};

/**
 * What module code gets of values the host passed it: no `diag` on the namespace, every use of `diag` itself and of what
 * is under it refused, a change refused as the namespace refuses one, and the host's own objects as plain JS.
 * @param {object} [overrides] - Answers that differ for the way the values were taken.
 * @returns {object} The answers.
 */
const modulePassed = (overrides = {}) => ({
	slothletDiag: "undefined",
	slothletKeys: false,
	diagRead: HOST_ONLY,
	diagKeys: HOST_ONLY,
	diagHas: HOST_ONLY,
	diagDescribed: HOST_ONLY,
	diagPrototype: HOST_ONLY,
	diagExtensible: true,
	diagWrite: READ_ONLY,
	diagDelete: READ_ONLY,
	diagShown: HOST_ONLY,
	inspectCall: HOST_ONLY,
	inspectApply: HOST_ONLY,
	inspectName: HOST_ONLY,
	ownerRead: HOST_ONLY,
	ownerGetCall: HOST_ONLY,
	refRead: 1,
	refNested: 0,
	refWrite: 5,
	refKeys: ["x", "inner"],
	ctxRead: 7,
	...overrides
});

/**
 * The host's reference and context: plain objects the suite compares with what `diag` hands out.
 * @returns {{ reference: object, context: object }} Fresh ones.
 */
const makeHostObjects = () => ({ reference: { x: 1, inner: { a: 0 } }, context: { c: 7 } });

/**
 * The values the host passes module code, taken from a namespace object it holds.
 * @param {object} ns - `api.slothlet` or a run view's `slothlet`.
 * @returns {object} The values.
 */
const valuesFrom = (ns) => ({
	slothlet: ns,
	diag: ns.diag,
	inspect: ns.diag.inspect,
	owner: ns.diag.owner,
	ownerGet: ns.diag.owner.get,
	ref: ns.diag.reference,
	ctx: ns.diag.context
});

describe.each(getMatrixConfigs())("Namespace read-only > diag host only, the rest as plain JS > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	const load = async (mode, extra = {}) => {
		const { reference, context } = makeHostObjects();
		api = await slothlet({
			...config,
			base: path.join(DIR, "base"),
			diagnostics: true,
			reference,
			context,
			permissions: mode === "on" ? { mode: "on", policy: "allow" } : { mode },
			...extra
		});
		return { reference, context };
	};

	describe.each(MODES)("permissions %s", (mode) => {
		it("gives module code no slothlet.diag, in a read and in every listing of self.slothlet, as with diagnostics: false", async () => {
			await load(mode);
			expect(await api.reader.own()).toEqual(MODULE_DIAG);
			await api.shutdown();
			await load(mode, { diagnostics: false });
			expect(await api.reader.own()).toEqual(MODULE_DIAG);
		});

		it("gives module code no diag in a run it opens, through self.slothlet and through its run.self view", async () => {
			await load(mode);
			expect(await api.reader.inOwnRun()).toEqual(MODULE_DIAG);
			expect(await api.reader.inOwnRunSelf()).toEqual(MODULE_DIAG);
		});

		it("gives module code no diag when a host run calls it", async () => {
			await load(mode);
			expect(await api.slothlet.context.run({ q: 1 }, () => api.reader.own())).toEqual(MODULE_DIAG);
			expect(await api.slothlet.context.run.self({ q: 1 }, (view) => view.reader.own())).toEqual(MODULE_DIAG);
		});

		it("refuses module code every use of api.slothlet.diag and what is under it when the host passes it, and hands it the host's own objects as plain JS", async () => {
			const { reference } = await load(mode);
			expect(await api.reader.passed(valuesFrom(api.slothlet))).toEqual(modulePassed());
			// The module's write landed on the host's own object, which the host passed it.
			expect(reference.inner.a).toBe(5);
		});

		it("refuses module code the same uses of values it kept, from a timer", async () => {
			await load(mode);
			await api.reader.keep(valuesFrom(api.slothlet));
			expect(await api.reader.later()).toEqual(modulePassed());
		});

		it("refuses module code diag through the host's run.self view handed to it", async () => {
			const { reference } = await load(mode);
			expect(await api.slothlet.context.run.self({ q: 1 }, (view) => view.reader.passed(valuesFrom(view.slothlet)))).toEqual(
				modulePassed()
			);
			expect(reference.inner.a).toBe(5);
		});

		it("gives module code no diag through a host helper it is lent, in its call and in a function of its own the host runs", async () => {
			await load(mode);
			const lent = {
				slothlet: api.slothlet,
				inspect: api.slothlet.diag.inspect,
				get: (object, route) => route.split(".").reduce((value, key) => value?.[key], object),
				call: (fn) => fn(),
				clone: (object) => ({ ...object })
			};
			expect(await api.reader.lentUses(lent)).toEqual({
				get: "undefined",
				clone: "undefined",
				bound: "undefined",
				inspect: HOST_ONLY,
				job: HOST_ONLY
			});
			const later = await api.reader.readerFor(lent);
			expect(later()).toEqual({ own: "undefined", get: "undefined", inspect: HOST_ONLY, deep: HOST_ONLY });
		});

		it("gives a host function diag where the host calls it, on the api or off it, and not where a module does", async () => {
			await load(mode);
			const state = () => typeof api.slothlet.diag.inspect().instance;
			await api.slothlet.api.add("host", {
				state,
				later: async () => {
					await new Promise((resolve) => setTimeout(resolve, 1));
					return state();
				}
			});
			expect(state()).toBe("string");
			expect(await api.host.state()).toBe("string");
			expect(await api.host.later()).toBe("string");
			expect(await api.slothlet.context.run({ q: 1 }, () => api.host.state())).toBe("string");
			await expect((async () => api.reader.callHost(state))()).rejects.toThrow(TypeError);
			// A value the host took itself is the host's to pass on.
			const taken = state();
			await api.slothlet.api.add("taken", { state: () => taken });
			expect(await api.taken.state()).toBe("string");
		});

		it("answers a module's change of slothlet.diag with the namespace's refusal", async () => {
			await load(mode);
			expect(await api.reader.change()).toEqual({ assign: READ_ONLY, remove: READ_ONLY, define: READ_ONLY });
			expect(typeof api.slothlet.diag.inspect).toBe("function");
		});

		it("gives host code all of diag, diag.reference and diag.context its own objects, in a run and out of one", async () => {
			const { reference, context } = await load(mode);
			expect(diagFromNamespace(api.slothlet, reference)).toEqual(HOST_DIAG);
			// diag.context is the instance's copy of the context option, made at load; host code gets that object itself.
			expect(api.slothlet.diag.context).toEqual(context);
			expect(api.slothlet.diag.context).toBe(api.slothlet.diag.context);
			expect(api.slothlet.diag.reference.inner).toBe(reference.inner);
			expect(await api.slothlet.context.run({ q: 1 }, () => diagFromNamespace(api.slothlet, reference))).toEqual(HOST_DIAG);
			expect(await api.slothlet.context.run.self({ q: 1 }, (view) => diagFromNamespace(view.slothlet, reference))).toEqual(HOST_DIAG);
			const instanceContext = api.slothlet.diag.context;
			expect(await api.slothlet.context.run.self({ q: 1 }, (view) => view.slothlet.diag.context === instanceContext)).toBe(true);
			// A change through diag.reference is a change of the host's own object, as through its own reference.
			api.slothlet.diag.reference.inner.a = 3;
			expect(reference.inner.a).toBe(3);
			// The same uses by the host: everything answers, and a change of diag itself is refused.
			expect(passedUses(valuesFrom(api.slothlet))).toMatchObject({
				slothletDiag: "object",
				slothletKeys: true,
				diagRead: "object",
				diagKeys: true,
				diagHas: true,
				diagDescribed: "object",
				diagPrototype: true,
				diagExtensible: true,
				diagWrite: READ_ONLY,
				diagDelete: READ_ONLY,
				diagShown: "string",
				inspectCall: "object",
				inspectApply: "object",
				inspectName: "inspect",
				ownerRead: "function",
				refRead: 1,
				refWrite: 5,
				ctxRead: 7
			});
		});

		it("reads a namespace function's constructor chain as Function for every reader, and refuses a change through its prototype", async () => {
			await load(mode);
			const plain = { fn: true, fnChain: true, object: true, objectChain: true, prototypeChain: true, prototypeWrite: READ_ONLY };
			expect(constructorChain(api.slothlet)).toEqual(plain);
			expect(await api.slothlet.context.run.self({}, (view) => constructorChain(view.slothlet))).toEqual(plain);
			expect(await api.reader.chain()).toEqual({ self: plain, runSelf: plain });
		});

		it("refuses an inheritor of slothlet.env a variable it holds and lets it take a name it doesn't hold", async () => {
			await load(mode);
			const held = Object.keys(api.slothlet.env)[0];
			const plain = inheritsEnv(Object.freeze({ ...api.slothlet.env }), held);
			expect(plain).toEqual({ held: { threw: "TypeError" }, absent: true });
			expect(inheritsEnv(api.slothlet.env, held)).toEqual(plain);
			expect(await api.reader.inherit(held)).toEqual(plain);
		});

		it("refuses a root api.add whose folder holds a slothlet folder, and places nothing of it", async () => {
			await load(mode);
			await expect(api.slothlet.api.add("", path.join(DIR, "withns"))).rejects.toMatchObject({ code: "SLOTHLET_NAMESPACE_READ_ONLY" });
			expect("other" in api).toBe(false);
			expect(api.slothlet.x).toBeUndefined();
			expect(typeof api.slothlet.version).toBe("string");
		});
	});

	it("opens diag to module code under no rule", async () => {
		await load("on", {
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "reader.**", target: "slothlet.diag", effect: "allow" },
					{ caller: "reader.**", target: "slothlet.diag.**", effect: "allow" }
				]
			}
		});
		expect(await api.reader.own()).toEqual(MODULE_DIAG);
		expect(await api.reader.passed(valuesFrom(api.slothlet))).toEqual(modulePassed());
	});
});
