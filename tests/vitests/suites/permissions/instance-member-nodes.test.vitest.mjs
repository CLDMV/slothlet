/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-nodes.test.vitest.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T18:44:02-08:00 (1797302642)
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
 * module. An expected answer is what a plain-JS twin of the instance answers for the same read (`makeK`, or a Proxy over one for the module's own Proxy): a refusal
 * the control makes the layout makes too, an answer the twin gives the layout gives too, and the listing is the
 * control's ruled listing over the names the surfaces share (see the rows). Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/instance-member-nodes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import { inspect } from "node:util";
import slothlet from "@cldmv/slothlet";
import { makeK } from "../../../../api_tests/api_test_instance_member_nodes/lib/instance.mjs";

const BASE = resolve("api_tests/api_test_instance_member_nodes/api");
const MOUNT = resolve("api_tests/api_test_instance_member_nodes/mount");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * What `metadata.caller()` names inside a member the stand-in for a module-own-Proxy member runs: the node the call
 * is the node's own, eager and lazy alike.
 * @type {string}
 */
const STAND_IN_CALLER = "proxied";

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
				// its traps as a read does.
				for (const field of Object.keys(expected)) if (field !== "listed") expected[field] = "SlothletError";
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
			expect(await api.user.readAt(layout.node, "box", "s")).toEqual("SlothletError");
		});

		if (layout.name === PROXIED) {
			it.each(["folder", "folder alone", "every call", "locked"])(
				"a description of a member carries no value a read of it refuses, rules %s",
				async (ruleName) => {
					const api = await boot(config, shapes(layout.node)[ruleName]);
					for (const member of ["str", "box"]) {
						expect(await api.user.readAt(layout.node, member)).toEqual("SlothletError");
						// Refused as the read is, by every route that describes it: a description runs the module's traps as a read does.
						expect(await api.user.describedValueAt(layout.node, member), member).toEqual({
							object: "SlothletError",
							reflect: "SlothletError",
							all: "SlothletError"
						});
					}
					await api.slothlet.shutdown();
				}
			);

			it.each(["folder", "every call", "locked"])(
				"a description made through a run's view is refused where the read is, rules %s",
				async (ruleName) => {
					const api = await boot(config, shapes(layout.node)[ruleName]);
					const described = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => ({
							read: await api.user.readAt(layout.node, "str"),
							described: await api.user.describedValueAt(layout.node, "str")
						})
					});
					expect(described.read).toEqual("SlothletError");
					expect(described.described).toEqual({ object: "SlothletError", reflect: "SlothletError", all: "SlothletError" });
					await api.slothlet.shutdown();
				}
			);

			it.each(["folder", "folder alone", "every call", "locked"])(
				"a description of a member of a node the host froze throws where the read is refused, rules %s",
				async (ruleName) => {
					const api = await boot(config, shapes(layout.node)[ruleName]);
					// The host may freeze a node (docs/PERMISSIONS.md, "Frozen and sealed api nodes"): a frozen value is reported
					// as it is, so a description of one the caller is denied throws, where an open node would withhold it.
					Object.freeze(await nodeAt(api, layout.node));
					for (const member of ["str", "box"]) {
						expect(await api.user.readAt(layout.node, member), member).toEqual("SlothletError");
						expect(await api.user.describedValueAt(layout.node, member), member).toEqual({
							object: "SlothletError",
							reflect: "SlothletError",
							all: "SlothletError"
						});
					}
					await api.slothlet.shutdown();
				}
			);

			it("a description of a member carries the value a read of it answers, with no rules", async () => {
				const api = await boot(config);
				expect(await api.user.describedValueAt(layout.node, "str")).toEqual({ object: "S", reflect: "S", all: "S" });
				const box = { s: "SECRET" };
				expect(await api.user.describedValueAt(layout.node, "box")).toEqual({ object: box, reflect: box, all: box });
				await api.slothlet.shutdown();
			});
		}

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
			const base = twinAnswers();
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

	describe("reads through a module's own Proxy are checked as calls", () => {
		it.each(CONFIGS)("a caller denied calls is refused the read, $mode/$runtime", async (config) => {
			const api = await boot(config, {
				rules: [
					{ caller: "user.**", target: "proxied.**", effect: "deny" },
					{ caller: "user.**", target: "inner.**", effect: "deny" },
					{ caller: "user.**", target: "holder.**", effect: "deny" }
				]
			});
			// A read through a node the module's own Proxy stands behind runs the Proxy's traps, so it is checked as a
			// call of the node (#597, #632): a function member of the proxied instance, and a member of a Proxy the
			// module holds in its data, are refused to a caller denied calls, as is the read through `inner` itself.
			expect(await api.user.readAt(["proxied"], "fn")).toEqual("SlothletError");
			expect(await api.user.readAt(["proxied"], "m")).toEqual("SlothletError");
			expect(await api.user.readAt(["inner"], "a")).toEqual("SlothletError");
			expect(await api.user.readAt(["holder", "data"], "inner", "a")).toEqual("SlothletError");
			// The listing runs no code, but a member that is a module's own Proxy is withheld from it all the same.
			expect((await api.user.listAt(["holder", "data"])).listed).not.toContain("inner");
			await api.slothlet.shutdown();
		});
	});

	describe("the stand-in a member of the module's own Proxy hands out with the permission system not on", () => {
		const DENY_EVERYTHING = [{ caller: "user.**", target: "**", effect: "deny" }];
		it.each(CONFIGS)("runs as the node and keeps the receiver ($mode, $runtime)", async (config) => {
			for (const permissions of ["off", "disabled"]) {
				const api = await boot(config, permissions === "off" ? {} : { policy: "deny", rules: DENY_EVERYTHING, permissions });
				// The stand-in's call runs as the node's: `metadata.caller()` inside the member names the node, eager
				// and lazy alike.
				expect(await api.user.callAt(["proxied"], "hop")).toEqual(STAND_IN_CALLER);
				// A receiver handed over with .call, .apply or .bind is the receiver the member runs with.
				expect(await api.user.thisAt(["proxied"], "who", "call")).toBe(true);
				expect(await api.user.thisAt(["proxied"], "who", "apply")).toBe(true);
				expect(await api.user.thisAt(["proxied"], "who", "bind")).toBe(true);
				await api.slothlet.shutdown();
			}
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

describe.each(CONFIGS)("a module's own Proxy: symbol members, traps and serializing ($mode, $runtime)", (config) => {
	const REFUSED = ["folder", "folder alone", "every call", "locked"];
	const REFUSALS = { str: "SlothletError", object: "SlothletError", reflect: "SlothletError", all: "SlothletError", read: "SlothletError" };

	it.each(REFUSED)("a symbol-keyed member's description is refused where its read is, rules %s", async (ruleName) => {
		const api = await boot(config, shapes(["proxsym"])[ruleName]);
		expect(await api.user.symbolAt(["proxsym"])).toEqual(REFUSALS);
		await api.slothlet.shutdown();
	});

	it("a symbol-keyed member's description carries the value its read answers, with no rules", async () => {
		const api = await boot(config);
		const box = { s: "SECRET" };
		expect(await api.user.symbolAt(["proxsym"])).toEqual({ str: "S", read: box, object: box, reflect: box, all: box });
		await api.slothlet.shutdown();
	});

	it.each(REFUSED)(
		"a membership test and the key listings run the module's traps, refused to a caller that may not call the node, rules %s",
		async (ruleName) => {
			const api = await boot(config, shapes(["proxsym"])[ruleName]);
			expect(await api.user.trapsAt(["proxsym"], "str")).toEqual({
				has: "SlothletError",
				names: "SlothletError",
				reflect: "SlothletError"
			});
			await api.slothlet.shutdown();
		}
	);

	it("a membership test and the key listings answer as plain JavaScript does, with no rules", async () => {
		const api = await boot(config);
		const plainTarget = { str: "S" };
		plainTarget[Symbol.for("slothlet.test.instance-member-nodes.key")] = { s: "SECRET" };
		const twin = new Proxy(plainTarget, {});
		expect(await api.user.trapsAt(["proxsym"], "str")).toEqual({
			has: "str" in twin,
			names: Object.getOwnPropertyNames(twin),
			reflect: Reflect.ownKeys(twin).map(String)
		});
		await api.slothlet.shutdown();
	});

	it.each(REFUSED)("serializing and inspecting the node answer alike in eager and lazy once it has loaded, rules %s", async (ruleName) => {
		const other = { ...config, mode: config.mode === "eager" ? "lazy" : "eager" };
		const mine = await boot(config, shapes(["proxied"])[ruleName]);
		const theirs = await boot(other, shapes(["proxied"])[ruleName]);
		const answers = await mine.user.serializedAt(["proxied"]);
		expect(answers.json).toEqual("SlothletError");
		expect(await theirs.user.serializedAt(["proxied"])).toEqual(answers);
		await mine.slothlet.shutdown();
		await theirs.slothlet.shutdown();
	});
});

describe.each(CONFIGS)("a module's own Proxy over a function, and its conversions ($mode, $runtime)", (config) => {
	const REFUSED = ["folder", "folder alone", "every call", "locked"];
	const twin = () => {
		const target = function () {
			return "called";
		};
		target.str = "S";
		target.box = { s: "SECRET" };
		return new Proxy(target, {});
	};

	it.each(REFUSED)("a callable Proxy's members are refused by every route a read is, rules %s", async (ruleName) => {
		const api = await boot(config, shapes(["proxfn"])[ruleName]);
		for (const member of ["str", "box"]) {
			expect(await api.user.readAt(["proxfn"], member), member).toEqual("SlothletError");
			expect(await api.user.describedValueAt(["proxfn"], member), member).toEqual({
				object: "SlothletError",
				reflect: "SlothletError",
				all: "SlothletError"
			});
		}
		expect(await api.user.trapsAt(["proxfn"], "str")).toEqual({ has: "SlothletError", names: "SlothletError", reflect: "SlothletError" });
		expect(await api.user.listAt(["proxfn"])).toEqual("SlothletError");
		await api.slothlet.shutdown();
	});

	it("a callable Proxy answers as plain JavaScript does, with no rules", async () => {
		const api = await boot(config);
		const plainTwin = twin();
		expect(await api.user.readAt(["proxfn"], "str")).toEqual(plainTwin.str);
		expect(await api.user.describedValueAt(["proxfn"], "str")).toEqual({ object: "S", reflect: "S", all: "S" });
		expect(await api.user.trapsAt(["proxfn"], "str")).toEqual({
			has: "str" in plainTwin,
			names: Object.getOwnPropertyNames(plainTwin),
			reflect: Reflect.ownKeys(plainTwin).map(String)
		});
		expect(await api.user.listAt(["proxfn"])).toEqual({
			listed: Object.keys({ ...plainTwin })
				.sort()
				.join(",")
		});
		await api.slothlet.shutdown();
	});

	it("a module Proxy converts and iterates as plain JavaScript does, with no rules", async () => {
		const api = await boot(config);
		const plainTwin = new Proxy(
			{
				[Symbol.toPrimitive](hint) {
					return hint === "number" ? 42 : "prim";
				},
				*[Symbol.iterator]() {
					yield 1;
					yield 2;
				}
			},
			{}
		);
		expect(await api.user.primitiveAt(["proxprim"])).toEqual({ string: String(plainTwin), number: +plainTwin, spread: [...plainTwin] });
		await api.slothlet.shutdown();
	});

	it("a function member of a mount keeps listing as before", async () => {
		const api = await boot(config, shapes(["mt", "sub"])["every call"]);
		expect(await api.user.listAt(["mt", "sub", "in"])).toEqual(expect.objectContaining({ listed: expect.any(String) }));
		await api.slothlet.shutdown();
	});
});

describe.each(CONFIGS)("serializing a node that holds a module's own Proxy ($mode, $runtime)", (config) => {
	const DENY_PROXY = [
		{ caller: "user.**", target: "outer.inner:call", effect: "deny" },
		{ caller: "user.**", target: "outer.inner.**:call", effect: "deny" }
	];

	// The count holds for this fixture's shape (a Proxy member of a plain object export); it is not a claim about every shape.
	it("leaves a Proxy member out for a reader that may not call it, and runs none of its traps", async () => {
		const api = await boot(config, { policy: "allow", rules: DENY_PROXY });
		// The first read loads the node (a load asks the module's own objects what they hold); the traps are counted on the next.
		await api.user.jsonAt(["outer"]);
		globalThis.__outerProxyRuns = 0;
		expect(await api.user.jsonAt(["outer"])).toEqual('{"plain":1}');
		expect(globalThis.__outerProxyRuns).toEqual(0);
		await api.slothlet.shutdown();
	});

	// Building the node asks a module's own objects what they hold (the ownership index, adopting the members, the metadata and
	// the thenable check), which runs the traps of a Proxy a plain object export holds, before any reader's rules are asked
	// (#1526). The count includes that build, so this row fails until it is fixed, and the row above holds the serializer to none.
	it.fails("runs none of a Proxy member's traps from the build to the first read (#1526)", async () => {
		const api = await boot(config, { policy: "allow", rules: DENY_PROXY });
		await api.user.jsonAt(["outer"]);
		expect(globalThis.__outerProxyRuns).toEqual(0);
		await api.slothlet.shutdown();
	});

	it("serializes the Proxy member for a reader that may call it, with no rules", async () => {
		const api = await boot(config);
		expect(JSON.parse(await api.user.jsonAt(["outer"]))).toEqual({ inner: { str: "S", box: { s: "B" } }, plain: 1 });
		await api.slothlet.shutdown();
	});

	const DENY_BOTH = ["inner", "frozen"].flatMap((name) => [
		{ caller: "user.**", target: `outer2.${name}:call`, effect: "deny" },
		{ caller: "user.**", target: `outer2.${name}.**:call`, effect: "deny" }
	]);

	it("leaves a Proxy member and a frozen Proxy member out, and keeps a plain object member, under a call deny", async () => {
		const api = await boot(config, { policy: "allow", rules: DENY_BOTH });
		await api.user.jsonAt(["outer2"]);
		globalThis.__outer2ProxyRuns = 0;
		expect(await api.user.jsonAt(["outer2"])).toEqual('{"plainObj":{"a":1},"plain":1}');
		expect(globalThis.__outer2ProxyRuns).toEqual(0);
		await api.slothlet.shutdown();
	});

	it("serializes the plain, Proxy and frozen Proxy members with no rules", async () => {
		const api = await boot(config);
		expect(JSON.parse(await api.user.jsonAt(["outer2"]))).toEqual({ inner: { str: "S" }, frozen: { s: 1 }, plainObj: { a: 1 }, plain: 1 });
		await api.slothlet.shutdown();
	});

	it.each(["folder", "folder alone", "every call", "locked"])(
		"serializing a callable Proxy directly is refused, as listing it is, rules %s",
		async (ruleName) => {
			const api = await boot(config, shapes(["proxfn"])[ruleName]);
			expect((await api.user.serializedAt(["proxfn"])).json).toEqual("SlothletError");
			await api.slothlet.shutdown();
		}
	);
});

describe.each(CONFIGS)(
	"a node holding a module's own Proxy serializes, lists and inspects as plain JavaScript does ($mode, $runtime)",
	(config) => {
		const deny = (target) => ({ caller: "user.**", target, effect: "deny" });
		const denyCall = (path) => [deny(`${path}:call`), deny(`${path}.**:call`)];

		/**
		 * What each reader answers: the denied module, an allowed module and the host.
		 * @param {object} api - The api.
		 * @param {function(object, object): Promise<*>} ask - The question, given the reader's module (or null for the host) and the api.
		 * @returns {Promise<{denied: *, allowed: *, host: *}>} The three answers.
		 */
		const readers = async (api, ask) => ({
			denied: await ask(api.user, api),
			allowed: await ask(api.ally, api),
			host: await ask(null, api)
		});

		const hostJson = async (api, name) => JSON.stringify(await api[name]);

		describe("a Proxy default with a named export, or beside a sibling file, keeps the node's own members (F1)", () => {
			it.each([
				["px", { a: 1, o: { b: 2 }, meta: { m: 1 } }],
				["pxs", { a: 1, extra: { e: 2 } }]
			])("%s serializes with its members, to every reader, with no rules", async (name, expected) => {
				const api = await boot(config);
				await api.ally;
				const answers = await readers(api, async (module) => (module === null ? await hostJson(api, name) : await module.jsonAt([name])));
				for (const [who, answer] of Object.entries(answers)) expect(JSON.parse(answer), `${name} ${who}`).toEqual(expected);
				await api.slothlet.shutdown();
			});

			it.each(["px", "pxs"])("%s is refused to a reader that may not call it, and serializes for the others", async (name) => {
				const api = await boot(config, { policy: "allow", rules: denyCall(name) });
				await api.ally;
				expect(await api.user.jsonAt([name])).toEqual("SlothletError");
				expect(JSON.parse(await api.ally.jsonAt([name]))).toEqual(JSON.parse(await hostJson(api, name)));
				expect(Object.keys(JSON.parse(await api.ally.jsonAt([name]))).length).toBeGreaterThan(1);
				await api.slothlet.shutdown();
			});
		});

		describe("a listing and an inspection answer an allowed reader as the twin does while a deny is set for someone else (F2)", () => {
			const twinData = { inner: new Proxy({ str: "S", box: { s: "B" }, g: 1 }, {}) };

			it("lists the Proxy member's keys in the target's order", async () => {
				const api = await boot(config, { policy: "allow", rules: denyCall("data.inner") });
				await api.ally;
				const expected = Object.keys(twinData.inner);
				expect(await api.ally.keysAt(["data"], "inner")).toEqual(expected);
				expect(Object.keys((await api.data).inner)).toEqual(expected);
				await api.slothlet.shutdown();
			});

			it("inspects the frozen object for a reader denied it without refusing, and for the others", async () => {
				const api = await boot(config, { policy: "allow", rules: [deny("frz.**")] });
				await api.ally;
				expect(await api.user.inspectAt(["frz"])).not.toEqual("SlothletError");
				expect(await api.ally.inspectAt(["frz"])).toContain("s: 1");
				expect(inspect(await api.frz)).toContain("s: 1");
				await api.slothlet.shutdown();
			});

			// Older than the Proxy checks: a node prints a nested Proxy member of its own form, where plain JavaScript prints
			// `Proxy(...)` around it, and a frozen object's own Proxy wrapper sits on the wrong object. The same text is on `next`.
			it.fails("inspects the frozen object as the twin does, for an allowed reader and the host (#1541)", async () => {
				const api = await boot(config, { policy: "allow", rules: [deny("frz.**")] });
				await api.ally;
				const twin = inspect(Object.freeze({ s: 1, o: new Proxy({ t: 2 }, {}) }));
				expect(await api.ally.inspectAt(["frz"])).toEqual(twin);
				expect(inspect(await api.frz)).toEqual(twin);
				await api.slothlet.shutdown();
			});
		});

		describe("inspecting a parent does not refuse a reader with a call deny on one Proxy member (F3)", () => {
			it("shows the plain member to the denied reader, and does not refuse it", async () => {
				const api = await boot(config, { policy: "allow", rules: denyCall("parent.callp") });
				await api.ally;
				const denied = await api.user.inspectAt(["parent"]);
				expect(denied).not.toEqual("SlothletError");
				// The denied reader's answer is whole: the Proxy member in its form alone, consistent with Object.keys, which lists
				// it, while JSON leaves it out.
				expect(denied).toEqual("{ callp: [Function: callp], plain: 1 }");
				expect(await api.user.keysAt(["parent"])).toEqual(["callp", "plain"]);
				expect(await api.user.jsonAt(["parent"])).toEqual('{"plain":1}');
				expect(await api.ally.inspectAt(["parent"])).toContain("plain: 1");
				expect(inspect(await api.parent)).toContain("plain: 1");
				await api.slothlet.shutdown();
			});

			// Older than the Proxy checks, and the same text is on `next`: the Proxy function member prints in its own form, where
			// plain JavaScript prints `Proxy([Function: callp])`, and the host's print loses the function's name.
			it.fails("inspects the parent as the twin does, for an allowed reader and the host (#1541)", async () => {
				const api = await boot(config, { policy: "allow", rules: denyCall("parent.callp") });
				await api.ally;
				const twin = inspect({ callp: new Proxy(function callp() {}, {}), plain: 1 });
				expect(await api.ally.inspectAt(["parent"])).toEqual(twin);
				expect(inspect(await api.parent)).toEqual(twin);
				await api.slothlet.shutdown();
			});
		});

		describe("a mount under a Proxy member keeps its members when the parent is serialized", () => {
			const MNT2 = resolve("api_tests/api_test_instance_member_nodes/mnt2");
			const twin = { a: 1, mnt: { extra: { e: 1 } } };

			it.each([
				["with no rules", undefined],
				["with a deny set for someone else", { policy: "allow", rules: [deny("data2.deep.l2.other")] }]
			])("serializes the Proxy's keys and the mounted members, as Object.keys lists them, %s", async (_name, permissions) => {
				const api = await boot(config, permissions);
				await api.ally;
				await api.slothlet.api.add("data2.deep.l2.mnt", MNT2);
				const node = (await api.data2).deep.l2;
				expect(JSON.parse(JSON.stringify(node))).toEqual(twin);
				expect(JSON.parse(await api.ally.jsonAt(["data2", "deep", "l2"]))).toEqual(twin);
				expect(Object.keys(node)).toEqual(["a", "mnt"]);
				expect(await api.ally.keysAt(["data2", "deep", "l2"])).toEqual(["a", "mnt"]);
				await api.slothlet.shutdown();
			});
		});

		describe("members added to a Proxy member's node other than by a mount are serialized too", () => {
			const MNT2 = resolve("api_tests/api_test_instance_member_nodes/mnt2");
			const L2 = ["data2", "deep", "l2"];
			const grown = async (api, add) => {
				await api.ally;
				await add(api);
			};
			const CASES = [
				[
					"another module assigns an object member",
					L2,
					{ a: 1, added: { q: 1 } },
					(api) => api.ally.assignAt(L2, "added", { q: 1 }).then((answer) => expect(answer).toEqual("ok"))
				],
				[
					"another module assigns a primitive member",
					L2,
					{ a: 1, n: 5 },
					(api) => api.ally.assignAt(L2, "n", 5).then((answer) => expect(answer).toEqual("ok"))
				],
				[
					"the host assigns a member",
					L2,
					{ a: 1, added: { q: 1 } },
					async (api) => {
						(await api.data2).deep.l2.added = { q: 1 };
					}
				],
				[
					"a property is defined with a value",
					L2,
					{ a: 1, d: 7 },
					(api) =>
						api.ally.defineAt(L2, "d", { value: 7, enumerable: true, configurable: true }).then((answer) => expect(answer).toEqual("ok"))
				],
				[
					"a property is defined with a getter",
					L2,
					{ a: 1, g: 9 },
					(api) =>
						api.ally
							.defineAt(L2, "g", { get: () => 9, enumerable: true, configurable: true })
							.then((answer) => expect(answer).toEqual("ok"))
				],
				["a sibling file's default export merges onto it", ["d3", "l2"], { a: 1, s: 1 }, async () => {}, "eager"],
				["a sibling file's named export is added to a named export of the Proxy", ["d4", "l2"], { a: 1, s: 1 }, async () => {}]
			].filter(([, , , , only]) => only === undefined || only === config.mode);

			// The owning module mounts under its own Proxy member's node with permissions on and a rule set for another module.
			// In the async runtime the add is refused today (the add's own walk of the path is checked as a call with no caller,
			// #1548), so the row is expected to fail there with the same answer pinned.
			const mountsUnder = config.runtime === "async" ? it.fails : it;
			mountsUnder("a module mounts under the node with permissions on, and its members serialize (#1548 in async)", async () => {
				const api = await boot(config, { policy: "allow", rules: [deny("data2.deep.l2.other")] });
				await api.ally;
				expect(await api.ally.mountAt("data2.deep.l2.mod", MNT2)).toEqual("ok");
				const twin = { a: 1, mod: { extra: { e: 1 } } };
				const node = (await api.data2).deep.l2;
				expect(JSON.parse(JSON.stringify(node))).toEqual(twin);
				expect(JSON.parse(await api.ally.jsonAt(["data2", "deep", "l2"]))).toEqual(twin);
				expect(Object.keys(node)).toEqual(Object.keys(twin));
				await api.slothlet.shutdown();
			});

			it.each(
				CASES.flatMap(([name, path, twin, add]) => [
					[name, path, twin, add, "with no rules", undefined],
					[name, path, twin, add, "with a deny set for someone else", { policy: "allow", rules: [deny("data2.deep.l2.other")] }]
				])
			)("%s: JSON equals the twin and agrees with Object.keys, %s %s", async (_name, path, twin, add, _rules, permissions) => {
				const api = await boot(config, permissions);
				await grown(api, add);
				let node = api;
				for (const segment of path) node = await node[segment];
				expect(JSON.parse(JSON.stringify(node))).toEqual(twin);
				expect(JSON.parse(await api.ally.jsonAt(path))).toEqual(twin);
				expect(Object.keys(node)).toEqual(Object.keys(twin));
				expect(await api.ally.keysAt(path)).toEqual(Object.keys(twin));
				await api.slothlet.shutdown();
			});
		});

		describe("a member the Proxy dropped is not listed, with or without rules", () => {
			const deny = (target) => ({ caller: "user.**", target, effect: "deny" });
			it.each([
				["with no rules", undefined],
				["with a deny set for someone else", { policy: "allow", rules: [deny("pd.deep.l2.other")] }]
			])("Object.keys of the node lists what the Proxy lists now, %s", async (_name, permissions) => {
				const api = await boot(config, permissions);
				await api.ally;
				const node = (await api.pd).deep.l2;
				expect(node.o).toEqual({ k: 1 });
				expect(Object.keys(node)).toEqual(["a", "o"]);
				await api.pd.ctl.drop("o");
				expect(Object.keys(node)).toEqual(["a"]);
				expect(await api.ally.keysAt(["pd", "deep", "l2"])).toEqual(["a"]);
				expect(JSON.parse(JSON.stringify(node))).toEqual({ a: 1 });
				await api.slothlet.shutdown();
			});
		});

		describe("an error a module's own code throws surfaces, whatever code it carries", () => {
			// The node is loaded before the trap is armed, so lazy mode builds it as eager does, and the trap's error is met when a
			// reader asks, not while the node is being built.
			const armed = async (api, run) => {
				await api.ally.jsonAt(["thparent"]);
				globalThis.__throwyArmed = true;
				try {
					await run();
				} finally {
					globalThis.__throwyArmed = false;
				}
			};

			// A guard: the serialization already surfaced the error before this round, so this row is not one of the red ones.
			it("surfaces from a parent's serialization, for the host and an allowed reader, when a member's key listing throws", async () => {
				const api = await boot(config);
				await api.ally;
				await armed(api, async () => {
					expect(await api.ally.jsonAt(["thparent"])).toEqual("Error");
					expect(() => JSON.stringify(api.thparent)).toThrow("the module's own error");
				});
				await api.slothlet.shutdown();
			});

			it("does not throw from an allowed reader's inspection of the parent whose member's key listing throws", async () => {
				const api = await boot(config);
				await api.ally;
				await armed(api, async () => {
					const shown = await api.ally.inspectAt(["thparent"]);
					expect(shown).not.toEqual("Error");
					expect(shown).toContain("x: 1");
				});
				await api.slothlet.shutdown();
			});

			// Older than the Proxy checks, and the same text is on `next`: the member is shown without its members, where
			// plain `util.inspect` prints the Proxy target's members.
			it.fails("inspects the parent as the twin does, for an allowed reader and the host (#1541)", async () => {
				const api = await boot(config);
				await api.ally;
				await armed(api, async () => {
					const twin = inspect({ x: 1, inner: new Proxy({ a: 1 }, {}) });
					expect(await api.ally.inspectAt(["thparent"])).toEqual(twin);
					expect(inspect(await api.thparent)).toEqual(twin);
				});
				await api.slothlet.shutdown();
			});

			it("surfaces from the serialization of a parent whose getter throws, for the host and an allowed reader", async () => {
				const api = await boot(config);
				await api.ally;
				expect(await api.ally.jsonAt(["boomy"])).toEqual("Error");
				expect(() => JSON.stringify(api.boomy)).toThrow("the module's own error");
				await api.slothlet.shutdown();
			});
		});

		describe("a getter read through an object that inherits from the node runs on that object (#1278)", () => {
			it("answers the shadowing field, as plain JavaScript does", async () => {
				const api = await boot(config);
				expect(await api.user.receiverAt(["rcv"])).toEqual(2);
				await api.slothlet.shutdown();
			});
		});
	}
);
