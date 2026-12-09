/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/caller-eager-lazy-held-references.test.vitest.mjs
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
 * @fileoverview References a module or the host holds and uses later: pinned callbacks, handed functions, node reports, the mode
 * and the instance changing under a held reference, and rules with conditions.
 *
 * @description
 * Each row runs in eager and in lazy on both runtimes and states the answer once. A callback pinned to a module's caller runs as
 * that caller; a function a module is handed runs as the module whose view it came through; the node report of a reference is the
 * report of the node, whoever asks; a reference kept across a mode change, a reload or a restart is decided as a reference of the
 * instance it came from; a rule's condition is read in the context the read happened in, and a refusal does not depend on a
 * context the use runs in.
 *
 * @module tests/vitests/suites/permissions/caller-eager-lazy-held-references
 */

import { table, useGlobalCleanup, countDenied, deny, code, DENIED } from "../../fixtures/caller-rows/foreign-table.mjs";

useGlobalCleanup();

const copyOf = (api, path) => api.alpha.hold(path);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A callback pinned to the caller of a leaf, and a function handed to a leaf                                             */
/* ------------------------------------------------------------------------------------------------------------------ */

const PIN = { caller: "ns.sub.pin.**", target: "slothlet.pin.caller", effect: "allow" };

table("a callback pinned to the caller of a leaf", [
	{
		title: "the host calls a leaf through alpha's copy; the callback it gets back runs as alpha and is refused what alpha may not call",
		rules: () => [PIN, ...deny("alpha.**", "ns.sub.act", "ns.sub.act.**")],
		cells: ["U", "P"],
		run: async (api) => await (await (await copyOf(api, "ns.sub")).ref.pin())(),
		answer: DENIED
	},
	{
		title: "the same with no rule against alpha: the callback runs as alpha",
		rules: () => [PIN],
		cells: ["U", "P"],
		run: async (api) => await (await (await copyOf(api, "ns.sub")).ref.pin())(),
		answer: "ACT by alpha"
	}
]);

