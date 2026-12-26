/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-member-inspect-hook-delete.test.vitest.mjs
 *	@Date: 2026-12-12T01:39:18-08:00 (1797068358)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:56:13-08:00 (1798070173)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member whose own `util.inspect.custom` hook was deleted prints what the plain object prints
 * (#1342).
 *
 * @description
 * The issue's repro:
 *
 * ```js
 * api.o5 = { [util.inspect.custom]: () => "Z" };
 * delete api.o5[util.inspect.custom];
 * util.inspect(api.o5); // printed Proxy([Object: null prototype] {}); plain JS prints {}
 * ```
 *
 * Node reads a value's display hook off a proxy's target, so the node's framework hook stands on the target and
 * hands every ask to the value's own hook while it holds one. The delete took the framework hook off the target
 * along with the value's, and Node — finding no hook there — printed the bare proxy over the empty target. The
 * rows compare against a plain object put through the same write and delete, so each answer is the plain-JS one.
 * The rows also cover a node closed by preventExtensions or freeze: the delete answers true there, as the plain
 * object does. And the api root: a hook written or defined on the root and deleted leaves the root printing as it
 * did before, a delete with no hook written first changes nothing, and a root closed by preventExtensions, seal or
 * freeze — object root and function root — prints before closing exactly as it prints after, a hook defined on it
 * still decides the print, and a delete on it answers what the target gives: true after preventExtensions, refused
 * after seal or freeze, where the hook that prints the members stays. A hook the root or a member holds
 * non-configurably refuses the delete as a plain object's pinned member does, and after a delete the symbol answers
 * `in`, a descriptor read, `ownKeys` and the symbol listing as the plain object whose hook was deleted answers —
 * under every permission mode, and inside full and partial runs.
 * @module tests/vitests/suites/api-manager/root-member-inspect-hook-delete
 */
import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * A fresh instance base: one module giving the api a `ns.data` object node, so a delete of the hook through a
 * member the tree holds has a home beside the root write.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "data.mjs"), "export default {\n\tkeep: 1\n};\n", "utf8");
	return dir;
}

describe.each(getMatrixConfigs({}))("a member whose own inspect hook was deleted (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("util.inspect of a member whose only member was the hook prints {} as plain JS does", () => {
		const plain = { [util.inspect.custom]: () => "Z" };
		delete plain[util.inspect.custom];
		api.o5 = { [util.inspect.custom]: () => "Z" };
		expect(util.inspect(api.o5)).toBe("Z");
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
		expect(util.inspect(api.o5)).toBe(util.inspect(plain));
		expect(util.inspect(api.o5)).toBe("{}");
	});

	it("util.inspect of a member whose hook was deleted prints its other members as plain JS does", () => {
		const plain = { [util.inspect.custom]: () => "Z", keep: 1 };
		delete plain[util.inspect.custom];
		api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
		expect(util.inspect(api.o5)).toBe(util.inspect(plain));
		expect(util.inspect(api.o5)).toBe("{ keep: 1 }");
	});

	it("a hook written after the delete decides how it prints again, as plain JS answers it", () => {
		api.o5 = { [util.inspect.custom]: () => "Z" };
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
		api.o5[util.inspect.custom] = () => "Y";
		const plain = { [util.inspect.custom]: () => "Z" };
		delete plain[util.inspect.custom];
		plain[util.inspect.custom] = () => "Y";
		expect(util.inspect(api.o5)).toBe(util.inspect(plain));
		expect(util.inspect(api.o5)).toBe("Y");
	});

	it("the same delete through a member of the tree prints as plain JS does", async () => {
		await api.ns.data;
		const plain = { [util.inspect.custom]: () => "Z", keep: 1 };
		delete plain[util.inspect.custom];
		api.ns.data.o = { [util.inspect.custom]: () => "Z", keep: 1 };
		expect(Reflect.deleteProperty(api.ns.data.o, util.inspect.custom)).toBe(true);
		expect(util.inspect(api.ns.data.o)).toBe(util.inspect(plain));
		expect(util.inspect(api.ns.data.o)).toBe("{ keep: 1 }");
	});
});

