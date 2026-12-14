/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-member-definitions.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The steps, the runs and the writers the run-member-definition suites share (#1403, #1354, #1404,
 * #1378): a member defined on a value in a run, assigned to, described, and what the instance holds afterwards.
 * @description
 * Every row runs one scenario's steps on a plain value (the expected answers) and again through one writer in one kind
 * of run. The writers are the run's own view (the host's), a module's `self` inside the run, a node a module kept from
 * before the run, the host through `api` inside the run, and a node the host kept from before the run. The runs are a
 * full run with no tree of its own, one that mounts a module before the steps, one that mounts it after the member is
 * defined, and a run inside another. A partial run and a call outside any run are the controls: the instance takes the
 * steps, as the plain twin does. After a full run the instance holds what it held before, except for the host's own writes through `api`, which reach it (#1111).
 * @module tests/vitests/setup/run-member-definitions
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { redOwner } from "./run-member-known-red.mjs";
import {
	NAMES,
	makeShapes,
	makeNs,
	look,
	dump,
	attempt,
	resolveKey,
	norm
} from "../../../api_tests/api_test_run_member_definitions/lib/shapes.mjs";

export const BASE = path.resolve("api_tests/api_test_run_member_definitions/api");
export const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

export const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
export const DATA_SHAPES = NAMES.map((name) => ({ name, key: "l" }));
export const ALL_WRITERS = ["view", "self", "kept", "host", "held"];
export const ALL_RUNS = ["plain", "treeBefore", "treeAfter", "nested", "outside", "partial"];
export const FULL_RUNS = ["plain", "treeBefore", "treeAfter", "nested"];

const noop = async () => {};

/**
 * The value a step names, read from a root that has `data` and `ns`.
 * @param {object} root - The root: the run's view, the api, or plain values.
 * @param {string} name - `"obj"`, `"inst"`, `"fn"`, `"list"`, `"ns"` or `"root"`.
 * @returns {object|Function} The value.
 */
export function targetOf(root, name) {
	if (name === "root") return root;
	if (name === "ns") return root.ns;
	return root.data[name];
}

/**
 * A writer that works on values it reaches itself: the steps as the language makes them.
 * @param {function(string): (object|Function)} getTarget - Reaches the value a step names.
 * @returns {object} The writer.
 */
export function directWriter(getTarget) {
	return {
		define: async (name, key, descriptor) =>
			attempt(() => {
				Object.defineProperty(getTarget(name), resolveKey(key), descriptor);
				return true;
			}),
		assign: async (name, key, value) =>
			attempt(() => {
				getTarget(name)[resolveKey(key)] = value;
				return true;
			}),
		reflectSet: async (name, key, value) => attempt(() => Reflect.set(getTarget(name), resolveKey(key), value)),
		look: async (name, key) => look(getTarget(name), key),
		assignIn: async (name, key, subkey, value) =>
			attempt(() => {
				getTarget(name)[resolveKey(key)][subkey] = value;
				return true;
			}),
		readIn: async (name, key, subkey) => attempt(() => getTarget(name)[resolveKey(key)][subkey])
	};
}

/**
 * A writer that goes through the `ops` module's code, through `self` or through the nodes it kept.
 * @param {object} api - The instance.
 * @param {"self"|"kept"} where - The route.
 * @returns {object} The writer.
 */
function opsWriter(api, where) {
	return {
		define: async (name, key, descriptor) => api.ops.define(where, name, key, descriptor),
		assign: async (name, key, value) => api.ops.assign(where, name, key, value),
		reflectSet: async (name, key, value) => api.ops.reflectSet(where, name, key, value),
		look: async (name, key) => api.ops.look(where, name, key),
		assignIn: async (name, key, subkey, value) => api.ops.assignIn(where, name, key, subkey, value),
		readIn: async (name, key, subkey) => api.ops.readIn(where, name, key, subkey)
	};
}

/**
 * The writer for one route.
 * @param {string} kind - `"view"`, `"self"`, `"kept"`, `"host"` or `"held"`.
 * @param {object} api - The instance.
 * @param {object} view - The run's view (the api, outside a run).
 * @param {object} held - What the host kept of the instance before the run.
 * @returns {object} The writer.
 */
export function writerFor(kind, api, view, held) {
	if (kind === "view") return directWriter((name) => targetOf(view, name));
	if (kind === "host") return directWriter((name) => targetOf(api, name));
	if (kind === "held") return directWriter((name) => held[name]);
	return opsWriter(api, kind);
}

/**
 * Load the fixture, with every value and the `ns` folder loaded and the `ops` module's nodes kept.
 * @param {object} config - `{ mode, runtime }`.
 * @param {object} [permissions] - The permissions config, when the system is on.
 * @returns {Promise<{api: object, held: object}>} The instance and what the host kept of it.
 */