table("a function handed to a leaf through a copy a module holds", [
	{
		title: "the host hands a function of the api to a leaf through alpha's copy; alpha may not call it",
		rules: "vaultCall",
		cells: ["U", "P"],
		run: async (api) => await (await copyOf(api, "ns.sub")).ref.run(api.vault.get),
		answer: DENIED
	},
	{
		title: "the same function handed to the leaf through the host's own view",
		rules: "vaultCall",
		cells: ["U", "P"],
		run: async (api) => await api.ns.sub.run(api.vault.get),
		answer: "SECRET"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* The node report of a reference                                                                                          */
/* ------------------------------------------------------------------------------------------------------------------ */

const REPORT = (node) => JSON.stringify({ type: node.type, path: node.path });

table("the node report of a reference a module held", [
	{
		title: "another module and the host ask for the report of a function through alpha's copy, which alpha may not call",
		rules: "sub",
		cells: ["U", "S"],
		run: async (api) => {
			const x = (await copyOf(api, "ns.sub.act")).ref;
			return `${await api.beta.nodeOf(x)}|${REPORT(api.slothlet.node(x))}|${await api.beta.metaOf(x)}`;
		},
		answer: `{"type":"function","path":["ns","sub","act"]}|{"type":"function","path":["ns","sub","act"]}|{}`
	},
	{
		title: "another module and the host ask for the report of a folder through alpha's copy",
		rules: "sub",
		cells: ["U", "S"],
		run: async (api) => {
			const x = (await copyOf(api, "ns.sub")).ref;
			return `${await api.beta.nodeOf(x)}|${REPORT(api.slothlet.node(x))}`;
		},
		answer: `{"type":"namespace","path":["ns","sub"]}|{"type":"namespace","path":["ns","sub"]}`
	},
	{
		title: "the host asks for the report of a function another module took through alpha's copy",
		rules: "sub",
		cells: ["U", "S"],
		run: async (api) => {
			const taken = await api.beta.take((await copyOf(api, "ns.sub")).ref, "act");
			return REPORT(api.slothlet.node(taken));
		},
		answer: `{"type":"function","path":["ns","sub","act"]}`
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A held reference across a mode change, a reload, a restart or a frozen shell                                           */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a reference kept across a change of the instance", [
	{
		title: "taken while the permission system is disabled, then the system is turned on and a module that a rule restricts reads the node",
		rules: "values",
		permissions: { mode: "disabled" },
		run: async (api, h) => {
			const old = api.tprim;
			await api.slothlet.permissions.control.mode("on");
			await h.settle(() => h.runStashed("alpha", "atbox", api, "tprim"));
			return await h.settle(async () => await old);
		},
		answer: { eager: "7", lazy: DENIED }
	},
	{
		title: "after a reload, the host adds zero to a held reference of a value node that had loaded",
		rules: "values",
		run: async (api, h) => {
			const held = api.tprim;
			await api.tprim;
			await h.settle(() => h.runStashed("alpha", "atbox", api, "tprim"));
			await api.slothlet.reload();
			return String(held + 0);
		},
		answer: "7"
	},
	{
		title: "after a reload, the host awaits its held reference of a value node",
		rules: "values",
		run: async (api, h) => {
			const held = api.tprim;
			await h.settle(() => h.runStashed("alpha", "atbox", api, "tprim"));
			await api.slothlet.reload();
			return await h.settle(async () => await held);
		},
		answer: { eager: "7", lazy: DENIED }
	},
	{
		title: "after a restart, the host calls a function it took before the node loaded",
		rules: "vault",
		run: async (api, h) => {
			const ref = api.vault.get;
			await api.slothlet.restart();
			return await h.settle(async () => await ref());
		},
		answer: { lazy: DENIED }
	},
	{
		title: "with a folder frozen in eager, a denied module's call through it is decided as it was before the freeze",
		rules: "vault",
		eagerOnly: true,
		run: async (api, h) => {
			const before = await h.settle(() => h.runStashed("alpha", "atcall", api, "ns.vault.get"));
			Object.freeze(api.ns);
			const after = await h.settle(() => h.runStashed("alpha", "atcall", api, "ns.vault.get"));
			return `${await api.ns.vault.get()}|${before === after ? "same" : `${before}/${after}`}`;
		},
		answer: { eager: "NSSECRET|same" }
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Conditions                                                                                                              */
/* ------------------------------------------------------------------------------------------------------------------ */

const ZONE = (zone) => ({ caller: "alpha.**", target: "tprim", effect: "deny", condition: (ctx) => ctx.zone === zone });

/**
 * Run `fn` in a context run.
 * @param {object} api - The api.
 * @param {object} context - The run's context.
 * @param {Function} fn - The callback.
 * @returns {Promise<*>} The callback's result.
 */
const inRun = (api, context, fn) => api.slothlet.context.run(context, fn);

table("a rule with a condition, read in one context and used in another", [
	{
		title: "a closure of a module reads a value node in a context where its rule applies and the use runs in a context where it does not",
		rules: () => [ZONE("a")],
		run: async (api, h) => {
			const fn = await h.stashed("alpha", "atbox", api, "tprim");
			let box;
			try {
				box = await inRun(api, { zone: "a" }, () => fn());
			} catch (error) {
				return code(error);
			}
			return await inRun(api, { zone: "b" }, async () => await box.v);
		},
		answer: DENIED
	},
	{
		title:
			"the read in a context where the rule does not apply is allowed, and the earlier read in the other context is still refused at its use",
		rules: () => [ZONE("a")],
		run: async (api, h) => {
			const fn = await h.stashed("alpha", "atbox", api, "tprim");
			let boxA;
			let first = "ok";
			try {
				boxA = await inRun(api, { zone: "a" }, () => fn());
			} catch (error) {
				first = code(error);
			}
			const b = await h.settle(() => inRun(api, { zone: "b" }, async () => await (await fn()).v));
			const a = boxA ? await h.settle(() => inRun(api, { zone: "a" }, async () => await boxA.v)) : first;
			return `${b}|${a}`;
		},
		answer: `7|${DENIED}`
	},
	{
		title:
			"a read inside a context run is used after the run ended, in the context where the rule applies and in the one where it does not",
		rules: () => [ZONE("a")],
		run: async (api, h) => {
			const fn = await h.stashed("alpha", "atbox", api, "tprim");
			const used = (zone) =>
				h.settle(async () => {
					const box = await inRun(api, { zone }, () => fn());
					return await box.v;
				});
			return `${await used("a")}|${await used("b")}`;
		},
		answer: `${DENIED}|7`
	}
]);

let evaluations = 0;

table("a condition that counts its evaluations, and one that throws", [
	{
		title: "a closure of a module reads a value node and awaits it; the condition runs as often as in eager",
		rules: () => {
			evaluations = 0;
			return [{ caller: "alpha.**", target: "tprim", effect: "deny", condition: () => ++evaluations > 0 }];
		},
		run: async (api, h) => `${await h.settle(() => h.runStashed("alpha", "atawait", api, "tprim"))}|${evaluations}`,
		answer: "eager"
	},
	{
		title: "a deny rule whose condition throws does not apply",
		rules: () => [
			{
				caller: "alpha.**",
				target: "tprim",
				effect: "deny",
				condition: () => {
					throw new Error("condition failed");
				}
			}
		],
		run: (api, h) => h.runStashed("alpha", "atawait", api, "tprim"),
		answer: "7"
	},
	{
		title: "an allow rule whose condition throws does not apply",
		rules: () => [
			{
				caller: "alpha.**",
				target: "tprim",
				effect: "allow",
				condition: () => {
					throw new Error("condition failed");
				}
			}
		],
		permissions: { policy: "deny" },
		run: (api, h) => h.runStashed("alpha", "atawait", api, "tprim"),
		answer: DENIED
	}
]);

table("a read by the host outside any context", [
	{
		title: "the host awaits a value node under a deny policy, as eager does",
		permissions: { policy: "deny" },
		run: async (api) => await api.tprim,
		answer: "eager"
	},
	{
		title: "the host awaits a value node while a rule restricts another module, as eager does",
		rules: "values",
		run: async (api) => await api.tprim,
		answer: "eager"
	},
	{
		title: "300 host reads of one unloaded value node, each in its own context",
		rules: "values",
		run: async (api) => {
			const out = await Promise.all(Array.from({ length: 300 }, (_, i) => inRun(api, { i }, async () => await api.tprim)));
			return [...new Set(out)].join(",");
		},
		answer: "7"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Denial events                                                                                                           */
/* ------------------------------------------------------------------------------------------------------------------ */

table("the denial events a module's read of a node raises", [
	{
		title: "a closure of a module reads a folder it may not use and uses nothing of it",
		rules: "vault",
		run: async (api, h) => `${await countDenied(api, () => h.runStashed("alpha", "atbox", api, "vault"))}`,
		answer: "0"
	},
	{
		title: "a closure of a module reads a function it may not call and does not call it",
		rules: "vault",
		run: async (api, h) => `${await countDenied(api, () => h.runStashed("alpha", "atbox", api, "vault.get"))}`,
		answer: "0"
	},
	{
		title: "a closure of a module reads a value node it may not read and awaits it",
		rules: "values",
		run: async (api, h) => `${await countDenied(api, () => h.runStashed("alpha", "atawait", api, "tprim"))}`,
		answer: "1"
	},
	{
		title: "a closure of a module reads a value node it may not read and never uses it",
		rules: "values",
		run: async (api, h) => `${await countDenied(api, () => h.runStashed("alpha", "atbox", api, "tprim"))}`,
		answer: { eager: "1", lazy: "0" }
	}
]);
