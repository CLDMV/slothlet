/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/caller-eager-lazy-foreign-code-getters-frozen.test.vitest.mjs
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
 * @fileoverview A frozen api root, and getters reached through another module's reference.
 *
 * @description
 * After the host freezes the api, the members of the root stay data properties, and a closure of a module that a rule restricts is
 * refused its read of a top-level folder through the handed api, in eager and in lazy with the folder unloaded, loaded, or its
 * parent loaded. A getter reached through a reference another module held is read in the same way in both modes, with nothing
 * loaded, only the parent loaded, or everything loaded.
 *
 * @module tests/vitests/suites/permissions/caller-eager-lazy-foreign-code-getters-frozen
 */

import { table, useGlobalCleanup, DENIED } from "../../fixtures/caller-rows/foreign-table.mjs";

useGlobalCleanup();

/* ------------------------------------------------------------------------------------------------------------------ */
/* A frozen root                                                                                                          */
/* ------------------------------------------------------------------------------------------------------------------ */

table("the host freezes the api", [
	{
		title: "after the freeze, a closure of a denied module reads a top-level folder through the handed api; the read is refused",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: async (api, h) => {
			const fn = await h.stashed("alpha", "at", api, "vault");
			await api.alpha.own("await", 1);
			Object.freeze(api);
			return await (await fn()).get();
		},
		answer: DENIED
	},

	{
		title: "after the freeze, the host reads a top-level folder and calls through it",
		rules: "vault",
		cells: ["L"],
		run: async (api) => {
			Object.freeze(api);
			return await api.vault.get();
		},
		answer: "SECRET"
	},
	{
		title: "after the freeze, the host calls through a top-level folder nothing has loaded",
		cells: ["U"],
		run: async (api) => {
			Object.freeze(api);
			return `${await api.vault.get()}|${await api.vault.other()}`;
		},
		answer: "SECRET|OTHER"
	},

	{
		title: "after the freeze, a member's descriptor, isFrozen and isSealed answer as a frozen plain object's do",
		cells: ["L"],
		run: async (api) => {
			Object.freeze(api);
			const d = Object.getOwnPropertyDescriptor(api, "vault");
			return JSON.stringify([
				"value" in d,
				d.writable,
				d.configurable,
				Object.isFrozen(api),
				Object.isSealed(api),
				Object.isExtensible(api),
				api.vault === api.vault
			]);
		},
		answer: "[true,false,false,true,true,false,true]"
	},
	{
		title: "after the freeze, assigning to a member is refused as it is on a frozen plain object",
		cells: ["L"],
		run: async (api) => {
			Object.freeze(api);
			const refused = (() => {
				try {
					api.vault = 1;
					return false;
				} catch (error) {
					return error instanceof TypeError;
				}
			})();
			return JSON.stringify([refused, Reflect.set(api, "vault", 1)]);
		},
		answer: "[true,false]"
	},
	{
		title:
			"after preventExtensions, a member's descriptor is a writable, configurable data descriptor and the object is neither sealed nor frozen",
		cells: ["L"],
		run: async (api) => {
			Object.preventExtensions(api);
			const d = Object.getOwnPropertyDescriptor(api, "vault");
			return JSON.stringify([
				"value" in d,
				d.writable,
				d.configurable,
				Object.isExtensible(api),
				Object.isSealed(api),
				Object.isFrozen(api)
			]);
		},
		answer: "[true,true,true,false,false,false]"
	},
	{
		title: "after seal, a member's descriptor is a writable, non-configurable data descriptor and the object is sealed, not frozen",
		cells: ["L"],
		run: async (api) => {
			Object.seal(api);
			const d = Object.getOwnPropertyDescriptor(api, "vault");
			return JSON.stringify(["value" in d, d.writable, d.configurable, Object.isSealed(api), Object.isFrozen(api)]);
		},
		answer: "[true,true,false,true,false]"
	},
	{
		title: "defineProperty with configurable false on one member leaves the others as they were",
		cells: ["L"],
		run: async (api) => {
			Object.defineProperty(api, "vault", { configurable: false });
			const a = Object.getOwnPropertyDescriptor(api, "vault");
			const b = Object.getOwnPropertyDescriptor(api, "tprim");
			return JSON.stringify([a.configurable, a.writable, b.configurable, b.writable]);
		},
		answer: "[false,true,true,true]"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Getters reached through another module's reference                                                                     */
/* ------------------------------------------------------------------------------------------------------------------ */

/** The states of the tree when a getter row takes its reference. */
const GET_STATES = ["none", "ns", "all"];

/**
 * Bring the tree to a state.
 * @param {object} api - The api.
 * @param {string} state - "none", "ns" or "all".
 * @returns {Promise<void>}
 */
const bring = async (api, state) => {
	if (state === "none") return;
	await api.ns.other();
	if (state === "all") await api.ns.cfg.plain;
};

const WG = (title, rules, run, answer, extra = {}) => ({ title, rules, cells: GET_STATES, run, answer, ...extra });

table("a getter read through a reference another module held", [
	WG(
		"the host awaits a getter through alpha's copy of its folder",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await copy.ref.cfg.token;
		},
		DENIED,
		{ cells: GET_STATES }
	),
	WG(
		"the host reads a getter's value synchronously through alpha's copy of its folder, once the folder has loaded",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await api.ns.other();
			await api.ns.cfg.plain;
			void c;
			return String(copy.ref.cfg.token);
		},
		DENIED,
		{ cells: ["U"] }
	),
	WG(
		"the host takes an object with a getter through alpha's copy, the tree loads, and the host reads the getter",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const cfg = copy.ref.cfg;
			await api.ns.cfg.plain;
			return String(cfg.token);
		},
		DENIED
	),
	WG(
		"the host takes a getter's value through alpha's copy, the tree loads, and the host awaits it",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const token = copy.ref.cfg.token;
			await api.ns.cfg.plain;
			return await token;
		},
		DENIED
	),
	WG(
		"another module reads a getter through alpha's copy of its folder and gets its own result",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await api.beta.read(copy.ref, "cfg", "token");
		},
		"TOKEN"
	),
	WG(
		"another module takes an object with a getter through alpha's copy and later reads the getter",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const cfg = await api.beta.take(copy.ref, "cfg");
			await api.ns.cfg.plain;
			return await api.beta.read(cfg, "token");
		},
		"TOKEN"
	),
	WG(
		"another module takes a getter's value through alpha's copy and the host awaits what it took",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const boxed = await api.beta.box(copy.ref, "cfg", "token");
			await api.ns.cfg.plain;
			return await boxed.v;
		},
		"TOKEN"
	),
	WG(
		"a plain member of the same object is read through alpha's copy by the host and by another module",
		"cfgAlphaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return `${await copy.ref.cfg.plain}|${await api.beta.read(copy.ref, "cfg", "plain")}`;
		},
		"PLAIN|PLAIN"
	),
	WG(
		"a denied module's own call reads the getter through self",
		"cfgAlphaCall",
		async (api, h, c) => {
			await bring(api, c);
			return await api.alpha.selfread("ns.cfg.token");
		},
		DENIED
	),
	WG(
		"the host reads the getter directly",
		"cfgAlphaCall",
		async (api, h, c) => {
			await bring(api, c);
			return await api.ns.cfg.token;
		},
		"TOKEN"
	),
	WG(
		"the host awaits a getter through alpha's copy, where alpha may not read the getter's members",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await copy.ref.cfg.token;
		},
		DENIED
	),
	WG(
		"the host takes the object through alpha's copy, the tree loads, and the host reads a getter alpha may not read",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const cfg = copy.ref.cfg;
			await api.ns.cfg.plain;
			return String(cfg.token);
		},
		DENIED
	),
	WG(
		"the host takes a getter's value through alpha's copy, which alpha may not read, and awaits it after the load",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			const token = copy.ref.cfg.token;
			await api.ns.cfg.plain;
			return await token;
		},
		DENIED
	),
	WG(
		"the host reads a plain member through alpha's copy, which alpha may not read",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await copy.ref.cfg.plain;
		},
		DENIED
	),
	WG(
		"another module reads a getter through alpha's copy, where alpha may not read the getter's members",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await api.beta.read(copy.ref, "cfg", "token");
		},
		"TOKEN"
	),
	WG(
		"another module reads a plain member through alpha's copy, which alpha may not read, taken together with the object",
		"cfgAlphaRead",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await api.beta.read(copy.ref, "cfg", "plain");
		},
		"PLAIN"
	),
	WG(
		"a module denied the getter reads it through alpha's copy",
		"cfgBetaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await api.beta.read(copy.ref, "cfg", "token");
		},
		DENIED
	),
	WG(
		"the host reads the getter through alpha's copy when another module is the one denied",
		"cfgBetaCall",
		async (api, h, c) => {
			const copy = await api.alpha.hold("ns");
			await bring(api, c);
			return await copy.ref.cfg.token;
		},
		"TOKEN"
	)
]);