export async function load({ mode, runtime }, permissions) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	for (const name of NAMES) await api.data[name];
	await api.ns.a();
	await api.ops.keep();
	const held = { ns: api.ns };
	for (const name of NAMES) held[name] = api.data[name];
	return { api, held };
}

/**
 * Every value's members, and the root's, as the suite compares them.
 * @param {object} root - The root: the api, a view, or plain values.
 * @returns {object} The reads.
 */
export function stateOf(root) {
	const out = { root: dump(root) };
	for (const name of NAMES) out[name] = dump(root.data[name]);
	out.ns = dump(root.ns);
	return norm(out);
}

/**
 * Open one kind of run and call `body` in it.
 * @param {object} api - The instance.
 * @param {string} kind - One of `ALL_RUNS`.
 * @param {function(object, object): Promise<*>} body - Gets the view and `{ mount, outer }`.
 * @returns {Promise<{result: *, outerState: *}>} What `body` answered, and the outer run's state for a nested run.
 */
export async function openRun(api, kind, body) {
	const mount = () => api.slothlet.api.add("extra", EXTRA, { id: "extra" });
	const ctx = { mount: noop, outer: null };
	if (kind === "outside") return { result: await body(api, ctx), outerState: null };
	if (kind === "partial") {
		const result = await api.slothlet.context.scope({ context: {}, isolation: "partial", self: true, fn: (view) => body(view, ctx) });
		return { result, outerState: null };
	}
	if (kind === "nested") {
		return api.slothlet.context.run.self({}, async (outer) => {
			const inner = await api.slothlet.context.run.self({}, (view) => body(view, { mount: noop, outer }));
			return { result: inner, outerState: stateOf(outer) };
		});
	}
	return api.slothlet.context.run.self({}, async (view) => {
		if (kind === "treeBefore") await mount();
		return { result: await body(view, { mount: kind === "treeAfter" ? mount : noop, outer: null }), outerState: null };
	});
}

/**
 * Define the rows of a set of scenarios: each runs on every config, target, writer and kind of run it names.
 * @param {string} title - The describe title.
 * @param {Array<object>} scenarios - `{ name, targets, writers, runs, script(writer, ctx, target), keys?, outerWrites? }`.
 *   `script` returns the steps' answers; `keys(target)` names the members the instance holds afterwards under a control.
 * @param {Array<{mode: string, runtime: string}>} [configs] - The configs to run on, all four by default.
 * @returns {void}
 */
export function describeScenarios(title, scenarios, configs = CONFIGS) {
	describe.each(configs)(`${title} ($mode, $runtime)`, ({ mode, runtime }) => {
		const opened = [];
		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});
		for (const scenario of scenarios) {
			describe(scenario.name, () => {
				for (const target of scenario.targets)
					for (const kind of scenario.writers)
						for (const runKind of scenario.runs) {
							const row = `${target.name}.${target.key} through the ${kind}, ${runKind} run`;
							// A row red on this base is expected to fail, under the issue that owns it (see run-member-known-red.mjs).
							const owner = redOwner(title, scenario.name, row);
							(owner === null ? it : it.fails)(owner === null ? row : `${row} (red until ${owner})`, async () => {
								const { api, held } = await load({ mode, runtime });
								opened.push(api);
								const before = stateOf(api);
								const plain = { data: makeShapes(), ns: makeNs() };
								plain.root = plain;
								const twin = directWriter((name) => targetOf(plain, name));
								const expected = norm(await scenario.script(twin, { mount: noop, outer: twin, host: twin }, target));
								const { result, outerState } = await openRun(api, runKind, async (view, ctx) => {
									const writer = writerFor(kind, api, view, held);
									const outer = ctx.outer === null ? writer : directWriter((name) => targetOf(ctx.outer, name));
									return norm(
										await scenario.script(writer, { mount: ctx.mount, outer, host: directWriter((name) => targetOf(view, name)) }, target)
									);
								});
								expect(result, JSON.stringify(result)).toEqual(expected);
								// The host's writes through `api` reach the instance in a full run too (#1111), as they do in a partial run and outside
								// any run: the instance takes the steps as the plain twin does.
								if (runKind === "outside" || runKind === "partial" || kind === "host" || kind === "held") {
									// The instance took the steps, as the plain value did.
									const instance = directWriter((name) => targetOf(api, name));
									for (const key of scenario.keys?.(target) ?? [target.key])
										expect(norm(await instance.look(target.name, key)), `${target.name}.${key} on the instance`).toEqual(
											norm(await twin.look(target.name, key))
										);
								} else {
									expect(stateOf(api), "the instance holds what it held before the run").toEqual(before);
									if (outerState !== null && !scenario.outerWrites) expect(outerState, "the outer run's view").toEqual(before);
								}
							});
						}
			});
		}
	});
}
