/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/instance-member-first-read.mjs
 *	@Date: 2026-12-19T12:59:10-08:00 (1797713950)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:15:32-08:00 (1797714932)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The rows for a member of a class instance a folder is built from, read first on a fresh api: the read
 * answers as the eager api answers it, and where it answers, as plain JavaScript answers it.
 *
 * @description
 * Each row boots a fresh api, and the `user` module awaits the node (`ns/ns.mjs`, the self-named instance, and
 * `proxied`, the module's own Proxy over one) and makes the given member the first member it reads: nothing before it
 * has read the node's object. In lazy mode that read reaches the node before any read has made a node of the member.
 * Each rule shape the instance member rows run, outside a run, in a partial and a full run the host opens, and in a
 * partial and a full run the module opens: the read answers what the eager api answers for the same read; wherever the
 * member's description is withheld the read is refused too; and wherever the read answers with more than an empty
 * object it answers what the plain-JS twin (a real instance, or a Proxy over one) answers. Eager and lazy; async and
 * live. A test file runs the rows for one member, so one file's fresh instances stay within one worker's heap.
 * @module tests/vitests/setup/instance-member-first-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeK } from "../../../api_tests/api_test_instance_member_nodes/lib/instance.mjs";

const BASE = resolve("api_tests/api_test_instance_member_nodes/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The nodes read: the self-named instance and the module's own Proxy over one.
 * @type {Array<[string, Array<string>]>}
 */
const LAYOUTS = [
	["self-named (ns/ns)", ["ns"]],
	["the module's own Proxy", ["proxied"]]
];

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
		"every read": { policy: "allow", rules: [deny(`${path}.**:read`)] },
		"every call": { policy: "allow", rules: [deny(`${path}.**:call`)] },
		locked: { policy: "deny", rules: null }
	};
}

/**
 * Where the read is made.
 * @type {Array<[string, (api: object, node: Array<string>, member: string) => Promise<*>]>}
 */
const CONTEXTS = [
	["outside a run", (api, node, member) => api.user.readAt(node, member)],
	[
		"in a partial run the host opens",
		(api, node, member) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.user.readAt(node, member) })
	],
	[
		"in a full run the host opens",
		(api, node, member) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.readAt(node, member) })
	],
	["in a partial run the module opens", (api, node, member) => api.user.readInRun("partial", node, member)],
	["in a full run the module opens", (api, node, member) => api.user.readInRun("full", node, member)]
];

/**
 * An answer as plain data, taken before the api ends (a node view of an ended instance refuses): a function, a node
 * or the function itself, is "function"; anything else its JSON form.
 * @param {*} answer - The answer.
 * @returns {*} The plain answer.
 */
function plain(answer) {
	if (typeof answer === "function") return "function";
	return answer === undefined ? answer : JSON.parse(JSON.stringify(answer));
}

/**
 * What plain JavaScript answers for the read on a real instance of the class the layouts export (a Proxy over one
 * for the module's own Proxy).
 * @param {boolean} proxied - Whether the layout exports a Proxy over the instance.
 * @param {string} member - The member.
 * @returns {*} The plain answer.
 */
function twinAnswer(proxied, member) {
	const instance = makeK();
	const twin = proxied ? new Proxy(instance, {}) : instance;
	return plain(twin[member]);
}

/**
 * Whether an answer is gated to nothing: an empty object, the same shape whatever the member holds.
 * @param {*} answer - The plain answer.
 * @returns {boolean} Whether it is empty.
 */
const empty = (answer) => answer !== null && typeof answer === "object" && !Array.isArray(answer) && Object.keys(answer).length === 0;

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
 * Define the rows for one member read first.
 * @param {string} member - The member: `str` (a primitive), `fn` (a method), `hoc` (an object holding a method) or
 *   `box` (a data object).
 * @returns {void}
 * @example
 * firstReadRows("fn");
 */
export function firstReadRows(member) {
	afterEach(async () => {
		while (instances.length)
			await instances
				.pop()
				.shutdown()
				.catch(() => {});
	});

	describe.each(CONFIGS)(`${member} read first on a fresh api ($mode, $runtime)`, (config) => {
		const cases = LAYOUTS.flatMap(([name, node]) =>
			Object.keys(shapes(node)).flatMap((ruleName) => CONTEXTS.map(([where, read]) => [name, ruleName, where, node, read]))
		);

		it.each(cases)("%s, rules %s, %s", async (name, ruleName, where, node, read) => {
			// A run the module opens needs its call of `self.slothlet.context` allowed, which the deny policy alone refuses.
			const shape = shapes(node)[ruleName];
			const ruled =
				where.endsWith("the module opens") && shape.policy === "deny"
					? { policy: "deny", rules: [{ caller: "user.**", target: "slothlet.context.**", effect: "allow" }] }
					: shape;
			// The eager api is the reference; an eager row reads it once, so no row boots more than two instances.
			let reference;
			if (config.mode === "lazy") {
				const eager = await boot({ mode: "eager", runtime: config.runtime }, ruled);
				reference = plain(await read(eager, node, member));
				await eager.slothlet.shutdown();
			}
			const api = await boot(config, ruled);
			const got = plain(await read(api, node, member));
			const description = await api.user.describeAt(node, member);
			await api.slothlet.shutdown();
			if (config.mode === "lazy") expect(got).toEqual(reference);
			if (description === "none" || description === "SlothletError") expect(got).toEqual("SlothletError");
			// Where the read answers and is not gated to nothing, it answers what plain JavaScript answers.
			if (got !== "SlothletError" && !empty(got)) expect(got).toEqual(twinAnswer(name !== LAYOUTS[0][0], member));
		});
	});
}
