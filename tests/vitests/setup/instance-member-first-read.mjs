/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/instance-member-first-read.mjs
 *	@Date: 2026-12-19T12:59:10-08:00 (1797713950)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:02:43-08:00 (1797724963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The rows for a member of a class instance a folder is built from, taken first on a fresh api by each
 * route that hands a member out: each answers what the rules in docs/PERMISSIONS.md promise, in every mode and context.
 *
 * @description
 * Each row boots a fresh api per route group, and the `user` module awaits the node and takes the given member by that
 * route first: nothing before it has read the node's object, so in lazy mode the route reaches the node before any
 * read has made a node of the member. The routes are a read, `Object.getOwnPropertyDescriptor(...).value`, and a
 * listing (`Object.keys` first, then `Object.getOwnPropertyDescriptors`, a spread, `Object.entries` and
 * `Object.assign`). What a route hands out is used: a function is called, an object holding a function (`hoc`) has it
 * called, anything else is answered as it is (see `routesAt` in the fixture's `user` module).
 *
 * The nodes: the self-named instance (`ns/ns.mjs`), the instance a file exports alone (`alone/other.mjs`, the control)
 * and the module's own Proxy over one (`proxied`). The rule shapes deny the `user` module on the node's path; the
 * contexts are outside a run, a partial and a full run the host opens, a partial and a full run the module opens, and
 * a full run the module opens inside a full run the host opens. Eager and lazy; async and live. A test file runs the
 * rows for one member of one node, so one file's fresh instances stay within one worker's heap.
 *
 * The expected answers, by the rules:
 * - A code member (`fn`, `hoc`'s function, the method `m`) is handed out by every route and its call is checked when
 *   it is made: a deny covering the call (no suffix, `:call`, or the deny policy) refuses the call, whichever route
 *   handed it out, and a `:read` deny does not.
 * - A primitive (`str`) the reader may not read is refused when read, and is neither described nor listed.
 * - An object member of the module's data (`box`, and `hoc`, whose function is code and no data) the rules leave the
 *   reader nothing of is read as an empty object, described, and left out of every listing (Read-Level Gating).
 * - `m` lives on the class prototype: no route but the read finds it as a member of the node's own.
 * - A module's own Proxy runs its traps as the module, so reading, describing and listing it are checked as a call of
 *   the node: a shape that refuses that call refuses every route.
 * @module tests/vitests/setup/instance-member-first-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_first_read/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The nodes taken from: the self-named instance, the instance a file exports alone, and the module's own Proxy.
 * @type {Record<string, {name: string, node: Array<string>, proxy: boolean}>}
 */
const LAYOUTS = {
	ns: { name: "self-named (ns/ns)", node: ["ns"], proxy: false },
	alone: { name: "the instance alone", node: ["alone", "other"], proxy: false },
	proxied: { name: "the module's own Proxy", node: ["proxied"], proxy: true }
};

/**
 * The members the member shape names, as the instance member rows name them.
 * @type {Array<string>}
 */
const MEMBERS = ["box", "nested", "hoc", "list", "str", "map", "fn", "m", "g", "readPrivate"];

/**
 * The rule shapes, on the node's own path. `locked` is the deny policy with no rule at all.
 * @param {Array<string>} node - The node's path.
 * @returns {object} The shapes, named, each with the policy and its rules.
 */
function shapes(node) {
	const path = node.join(".");
	const deny = (target) => ({ caller: "user.**", target, effect: "deny" });
	return {
		none: { policy: "allow", rules: null },
		folder: { policy: "allow", rules: [deny(path), deny(`${path}.**`)] },
		"folder alone": { policy: "allow", rules: [deny(`${path}.**`)] },
		members: { policy: "allow", rules: MEMBERS.flatMap((member) => [deny(`${path}.${member}`), deny(`${path}.${member}.**`)]) },
		"member read": { policy: "allow", rules: [deny(`${path}.box:read`)] },
		"holder read": { policy: "allow", rules: [deny(`${path}.hoc:read`)] },
		"every read": { policy: "allow", rules: [deny(`${path}.**:read`)] },
		"every call": { policy: "allow", rules: [deny(`${path}.**:call`)] },
		"member call": {
			policy: "allow",
			rules: [deny(`${path}.fn:call`), deny(`${path}.fn.**:call`), deny(`${path}.hoc.fn:call`), deny(`${path}.m:call`)]
		},
		locked: { policy: "deny", rules: null }
	};
}

/**
 * Where the routes are taken.
 * @type {Array<[string, (api: object, node: Array<string>, member: string, only: Array<string>) => Promise<object>]>}
 */
const CONTEXTS = [
	["outside a run", (api, node, member, only) => api.user.routesAt(node, member, only)],
	[
		"in a partial run the host opens",
		(api, node, member, only) =>
			api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.user.routesAt(node, member, only) })
	],
	[
		"in a full run the host opens",
		(api, node, member, only) =>
			api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.routesAt(node, member, only) })
	],
	["in a partial run the module opens", (api, node, member, only) => api.user.routesInRun("partial", node, member, only)],
	["in a full run the module opens", (api, node, member, only) => api.user.routesInRun("full", node, member, only)],
	[
		"in a full run the module opens inside a full run the host opens",
		(api, node, member, only) =>
			api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.routesInRun("full", node, member, only) })
	]
];

/**
 * The route groups, each taken on an api of its own so its first route is the first thing that takes the member.
 * @type {Array<Array<string>>}
 */
