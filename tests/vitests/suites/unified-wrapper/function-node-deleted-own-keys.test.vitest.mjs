/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/function-node-deleted-own-keys.test.vitest.mjs
 *	@Date: 2026-12-11T21:21:05-08:00 (1797052865)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:21:05-08:00 (1797052865)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A loaded function node lists a `name` or `length` deleted from it (#1355).
 *
 * @description
 * A function's own `name` and `length` are configurable, so plain JavaScript drops either one from the function's
 * keys once it is deleted. A node holding a function answers the same: not listed, not described, not its own.
 * @module tests/vitests/suites/unified-wrapper/function-node-deleted-own-keys
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_order");
const SELF_FILE_FIXTURE = resolve("api_tests/api_test_lazy_folder_self_file");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a loaded function node's deleted own keys ($mode, $runtime)", ({ mode, runtime }) => {
	it.each([
		["a file's function", FIXTURE, "ad"],
		["a folder's self-named function", SELF_FILE_FIXTURE, "w"]
	])("a name or length deleted from %s is gone, listed and described", async (___name, base, key) => {
		const expected = { name: null, length: null, own: [], listed: [] };
		api = await slothlet({ base, mode, runtime, silent: true });
		await api.ns;
		await api.ns[key];
		expect(api.slothlet.node(api.ns[key]).materialized).toBe(true);
		delete api.ns[key].name;
		delete api.ns[key].length;
		expect({
			name: Object.getOwnPropertyDescriptor(api.ns[key], "name") ?? null,
			length: Object.getOwnPropertyDescriptor(api.ns[key], "length") ?? null,
			own: ["name", "length"].filter((name) => Object.hasOwn(api.ns[key], name)),
			listed: Reflect.ownKeys(api.ns[key]).filter((name) => name === "name" || name === "length")
		}).toEqual(expected);
	});
});

/** The fixture with the shapes the rows beside a plain twin need (#1355). */
const KEYS_FIXTURE = resolve("api_tests/api_test_function_node_deleted_keys");

/** How many plain twins have been handed out; the query keeps each import off the module cache. */
let plainTwins = 0;

/**
 * The plain twin of a fixture node: the value the file answers, with the named `name` export merged where the file
 * carries one, as the api's node has it (#1355). A fresh copy every call — rows delete from their twin, and a
 * cached module would hand the next row an already-stripped one.
 * @param {string} name - The file name.
 * @returns {Promise<Function>} The plain value.
 */
async function plainOf(name) {
	plainTwins += 1;
	const mod = await import(`${join(KEYS_FIXTURE, "ns", `${name}.mjs`)}?fresh=${plainTwins}`);
	const value = mod.default ?? mod[name];
	if (name === "ownname") Object.defineProperty(value, "name", { value: "N", writable: false, enumerable: false, configurable: true });
	return value;
}