describe.each(getMatrixConfigs({}))("a delete on a node that cannot take a new property (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `closed-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("after preventExtensions, deleting the node's own hook answers true, as the plain object does", () => {
		const plainO = { keep: 1, [util.inspect.custom]: () => "Z" };
		const plainA = [1, 2];
		plainA[util.inspect.custom] = () => "Z";
		const plainF = () => 1;
		plainF[util.inspect.custom] = () => "Z";
		Object.preventExtensions(plainO);
		Object.preventExtensions(plainA);
		Object.preventExtensions(plainF);
		api.o5 = { keep: 1, [util.inspect.custom]: () => "Z" };
		api.a5 = [1, 2];
		api.a5[util.inspect.custom] = () => "Z";
		api.f5 = () => 1;
		api.f5[util.inspect.custom] = () => "Z";
		Object.preventExtensions(api.o5);
		Object.preventExtensions(api.a5);
		Object.preventExtensions(api.f5);
		expect(delete api.o5[util.inspect.custom]).toBe(delete plainO[util.inspect.custom]);
		expect(delete api.a5[util.inspect.custom]).toBe(delete plainA[util.inspect.custom]);
		expect(delete api.f5[util.inspect.custom]).toBe(delete plainF[util.inspect.custom]);
	});

	it("after preventExtensions, deleting a hook the node does not hold answers true, as the plain object does", () => {
		const plainO = { keep: 1 };
		const plainA = [1, 2];
		const plainF = () => 1;
		Object.preventExtensions(plainO);
		Object.preventExtensions(plainA);
		Object.preventExtensions(plainF);
		api.o6 = { keep: 1 };
		api.a6 = [1, 2];
		api.f6 = () => 1;
		Object.preventExtensions(api.o6);
		Object.preventExtensions(api.a6);
		Object.preventExtensions(api.f6);
		expect(delete api.o6[util.inspect.custom]).toBe(delete plainO[util.inspect.custom]);
		expect(delete api.a6[util.inspect.custom]).toBe(delete plainA[util.inspect.custom]);
		expect(delete api.f6[util.inspect.custom]).toBe(delete plainF[util.inspect.custom]);
	});

	it("after freeze, deleting a hook the node does not hold answers true, as the plain object does", () => {
		const plainO = { keep: 1 };
		const plainA = [1, 2];
		const plainF = () => 1;
		Object.freeze(plainO);
		Object.freeze(plainA);
		Object.freeze(plainF);
		api.o7 = { keep: 1 };
		api.a7 = [1, 2];
		api.f7 = () => 1;
		Object.freeze(api.o7);
		Object.freeze(api.a7);
		Object.freeze(api.f7);
		expect(delete api.o7[util.inspect.custom]).toBe(delete plainO[util.inspect.custom]);
		expect(delete api.a7[util.inspect.custom]).toBe(delete plainA[util.inspect.custom]);
		expect(delete api.f7[util.inspect.custom]).toBe(delete plainF[util.inspect.custom]);
	});
});

describe.each(getMatrixConfigs({}))("the api root's display hook after a delete (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `root-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a hook written on the root and deleted leaves the root printing as it did before the write", () => {
		const before = util.inspect(api);
		api[util.inspect.custom] = () => "Z";
		delete api[util.inspect.custom];
		expect(util.inspect(api)).toBe(before);
	});

	it("a hook defined on the root and deleted leaves the root printing as it did before the define", () => {
		const before = util.inspect(api);
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });
		expect(util.inspect(api)).toBe("Z");
		delete api[util.inspect.custom];
		expect(util.inspect(api)).toBe(before);
	});

	it("deleting the root's hook without writing one first leaves the root printing as it did before", () => {
		const before = util.inspect(api);
		expect(delete api[util.inspect.custom]).toBe(true);
		expect(util.inspect(api)).toBe(before);
	});
});

