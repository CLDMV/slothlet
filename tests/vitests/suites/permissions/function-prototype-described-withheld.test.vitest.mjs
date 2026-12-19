/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/function-prototype-described-withheld.test.vitest.mjs
 *	@Date: 2026-12-19T06:07:16-08:00 (1797689236)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T06:21:25-08:00 (1797690085)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function node's own `prototype` is described to a caller refused the node with its value withheld.
 *
 * @description
 * Fixture `api_test_function_prototype_withheld`:
 * ```
 * root.mjs    export default function root(a = 0, b = 0) → "root:<a+b>"
 * reader.mjs  describe(at) / read(at) / remove(at): the own `prototype` of the api root (at "") or of the node at `at`
 * ```
 * The same folder is mounted at `zz`, so `self.zz` is a function node holding the same function.
 *
 * A plain function holds its own `prototype` writable, non-enumerable and not configurable. Under `policy: "deny"` with
 * no rule the reader may not call either node, so it is described the member as
 * `{ value: undefined, writable: true, enumerable: false, configurable: false }`: every attribute as the function holds
 * it, the value withheld. Reading the member and deleting it stay refused, and the node keeps it. The description is the
 * same whether the reader asks first or the host described the member before it.
 *
 * At the api root the reader's `self` is one front every instance shares, which reports each member configurable to
 * every reader, so the root's description is checked on its value, `writable` and `enumerable`, and its `configurable`
 * answers as the root's description to the host does.
 * @module tests/vitests/suites/permissions/function-prototype-described-withheld
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import plainRoot from "../../../../api_tests/api_test_function_prototype_withheld/root.mjs";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_function_prototype_withheld");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);

const plain = Object.getOwnPropertyDescriptor(plainRoot, "prototype");

/**
 * What a description reports, without `configurable` at the api root (see the module description).
 * @param {object|string} described - What `reader.describe` answered.
 * @param {string} at - Where it was asked.
 * @returns {object|string} The answer to compare.
 */
const shown = (described, at) => {
	if (at !== "" || typeof described !== "object") return described;
	const rest = { ...described };
	delete rest.configurable;
	return rest;
};

/** The description a reader refused the node gets: the plain function's attributes, the value withheld. */
const WITHHELD = {
	keys: ["configurable", "enumerable", "value", "writable"],
	value: "undefined",
	writable: plain.writable,
	enumerable: plain.enumerable,
	configurable: plain.configurable
};

describe.each(CONFIGS)("a function node's own prototype, described to a reader refused it > $mode / $runtime / $attribution", (config) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async () => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: { policy: "deny", caller: { attribution: config.attribution } }
		});
		await api.slothlet.api.add("zz", BASE);
		return api;
	};

	it("the plain function holds its prototype writable, non-enumerable and not configurable", () => {
		expect(plain).toMatchObject({ writable: true, enumerable: false, configurable: false });
	});

	it.each(["", "zz"])("is described with the value withheld when the reader asks first (at %j)", async (at) => {
		await build();
		expect(shown(await api.reader.describe(at), at)).toEqual(shown(WITHHELD, at));
	});

	it.each(["", "zz"])("is described the same once the host has described it (at %j)", async (at) => {
		await build();
		const node = at === "" ? api : api[at];
		const held = Object.getOwnPropertyDescriptor(node, "prototype");
		expect(typeof held.value).toBe("object");
		expect(held).toMatchObject({ writable: true, enumerable: false });
		expect(shown(await api.reader.describe(at), at)).toEqual(shown(WITHHELD, at));
	});

	it("at the api root, configurable answers as the root's description to the host does", async () => {
		await build();
		const described = await api.reader.describe("");
		expect(described.configurable).toBe(Object.getOwnPropertyDescriptor(api, "prototype").configurable);
	});

	it.each(["", "zz"])("is described the same on a second ask (at %j)", async (at) => {
		await build();
		await api.reader.describe(at);
		expect(shown(await api.reader.describe(at), at)).toEqual(shown(WITHHELD, at));
	});

	it.each(["", "zz"])("reading it stays refused, before and after it is described (at %j)", async (at) => {
		await build();
		expect(await api.reader.read(at)).toBe("threw:PERMISSION_DENIED");
		await api.reader.describe(at);
		expect(await api.reader.read(at)).toBe("threw:PERMISSION_DENIED");
	});

	it.each(["", "zz"])("deleting it stays refused and the node keeps it, before and after it is described (at %j)", async (at) => {
		await build();
		const first = await api.reader.remove(at);
		expect(first.deleted).toMatch(/^threw:/);
		expect(first.held).toBe(true);
		await api.reader.describe(at);
		const second = await api.reader.remove(at);
		expect(second.deleted).toMatch(/^threw:/);
		expect(second.held).toBe(true);
		const node = at === "" ? api : api[at];
		expect(typeof node.prototype).toBe("object");
	});

	it("the host still calls the root and reads its prototype", async () => {
		await build();
		await api.reader.describe("");
		expect(api(1, 2)).toBe("root:3");
		expect(typeof api.prototype).toBe("object");
		expect(typeof api.prototype.constructor).toBe("function");
	});
});
