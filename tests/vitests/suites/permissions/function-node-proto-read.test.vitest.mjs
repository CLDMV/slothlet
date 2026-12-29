/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/function-node-proto-read.test.vitest.mjs
 *	@Date: 2026-11-28T22:09:52-08:00 (1795932592)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:03-08:00 (1798581123)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview `node.__proto__` gives every reader what `Object.getPrototypeOf(node)` gives it (#1019).
 *
 * @description
 * With the permission system on, reading `__proto__` off a function node used to be refused as a private member. It
 * is the language's prototype accessor, so it answers as `Object.getPrototypeOf` answers the same reader: the
 * prototype itself to the host, and module code's own view of it, behind the same checks. Reading `__proto__` is
 * never a way around a rule: a member a module may not read through `Object.getPrototypeOf(node)` it may not read
 * through `node.__proto__` either, whether the node keeps its own prototype or was given one by the host, and a
 * module denied the node gets the same answer from both. Function nodes (a function leaf, a function over a layer, a
 * function holding a child), an object node, a namespace and the api root are each checked, in every matrix config,
 * with the permission system on, off and disabled.
 *
 * Fixture: `api_tests/api_test_function_node_proto_read` (`host` is the base, `reader` is added as a module of its own).
 * @module tests/vitests/suites/permissions/function-node-proto-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_function_node_proto_read");

/** The nodes read, by path; `""` is the api root. */
const PATHS = ["leaf.only", "sub.lay", "obj.named", "obj.box", "obj", ""];
/** The function nodes among them. */
const FUNCTION_PATHS = ["leaf.only", "sub.lay", "obj.named"];
/** The nodes the host gives a prototype of its own. */
const GIVEN_PATHS = ["leaf.only", "sub.lay", "obj.named", "obj", ""];

const PERMISSIONS = [
	{ name: "permissions on", permissions: { policy: "allow" }, on: true },
	{ name: "permissions off", permissions: { mode: "off" }, on: false },
	{ name: "permissions disabled", permissions: { mode: "disabled" }, on: false },
	{ name: "no permissions config", permissions: null, on: false }
];

const matrix = getMatrixConfigs().flatMap((matrixConfig) =>
	PERMISSIONS.map((entry) => ({ ...entry, matrixName: matrixConfig.name, config: matrixConfig.config }))
);

/**
 * A prototype holding a readable member, a member and a getter a rule keeps from the reader, and a method.
 * @returns {object} The prototype.
 */
function makePrototype() {
	return {
		inherited: 5,
		secret: 6,
		get hidden() {
			return "H";
		},
		hello() {
			return "hi";
		}
	};
}

describe.each(matrix)("node.__proto__ reads as Object.getPrototypeOf > $matrixName / $name", ({ config, permissions, on }) => {
	let api;

	/**
	 * Build the instance with the reader module added, and load every node read.
	 * @param {object} [overrides] - Permission settings over the entry's.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (overrides) => {
		const settings = permissions || overrides ? { permissions: { ...permissions, ...overrides } } : {};
		api = await slothlet({ ...config, base: join(FIXTURE, "host"), silent: true, ...settings });
		await api.slothlet.api.add("reader", join(FIXTURE, "reader"), { id: "reader" });
		for (const node of [api.leaf, api.leaf.only, api.sub, api.sub.lay, api.obj, api.obj.named, api.obj.box, api.reader]) await node;
		return api;
	};

	/**
	 * The node at a dotted path; `""` is the api root.
	 * @param {string} path - The path.
	 * @returns {*} The node.
	 */
	const at = (path) => (path === "" ? api : path.split(".").reduce((node, key) => node[key], api));

	/**
	 * Give the nodes in `GIVEN_PATHS` each a prototype of their own.
	 * @returns {Map<string, object>} The prototype given, by path.
	 */
	const givePrototypes = () => {
		const given = new Map();
		for (const path of GIVEN_PATHS) {
			const prototype = makePrototype();
			expect(Reflect.setPrototypeOf(at(path), prototype), `setPrototypeOf ${path || "<root>"}`).toBe(true);
			given.set(path, prototype);
		}
		return given;
	};

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("gives the host what Object.getPrototypeOf gives it, one and two links up", async () => {
		await build();
		for (const path of PATHS) {
			const node = at(path);
			expect(node.__proto__ === Object.getPrototypeOf(node), `${path || "<root>"}.__proto__`).toBe(true);
			expect(
				node.__proto__.__proto__ === Object.getPrototypeOf(Object.getPrototypeOf(node)),
				`${path || "<root>"}.__proto__.__proto__`
			).toBe(true);
		}
	});

	it("gives a function node's __proto__ to the host without a refusal, as its function's prototype", async () => {
		await build();
		for (const path of FUNCTION_PATHS) {
			const node = at(path);
			let read;
			expect(() => (read = node.__proto__), path).not.toThrow();
			expect(read === Object.getPrototypeOf(node), path).toBe(true);
			// The plain function's answer.
			expect(read === Object.getPrototypeOf(function plain() {}), path).toBe(true);
		}
	});

	it("gives module code what Object.getPrototypeOf gives it, one and two links up", async () => {
		await build();
		for (const path of PATHS) {
			const shown = await api.reader.compare(path);
			expect(shown[1].dunder, `${path || "<root>"} 1`).not.toHaveProperty("threw");
			expect(shown[1].same, `${path || "<root>"} 1`).toBe(true);
			expect(shown[2].same, `${path || "<root>"} 2`).toBe(true);
			const names = await api.reader.named(path);
			expect(names.dunder, path || "<root>").toBe(names.get);
		}
	});

	it("gives module code the same value by Reflect.get, a bracket read and the accessor itself", async () => {
		await build();
		for (const path of PATHS) {
			const routes = await api.reader.otherRoutes(path);
			expect(routes.get, path || "<root>").not.toHaveProperty("threw");
			expect(routes.reflect, path || "<root>").toEqual({ same: true });
			expect(routes.bracket, path || "<root>").toEqual({ same: true });
			expect(routes.accessor, path || "<root>").toEqual({ same: true });
		}
	});

	it("gives the host the prototype it gave a node by both reads", async () => {
		await build();
		const given = givePrototypes();
		for (const [path, prototype] of given) {
			const node = at(path);
			expect(Object.getPrototypeOf(node) === prototype, `${path || "<root>"} getPrototypeOf`).toBe(true);
			expect(node.__proto__ === Object.getPrototypeOf(node), `${path || "<root>"}.__proto__`).toBe(true);
		}
	});

	it("gives module code the same view of a prototype the host gave a node by both reads", async () => {
		await build();
		givePrototypes();
		for (const path of GIVEN_PATHS) {
			const shown = await api.reader.compare(path);
			expect(shown[1].same, `${path || "<root>"} 1`).toBe(true);
			expect(shown[2].same, `${path || "<root>"} 2`).toBe(true);
			expect(await api.reader.member(path, "inherited"), path || "<root>").toEqual({ dunder: { value: 5 }, get: { value: 5 } });
			expect(await api.reader.callVia(path, "hello"), path || "<root>").toEqual({ dunder: { value: "hi" }, get: { value: "hi" } });
		}
	});

	describe.runIf(!on)("with the permission system not on", () => {
		it("hands module code the prototype itself by both reads", async () => {
			await build();
			for (const path of FUNCTION_PATHS) {
				expect(await api.reader.named(path), path).toEqual({ dunder: "Function.prototype", get: "Function.prototype" });
			}
			const given = givePrototypes();
			for (const [path, prototype] of given) {
				expect((await api.reader.raw(path, "dunder")) === prototype, `${path || "<root>"} dunder`).toBe(true);
				expect((await api.reader.raw(path, "get")) === prototype, `${path || "<root>"} get`).toBe(true);
			}
		});
	});

	describe.runIf(on)('under policy "deny" with a rule for one member', () => {
		/** Rules letting the reader read `inherited` and call `hello` at each node given a prototype, nothing else. */
		const rules = GIVEN_PATHS.flatMap((path) => {
			const at = (name) => (path === "" ? name : `${path}.${name}`);
			return [
				{ caller: "reader.**", target: at("inherited"), effect: "allow" },
				{ caller: "reader.**", target: at("hello"), effect: "allow" }
			];
		});

		it("refuses through __proto__ exactly what it refuses through Object.getPrototypeOf", async () => {
			await build({ policy: "deny", rules });
			givePrototypes();
			for (const path of GIVEN_PATHS) {
				const label = path || "<root>";
				const shown = await api.reader.compare(path);
				expect(shown[1].dunder, label).toEqual(shown[1].get);
				expect(shown[1].same, label).toBe("threw" in shown[1].get ? false : true);
				const inherited = await api.reader.member(path, "inherited");
				expect(inherited.dunder, label).toEqual(inherited.get);
				const secret = await api.reader.member(path, "secret");
				expect(secret.get, label).toEqual({ threw: "PERMISSION_DENIED" });
				expect(secret.dunder, label).toEqual(secret.get);
				const called = await api.reader.callVia(path, "hello");
				expect(called.dunder, label).toEqual(called.get);
				const listed = await api.reader.listing(path);
				expect(listed.dunder, label).toEqual(listed.get);
				if ("value" in listed.get) {
					expect(listed.get.value.keys, label).not.toContain("secret");
					expect(listed.get.value.json, label).not.toContain("secret");
				}
				// A getter the reader may not read answers it by no route around the node.
				const routes = await api.reader.getterRoutes(path, "hidden");
				expect(routes.dunder, label).toEqual(routes.get);
				for (const route of ["lookup", "dunder", "get"]) expect(routes[route], `${label} ${route}`).not.toEqual({ value: "H" });
				const written = await api.reader.writeVia(path, "planted");
				expect(written.dunder, label).toEqual(written.get);
				expect(written.get, label).not.toEqual({ value: "done" });
			}
			// Nothing the reader wrote reached a prototype the host gave.
			for (const path of GIVEN_PATHS) expect(Object.getPrototypeOf(at(path)).planted, path || "<root>").toBeUndefined();
		});

		it("refuses a function node's own prototype members through __proto__ as through Object.getPrototypeOf", async () => {
			await build({ policy: "deny", rules });
			for (const path of FUNCTION_PATHS) {
				const shown = await api.reader.compare(path);
				expect(shown[1].dunder, path).toEqual(shown[1].get);
				expect(shown[1].same, path).toBe("threw" in shown[1].get ? false : true);
				for (const name of ["call", "apply", "bind", "toString"]) {
					const read = await api.reader.member(path, name);
					expect(read.dunder, `${path}.${name}`).toEqual(read.get);
				}
			}
		});
	});

	describe.runIf(on)("with the reader denied a node", () => {
		/** Rules denying the reader each node given a prototype and everything beneath it. */
		const rules = GIVEN_PATHS.filter((path) => path !== "").flatMap((path) => [
			{ caller: "reader.**", target: path, effect: "deny" },
			{ caller: "reader.**", target: `${path}.**`, effect: "deny" }
		]);

		it("answers __proto__ of a denied node as Object.getPrototypeOf answers it, before and after the host gives it a prototype", async () => {
			await build({ policy: "allow", rules });
			const check = async () => {
				for (const path of GIVEN_PATHS.filter((p) => p !== "")) {
					const shown = await api.reader.compare(path);
					for (const links of [1, 2]) {
						expect(shown[links].dunder, `${path} ${links}`).toEqual(shown[links].get);
						expect(shown[links].same, `${path} ${links}`).toBe("threw" in shown[links].get ? false : true);
					}
					for (const name of ["inherited", "secret", "call", "toString"]) {
						const read = await api.reader.member(path, name);
						expect(read.dunder, `${path}.${name}`).toEqual(read.get);
					}
					const called = await api.reader.callVia(path, "hello");
					expect(called.dunder, path).toEqual(called.get);
					const listed = await api.reader.listing(path);
					expect(listed.dunder, path).toEqual(listed.get);
					const routes = await api.reader.otherRoutes(path);
					for (const route of ["reflect", "bracket", "accessor"]) {
						expect(routes[route], `${path} ${route}`).toEqual("threw" in routes.get ? routes.get : { same: true });
					}
				}
			};
			await check();
			givePrototypes();
			await check();
			// The member a denied node inherits is refused both ways.
			for (const path of GIVEN_PATHS.filter((p) => p !== "")) {
				const secret = await api.reader.member(path, "secret");
				expect(secret.get, path).toEqual({ threw: "PERMISSION_DENIED" });
				expect(secret.dunder, path).toEqual({ threw: "PERMISSION_DENIED" });
			}
		});
	});
});
