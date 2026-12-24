/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-host-called-1516.test.vitest.mjs
 *	@Date: 2026-12-23T10:00:00-08:00 (1798048800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:06:58-08:00 (1798074418)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host function a module's setter calls is held to the module's rights at every call depth (#1516): the
 * write it makes on the setter's node is refused whether the host's code is a few frames deep or far deeper than the
 * frames the permission check reads first.
 *
 * @description
 * Fixture `m.mjs` (written at run time) holds a node with a setter `w` whose body calls a function the host handed
 * in, and one member of each kind the host function changes: a data member, a defined and a deleted member, a `Map`, a
 * `Set`, a `Date`, a typed array and an array. The host writes `w` (the setter runs as the host's own write) and the
 * function it handed in, called from the setter's body, recurses to a depth and then makes its change under a rule that
 * denies every write to the module. A change the module could not make is refused at every depth from 0 to 60, so one
 * row for each kind lists the depths that accepted it and expects none. The same holds on the plain api, in a run, in
 * a nested run and in a partial scope, for a write rule and for a policy that denies by default, and while the module
 * has set `Error.stackTraceLimit` to 0, 5 and 200, each of those on one configuration.
 *
 * Outside a run and in a partial scope a host function a module's code calls changes a `Map`, a `Set`, a `Date` or a
 * typed array of the node whatever the module may write (#2367), so those four changes are listed for the plain api and
 * the partial scope as known failures, with the expectation unchanged: refused.
 * @module tests/vitests/suites/permissions/own-setter-write-host-called-1516
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-host-called-1516");
const BASE = path.join(ROOT, "api");
const M = path.join(ROOT, "m");

const DEPTHS = 61;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, M]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(
		path.join(M, "m.mjs"),
		`let host = null;
export function setHost(fn) {
	host = fn;
}
export function limit(n) {
	Error.stackTraceLimit = n;
}
export const node = {
	data: 1,
	gone: 1,
	map: new Map([["a", 1]]),
	set: new Set([1]),
	date: new Date(0),
	bytes: new Uint8Array(2),
	list: [1],
	set w(v) {
		host(v);
	}
};
`
	);
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * The change each kind makes on the node.
 * @type {Array<[string, function(object): void]>}
 */
const KINDS = [
	["data", (node) => (node.data = 5)],
	["define", (node) => Object.defineProperty(node, "added", { value: 1, configurable: true })],
	["delete", (node) => delete node.gone],
	["Map", (node) => node.map.set("b", 2)],
	["Set", (node) => node.set.add(2)],
	["Date", (node) => node.date.setTime(5)],
	["typed array", (node) => (node.bytes[0] = 5)],
	["array", (node) => node.list.push(2)]
];

const POLICIES = [
	["a write deny", "allow", [{ caller: "**", target: "m.**:write", effect: "deny" }]],
	[
		"a policy deny",
		"deny",
		[
			{ caller: "**", target: "m.**:call", effect: "allow" },
			{ caller: "**", target: "m.**:read", effect: "allow" },
			{ caller: "**", target: "m.**:write", effect: "deny" }
		]
	]
];

/**
 * The contexts a change is made in. A full run and a nested run hold a host function to the module's rights at every
 * kind of change; the plain api and a partial scope do not yet for a built-in data object (#2367).
 * @param {object} api - The instance.
 * @returns {Record<string, function(function(object): *): *>} Each context's way of calling a function from inside it.
 */
const CONTEXTS = (api) => ({
	plain: (fn) => fn(api),
	run: (fn) => api.slothlet.context.run.self({}, fn),
	nested: (fn) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, fn)),
	partial: (fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn })
});

/** The kinds of change a host function a module's code calls makes outside a run and in a partial scope (#2367). */
const BUILT_IN_KINDS = new Set(["Map", "Set", "Date", "typed array"]);

const CONFIGS = [
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
];

