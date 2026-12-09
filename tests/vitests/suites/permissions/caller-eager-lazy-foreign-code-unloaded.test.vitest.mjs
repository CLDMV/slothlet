/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/caller-eager-lazy-foreign-code-unloaded.test.vitest.mjs
 *	@Date: 2026-12-09T07:29:30-08:00 (1796830170)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:25:07-08:00 (1796833507)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * @fileoverview Foreign code and handed references, with the reference read while the node was not loaded.
 *
 * @description
 * A module's code the host runs, a reference one module hands another, and the host's own later use of what a module read: each is
 * decided the same way whether the node had loaded when the reference was read (eager, or lazy with the node loaded) or not (lazy,
 * the node unloaded, its parent unloaded, or its parent loaded and the node not). The expected answer of a row is stated once and
 * holds in both modes and on both runtimes; where a row compares the modes, the lazy answer is the eager one.
 *
 * @module tests/vitests/suites/permissions/caller-eager-lazy-foreign-code-unloaded
 */

import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { table, twoInstances, useGlobalCleanup, DENIED } from "../../fixtures/caller-rows/foreign-table.mjs";

useGlobalCleanup();

/* ------------------------------------------------------------------------------------------------------------------ */
/* A reference to a value node, read by a module's code the host runs, or by the host and used by a module                */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a value node read while unloaded", [
	{
		title: "a closure of a denied module reads a top-level value node through the host's api and awaits it",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "atawait", api, "tprim"),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a nested value node, its parent unloaded, and awaits it",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "atawait", api, "ns.prim"),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a nested value node, its parent loaded, and awaits it",
		rules: "values",
		cells: ["P", "L"],
		run: (api, h) => h.runStashed("alpha", "atawait", api, "ns.prim"),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a folder of functions only, and gets the node, not a refusal",
		rules: "values",
		run: async (api, h) => (await h.runStashed("alpha", "at", api, "tns")) !== undefined,
		answer: "true"
	},
	{
		title: "a closure of a denied module reads a nested folder of functions only, and gets the node, not a refusal",
		rules: "values",
		run: async (api, h) => (await h.runStashed("alpha", "at", api, "ns.vault")) !== undefined,
		answer: "true"
	},
	{
		title: "the host reads a top-level value node; a closure of a denied module awaits the host's reference",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "await", api.tprim),
		answer: "7"
	},
	{
		title: "the host reads a nested value node under an unloaded parent; a closure of a denied module awaits it",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "await", api.ns.prim),
		answer: "5"
	},
	{
		title: "the host reads a top-level value node; a denied module's own call awaits it",
		rules: "values",
		run: (api) => api.alpha.own("await", api.tprim),
		answer: "7"
	},
	{
		title: "the host reads a top-level value node; a closure of a denied module resolves it through a promise reaction",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "then", api.tprim),
		answer: "7"
	},
	{
		title: "a closure of a module denied only reads calls a function of a folder, through the host's api",
		rules: "readOnly",
		run: (api, h) => h.runStashed("alpha", "atcall", api, "tns.ping"),
		answer: "TNS"
	},
	{
		title: "a closure of a module denied only reads calls a function of a nested folder, through the host's api",
		rules: "readOnly",
		run: (api, h) => h.runStashed("alpha", "atcall", api, "ns.free.ping"),
		answer: "NSPING"
	},
	{
		title: "a denied module's own call awaits a value node read through self",
		rules: "values",
		run: (api) => api.alpha.selfread("tprim"),
		answer: DENIED
	},

	{
		title: "a closure over a value node a denied module read through self, resolved through a promise reaction, run by the host",
		rules: "values",
		run: async (api) => await (await api.alpha.selfmake("then", "tprim"))(),
		answer: DENIED
	},
	{
		title: "a denied module's own call returns a value node it read through self in an object; the host awaits it",
		rules: "values",
		run: async (api) => await (await api.alpha.hold("tprim")).ref,
		answer: DENIED
	},
	{
		title: "a denied module hands a value node it read through self to another module's generic await",
		rules: "values",
		run: (api) => api.alpha.handself("tprim"),
		answer: DENIED
	}
]);