/**
 * A fresh instance base whose api root is a function: a folder with the root's own function and one member file.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeFnBase(dir) {
	await mkdir(dir, { recursive: true });
	await writeFile(path.join(dir, "root.mjs"), "export default function root() {\n\treturn 1;\n}\n", "utf8");
	await writeFile(path.join(dir, "one.mjs"), "export const one = 1;\n", "utf8");
	return dir;
}

describe.each(getMatrixConfigs({}))("the api root closed (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `closed-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("the whole print before closing equals the whole print after preventExtensions", () => {
		const before = util.inspect(api);
		Object.preventExtensions(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("the whole print before closing equals the whole print after seal", () => {
		const before = util.inspect(api);
		Object.seal(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("the whole print before closing equals the whole print after freeze", () => {
		const before = util.inspect(api);
		Object.freeze(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("a hook defined, then seal, still decides the print", () => {
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", configurable: false });
		Object.seal(api);
		expect(util.inspect(api)).toBe("Z");
	});

	it("a hook defined, then freeze, still decides the print", () => {
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", configurable: false });
		Object.freeze(api);
		expect(util.inspect(api)).toBe("Z");
	});

	it("after preventExtensions the delete answers what the target gives, as the plain object does", () => {
		const plain = {};
		Object.preventExtensions(plain);
		const plainAnswer = Reflect.deleteProperty(plain, util.inspect.custom);
		Object.preventExtensions(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(plainAnswer);
	});

	// After seal or freeze the hook that prints the members is pinned, so the delete is refused — a false where a
	// plain object, which holds no hook of its own, answers true, as on the base this issue was filed from. The
	// answer is not asserted: it is only observable through `Reflect.deleteProperty`, and a strict `delete` of the
	// pinned hook throws the language's own refusal, as it does on a plain frozen object's own non-configurable
	// property. The print keeps the hook, which is what the root holds it for.
	it("after seal the delete is refused and the print keeps the hook", () => {
		const before = util.inspect(api);
		Object.seal(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		expect(util.inspect(api)).toBe(before);
	});

	it("after freeze the delete is refused and the print keeps the hook", () => {
		const before = util.inspect(api);
		Object.freeze(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		expect(util.inspect(api)).toBe(before);
	});

	it("after a hook written and deleted, the closed root's delete answers what the target gives, as the plain object does", () => {
		const plain = {};
		plain[util.inspect.custom] = () => "Z";
		delete plain[util.inspect.custom];
		Object.preventExtensions(plain);
		const plainAnswer = Reflect.deleteProperty(plain, util.inspect.custom);
		api[util.inspect.custom] = () => "Z";
		delete api[util.inspect.custom];
		Object.preventExtensions(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(plainAnswer);
	});
});

describe.each(getMatrixConfigs({}))("the function api root closed (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeFnBase(
			path.join("tmp", "root-member-inspect-hook-delete", `fnclosed-${mode}-${runtime}-${process.pid}-${Date.now()}`)
		);
		api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("the whole print before closing equals the whole print after preventExtensions", () => {
		const before = util.inspect(api);
		Object.preventExtensions(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("the whole print before closing equals the whole print after seal", () => {
		const before = util.inspect(api);
		Object.seal(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("the whole print before closing equals the whole print after freeze", () => {
		const before = util.inspect(api);
		Object.freeze(api);
		expect(util.inspect(api)).toBe(before);
	});

	it("a hook defined, then seal, still decides the print", () => {
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", configurable: false });
		Object.seal(api);
		expect(util.inspect(api)).toBe("Z");
	});

	it("a hook defined, then freeze, still decides the print", () => {
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", configurable: false });
		Object.freeze(api);
		expect(util.inspect(api)).toBe("Z");
	});

	it("after preventExtensions the delete answers what the target gives, as the plain function does", () => {
		const plain = function root() {};
		Object.preventExtensions(plain);
		const plainAnswer = Reflect.deleteProperty(plain, util.inspect.custom);
		Object.preventExtensions(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(plainAnswer);
	});

	// After seal or freeze the hook that prints the members is pinned, so the delete is refused — a false where a
	// plain function, which holds no hook of its own, answers true, as on the base this issue was filed from. The
	// answer is not asserted: it is only observable through `Reflect.deleteProperty`, and a strict `delete` of the
	// pinned hook throws the language's own refusal, as it does on a plain frozen function's own non-configurable
	// property. The print keeps the hook, which is what the root holds it for.
	it("after seal the delete is refused and the print keeps the hook", () => {
		const before = util.inspect(api);
		Object.seal(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		expect(util.inspect(api)).toBe(before);
	});

	it("after freeze the delete is refused and the print keeps the hook", () => {
		const before = util.inspect(api);
		Object.freeze(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		expect(util.inspect(api)).toBe(before);
	});

	it("after a hook written and deleted, the closed root's delete answers what the target gives, as the plain function does", () => {
		const plain = function root() {};
		plain[util.inspect.custom] = () => "Z";
		delete plain[util.inspect.custom];
		Object.preventExtensions(plain);
		const plainAnswer = Reflect.deleteProperty(plain, util.inspect.custom);
		api[util.inspect.custom] = () => "Z";
		delete api[util.inspect.custom];
		Object.preventExtensions(api);
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(plainAnswer);
	});
});

describe.each(getMatrixConfigs({}))("reads of a node after its inspect hook was deleted (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `reads-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("after the delete the symbol is no member: in, the descriptor, ownKeys and the symbols answer as the plain object's", () => {
		const plain = { [util.inspect.custom]: () => "Z", keep: 1 };
		delete plain[util.inspect.custom];
		api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
		expect(util.inspect.custom in api.o5).toBe(util.inspect.custom in plain);
		expect(util.inspect.custom in api.o5).toBe(false);
		expect(Object.getOwnPropertyDescriptor(api.o5, util.inspect.custom)).toEqual(
			Object.getOwnPropertyDescriptor(plain, util.inspect.custom)
		);
		expect(Object.getOwnPropertyDescriptor(api.o5, util.inspect.custom)).toBeUndefined();
		expect(Reflect.ownKeys(api.o5)).not.toContain(util.inspect.custom);
		expect(Object.getOwnPropertySymbols(api.o5)).not.toContain(util.inspect.custom);
	});

	it("a hook defined on the member is deleted like one assigned", () => {
		api.o5 = { keep: 1 };
		Object.defineProperty(api.o5, util.inspect.custom, { value: () => "Z", writable: true, enumerable: true, configurable: true });
		expect(util.inspect(api.o5)).toBe("Z");
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
		expect(util.inspect.custom in api.o5).toBe(false);
		expect(Object.getOwnPropertyDescriptor(api.o5, util.inspect.custom)).toBeUndefined();
		expect(util.inspect(api.o5)).toBe("{ keep: 1 }");
	});

	it("a hook the member holds non-configurably refuses the delete as the plain object does", () => {
		api.o5 = { keep: 1 };
		Object.defineProperty(api.o5, util.inspect.custom, { value: () => "Z", configurable: false });
		const plain = { keep: 1 };
		Object.defineProperty(plain, util.inspect.custom, { value: () => "Z", configurable: false });
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(Reflect.deleteProperty(plain, util.inspect.custom));
		expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(false);
		const strictApi = (() => {
			try {
				delete api.o5[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		const strictPlain = (() => {
			try {
				delete plain[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		expect(strictApi).toBe(strictPlain);
	});

	it("a function member's deleted hook leaves the reads as the plain function without one answers", () => {
		api.f5 = () => 1;
		api.f5[util.inspect.custom] = () => "Z";
		expect(Reflect.deleteProperty(api.f5, util.inspect.custom)).toBe(true);
		expect(util.inspect.custom in api.f5).toBe(false);
		expect(Object.getOwnPropertyDescriptor(api.f5, util.inspect.custom)).toBeUndefined();
		expect(Reflect.ownKeys(api.f5)).not.toContain(util.inspect.custom);
	});

	it("the delete leaves the member printing its members", () => {
		api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
		delete api.o5[util.inspect.custom];
		expect(util.inspect(api.o5)).toBe("{ keep: 1 }");
	});
});

/** The permission setups the reads-after-delete rows run under. */
const PERMISSION_SETUPS = [
	{ name: "none", permissions: undefined },
	{ name: "off", permissions: { mode: "off" } },
	{ name: "on", permissions: { mode: "on" } },
	{ name: "disabled", permissions: { mode: "disabled" } }
];

