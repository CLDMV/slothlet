/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-nodes.test.vitest.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:19:02-08:00 (1798118342)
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
 * not fire for its methods, and a write an allowed module makes in a full run reaches the instance. The rows read,
 * describe, list and call every member under each rule shape, through the `user`
 * module. An expected answer is what a plain-JS twin of the instance answers for the same read (`makeK`, or a Proxy over one for the module's own Proxy): a refusal
 * the control makes the layout makes too, an answer the twin gives the layout gives too, and the listing is the
 * control's ruled listing over the names the surfaces share (see the rows). For the module's own Proxy the rows kept
 * here are the member, folder, call and locked ones; its serialization, symbol and stand-in behavior is not covered
 * here. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/instance-member-nodes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeK } from "../../../../api_tests/api_test_instance_member_nodes/lib/instance.mjs";

const BASE = resolve("api_tests/api_test_instance_member_nodes/api");
const MOUNT = resolve("api_tests/api_test_instance_member_nodes/mount");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const PROXIED = "the module's own Proxy";

/**
 * The rule shapes under which a layout's listing is refused where the control's is not, because the listing reads
 * every member (a spread and `JSON.stringify` each read what they list), as it does on a plain object whose getter
 * throws. The addapi layout holds a sibling member (`other`) beside the instance, which the control does not: a shape
 * that denies the sibling's read refuses the walk that reads it. The module's own Proxy answers every read through
 * the module's own traps, which is a call of its node (#632), so a shape that denies the call of the node refuses
 * the reads of its members.
 */
const LISTING_REFUSED = new Map([
	["addapi with a sibling", new Set(["folder", "folder alone", "every read", "locked"])],
	[PROXIED, new Set(["folder", "folder alone", "every call", "locked"])]
]);

/**
 * The shapes whose rules deny the members' reads on the member's own path: the ones a module's own Proxy's ungated
 * answers show through under (see the survey row).
 * @type {Set<string>}
 */
const MEMBER_RULE_SHAPES = new Set(["members", "member read", "every read", "member call"]);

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
 * The api path a layout's method is named by when it calls another leaf.
 * @param {Array<string>} node - The layout's node.
 * @returns {string} The method's own path for a plain object's method and for an instance alone in its file; the path of
 *   the file's default for an instance exported beside a built-in; the instance's node otherwise.
 */
function callerName(node) {
	const path = node.join(".");
	if (["alone", "plain", "ownproto"].includes(node[0])) return `${path}.hop`;
	return path === "mapdef.map.inst" ? "mapdef.map" : path;
}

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
 * @param {{policy?: string, rules?: (Array|null), hook?: boolean, permissions?: "on"|"disabled"}} [options] - The policy, the
 *   rules, whether hooks start enabled, and which mode the permission system runs in ("on" by default; "disabled" runs
 *   it disabled outright, the rules it was given ignored).
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { policy = "allow", rules = null, hook = false, permissions = "on" } = {}) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		hook: { enabled: hook },
		...(permissions === "on" && policy === "allow" && rules === null
			? {}
			: { permissions: { mode: permissions, policy, ...(rules === null ? {} : { rules }) } })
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
 * A listing held over the names another surface lists: a name it lists this one lists, a name it withholds this one
 * withholds; a name only this one holds is its own to answer for.
 * @param {object|string} listed - The listing to hold, or the answer that refused it.
 * @param {Set<string>} shared - The names to hold it over.
 * @returns {object|string} The held listing, or the answer as it was.
 */
function heldListing(listed, shared) {
	return listed && typeof listed === "object" && typeof listed.listed === "string"
		? {
				listed: listed.listed
					.split(",")
					.filter((name) => shared.has(name))
					.join(",")
			}
		: listed;
}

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

const twinMemo = new Map();