/** The ways to use a reference once its node has loaded. */
const USES = {
	"adds zero": (ref) => ref + 0,
	"becomes a string": (ref) => String(ref),
	"is serialised": (ref) => JSON.stringify(ref),
	"is awaited": async (ref) => await ref
};

table("a reference taken before the load, used after it", [
	...Object.entries(USES).map(([name, use]) => ({
		title: `the host reads a nested value node under an unloaded parent, the node loads, and the reference ${name}`,
		run: async (api) => {
			const ref = api.ns.prim;
			await api.ns.prim;
			return await use(ref);
		},
		answer: "5"
	})),
	...["plus", "await"].map((op) => ({
		title: `the host reads a nested value node under an unloaded parent, the node loads, and a closure of a denied module uses it (${op})`,
		rules: "values",
		run: async (api, h) => {
			const ref = api.ns.prim;
			await api.ns.prim;
			return await h.runStashed("alpha", op, ref);
		},
		answer: "eager"
	}))
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Equality                                                                                                               */
/* ------------------------------------------------------------------------------------------------------------------ */

table("equality of references read by different readers", [
	{
		title: "a closure's read of a top-level folder through the host's api is not the host's own read",
		rules: "vault",
		cells: ["U", "L"],
		run: (api, h) => h.runStashed("alpha", "cmp", api, "vault", api.vault),
		answer: "false"
	},
	{
		title: "a closure's read of a nested folder through the host's api is not the host's own read",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: (api, h) => h.runStashed("alpha", "cmp", api, "ns.vault", api.ns.vault),
		answer: "false"
	},
	{
		title: "a closure's two reads of one top-level folder are the same object",
		rules: "vault",
		cells: ["U"],
		run: (api, h) => h.runStashed("alpha", "cmptwice", api, "vault"),
		answer: "true"
	},
	{
		title: "a module's own call and the host read one value node under an unloaded parent; they are different objects in lazy",
		run: (api) => api.alpha.own("cmp", api, "ns.prim", api.ns.prim),
		answer: { lazy: "false" }
	},
	{
		title: "a closure's read and the host's read of a value node under an unloaded parent are different objects in lazy",
		run: (api, h) => h.runStashed("alpha", "cmp", api, "ns.prim", api.ns.prim),
		answer: { lazy: "false" }
	},
	{
		title: "a closure's read and the host's read of a top-level folder have one type, before and after the load",
		rules: "vault",
		cells: ["U"],
		run: async (api, h) => (await h.runStashed("alpha", "attypeof", api, "vault")) === typeof api.vault,
		answer: "true"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* What a module that read a reference is held to when the host uses what it got back                                    */
/* ------------------------------------------------------------------------------------------------------------------ */

table("the module that read a reference is a caller of what it returned", [
	{
		title: "a closure of a denied module reads a function off the host's reference; the host calls what it got",
		rules: "vault",
		cells: ["U", "L"],
		run: async (api, h) => {
			const ref = api.vault;
			const get = await h.runStashed("alpha", "get", ref);
			return await get();
		},
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a function off the host's nested reference; the host calls what it got",
		rules: "vault",
		cells: ["U", "P"],
		run: async (api, h) => {
			const get = await h.runStashed("alpha", "get", api.ns.vault);
			return await get();
		},
		answer: DENIED
	},
	{
		title: "a closure of a denied module takes a top-level folder before it loads; the host loads it and calls through the take",
		rules: "vault",
		run: async (api, h) => {
			const taken = await h.runStashed("alpha", "at", api, "vault");
			await api.vault.other();
			return await taken.get();
		},
		answer: DENIED
	},

	{
		title: "a closure of a denied module returns a top-level folder read through the host's api; the host calls through it",
		rules: "vault",
		cells: ["U", "L"],
		run: async (api, h) => (await h.runStashed("alpha", "at", api, "vault")).get(),
		answer: DENIED
	},
	{
		title: "a closure of a denied module returns a nested folder read through the host's api; the host calls through it",
		rules: "vault",
		cells: ["U", "P"],
		run: async (api, h) => (await h.runStashed("alpha", "at", api, "ns.vault")).get(),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a function of a top-level folder from a promise reaction; the host calls it",
		rules: "vault",
		cells: ["U", "L"],
		run: async (api, h) => (await h.runStashed("alpha", "reflectat", api, "vault", "get"))(),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a function of a nested folder from a promise reaction; the host calls it",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: async (api, h) => (await h.runStashed("alpha", "reflectat", api, "ns.vault", "get"))(),
		answer: DENIED
	},
	{
		title: "a closure of a denied module calls a function of a top-level folder from a promise reaction",
		rules: "vault",
		cells: ["U", "L"],
		run: (api, h) => h.runStashed("alpha", "applyat", api, "vault.get"),
		answer: DENIED
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* The host and a module read nested folders                                                                              */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a module's own call returns a nested folder it read through self", [
	{
		title: "a denied module's own call returns a nested folder it read through self; the host calls through it",
		rules: "vault",
		cells: ["U", "P"],
		run: async (api) => await (await api.alpha.hold("ns")).ref.vault.get(),
		answer: DENIED
	},
	{
		title: "the host's own reads of a top-level folder and a nested one",
		rules: "vault",
		cells: ["U", "P"],
		run: async (api) => `${await api.vault.get()}|${await api.ns.vault.get()}`,
		answer: "SECRET|NSSECRET"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Promise reactions with no code on the stack                                                                            */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a bare function the engine calls from a promise job", [
	{
		title: "the host reads a value no rule names through Reflect.get passed as a promise callback; the read is refused",
		cells: ["U", "L"],
		run: (api) => Promise.resolve("tallow").then(Reflect.get.bind(null, api)),
		answer: DENIED
	},
	{
		title: "the host reads a value node through Reflect.get passed as a promise callback; the read is refused",
		cells: ["U", "L"],
		run: (api) => Promise.resolve("tprim").then(Reflect.get.bind(null, api)),
		answer: DENIED
	},
	{
		title: "the host passes a function of the api as a promise callback; the call is the host's",
		cells: ["U"],
		run: (api) => Promise.resolve().then(api.vault.get),
		answer: "SECRET"
	},
	{
		title: "the host reads a value in an arrow function a promise reaction runs",
		cells: ["U"],
		run: async (api) => {
			await api.tallow;
			return await Promise.resolve().then(() => api.tallow + 0);
		},
		answer: "8"
	},
	{
		title: "a closure of a denied module reads a value node in a promise reaction callback",
		rules: "values",
		run: (api, h) => h.runStashed("alpha", "atthen", api, "tprim"),
		answer: DENIED
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A reference a module hands another module                                                                              */
/* ------------------------------------------------------------------------------------------------------------------ */

/**
 * `alpha`'s call returns a reference to the node at `path` it read before anything loaded.
 * @param {object} api - The api.
 * @param {string} path - Dotted path read through self.
 * @returns {Promise<{ref: *}>} The reference in an object.
 */
const copyOf = (api, path) => api.alpha.hold(path);

table("a module's reference to a folder, used by another module or the host (a value under it)", [
	{
		title:
			"another module reads a value alpha may not read, through alpha's copy of its folder taken with the folder unloaded (nothing loaded, or only its parent)",
		rules: "sub",
		cells: ["U", "P"],
		run: async (api) => api.beta.read((await copyOf(api, "ns.sub")).ref, "secret"),
		answer: DENIED
	},
	{
		title: "another module takes a value alpha may not read, through alpha's copy of its folder, once the folder has loaded",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			await api.ns.sub.pub;
			return await api.beta.read(h.ref, "secret");
		},
		answer: DENIED
	},
	{
		title:
			"another module takes a value alpha may not read off alpha's copy, once the folder has loaded, and the value is turned to a string after the load",
		rules: "sub",
		cells: ["U", "P"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			const boxed = await api.beta.box(h.ref, "secret");
			await api.ns.sub.secret;
			return String(boxed.v);
		},
		answer: DENIED
	},
	{
		title: "the host reads a value alpha may not read, through alpha's copy of its folder taken before any load",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await (await copyOf(api, "ns.sub")).ref.secret,
		answer: DENIED
	},
	{
		title: "the host reads a value alpha may not read, through alpha's copy of its folder, once the folder has loaded",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			await api.ns.sub.pub;
			return await h.ref.secret;
		},
		answer: DENIED
	},
	{
		title:
			"another module takes a value alpha may not read off alpha's copy with the folder unloaded (nothing loaded, or only its parent), and the value is used after the load",
		rules: "sub",
		cells: ["U", "P"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			const boxed = await api.beta.box(h.ref, "secret");
			await api.ns.sub.pub;
			return await boxed.v;
		},
		answer: DENIED
	},
	{
		title: "the host's own read of a nested value equals its read through its own earlier copy",
		cells: ["U"],
		run: async (api) => {
			const h = api.ns.sub;
			await api.ns.sub.pub;
			return h.secret === api.ns.sub.secret;
		},
		answer: "true"
	},
	{
		title: "another module takes a folder through alpha's copy and later reads a value in it that alpha may not read",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			return await (
				await api.beta.later(h.ref, "deep", "val")
			)();
		},
		answer: "DEEPVAL"
	},
	{
		// Lazy's answer to the next two rows differs between runs.
		title: "another module takes a function of a folder through alpha's copy, and the host calls what it kept later",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			const kept = await api.beta.laterCall(h.ref, "deep", "fn");
			return await kept();
		},
		answer: "DEEPFN"
	},
	{
		title:
			"another module takes a function of a folder through alpha's copy that alpha may not call, and the host calls what it kept later",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			const kept = await api.beta.laterCall(h.ref, "act");
			return await kept();
		},
		answer: /^ACT by beta/
	},
	{
		title: "a module in its own call calls a function in a folder through alpha's copy that alpha may not call",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await api.beta.call((await copyOf(api, "ns.sub")).ref, "deep", "fn"),
		answer: "DEEPFN"
	},
	{
		title: "the host reads a value in a folder it took through alpha's copy, which alpha may not read",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await (await copyOf(api, "ns.sub")).ref.deep.val,
		answer: DENIED
	},
	{
		title: "the host calls a function it took through alpha's copy, which alpha may not call",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await (await copyOf(api, "ns.sub")).ref.act(),
		answer: DENIED
	},
	{
		title: "a module in its own call reads a value through alpha's copy that alpha may not read, and gets its own result",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await api.beta.read((await copyOf(api, "ns.sub")).ref, "deep", "val"),
		answer: "DEEPVAL"
	},
	{
		title: "a module in its own call calls a function through alpha's copy that alpha may not call, and is its caller",
		rules: "sub",
		cells: ["U"],
		run: async (api) => await api.beta.call((await copyOf(api, "ns.sub")).ref, "act"),
		answer: "ACT by beta.call"
	},
	{
		title: "a closure of an unrestricted module the host runs reads a value through alpha's copy and gets its own result",
		rules: "sub",
		cells: ["U"],
		run: async (api, h) => h.runStashed("gamma", "atawait", (await copyOf(api, "ns.sub")).ref, "deep.val"),
		answer: "DEEPVAL"
	},
	{
		title: "a closure of an unrestricted module the host runs calls a function through alpha's copy and is its caller",
		rules: "sub",
		cells: ["U"],
		run: async (api, h) => h.runStashed("gamma", "atcall", (await copyOf(api, "ns.sub")).ref, "act"),
		answer: /^ACT by gamma/
	},
	{
		title:
			"a promise callback with no code on the stack reads a folder through alpha's copy; a value in it that alpha may not read is refused",
		rules: "sub",
		cells: ["U"],
		run: async (api) => {
			const h = await copyOf(api, "ns.sub");
			const deep = await Promise.resolve("deep").then(Reflect.get.bind(null, h.ref));
			return await deep.val;
		},
		answer: DENIED
	},
	{
		title: "the host calls a function through a copy a module read; the call is made as that module",
		cells: ["U"],
		run: async (api) => await (await copyOf(api, "ns.sub")).ref.act(),
		answer: /^ACT by alpha/
	}
]);

table("a reference to a folder the host read, and the members a module that reads through it may take", [
	{
		title: "a denied module reads, through the host's earlier copy of a folder, a value it may not read and one it may",
		rules: "sub",
		cells: ["U"],
		run: async (api, h) => {
			const copy = api.ns.sub;
			await api.ns.sub.pub;
			return `${await h.settle(() => api.alpha.own("atawait", copy, "secret"))}|${await h.settle(() => api.alpha.own("atawait", copy, "pub"))}`;
		},
		answer: `${DENIED}|PUB`
	},
	{
		title: "the host and another module read, through a denied module's copy of a folder, a value it may not read and one it may",
		rules: "sub",
		cells: ["U"],
		run: async (api, h) => {
			const copy = await api.alpha.hold("ns.sub");
			const secret = await h.settle(() => copy.ref.secret);
			const pub = await h.settle(() => copy.ref.pub);
			const other = await h.settle(() => api.beta.read(copy.ref, "secret"));
			return `${secret}|${pub}|${other}`;
		},
		answer: `${DENIED}|PUB|${DENIED}`
	},
	{
		title: "another module reads, through a denied module's copy of an object, the member it may not read and the member it may",
		rules: "tobj",
		cells: ["U"],
		run: async (api, h) => {
			const copy = await api.alpha.hold("tobj");
			return `${await h.settle(() => api.beta.read(copy.ref, "secret"))}|${await h.settle(() => api.beta.read(copy.ref, "pub"))}`;
		},
		answer: `${DENIED}|TPUB`
	},
	{
		title: "a closure of a denied module lists the members of a folder through the host's api; the listing is the same on both runtimes",
		rules: "vault",
		cells: ["L"],
		run: (api, h) => h.runStashed("alpha", "atkeys", api, "vault"),
		answer: "live eager"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* References read by the host and by a module's code, and which is which                                                 */
/* ------------------------------------------------------------------------------------------------------------------ */

table("references read by the host and by a module's code, in either order", [
	{
		title: "the host reads a function, then a closure of a denied module reads it through the api; each is decided as its own reader",
		rules: "vault",
		cells: ["U"],
		run: async (api, h) => {
			const hostRef = api.vault.get;
			const closureRef = await h.runStashed("alpha", "at", api, "vault.get");
			return `${await h.settle(() => hostRef())}|${await h.settle(() => closureRef())}`;
		},
		answer: `SECRET|${DENIED}`
	},
	{
		title: "a closure of a denied module reads a function through the api, then the host reads it; each is decided as its own reader",
		rules: "vault",
		cells: ["U"],
		run: async (api, h) => {
			const closureRef = await h.runStashed("alpha", "at", api, "vault.get");
			const hostRef = api.vault.get;
			return `${await h.settle(() => hostRef())}|${await h.settle(() => closureRef())}`;
		},
		answer: `SECRET|${DENIED}`
	},
	{
		title: "a promise callback with no code on the stack reads a function off the api, then the host reads it; the host's is the host's",
		rules: "vault",
		cells: ["U"],
		run: async (api, h) => {
			const bare = await Promise.resolve("vault").then(Reflect.get.bind(null, api));
			const hostRef = api.vault.get;
			return `${await h.settle(() => hostRef())}|${typeof bare}`;
		},
		answer: "eager"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* The reader a reference carries, with references.capture off                                                           */
/* ------------------------------------------------------------------------------------------------------------------ */

table("with the capture of references off, the code that runs is still known", [
	{
		title: "a closure of a denied module calls a function of an unloaded node through the host's api",
		rules: "vault",
		permissions: { caller: { capture: false } },
		cells: ["U"],
		run: (api, h) => h.runStashed("alpha", "atcall", api, "vault.get"),
		answer: DENIED
	},
	{
		title: "a closure of a denied module calls the host's reference to a function of an unloaded node",
		rules: "vault",
		permissions: { caller: { capture: false } },
		cells: ["U"],
		run: (api, h) => h.runStashed("alpha", "call", api.vault.get),
		answer: DENIED
	},
	{
		title: "a closure of a denied module reads a member of the host's reference to an unloaded node",
		rules: "vault",
		permissions: { caller: { capture: false } },
		cells: ["U"],
		run: (api, h) => h.runStashed("alpha", "read", api.vault),
		answer: DENIED
	},
	{
		title: "the same closure with no rule against its module",
		permissions: { caller: { capture: false } },
		cells: ["U"],
		run: (api, h) => h.runStashed("alpha", "call", api.vault.get),
		answer: "SECRET"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Another instance                                                                                                       */
/* ------------------------------------------------------------------------------------------------------------------ */

describe.each(["live", "async"])(
	"a closure of a module of one instance reads another instance's value node, which denies that module > %s",
	(runtime) => {
		it.each(["eager", "lazy"])("the module's closure, run by the host, awaits the other instance's value node (%s)", async (mode) => {
			const got = await twoInstances(runtime, mode, async (a, b) => {
				await a.alpha.stash("atawait", b, "tprim");
				return await globalThis.__foreignRows_alpha();
			});
			expect(got).toBe("7");
		});
	}
);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A module removed between the read and the call                                                                         */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a module that read a reference is removed before the reference is used", [
	{
		title: "a closure of a module the host removed after the closure was left calls a function through the host's api",
		cells: ["U"],
		run: async (api, h) => {
			const fn = await h.stashed("alpha", "atcall", api, "vault.get");
			await api.slothlet.api.remove("alpha");
			return await fn();
		},
		answer: DENIED
	},
	{
		title: "the host removes the module that read a function of an unloaded node and then calls what the module got",
		cells: ["U"],
		run: async (api, h) => {
			const taken = await h.runStashed("alpha", "at", api, "vault.get");
			await api.slothlet.api.remove("alpha");
			return await taken();
		},
		answer: DENIED
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* How often a thenable export is read                                                                                    */
/* ------------------------------------------------------------------------------------------------------------------ */

const THEN_RULES = [
	{ caller: "a.**", target: "c.vault.secret", effect: "allow" },
	{ caller: "**", target: "c.vault.whoami", effect: "allow" },
	{ caller: "a.**", target: "b.**", effect: "allow" },
	{ caller: "b.**", target: "d.**", effect: "allow" }
];

describe.each(["precise", "fast"])(
	"a thenable a module hands back is read the same number of times, by the same callers, in both modes > %s",
	(attribution) => {
		describe.each(["async", "live"])("%s", (runtime) => {
			/**
			 * Run the thenable the module's Proxy export hands back and collect what its traps saw.
			 * @param {"eager"|"lazy"} mode - Composition mode.
			 * @returns {Promise<object[]>} What each trap call recorded.
			 */
			const seen = async (mode) => {
				const api = await slothlet({
					base: TEST_DIRS.API_TEST_SYNC_LEAF_THENABLE,
					mode,
					runtime,
					silent: true,
					hook: { enabled: true },
					permissions: { policy: "deny", caller: { attribution }, rules: THEN_RULES }
				});
				try {
					await api.a.use.give("proxy", "whoami");
					return await api.b.give.drain();
				} finally {
					await api.shutdown();
				}
			};

			it("lazy reads as often as eager, each read as the same caller", async () => {
				const eager = await seen("eager");
				const lazy = await seen("lazy");
				expect(eager.length).toBeGreaterThan(0);
				expect(lazy.length).toBe(eager.length);
				expect(lazy).toEqual(eager);
			});
		});
	}
);