describe.each(PERMISSION_SETUPS)("reads after the delete with permissions $name (#1342)", (setup) => {
	describe.each([
		{ mode: "eager", runtime: "async" },
		{ mode: "lazy", runtime: "live" }
	])("$mode / $runtime", ({ mode, runtime }) => {
		/** @type {string|undefined} The instance base this test wrote. */
		let base;
		/** @type {object|undefined} The instance. */
		let api;

		beforeEach(async () => {
			base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `perm-${setup.name}-${process.pid}-${Date.now()}`));
			const options = { base, mode, runtime, silent: true };
			if (setup.permissions !== undefined) options.permissions = setup.permissions;
			api = await slothlet(options);
		});

		afterEach(async () => {
			await api?.shutdown?.();
			api = undefined;
			if (base !== undefined) await rm(base, { recursive: true, force: true });
			base = undefined;
		});

		it("the delete answers and the reads after it answer as the plain object's do", () => {
			const plain = { [util.inspect.custom]: () => "Z", keep: 1 };
			delete plain[util.inspect.custom];
			api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
			expect(util.inspect(api.o5)).toBe("Z");
			expect(Reflect.deleteProperty(api.o5, util.inspect.custom)).toBe(true);
			expect(util.inspect.custom in api.o5).toBe(util.inspect.custom in plain);
			expect(util.inspect.custom in api.o5).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api.o5, util.inspect.custom)).toBeUndefined();
			expect(util.inspect(api.o5)).toBe("{ keep: 1 }");
		});
	});
});

