/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/instance-member-data-object-first-read.mjs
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
 * @fileoverview The rows for a data object member of a class instance a folder is built from, taken first on a fresh
 * api by each route that hands a member out: each answers what the rules in docs/PERMISSIONS.md promise, in every mode
 * and context.
 *
 * @description
 * The rows are the ones {@link module:tests/vitests/setup/instance-member-first-read} defines, held to the contexts
 * this file covers: outside a run and in a partial run the host or the module opens. Full-isolation runs are not
 * covered here; that case is its own issue (#2157), so the context filter lives here rather than in the shared setup
 * the other member rows run. A test file runs the rows for one member of one node, so one file's fresh instances stay
 * within one worker's heap.
 * @module tests/vitests/setup/instance-member-data-object-first-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_first_read/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The nodes taken from: the self-named instance, and the instance a file exports alone.
 * @type {Record<string, {name: string, node: Array<string>}>}
 */
const LAYOUTS = {
	ns: { name: "self-named (ns/ns)", node: ["ns"] },
	alone: { name: "the instance alone", node: ["alone", "other"] }
};

/**
 * The members the rules name, one of each kind the rows read.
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
 * Where the routes are taken: outside a run, and in a partial run the host or the module opens. A full-isolation run
 * is #2157's case, and no row here covers one.
 * @type {Array<[string, (api: object, node: Array<string>, member: string, only: Array<string>) => Promise<object>]>}
 */
const CONTEXTS = [
	["outside a run", (api, node, member, only) => api.user.routesAt(node, member, only)],
	[
		"in a partial run the host opens",
		(api, node, member, only) =>
			api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.user.routesAt(node, member, only) })
	],
	["in a partial run the module opens", (api, node, member, only) => api.user.routesInRun("partial", node, member, only)]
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
 * @param {string} shape - The rule shape's name.
 * @param {string} member - The member.
 * @returns {object} The answer per route.
 */
function expected(shape, member) {
	const answers = (read, descriptor, listed, keys) => ({
		read,
		descriptor,
		keys,
		...Object.fromEntries(LISTINGS.map((route) => [route, listed]))
	});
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
 * Define the rows for a data object member of one node taken first, outside a run and in a partial run the host or
 * the module opens.
 * @param {"box"} member - The member: a data object the instance holds.
 * @param {"ns"|"alone"} layoutKey - The node: the self-named instance, or the instance a file exports alone.
 * @returns {void}
 * @example
 * dataObjectFirstReadRows("box", "ns");
 */
export function dataObjectFirstReadRows(member, layoutKey) {
	const layout = LAYOUTS[layoutKey];
	afterEach(async () => {
		while (instances.length)
			await instances
				.pop()
				.shutdown()
				.catch(() => {});
	});

	describe.each(CONFIGS)(`${member} of ${layout.name} taken first on a fresh api ($mode, $runtime)`, (config) => {
		const cases = Object.keys(shapes(layout.node)).flatMap((ruleName) => CONTEXTS.map(([where, take]) => [ruleName, where, take]));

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
			expect(got).toEqual(expected(ruleName, member));
		});
	});
}
