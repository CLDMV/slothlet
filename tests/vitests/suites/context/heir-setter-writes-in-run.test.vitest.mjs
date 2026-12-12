/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/heir-setter-writes-in-run.test.vitest.mjs
 *	@Date: 2026-12-11T23:19:02-08:00 (1797059942)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T23:19:02-08:00 (1797059942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through an object inheriting from a node runs the setter it reaches with the heir as `this`, and what
 * the setter writes stays in the run that wrote.
 *
 * @description
 * Fixture `api_test_heir_setter_writes`: `data` holds an object with a string-keyed and a symbol-keyed setter, an instance of a
 * class with the same two, and a Proxy whose `set` trap writes (a write through an object inheriting from its node does not run the
 * trap, as `writeOnReceiver` has it); each writes `9` to `z` of another object `data` kept a node of.
 * `user` writes through `Object.create(<node>)`, through `self` or through a node it kept before the run. In a full run, one
 * nested in another, one beside a run with a tree of its own and one with a tree of its own, the heir takes the member and the
 * run reads `z` as `9`; the instance, the outer run and a sibling run read `1`. A rule denying `user` writes to `data` refuses
 * each setter, which does not run. A member a run made read-only and then deleted is the heir's own to write. Every expected
 * value is what the same code answers on plain objects. Eager and lazy; async and live; permissions off and on.
 * @module tests/vitests/suites/context/heir-setter-writes-in-run
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { KINDS, deleteReadOnly, make, snap, write } from "../../../../api_tests/api_test_heir_setter_writes/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_heir_setter_writes/api");
const OWN_TREE = resolve("api_tests/api_test_heir_setter_writes/api/own");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ACCESS = [
	{ name: "self", kept: false },
	{ name: "a kept node", kept: true }
];
const DENIED = "PERMISSION_DENIED";

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Plain objects made as the fixture makes them, and what they hold.
 * @returns {{o: object, held: function(): {viaSelf: object, viaKept: object}}} The objects and what they hold, as `held()` of `user` answers.
 */
function twin() {
	const o = make(() => o.other);
	return { o, held: () => ({ viaSelf: snap(o), viaKept: snap(o) }) };
}

const UNTOUCHED = twin().held();

/**
 * Boot the fixture, load the nodes and let the modules keep them.
 * @param {object} config - The mode and the runtime.
 * @param {Array<object>|null} rules - Permission rules, or null for permissions off.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, rules) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(rules === null ? {} : { permissions: { mode: "on", policy: "allow", rules } })
	});
	instances.push(api);
	for (const key of ["a", "c", "prox", "other"]) await api.data[key];
	await api.data.keep();
	await api.user.keep();
	return api;
}

const full = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
const ownTree = async (api, fn) => {
	await api.slothlet.api.add("extra", OWN_TREE);
	return fn();
};

/**
 * The places the write is made in. `sibling` is the run left open beside it.
 * @type {Array<{name: string, run: function(object, function(): Promise<*>, function(): Promise<void>): Promise<*>, sibling: function(object, function(): Promise<*>): Promise<*>, nested?: boolean}>}
 */
const PLACES = [
	{ name: "a full run", run: full, sibling: full },
	{
		name: "a full run nested in another",
		run: (api, fn, outerReads) =>
			full(api, async () => {
				const inner = await full(api, fn);
				await outerReads();
				return inner;
			}),
		sibling: full,
		nested: true
	},
	{ name: "a full run beside a run with a tree of its own", run: full, sibling: (api, fn) => full(api, () => ownTree(api, fn)) },
	{ name: "a run with a tree of its own", run: (api, fn) => full(api, () => ownTree(api, fn)), sibling: full }
];

/**
 * Run `op` in the place, with a sibling run open beside it, and read what each place holds after.
 * @param {object} api - The api.
 * @param {object} place - A PLACES entry.
 * @param {function(): Promise<*>} op - The write.
 * @returns {Promise<object>} What the write answered and what the run, the run it was nested in, the sibling and the instance hold.
 */
async function inPlace(api, place, op) {
	let release;
	let opened;
	const hold = new Promise((resolveHold) => (release = resolveHold));
	const isOpen = new Promise((resolveOpen) => (opened = resolveOpen));
	const sibling = place.sibling(api, async () => {
		opened();
		await hold;
		return api.user.held();
	});
	await isOpen;
	let outer = null;
	const [result, run] = await place.run(
		api,
		async () => [await op(), await api.user.held()],
		async () => {
			outer = await api.user.held();
		}
	);
	release();
	return { result, run, outer, sibling: await sibling, instance: await api.user.held() };
}

describe.each(CONFIGS)("a write through an object inheriting from a node, setters ($mode, $runtime)", (config) => {
	describe.each(["off", "on"])("permissions %s", (perm) => {
		describe.each(PLACES)("in $name", (place) => {
			describe.each(Object.keys(KINDS))("%s", (kind) => {
				it.each(ACCESS)("through $name: the heir takes it, the run holds what the setter wrote, nothing else does", async (access) => {
					const api = await boot(config, perm === "on" ? [] : null);
					const expected = twin();
					const answer = write(kind, expected.o);
					const out = await inPlace(api, place, () => api.user.go(kind, access.kept));
					expect(out.result).toEqual(answer);
					expect(out.run).toEqual(KINDS[kind].trapRuns === false ? UNTOUCHED : expected.held());
					expect(out.sibling).toEqual(UNTOUCHED);
					expect(out.instance).toEqual(UNTOUCHED);
					if (place.nested) expect(out.outer).toEqual(UNTOUCHED);
				});
			});
		});
	});

	describe.each(PLACES)("a rule denying the writer writes to the module, in $name", (place) => {
		describe.each(Object.keys(KINDS).filter((kind) => !kind.includes("Proxy")))("%s", (kind) => {
			it.each(ACCESS)("through $name: refused, the setter does not run", async (access) => {
				const api = await boot(config, [{ caller: "user.**", target: "data.**:write", effect: "deny" }]);
				const out = await inPlace(api, place, () => api.user.go(kind, access.kept));
				expect(out.result).toEqual([DENIED, false, undefined]);
				expect(out.run).toEqual(UNTOUCHED);
				expect(out.sibling).toEqual(UNTOUCHED);
				expect(out.instance).toEqual(UNTOUCHED);
				if (place.nested) expect(out.outer).toEqual(UNTOUCHED);
			});
		});
	});

	describe.each(["off", "on"])("a member the run made read-only and deleted, permissions %s", (perm) => {
		describe.each([PLACES[0], PLACES[3]])("in $name", (place) => {
			it.each(ACCESS)("through $name: the heir's write makes its own", async (access) => {
				const api = await boot(config, perm === "on" ? [] : null);
				const got = await place.run(api, () => api.user.removeReadOnly(access.kept));
				expect(got).toEqual(deleteReadOnly(twin().o.a));
				expect("ro" in api.data.a).toBe(false);
			});
		});
	});
});