const GROUPS = [["read"], ["descriptor"], ["keys", "descriptors", "spread", "entries", "assign"]];

/** The listing routes, which answer alike. @type {Array<string>} */
const LISTINGS = ["descriptors", "spread", "entries", "assign"];

const REFUSED = "SlothletError";
const ABSENT = "absent";

/**
 * What using the member answers where nothing refuses it, as plain JavaScript answers on an instance of the class.
 * @type {Record<string, *>}
 */
const ALLOWED = { fn: "fn", hoc: "hoc", m: "m", str: "S", box: { s: "SECRET" } };

/**
 * The answer of each route for a member under a rule shape, as the rules promise it (see the file's description).
 * @param {boolean} proxy - Whether the node is a module's own Proxy.
 * @param {string} shape - The rule shape's name.
 * @param {string} member - The member.
 * @returns {object} The answer per route.
 */
function expected(proxy, shape, member) {
	const answers = (read, descriptor, listed, keys) => ({
		read,
		descriptor,
		keys,
		...Object.fromEntries(LISTINGS.map((route) => [route, listed]))
	});
	// Reading, describing and listing a module's own Proxy are checked as a call of its node; `path.**` covers the node.
	if (proxy && ["folder", "folder alone", "every call", "locked"].includes(shape)) return answers(REFUSED, REFUSED, REFUSED, REFUSED);
	const allowed = ALLOWED[member];
	// `m` is the prototype's: only a read finds it.
	const own = member !== "m";
	const open = own ? answers(allowed, allowed, allowed, true) : answers(allowed, ABSENT, ABSENT, false);
	const callRefused = own ? answers(REFUSED, REFUSED, REFUSED, true) : answers(REFUSED, ABSENT, ABSENT, false);
	// An object member the reader may read nothing of: read as an empty object, described, never listed. `hoc` holds code
	// only, so it is described holding what it holds, whose call the shape decides.
	const nothingOf = (holder) => answers(holder, holder, ABSENT, false);
	const primitiveRefused = answers(REFUSED, ABSENT, ABSENT, false);
	switch (shape) {
		case "none":
			return open;
		case "folder":
		case "folder alone":
		case "members":
		case "locked":
			if (member === "box") return nothingOf({});
			if (member === "hoc") return nothingOf(REFUSED);
			if (member === "str") return primitiveRefused;
			return callRefused;
		case "member read":
			return member === "box" ? nothingOf({}) : open;
		case "holder read":
			return member === "hoc" ? nothingOf(allowed) : open;
		case "every read":
			if (member === "box") return nothingOf({});
			if (member === "hoc") return nothingOf(allowed);
			if (member === "str") return primitiveRefused;
			return open;
		case "every call":
		case "member call":
			return member === "fn" || member === "hoc" || member === "m" ? callRefused : open;
		default:
			throw new Error(`no expected answers for the shape ${shape}`);
	}
}

const instances = [];
/**
 * Build a fresh instance under a rule shape.
 * @param {object} config - The mode and the runtime.
 * @param {{policy: string, rules: (Array|null)}} shape - The rule shape.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { policy, rules }) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(policy === "allow" && rules === null ? {} : { permissions: { mode: "on", policy, ...(rules === null ? {} : { rules }) } })
	});
	instances.push(api);
	return api;
}

/**
 * Define the rows for one member of one node taken first.
 * @param {string} member - The member: `str` (a primitive), `fn` (a method held as a field), `hoc` (an object holding a
 *   method), `box` (a data object) or `m` (a method of the class prototype).
 * @param {"ns"|"alone"|"proxied"} layoutKey - The node: the self-named instance, the instance a file exports alone, or
 *   the module's own Proxy.
 * @param {Array<string>} [only] - The contexts to run, by their names in {@link CONTEXTS}; every context when omitted.
 * @returns {void}
 * @example
 * firstReadRows("fn", "ns");
 */
export function firstReadRows(member, layoutKey, only = null) {
	const layout = LAYOUTS[layoutKey];
	const contexts = only === null ? CONTEXTS : CONTEXTS.filter(([where]) => only.includes(where));
	afterEach(async () => {
		while (instances.length)
			await instances
				.pop()
				.shutdown()
				.catch(() => {});
	});

	describe.each(CONFIGS)(`${member} of ${layout.name} taken first on a fresh api ($mode, $runtime)`, (config) => {
		const cases = Object.keys(shapes(layout.node)).flatMap((ruleName) => contexts.map(([where, take]) => [ruleName, where, take]));

		it.each(cases)("rules %s, %s", async (ruleName, where, take) => {
			// A run the module opens needs its call of `self.slothlet.context` allowed, which the deny policy alone refuses.
			const shape = shapes(layout.node)[ruleName];
			const ruled =
				where.includes("the module opens") && shape.policy === "deny"
					? { policy: "deny", rules: [{ caller: "user.**", target: "slothlet.context.**", effect: "allow" }] }
					: shape;
			const got = {};
			for (const group of GROUPS) {
				const api = await boot(config, ruled);
				// Taken as plain data before the api ends: a node view of an ended instance refuses.
				Object.assign(got, JSON.parse(JSON.stringify(await take(api, layout.node, member, group))));
				await api.slothlet.shutdown();
			}
			expect(got).toEqual(expected(layout.proxy, ruleName, member));
		});
	});
}
