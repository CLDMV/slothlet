/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-primitive-first-read.test.vitest.mjs
 *	@Date: 2026-12-19T11:51:02-08:00 (1797709862)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:15:45-08:00 (1797711345)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A primitive member of a class instance a folder is built from, read first on a fresh api, answers as
 * the eager api answers it.
 *
 * @description
 * The rows boot a fresh api, and the `user` module awaits the node (`ns/ns.mjs`, the self-named instance, and
 * `proxied`, the module's own Proxy over one) and makes `str`, a primitive member, the first member it reads: nothing
 * before it has read the node's object. In lazy mode that read reaches the node before any read has made a node of
 * the member. Each rule shape the instance member rows run, outside a run, in a partial and a full run the host opens,
 * and in a partial and a full run the module opens: the read answers what the eager api answers for the same read,
 * and wherever the member's description is withheld the read is refused too. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/instance-member-primitive-first-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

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
 * @type {Array<[string, (api: object, node: Array<string>) => Promise<*>]>}
 */
const CONTEXTS = [
	["outside a run", (api, node) => api.user.readAt(node, "str")],
	[
		"in a partial run the host opens",
		(api, node) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.user.readAt(node, "str") })
	],
	[
		"in a full run the host opens",
		(api, node) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.readAt(node, "str") })
	],
	["in a partial run the module opens", (api, node) => api.user.readInRun("partial", node, "str")],
	["in a full run the module opens", (api, node) => api.user.readInRun("full", node, "str")]
];

const instances = [];
afterEach(async () => {
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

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

describe.each(CONFIGS)("a primitive member read first on a fresh api ($mode, $runtime)", (config) => {
	const cases = LAYOUTS.flatMap(([name, node]) =>
		Object.keys(shapes(node)).flatMap((ruleName) => CONTEXTS.map(([where, read]) => [name, ruleName, where, node, read]))
	);

	it.each(cases)("%s, rules %s, %s", async (_name, ruleName, where, node, read) => {
		// A run the module opens needs its call of `self.slothlet.context` allowed, which the deny policy alone refuses.
		const shape = shapes(node)[ruleName];
		const ruled =
			where.endsWith("the module opens") && shape.policy === "deny"
				? { policy: "deny", rules: [{ caller: "user.**", target: "slothlet.context.**", effect: "allow" }] }
				: shape;
		const eager = await boot({ mode: "eager", runtime: config.runtime }, ruled);
		const reference = await read(eager, node);
		await eager.slothlet.shutdown();
		const api = await boot(config, ruled);
		const got = await read(api, node);
		const description = await api.user.describeAt(node, "str");
		await api.slothlet.shutdown();
		expect(got).toEqual(reference);
		if (description === "none" || description === "SlothletError") expect(got).toEqual("SlothletError");
	});
});