describe.each(matrix)("a loaded function node's deleted own keys beside a plain twin ($mode, $runtime)", ({ mode, runtime }) => {
	/**
	 * Load the api, walk to the node, delete both keys.
	 * @param {string} key - The node's key under `ns`.
	 * @returns {Promise<object>} The node.
	 */
	async function prepare(key) {
		api = await slothlet({ base: KEYS_FIXTURE, mode, runtime, silent: true });
		await api.ns;
		await api.ns[key];
		delete api.ns[key].name;
		delete api.ns[key].length;
		return api.ns[key];
	}

	/**
	 * Delete both keys from a plain twin, the same steps the node took.
	 * @param {Function} target - The plain value.
	 * @returns {Function} The same value.
	 */
	function deleted(target) {
		delete target.name;
		delete target.length;
		return target;
	}

	/**
	 * What a step answered, or the error's constructor name.
	 * @param {function(): *} step - The step.
	 * @returns {string} The answer.
	 */
	const attempt = (step) => {
		try {
			step();
			return "ok";
		} catch (error) {
			return error?.constructor?.name ?? "Error";
		}
	};

	it("a name deleted and defined again is listed once, where plain JS lists it", async () => {
		// Red by its own reason, not this fix's (#1355 ruling): the function-kind ordering moves a key defined
		// back after a delete to the kind's position, where plain JS appends it. Its own queue item.
		const node = await prepare("fn");
		Object.defineProperty(node, "name", { value: "again", writable: false, enumerable: false, configurable: true });
		const plain = deleted(await plainOf("fn"));
		Object.defineProperty(plain, "name", { value: "again", writable: false, enumerable: false, configurable: true });
		expect(Reflect.ownKeys(node)).toEqual(Reflect.ownKeys(plain));
	});

	it("a name deleted and assigned again refuses in strict code, as plain JS does", async () => {
		// Red by its own reason, not this fix's (#1355 ruling): the set path accepts what plain JS refuses (the
		// inherited name accessor has no setter). Its own queue item.
		const node = await prepare("fn");
		const plain = deleted(await plainOf("fn"));
		expect(
			attempt(() => {
				node.name = "x";
			})
		).toEqual(
			attempt(() => {
				plain.name = "x";
			})
		);
		expect(Reflect.ownKeys(node).filter((k) => k === "name" || k === "length")).toEqual(
			Reflect.ownKeys(plain).filter((k) => k === "name" || k === "length")
		);
	});

	it("a class node keeps its prototype listed after its name and length are deleted", async () => {
		// The class composes under its own name, not the file's (#1355 probe): the file cls.mjs answers at ns.Cls.
		const node = await prepare("Cls");
		const plain = deleted(await plainOf("cls"));
		expect(Reflect.ownKeys(node)).toEqual(Reflect.ownKeys(plain));
	});

	it.each(["asyncfn", "arrow"])("the %s node's deleted name and length are gone from the listing", async (name) => {
		const node = await prepare(name);
		const plain = deleted(await plainOf(name));
		expect(Reflect.ownKeys(node)).toEqual(Reflect.ownKeys(plain));
	});

	it("a function whose own name member is exported drops it from the listing when deleted", async () => {
		api = await slothlet({ base: KEYS_FIXTURE, mode, runtime, silent: true });
		await api.ns;
		await api.ns.ownname;
		expect(api.ns.ownname.name).toBe("N");
		delete api.ns.ownname.name;
		delete api.ns.ownname.length;
		const plain = await plainOf("ownname");
		delete plain.name;
		delete plain.length;
		expect(Reflect.ownKeys(api.ns.ownname)).toEqual(Reflect.ownKeys(plain));
	});

	it("a module deleting the keys through self drops them from the listing", async () => {
		api = await slothlet({ base: KEYS_FIXTURE, mode, runtime, silent: true });
		await api.slothlet.api.add("guest", join(KEYS_FIXTURE, "guest"), { id: "guest" });
		await api.ns;
		await api.ns.fn;
		const listed = await api.guest.probe.dropped("ns", "fn");
		const plain = deleted(await plainOf("fn"));
		expect(listed).toEqual(Reflect.ownKeys(plain).filter((k) => k === "name" || k === "length"));
	});

	it("a run's delete stays in the run: the listing drops inside it", async () => {
		api = await slothlet({ base: KEYS_FIXTURE, mode, runtime, silent: true });
		await api.ns;
		await api.ns.fn;
		const plain = deleted(await plainOf("fn"));
		let inside;
		await api.slothlet.context.run.self({}, (view) => {
			delete view.ns.fn.name;
			delete view.ns.fn.length;
			inside = Reflect.ownKeys(view.ns.fn).filter((k) => k === "name" || k === "length");
		});
		expect(inside).toEqual(Reflect.ownKeys(plain).filter((k) => k === "name" || k === "length"));
	});

	it("a run's delete stays in the run: the instance's listing has both keys back after it", async () => {
		api = await slothlet({ base: KEYS_FIXTURE, mode, runtime, silent: true });
		await api.ns;
		await api.ns.fn;
		await api.slothlet.context.run.self({}, (view) => {
			delete view.ns.fn.name;
			delete view.ns.fn.length;
		});
		const fresh = await plainOf("fn");
		expect(Reflect.ownKeys(api.ns.fn).filter((k) => k === "name" || k === "length")).toEqual(
			Reflect.ownKeys(fresh).filter((k) => k === "name" || k === "length")
		);
	});

	it("after a reload both keys are back, as a fresh plain function's are", async () => {
		// Fails for a reason of its own, not this fix's (#1355): a
		// plain function's name and length are configurable and deletable, and an eager reload re-evaluates the
		// module and fronts a fresh function that holds both keys (the no-delete control lists them). What
		// persists is the delete's queued unlist on the wrapper — it survives the reload's ___setImpl and still
		// withholds the keys, so the listing contradicts the value it fronts. Clearing the queue on reload is
		// the restoration answer; whether a reload should clear a queued delete is the maintainer's call. Its
		// own queue item.
		const node = await prepare("fn");
		await api.slothlet.api.reload("ns.fn");
		const fresh = await plainOf("fn");
		expect(Reflect.ownKeys(node).filter((k) => k === "name" || k === "length")).toEqual(
			Reflect.ownKeys(fresh).filter((k) => k === "name" || k === "length")
		);
	});
});
