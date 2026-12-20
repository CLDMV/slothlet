/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-allowed-reader-values.test.vitest.mjs
 *	@Date: 2026-12-19T20:22:11-08:00 (1797740531)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:07:27-08:00 (1797743247)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module a node's rules allow reads the members of a module's own Proxy as its `get` trap answers them,
 * in the order its `ownKeys` lists them, and describes them as its `getOwnPropertyDescriptor` does.
 *
 * @description
 * The nodes are self-named defaults that are each a module's own Proxy (`lib/shapes.mjs`): `pa` over a target holding
 * `v`, `o` and `f` whose `get` trap answers other values for them; `pb` over an empty target whose `ownKeys` lists `v`,
 * `o` and `f` and whose `getOwnPropertyDescriptor` answers other values than its `get` does; `pc` whose `get` answers a
 * fresh object and function on every read and counts its reads of `v`; and `pk` over a class instance whose `get` answers
 * other values for its members. The `user` module reads each node outside a run, in a partial run it opens and in a full
 * run it opens: a member, a member of an object member, a call, a call of a spread copy's member, `JSON.stringify`, a
 * spread copy, `Object.entries`, `Object.keys`, the description of `v`, whether two reads of a member are the same value,
 * and how many reads of `v` a spread copy, `JSON.stringify` and `Object.entries` make.
 *
 * Each read answers what the same read of a plain-JS twin answers: the same Proxy built again and read directly. Values
 * come from the `get` trap on every read, keys in the order `ownKeys` lists them, and a description from
 * `getOwnPropertyDescriptor`. Under rules that deny something else, and under rules that deny the module only a path below
 * the node. Eager and lazy; async and live; hooks on and off.
 *
 * Under rules that deny the module the read of `o` and the call of `f`, the read beneath `o` and every call of `f` are
 * refused wherever it reads them, `v` is read, and `o` is left out of the listing.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makers } from "../../../../api_tests/api_test_module_proxy_allowed_values/lib/shapes.mjs";
import { READS } from "../../../../api_tests/api_test_module_proxy_allowed_values/lib/probe.mjs";

const BASE = resolve("api_tests/api_test_module_proxy_allowed_values/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((hooks) => ({ mode, runtime, hooks })))
);

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/**
 * The rules the rows run under, each allowing `user` every read the rows make.
 * @type {Object<string, object[]>}
 */
const RULES = {
	"another path denied": [deny("nothing.here")],
	"a path below the nodes denied": ["pa", "pb", "pc", "pk"].flatMap((name) => [deny(`${name}.none`), deny(`${name}.none.**`)])
};

/** The nodes, by name, with the shape of lib/shapes.mjs each is. @type {Object<string, string>} */
const NODES = { pa: "a", pb: "b", pc: "c", pk: "d" };

/**
 * Where the module reads the node.
 * @type {Object<string, function(object, string, string): Promise<*>>}
 */
const PLACES = {
	"outside a run": (api, name, read) => api.user.read(name, read),
	"in a partial run": (api, name, read) => api.user.inRun("partial", name, read),
	"in a full run": (api, name, read) => api.user.inRun("full", name, read)
};

/**
 * What the read of a plain-JS twin of the node answers: the same Proxy built again.
 * @param {string} name - The node.
 * @param {string} read - A key of READS.
 * @returns {*} The answer, or the error's name where the read throws (a class instance's method is not its own, so a
 * spread copy lacks it).
 */
function twin(name, read) {
	const { proxy, count } = makers[NODES[name]]();
	try {
		return READS[read](proxy, count);
	} catch (error) {
		return `error:${error.code ?? error.constructor.name}`;
	}
}

describe("the plain-JS twins answer what the rows hold them to", () => {
	it("from the get trap, in the ownKeys order, described by getOwnPropertyDescriptor", () => {
		expect(twin("pa", "deep")).toBe("get");
		expect(twin("pa", "call")).toBe("fcall");
		expect(twin("pa", "spread call")).toBe("fcall");
		expect(twin("pa", "descriptor")).toBe(1);
		expect(twin("pa", "o identity")).toBe(true);
		expect(twin("pb", "json")).toBe('{"v":42,"o":{"deep":{"x":"get"}}}');
		expect(twin("pb", "keys")).toEqual(["v", "o", "f"]);
		expect(twin("pb", "descriptor")).toBe(-1);
		expect(twin("pc", "o identity")).toBe(false);
		expect(twin("pc", "descriptor")).toBe(0);
		expect(twin("pc", "v read by spread")).toBe(true);
		expect(twin("pc", "v read by JSON")).toBe(true);
		expect(twin("pk", "descriptor")).toBe(1);
		expect(twin("pk", "keys")).toEqual(["v", "o"]);
	});
});

describe.each(CONFIGS)(
	"a module's own Proxy read by a module its rules allow ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		describe.each(Object.keys(RULES))("rules: %s", (rules) => {
			let api;
			beforeAll(async () => {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					hook: { enabled: hooks },
					permissions: { mode: "on", policy: "allow", rules: RULES[rules] }
				});
			});
			afterAll(async () => {
				await api?.shutdown().catch(() => {});
			});

			const cases = Object.keys(NODES).flatMap((name) =>
				Object.keys(PLACES).flatMap((where) => Object.keys(READS).map((read) => [name, where, read]))
			);

			it.each(cases)("%s read %s by %s answers as its twin", async (name, where, read) => {
				expect(await PLACES[where](api, name, read)).toEqual(twin(name, read));
			});
		});
	}
);

describe.each(CONFIGS)(
	"a module's own Proxy read by a module its rules refuse members of ($mode, $runtime, hooks $hooks)",
	({ mode, runtime, hooks }) => {
		let api;
		beforeAll(async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: hooks },
				permissions: {
					mode: "on",
					policy: "allow",
					rules: Object.keys(NODES).flatMap((name) => [
						deny(`${name}.o`),
						deny(`${name}.o.**`),
						deny(`${name}.f:call`),
						deny(`${name}.f.**:call`)
					])
				}
			});
		});
		afterAll(async () => {
			await api?.shutdown().catch(() => {});
		});

		const cases = Object.keys(NODES).flatMap((name) => Object.keys(PLACES).map((where) => [name, where]));

		it.each(cases)(
			"%s read %s: the read of o and the call of f are refused, v is read, and o is left out of the listing",
			async (name, where) => {
				expect(await PLACES[where](api, name, "deep")).toBe("error:PERMISSION_DENIED");
				expect(await PLACES[where](api, name, "call")).toBe("error:PERMISSION_DENIED");
				// A class instance's method is not its own, so a spread copy lacks it, as the twin's does.
				expect(await PLACES[where](api, name, "spread call")).toBe(name === "pk" ? twin(name, "spread call") : "error:PERMISSION_DENIED");
				expect(await PLACES[where](api, name, "v")).toBe(twin(name, "v"));
				expect(await PLACES[where](api, name, "keys")).toEqual(twin(name, "keys").filter((key) => key !== "o"));
			}
		);
	}
);