describe.each(getMatrixConfigs({}))("reads after the delete inside a run (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `run-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	// The copy's reads answer the delete: `in`, the descriptor and the listing say the hook is gone, as the plain
	// object's do. Its print still answers the hook — the print reads it off what the view's target stands for, a
	// limit of the run copy's print beside the reads the delete answers (#1342).
	it("a full run's view: the delete's reads answer inside the run, and the instance keeps its hook", async () => {
		api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
		await api.slothlet.context.run.self({}, (view) => {
			expect(Reflect.deleteProperty(view.o5, util.inspect.custom)).toBe(true);
			expect(util.inspect.custom in view.o5).toBe(false);
			expect(Object.getOwnPropertyDescriptor(view.o5, util.inspect.custom)).toBeUndefined();
			expect(Reflect.ownKeys(view.o5)).not.toContain(util.inspect.custom);
		});
		expect(util.inspect.custom in api.o5).toBe(true);
		expect(util.inspect(api.o5)).toBe("Z");
	});

	it("a partial run's view: the delete reaches the instance and the reads answer as the plain object's", async () => {
		api.o5 = { [util.inspect.custom]: () => "Z", keep: 1 };
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => {
				expect(Reflect.deleteProperty(view.o5, util.inspect.custom)).toBe(true);
				expect(util.inspect.custom in view.o5).toBe(false);
				expect(Object.getOwnPropertyDescriptor(view.o5, util.inspect.custom)).toBeUndefined();
			}
		});
		expect(util.inspect.custom in api.o5).toBe(false);
		expect(Object.getOwnPropertyDescriptor(api.o5, util.inspect.custom)).toBeUndefined();
		expect(util.inspect(api.o5)).toBe("{ keep: 1 }");
	});
});

describe.each(getMatrixConfigs({}))("a hook the object root holds fixed refuses the delete (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook-delete", `fixed-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a hook defined non-configurable on the root refuses the delete, as a plain object's pinned member does", () => {
		Object.defineProperty(api, util.inspect.custom, { configurable: false });
		const plain = {};
		Object.defineProperty(plain, util.inspect.custom, { configurable: false });
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(Reflect.deleteProperty(plain, util.inspect.custom));
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		const strictApi = (() => {
			try {
				delete api[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		const strictPlain = (() => {
			try {
				delete plain[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		expect(strictApi).toBe(strictPlain);
	});

	it("a hook defined with a value non-configurable on the root refuses the delete too", () => {
		Object.defineProperty(api, util.inspect.custom, { value: () => "Z", configurable: false });
		const plain = {};
		Object.defineProperty(plain, util.inspect.custom, { value: () => "Z", configurable: false });
		expect(util.inspect(api)).toBe("Z");
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(Reflect.deleteProperty(plain, util.inspect.custom));
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		expect(util.inspect(api)).toBe("Z");
	});
});

describe.each(getMatrixConfigs({}))("a hook the function root holds fixed refuses the delete (#1342) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeFnBase(
			path.join("tmp", "root-member-inspect-hook-delete", `fnfixed-${mode}-${runtime}-${process.pid}-${Date.now()}`)
		);
		api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a hook defined non-configurable on the function root refuses the delete, as a plain function's pinned member does", () => {
		Object.defineProperty(api, util.inspect.custom, { configurable: false });
		const plain = function root() {};
		Object.defineProperty(plain, util.inspect.custom, { configurable: false });
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(Reflect.deleteProperty(plain, util.inspect.custom));
		expect(Reflect.deleteProperty(api, util.inspect.custom)).toBe(false);
		const strictApi = (() => {
			try {
				delete api[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		const strictPlain = (() => {
			try {
				delete plain[util.inspect.custom];
				return "no throw";
			} catch (error) {
				return error.constructor.name;
			}
		})();
		expect(strictApi).toBe(strictPlain);
	});
});