/**
 * The plain-JS twin's answers: what plain JavaScript answers for the same reads, calls, description and listing on an
 * object with the same members, so an expected answer is the language's, never what a node answers today (a node
 * answering wrong would otherwise agree with itself). The twin is a real instance of the class the layouts export,
 * so its listing is an instance's (its own fields, not the prototype's methods), and for the module's own Proxy it is
 * a Proxy over one, whose methods run with the Proxy as `this`, which a private field refuses.
 * @param {boolean} [proxied=false] - Whether the layout exports a Proxy over the instance.
 * @returns {object} The plain answers.
 */
function twinAnswers(proxied = false) {
	if (!twinMemo.has(proxied)) {
		const instance = makeK();
		const twin = proxied ? new Proxy(instance, {}) : instance;
		const privateRead = () => {
			try {
				return twin.readPrivate();
			} catch (error) {
				return error.constructor.name;
			}
		};
		const described = Object.getOwnPropertyDescriptor(twin, "box");
		twinMemo.set(
			proxied,
			plain({
				box: twin.box,
				boxS: twin.box.s,
				nested: twin.nested.in,
				hoc: twin.hoc.fn(),
				method: twin.m(),
				getter: twin.g.s,
				element: twin.list[0],
				str: twin.str,
				map: twin.map,
				fn: twin.fn(),
				private: privateRead(),
				described:
					described === undefined
						? "none"
						: [
								"value" in described ? typeof described.value : "accessor",
								described.writable === true,
								described.enumerable === true,
								described.configurable === true
							],
				listed: Object.keys(twin).sort().join(",")
			})
		);
	}
	return twinMemo.get(proxied);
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
 * The expected answers: a refusal the control makes the layout makes; an answer the plain-JS twin gives the layout
 * gives — unless the control's own answer is gated to nothing (an empty object, an empty listing, a missing
 * description), which is the same shape for every layout. A `Map` member rounds to an empty object too, where the
 * substitution answers the same either way. The listing is the control's ruled listing: the names it lists, the
 * layout lists too, held member-wise over the surfaces the two share (see the rows).
 * @param {object} reference - The control's plain answers under the shape.
 * @param {object} base - The plain-JS twin's answers.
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
			const base = twinAnswers(layout.name === PROXIED);
			const reference = await ruledSurvey(config, ["alone", "other"], shapes(["alone", "other"])[ruleName]);
			const got = await ruledSurvey(config, layout.node, shape);
			// The listing is held member-wise to the control's ruled listing, over the names the surfaces share: a
			// name the control lists the layout lists, a name it withholds the layout withholds. A name only the
			// layout holds is not the control's to answer for — the shape that gates the whole path refuses the
			// listing outright, and the read rows hold the members the rules name.
			const shared = new Set(await controlNamesFor(config));
			got.listed = heldListing(got.listed, shared);
			const expected = expectedFrom(reference, base);
			expected.listed = heldListing(expected.listed, shared);
			if (LISTING_REFUSED.get(layout.name)?.has(ruleName)) expected.listed = "SlothletError";
			// A read through the module's own Proxy is a call of its node (#632): under a shape that denies the call of
			// the node every member's read is refused, where the control's data reads answer (or gate to an empty
			// object) because a bare instance has no traps to run.
			if (layout.name === PROXIED && LISTING_REFUSED.get(PROXIED).has(ruleName)) {
				// The description of a member is refused as its read is: describing a member of the module's own Proxy runs
				// its traps as a read does (#2167). The field is not asserted here.
				for (const field of Object.keys(expected)) if (field !== "listed") expected[field] = "SlothletError";
				delete expected.described;
				delete got.described;
			}
			// The module's own Proxy answers its members as the module, whoever reads it (#597): its reads and calls run
			// as the module's own, so the rules naming the reader never reach what it answers. Under a shape whose rules
			// deny the members' reads — a call deny refuses the handout itself, and the listing shapes refuse it
			// outright above — the layout answers what the plain instance gives. A terminal member (a primitive, a
			// built-in) the reader may not read is still refused, as on the control, and the listing is still the
			// control's ruled listing.
			if (layout.name === PROXIED && MEMBER_RULE_SHAPES.has(ruleName)) {
				for (const field of Object.keys(expected)) {
					if (field !== "listed" && field !== "str" && field !== "map") expected[field] = base[field];
				}
			}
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
			// The module's own Proxy answers as the module, whoever reads it (#597): the rules naming the reader
			// never reach what it answers, so the replaced value reads as the plain instance gives it. Every other
			// layout keeps the member rule refusing the new value.
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual(layout.name === PROXIED ? "SECRET" : "SlothletError");
		});

		it("a reload keeps the members answering", async () => {
			const api = await boot(config);
			const before = await api.user.readAt(layout.node, "box", "s");
			await api.slothlet.reload();
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual(before);
		});

		// A deny naming a data member's path exactly covers what the member holds before the member's node is made and
		// after: the member is the data member its node is classified as once made, so the window's answer stands — a
		// route that materializes the node without a read of it (the module's own listing, a description) never loosens
		// the coverage (#1437).
		it("a deny of a data member's read keeps covering beneath once its node is made", async () => {
			const api = await boot(config, shapes(layout.node)["member read"]);
			const before = await api.user.readAt(layout.node, "box", "s");
			await api.user.listAt(layout.node);
			const afterListed = await api.user.readAt(layout.node, "box", "s");
			await api.user.describeAt(layout.node, "box");
			const afterDescribed = await api.user.readAt(layout.node, "box", "s");
			expect(afterListed).toEqual(before);
			expect(afterDescribed).toEqual(before);
		});

		it("a deny of a held data member's read keeps covering beneath once its node is made", async () => {
			const path = layout.node.join(".");
			const api = await boot(config, {
				rules: [{ caller: "user.**", target: `${path}.nested:read`, effect: "deny" }]
			});
			const before = await api.user.readAt(layout.node, "nested", "in");
			await api.user.listAt(layout.node);
			const afterListed = await api.user.readAt(layout.node, "nested", "in");
			await api.user.describeAt(layout.node, "nested");
			const afterDescribed = await api.user.readAt(layout.node, "nested", "in");
			expect(afterListed).toEqual(before);
			expect(afterDescribed).toEqual(before);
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
			const base = twinAnswers();
			const reference = await ruledSurvey(config, controlLayout.node, shape);
			const got = await ruledSurvey(config, controlLayout.node, shape);
			expect(got).toEqual(expectedFrom(reference, base));
		});
	});

	// The listing's key order is plain JavaScript's: a member the node's value holds as its own lists where the value
	// puts it, in the value's own order, whatever order the wrapper made its members in — the members the node and the
	// plain instance share, in the instance's own order (the JSON of the node walks the same keys).
	describe.each(nodes)("the listing's key order, $name", (layout) => {
		it("lists the members the plain instance lists in the instance's own order", async () => {
			const api = await boot(config);
			const node = await nodeAt(api, layout.node);
			const own = Object.keys(makeK());
			expect(Object.keys(node).filter((key) => own.includes(key))).toEqual(own);
			await api.slothlet.shutdown();
		});
	});

	// A call deny holds for a held call: the method the caller read before the rule could matter is still refused
	// when it runs with the node as its receiver, and the method does not run (#1437, #1729).
	describe("a held call under a deny of the method's call", () => {
		it("refuses the call and the method does not run", async () => {
			const api = await boot(config, {
				rules: [{ caller: "user.**", target: "ns.swap:call", effect: "deny" }]
			});
			const node = await nodeAt(api, ["ns"]);
			const f = await node.swap;
			expect(await api.user.heldCall(f, node)).toEqual({ refused: "PERMISSION_DENIED" });
			// The method writes the box field; a call that had run would read SWAPPED.
			expect(await api.user.readAt(["ns"], "box", "s")).toEqual("SECRET");
			await api.slothlet.shutdown();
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

		// The instance's methods are attributed to the module that created the instance (docs/PERMISSIONS.md,
		// "Class-instance methods are enforced as their creating module"), so a method calling another leaf is named by the node the exported instance stands at, whether or not
		// permissions are on. A plain object's methods, and an instance alone in its file, are leaves with a path of their own.
		it.each(
			nodes
				.filter((layout) => layout.node[0] !== "proxied")
				.flatMap((layout) => [
					{ ...layout, permissions: "off", options: {} },
					{ ...layout, permissions: "on", options: { rules: [] } }
				])
		)("a member calling another leaf is named as $name names it, permissions $permissions", async (layout) => {
			const api = await boot(config, layout.options);
			const node = await nodeAt(api, layout.node);
			expect(await node.hop()).toEqual(callerName(layout.node));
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

	describe("members of the module's own Proxy and the built-in surface of a method", () => {
		it("a method's built-in surface answers as the control does, rules every read", async () => {
			const api = await boot(config, { rules: [{ caller: "user.**", target: "ns.**:read", effect: "deny" }] });
			expect(await api.user.methodSurfaceAt(["ns"])).toEqual({ bindCall: "m", name: "m", bindCallFn: "m" });
			await api.slothlet.shutdown();
		});

		// Reading a getter needs the read and the call of its path, and the instance-alone control decides (docs/PERMISSIONS.md):
		// under a deny of the getter's path the answer is refused, as the control's is, not handed out as the plain
		// instance's getter hands it.
		it.each([
			["self-named (ns/ns)", ["ns"]],
			["beside a built-in default", ["mapdef", "map", "inst"]]
		])("a getter's answer is held to the control's under a deny of the getter's path, $name", async (name, node) => {
			const path = node.join(".");
			const control = await boot(config, {
				rules: [
					{ caller: "user.**", target: "alone.other.g", effect: "deny" },
					{ caller: "user.**", target: "alone.other.g.**", effect: "deny" }
				]
			});
			const expected = await control.user.getterAnswerAt(["alone", "other"]);
			await control.slothlet.shutdown();
			const api = await boot(config, {
				rules: [
					{ caller: "user.**", target: `${path}.g`, effect: "deny" },
					{ caller: "user.**", target: `${path}.g.**`, effect: "deny" }
				]
			});
			expect(await api.user.getterAnswerAt(node)).toEqual(expected);
			await api.slothlet.shutdown();
		});

		it("a member a module's own Proxy answers is withheld from a listing a call deny covers", async () => {
			const api = await boot(config, { rules: [{ caller: "user.**", target: "holder.**:call", effect: "deny" }] });
			const got = await api.user.listedAndJsonAt(["holder", "data"]);
			expect(got.listed).toEqual("plain");
			await api.slothlet.shutdown();
		});

		it("a call deny on the holder withholds the proxied member's members from the JSON", async () => {
			// Reading a member through a Proxy a node holds runs the module's traps, so it is checked as a call of
			// that node (PERMISSIONS.md 359): the direct read of inner.a is refused, and a member a rule denies
			// stays out of the JSON (PERMISSIONS.md 322) — the walk keeps no member its direct read refuses. The
			// plain member beside it keeps its content.
			const api = await boot(config, { rules: [{ caller: "user.**", target: "holder.**:call", effect: "deny" }] });
			const got = await api.user.listedAndJsonAt(["holder", "data"]);
			expect(JSON.parse(got.json)).toEqual({ inner: {}, plain: 1 });
			await api.slothlet.shutdown();
		});

		it("a member a rule denies by name stays out of the listing and the JSON", async () => {
			// What a member of a module's own Proxy holds is refused to a denied reader on every route (#1880): a
			// member a rule denies stays out of the listing and the JSON (PERMISSIONS.md 322), so no denied reader
			// gets its content either way. The plain read still answering is #1880 itself — no row holds that fault
			// in place.
			const api = await boot(config, shapes(["proxied"])["member read"]);
			const got = await api.user.listedAndJsonAt(["proxied"]);
			expect(got.listed).not.toContain("box");
			expect(JSON.parse(got.json)).not.toHaveProperty("box");
			await api.slothlet.shutdown();
		});

		it.each([
			["folder", shapes(["proxied"]).folder],
			["folder alone", shapes(["proxied"])["folder alone"]],
			["every call", shapes(["proxied"])["every call"]],
			["locked", shapes(["proxied"]).locked]
		])("a call deny on the node refuses its JSON, rules %s", async (ruleName, shape) => {
			// A read through a Proxy a node holds runs the module's traps, so it is checked as a call of that node
			// (PERMISSIONS.md 359): the walk JSON.stringify makes reads the node's members through it, so a shape
			// that refuses the call refuses the walk. The reader is the module the rules name, as the plain member
			// read the walk stands for is; the host's walk answers as it does with no rules — the host holds the
			// node, and no rule here names it.
			const api = await boot(config, shape);
			expect(await api.user.jsonAt(["proxied"])).toBe("SlothletError");
			await api.slothlet.shutdown();
		});

		it("a call deny on the node refuses its JSON walk under the wildcard deny", async () => {
			// The walk reads the node's members through the module's own Proxy, so it is checked as a call of the
			// node (PERMISSIONS.md 359): refused under `proxied.**`. The serializer itself is handed out as it is —
			// reading `toJSON` answers a function — and the walk it starts is what refuses.
			const api = await boot(config, shapes(["proxied"])["folder alone"]);
			expect(typeof (await api.user.readAt(["proxied"], "toJSON"))).toBe("function");
			expect(await api.user.jsonAt(["proxied"])).toBe("SlothletError");
			await api.slothlet.shutdown();
		});

		it("a call deny on the node refuses toJSON called by hand", async () => {
			// The serializer the node hands out is the framework's, and the walk it runs reads the node's members
			// through the module's own Proxy, so the walk is checked as a call of the node (PERMISSIONS.md 359):
			// calling `toJSON` by hand refuses the walk, as JSON.stringify calling it does — nothing of the shape
			// JSON.stringify adds decides the refusal.
			const api = await boot(config, shapes(["proxied"])["folder alone"]);
			expect(await api.user.handToJSONAt(["proxied"])).toBe("SlothletError");
			await api.slothlet.shutdown();
		});

		it("a call deny on the node keeps its members out of the JSON walk from a run", async () => {
			// A module's code inside a run reads the node through its run view, whose walk is checked as a call of the
			// node (PERMISSIONS.md 359) inside a run as outside one (PERMISSIONS.md 320): it refuses, and a node this
			// walk loads itself (lazy) answers as one loaded before.
			const api = await boot(config, shapes(["proxied"])["folder alone"]);
			const got = await api.slothlet.context.run({}, () => api.user.jsonAt(["proxied"]));
			expect(got).toBe("SlothletError");
			await api.slothlet.shutdown();
		});
	});

	describe("with the permission system disabled outright", () => {
		it.each(layouts)("every member answers, $name", async (layout) => {
			const api = await boot(config, {
				policy: "deny",
				rules: [{ caller: "user.**", target: "**", effect: "deny" }],
				permissions: "disabled"
			});
			const got = plain(await survey(api, layout.node));
			// Disabled, the rules are ignored and every member answers as the plain-JS twin's does; the listing is the
			// layout's own surface, held over the names the twin's answers name.
			const twin = twinAnswers(layout.name === PROXIED);
			got.listed = heldListing(got.listed, new Set(twin.listed.split(",")));
			expect(got).toEqual({ ...twin, listed: { listed: twin.listed } });
			await api.slothlet.shutdown();
		});
	});
});
