/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-nodes.test.vitest.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:35:16-08:00 (1797143716)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Members of a class instance a folder or file is built from answer as the ordinary path's nodes do.
 *
 * @description
 * The default of `ns/ns.mjs`, of `sib/addapi.mjs` (with a sibling) and `solo/addapi.mjs` (alone, lazy), of
 * `named/other.mjs` beside a named export, of a built-in default with the instance beside it (`mapdef`), of an object
 * with a prototype of its own, of a frozen instance, of a mounted `sub/sub.mjs` and its inner `in/in.mjs`, and of the
 * module's own Proxy (`proxied`) sits behind slothlet's composition layer, and the layer hands its members out before
 * the ordinary path makes nodes of them: rules on the folder or the member do not reach the reads and calls, hooks do
 * not fire for its methods, a write an allowed module makes in a full run reaches the instance, and the description
 * gives the object. The rows read, describe, list and call every member under each rule shape, through the `user`
 * module, and hold each layout's answers to what the control layouts answer under the same rules: the same instance as
 * a file's only export (`alone`) and a plain object (`plain`). A refusal the control makes the layout makes too; an
 * answer the control gives the layout gives too, in its own listing shape (kept per layout, since a folder node's
 * members and a module object's exports differ). Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/instance-member-nodes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_nodes/api");
const MOUNT = resolve("api_tests/api_test_instance_member_nodes/mount");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The members the rules name, one of each kind the rows read.
 * @type {Array<string>}
 */
const MEMBERS = ["box", "nested", "hoc", "list", "str", "map", "fn", "m", "g", "readPrivate"];

/**
 * The layouts whose members sit behind the layer, with the segments of the node each reads. `lazy` marks a layout the
 * bug shape reaches in lazy mode only.
 * @type {Array<{name: string, node: Array<string>, lazy?: boolean}>}
 */
const LAYOUTS = [
	{ name: "self-named (ns/ns)", node: ["ns"] },
	{ name: "addapi with a sibling", node: ["sib"] },
	{ name: "addapi alone", node: ["solo"], lazy: true },
	{ name: "beside a named export", node: ["named", "other"] },
	{ name: "beside a built-in default", node: ["mapdef", "map", "inst"] },
	{ name: "own prototype", node: ["ownproto", "own"] },
	{ name: "frozen instance", node: ["frozen"] },
	{ name: "the module's own Proxy", node: ["proxied"] },
	{ name: "mounted self-named", node: ["mt", "sub"] },
	{ name: "mounted inner self-named", node: ["mt", "sub", "in"] }
];

/**
 * The control layouts, whose members are nodes today.
 * @type {Array<{name: string, node: Array<string>}>}
 */
const CONTROLS = [
	{ name: "the instance alone", node: ["alone", "other"] },
	{ name: "the plain object", node: ["plain"] }
];

/**
 * The rule shapes the rows run, on the node's own path. `locked` is the deny policy with no rule at all.
 * @param {Array<string>} node - The layout's node.
 * @returns {object} The shapes, named, each with the policy and its rules.
 */
function shapes(node) {
	const path = node.join(".");
	const deny = (target) => ({ caller: "user.**", target, effect: "deny" });
	const eachMember = MEMBERS.flatMap((member) => [deny(`${path}.${member}`), deny(`${path}.${member}.**`)]);
	return {
		none: { policy: "allow", rules: null },
		folder: { policy: "allow", rules: [deny(path), deny(`${path}.**`)] },
		"folder alone": { policy: "allow", rules: [deny(`${path}.**`)] },
		members: { policy: "allow", rules: eachMember },
		"member read": { policy: "allow", rules: [deny(`${path}.box:read`)] },
		"every read": { policy: "allow", rules: [deny(`${path}.**:read`)] },
		"every call": { policy: "allow", rules: [deny(`${path}.**:call`)] },
		locked: { policy: "deny", rules: null }
	};
}

const instances = [];
afterEach(async () => {
	// A row shuts its apis down itself; the ones it leaves are ended here — an ended shutdown answers done.
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

/**
 * Build the instance, with the mount in place.
 * @param {object} config - The mode and the runtime.
 * @param {{policy?: string, rules?: (Array|null), hook?: boolean}} [options] - The policy, the rules, and whether hooks start enabled.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { policy = "allow", rules = null, hook = false } = {}) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		hook: { enabled: hook },
		...(policy === "allow" && rules === null ? {} : { permissions: { mode: "on", policy, ...(rules === null ? {} : { rules }) } })
	});
	instances.push(api);
	await api.slothlet.api.add("mt", MOUNT);
	return api;
}

/**
 * The answers as plain data, so the compare never walks a node view (one of an ended instance refuses).
 * @param {object} answers - The answers.
 * @returns {object} The plain copy.
 */
const plain = (answers) => JSON.parse(JSON.stringify(answers));

/**
 * Read, describe, list and call every member of a layout's node, through the user module.
 * @param {object} api - The api.
 * @param {Array<string>} node - The node's path.
 * @returns {Promise<object>} What each route answered.
 */
async function survey(api, node) {
	return {
		box: await api.user.readAt(node, "box"),
		boxS: await api.user.readAt(node, "box", "s"),
		nested: await api.user.readAt(node, "nested", "in"),
		hoc: await api.user.callAt(node, "hoc", "fn"),
		method: await api.user.callAt(node, "m"),
		getter: await api.user.readAt(node, "g", "s"),
		element: await api.user.readAt(node, "list", "0"),
		str: await api.user.readAt(node, "str"),
		map: await api.user.readAt(node, "map"),
		fn: await api.user.callAt(node, "fn"),
		private: await api.user.callAt(node, "readPrivate"),
		described: await api.user.describeAt(node, "box"),
		listed: await api.user.listAt(node)
	};
}

/**
 * The node at `segments`, reached from the host.
 * @param {object} api - The api.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The node.
 */
async function nodeAt(api, segments) {
	let node = api;
	for (const segment of segments) node = await node[segment];
	return node;
}

const baselines = new Map();

/**
 * The layout's own answers with no rules, so an answer the control gives holds the layout's own listing shape, not the
 * control's (a folder node's members and a module object's exports differ).
 * @param {object} config - The mode and the runtime.
 * @param {Array<string>} node - The node's path.
 * @returns {Promise<object>} The plain answers.
 */
function baselineFor(config, node) {
	const key = `${config.mode}/${config.runtime}/${node.join(".")}`;
	if (!baselines.has(key)) {
		baselines.set(
			key,
			(async () => {
				const api = await boot(config);
				const answers = plain(await survey(api, node));
				await api.slothlet.shutdown();
				return answers;
			})()
		);
	}
	return baselines.get(key);
}

/**
 * Survey the node on a fresh api under one rule shape, and shut the api down.
 * @param {object} config - The mode and the runtime.
 * @param {Array<string>} node - The node's path.
 * @param {{policy: string, rules: (Array|null)}} shape - The rule shape.
 * @returns {Promise<object>} The plain answers.
 */
async function ruledSurvey(config, node, shape) {
	const api = await boot(config, shape);
	const answers = plain(await survey(api, node));
	await api.slothlet.shutdown();
	return answers;
}

/**
 * The expected answers: a refusal the control makes the layout makes; an answer it gives the layout gives in its own
 * listing shape — unless the control's own answer is gated to nothing (an empty object, an empty listing, a missing
 * description), which is the same shape for every layout. A `Map` member rounds to an empty object too, where the
 * substitution answers the same either way. The listing is the control's ruled listing: the names it lists, the
 * layout lists too, held member-wise over the surfaces the two share (see the rows).
 * @param {object} reference - The control's plain answers under the shape.
 * @param {object} base - The layout's own plain answers with no rules.
 * @returns {object} The expected answers.
 */
function expectedFrom(reference, base) {
	const empty = (answer) => answer !== null && typeof answer === "object" && !Array.isArray(answer) && Object.keys(answer).length === 0;
	const expected = {};
	for (const [field, answer] of Object.entries(reference)) {
		if (answer === "SlothletError") expected[field] = answer;
		else if (empty(answer) || (field === "described" && answer === "none")) expected[field] = answer;
		else if (field === "listed") expected[field] = answer;
		else expected[field] = base[field];
	}
	return expected;
}

const controlNames = new Map();

/**
 * The names the control's own surface lists with no rules, so a layout's listing is held to the control's ruled
 * listing over the names the two surfaces share: a layout may hold members the control's own surface does not list
 * (a member its prototype holds), and the rows hold those by their reads, not by the control's listing.
 * @param {object} config - The mode and the runtime.
 * @returns {Promise<Set<string>>} The control's listed names.
 */
function controlNamesFor(config) {
	const key = `${config.mode}/${config.runtime}`;
	if (!controlNames.has(key)) {
		controlNames.set(
			key,
			(async () => {
				const api = await boot(config);
				const names = (await api.user.listAt(["alone", "other"])).listed.split(",");
				await api.slothlet.shutdown();
				return new Set(names);
			})()
		);
	}
	return controlNames.get(key);
}

const writeAnswers = new Map();

/**
 * What the control's writes answer in a full run, so every layout's writes hold them.
 * @param {object} config - The mode and the runtime.
 * @returns {Promise<object>} The answers.
 */
function writeAnswersFor(config) {
	const key = `${config.mode}/${config.runtime}`;
	if (!writeAnswers.has(key)) {
		writeAnswers.set(
			key,
			(async () => {
				const api = await boot(config);
				const answers = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					fn: () => api.user.writeAt(["alone", "other"])
				});
				await api.slothlet.shutdown();
				return answers;
			})()
		);
	}
	return writeAnswers.get(key);
}

describe.each(CONFIGS)("members of a class instance a folder is built from ($mode, $runtime)", (config) => {
	const layouts = LAYOUTS.filter((layout) => !layout.lazy || config.mode === "lazy");
	const nodes = [...layouts, ...CONTROLS];

	it("the controls answer with the members' own values and shapes", async () => {
		const api = await boot(config);
		const alone = await survey(api, ["alone", "other"]);
		expect(alone.box).toEqual({ s: "SECRET" });
		expect([alone.boxS, alone.method, alone.getter, alone.element, alone.str, alone.fn, alone.private]).toEqual([
			"SECRET",
			"m",
			"SECRET",
			1,
			"S",
			"fn",
			"PRIVATE"
		]);
		expect(alone.described).toEqual(["object", true, true, true]);
	});

	describe.each(layouts)("the $name layout", (layout) => {
		it.each(Object.entries(shapes(layout.node)))("answers its members as the control does, rules %s", async (ruleName, shape) => {
			const base = await baselineFor(config, layout.node);
			const reference = await ruledSurvey(config, ["alone", "other"], shapes(["alone", "other"])[ruleName]);
			const got = await ruledSurvey(config, layout.node, shape);
			// The listing is held member-wise to the control's ruled listing, over the names the surfaces share: a
			// name the control lists the layout lists, a name it withholds the layout withholds. A name only the
			// layout holds is not the control's to answer for — the shape that gates the whole path refuses the
			// listing outright, and the read rows hold the members the rules name.
			const shared = new Set(await controlNamesFor(config));
			const overShared = (listed) =>
				listed && typeof listed === "object" && typeof listed.listed === "string"
					? {
							listed: listed.listed
								.split(",")
								.filter((name) => shared.has(name))
								.join(",")
						}
					: listed;
			got.listed = overShared(got.listed);
			const expected = expectedFrom(reference, base);
			expected.listed = overShared(expected.listed);
			expect(got).toEqual(expected);
		});

		it("hands the same node out twice for one value", async () => {
			const api = await boot(config);
			const node = await nodeAt(api, layout.node);
			expect(await node.box).toBe(await node.box);
		});

		it("an instance replacing its field is read through", async () => {
			if (layout.node[0] === "frozen") return; // A frozen instance cannot replace its field; its immutability is its own shape.
			const api = await boot(config);
			await api.user.callAt(layout.node, "swap");
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual("SWAPPED");
		});

		it("an instance replacing its field keeps the member rule refusing the new value", async () => {
			if (layout.node[0] === "frozen") return;
			const path = layout.node.join(".");
			const api = await boot(config, {
				rules: [
					{ caller: "user.**", target: `${path}.box`, effect: "deny" },
					{ caller: "user.**", target: `${path}.box.**`, effect: "deny" }
				]
			});
			await api.user.callAt(layout.node, "swap");
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual("SlothletError");
		});

		it("a reload keeps the members answering", async () => {
			const api = await boot(config);
			const before = await api.user.readAt(layout.node, "box", "s");
			await api.slothlet.reload();
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual(before);
		});

		if (config.mode === "lazy") {
			it("the first read of the unloaded lazy folder answers as the control's", async () => {
				const control = await boot(config);
				const expected = await control.user.readAt(["alone", "other"], "box", "s");
				await control.slothlet.shutdown();

				const got = await boot(config);
				expect(await got.user.readAt(layout.node, "box", "s")).toEqual(expected);
			});
		}
	});

	describe.each(CONTROLS)("the control $name holds its own answers under its rules", (controlLayout) => {
		it.each(Object.entries(shapes(controlLayout.node)))("rules %s", async (ruleName, shape) => {
			const base = await baselineFor(config, controlLayout.node);
			const reference = await ruledSurvey(config, controlLayout.node, shape);
			const got = await ruledSurvey(config, controlLayout.node, shape);
			expect(got).toEqual(expectedFrom(reference, base));
		});
	});

	describe("hooks and caller", () => {
		it.each(nodes)("a wide before hook fires for a member's call, $name", async (layout) => {
			const path = layout.node.join(".");
			const api = await boot(config, { hook: true });
			const seen = [];
			api.slothlet.hook.on("**:before", ({ path: seenPath }) => seen.push(seenPath));
			const node = await nodeAt(api, layout.node);
			await node.m();
			await node.fn();
			await (await node.hoc).fn();
			// A member of the module's own Proxy answers with the module's traps, and hooks and caller keep answering
			// as they did: the module's own code, not a member's path.
			if (layout.node[0] === "proxied") {
				expect(seen).toEqual([]);
				return;
			}
			expect(seen).toEqual(expect.arrayContaining([`${path}.m`, `${path}.fn`, `${path}.hoc.fn`]));
		});

		it.each(nodes)("a member calling another leaf names its own full path, $name", async (layout) => {
			const api = await boot(config);
			const node = await nodeAt(api, layout.node);
			expect(await node.hop()).toEqual(layout.node[0] === "proxied" ? layout.node.join(".") : `${layout.node.join(".")}.hop`);
		});
	});

	describe("with no rules at all", () => {
		it.each(layouts.filter((layout) => !["frozen", "proxied"].includes(layout.node[0])))(
			"a write an allowed module makes in a full run stays in the run, $name",
			async (layout) => {
				const expected = await writeAnswersFor(config);
				const api = await boot(config);
				const before = JSON.stringify(await nodeAt(api, layout.node));
				const answers = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.writeAt(layout.node) });
				expect(answers).toEqual(expected);
				expect(JSON.stringify(await nodeAt(api, layout.node))).toEqual(before);
			}
		);
	});
});