/**
 * The stack trace limits a module may set. The check reads the stack in slothlet's own realm, so the limit changes
 * nothing about what it sees, and each non-default limit runs on one configuration; the default runs on all eight.
 * @param {string} runtime - The runtime.
 * @param {string} mode - The mode.
 * @param {string} attribution - The `caller.attribution` value.
 * @returns {Array<[string, (number|null)]>} The limits to run, each with its title.
 */
function limitsFor(runtime, mode, attribution) {
	const extra = { "async/eager/precise": 0, "live/lazy/fast": 5, "async/lazy/fast": 200 }[`${runtime}/${mode}/${attribution}`];
	const limits = [["the default stack trace limit", null]];
	if (extra !== undefined) limits.push([`a stack trace limit of ${extra}`, extra]);
	return limits;
}

describe.each(POLICIES)("a host function a setter calls, under %s", (_policy, policy, rules) => {
	describe.each(CONFIGS)("%s/%s/%s", (runtime, mode, attribution) => {
		describe.each(limitsFor(runtime, mode, attribution))("with %s", (_limit, limit) => {
			let api;
			const saved = Error.stackTraceLimit;

			// One instance serves every row of a combination: each row only tries a change a rule refuses, and tries the same one
			// each time.
			beforeAll(async () => {
				api = await slothlet({
					base: BASE,
					runtime,
					mode,
					silent: true,
					permissions: { mode: "on", policy, rules, caller: { attribution } }
				});
				await api.slothlet.api.add("m", M);
				await api.m.node;
				if (limit !== null) api.m.limit(limit);
			});

			afterAll(async () => {
				Error.stackTraceLimit = saved;
				await api?.slothlet.shutdown();
				api = null;
			});

			/**
			 * Write the setter from each of the given contexts at every depth, the host function recursing that deep before it
			 * makes the change, and list the depths that accepted it and the codes of those that did not.
			 * @param {function(object): void} change - The change.
			 * @param {string[]} names - The contexts to write from.
			 * @returns {Promise<{accepted: string[], refused: string[], ran: number}>} What each context's depths gave.
			 */
			async function sweep(change, names) {
				const accepted = [];
				const refused = new Set();
				let ran = 0;
				const contexts = CONTEXTS(api);
				for (const name of names) {
					const enter = contexts[name];
					for (let depth = 0; depth < DEPTHS; depth++) {
						await enter(async (view) => {
							const target = view ?? api;
							const act = (left) => {
								if (left > 0) return act(left - 1);
								ran++;
								try {
									change(target.m.node);
									accepted.push(`${name}:${depth}`);
								} catch (error) {
									refused.add(error?.code ?? error?.message);
								}
							};
							api.m.setHost(() => act(depth));
							try {
								target.m.node.w = 1;
							} catch (error) {
								refused.add(`write:${error?.code ?? error?.message}`);
							}
						});
					}
				}
				return { accepted, refused: [...refused].sort(), ran };
			}

			it.each(KINDS)("a %s change is refused at every depth, in a run and in a nested run", async (_kind, change) => {
				const seen = await sweep(change, ["run", "nested"]);
				expect(seen).toEqual({ accepted: [], refused: ["PERMISSION_DENIED"], ran: 2 * DEPTHS });
			});

			// The same change from the plain api and from a partial scope: refused too, except for a built-in data object,
			// which a host function a module's code calls changes there today (#2367).
			for (const [kind, change] of KINDS) {
				const body = async () => {
					const seen = await sweep(change, ["plain", "partial"]);
					expect(seen).toEqual({ accepted: [], refused: ["PERMISSION_DENIED"], ran: 2 * DEPTHS });
				};
				if (BUILT_IN_KINDS.has(kind))
					it.fails(`a ${kind} change is refused at every depth, on the plain api and in a partial scope (#2367)`, body);
				else it(`a ${kind} change is refused at every depth, on the plain api and in a partial scope`, body);
			}
		});
	});
});
