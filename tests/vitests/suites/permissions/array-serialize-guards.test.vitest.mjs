/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/array-serialize-guards.test.vitest.mjs
 *	@Date: 2026-12-24T11:44:52-08:00 (1798141492)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T14:48:06-08:00 (1798411686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Guards on serializing an array the api holds through the module's own `Proxy`, where no rule names the
 * reader: the array's own `get` trap is what answers an element, and the serialization shows what `Get` gives, never
 * the descriptor's value, at the top level and under a namespace, for the host and for a module, with the whole of a
 * long array and all of an empty one. A rule denying one index leaves the elements the reader may read as the array's
 * `get` answers them and writes the refused one as `null`, as a refused element is written under a namespace.
 *
 * @description
 * The fixture's `masks` module holds a masking `Proxy` over a one-element array, the same over two elements, the mask
 * inside a plain object, a pass-through `Proxy` over 70,000 elements, and one over none; `looker` reads them through
 * its own `self`. The expected answers are plain JavaScript's on the same values, with the refused element `null`.
 * @module tests/vitests/suites/permissions/array-serialize-guards
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_serialize_guards");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const ATTRIBUTIONS = ["precise", "fast"];

const matrix = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => ATTRIBUTIONS.map((attribution) => ({ mode, runtime, attribution }))));

/** The rule denying the second element of the two-element mask to the module that reads it. */
const DENY_SECOND = [{ caller: "looker.**", target: "masks.maskTwo.1", effect: "deny" }];

/**
 * The fixture module's exports, fresh from its own module import per tag, so the twins are plain JavaScript's own.
 * @param {string} tag - A tag making the import its own module instance.
 * @returns {Promise<object>} The masks module's exports.
 */
const twin = (tag) => import(`${pathToFileURL(join(FIXTURE, "masks", "masks.mjs")).href}?guards-twin-${tag}`);

/**
 * Run a check, answering what it returned, or the name of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Plain JavaScript's `JSON.stringify` of a value.
 * @param {*} value - The value.
 * @returns {string|{threw: string}} The JSON text, or the throw.
 */
const jsonOf = (value) => answer(() => JSON.stringify(value));

/**
 * The elements a serialized array text holds, parsed.
 * @param {string} text - The JSON text.
 * @returns {Array} The elements.
 */
const elementsOf = (text) => JSON.parse(text);

describe.each(matrix)(
	"serializing an array the api holds through the module's own Proxy > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		const build = async (rules = []) => {
			api = await slothlet({
				base: join(FIXTURE, "host"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", caller: { attribution }, rules }
			});
			for (const name of ["masks", "looker"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
			for (const name of ["masks", "looker"]) await api[name];
			for (const name of ["mask", "maskTwo", "ns", "big", "hollow"]) await api.masks[name];
			return api;
		};

		it("shows what the array's get answers at the top level, for the host and for a module", async () => {
			const masks = await twin("top");
			api = await build();
			// Plain JavaScript answers from the get trap alone.
			expect(jsonOf(masks.mask)).toBe('["***"]');
			// The host reads the elements through the node, as it always has.
			expect(answer(() => JSON.stringify(api.masks.mask))).toBe('["***"]');
			// A module the rules do not name reads the same: nothing is refused, so the array's own route answers.
			expect(await api.looker.json("masks.mask")).toBe('["***"]');
		});

		it("shows what the array's get answers under a namespace, for the host and for a module", async () => {
			const masks = await twin("ns");
			api = await build();
			expect(jsonOf(masks.ns)).toBe('{"arr":["***"]}');
			expect(answer(() => JSON.stringify(api.masks.ns))).toBe('{"arr":["***"]}');
			expect(await api.looker.json("masks.ns")).toBe('{"arr":["***"]}');
		});

		it("writes an element the reader is refused as null, and answers the rest from the get", async () => {
			const masks = await twin("denied");
			api = await build(DENY_SECOND);
			// Plain JavaScript knows no rule: both elements answer from the get.
			expect(jsonOf(masks.maskTwo)).toBe('["***","TWO"]');
			// The module the rule names reads the first from the get and the refused second as null.
			expect(await api.looker.json("masks.maskTwo")).toBe('["***",null]');
		});
	}
);

// The long array's guard does not vary by mode, runtime or attribution: no limit and no copy is one property of the
// scan, and it is asked on one config so the whole run does not carry it eight times over.
describe("serializing an array the api holds through the module's own Proxy > one config", () => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async () => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: [] }
		});
		for (const name of ["masks", "looker"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const name of ["masks", "looker"]) await api[name];
		for (const name of ["big", "hollow"]) await api.masks[name];
		return api;
	};

	it("serializes the whole of a long array and all of an empty one for the host", async () => {
		const masks = await twin("long");
		api = await build();
		// Plain JavaScript answers every element, with no limit and no copy.
		expect(elementsOf(jsonOf(masks.big))).toHaveLength(70000);
		expect(jsonOf(masks.hollow)).toBe("[]");
		// The host reads through the node: every element, and none of an empty array.
		const hostBig = elementsOf(answer(() => JSON.stringify(api.masks.big)));
		expect(hostBig).toHaveLength(70000);
		expect(hostBig[0]).toBe(0);
		expect(hostBig[69999]).toBe(69999);
		expect(answer(() => JSON.stringify(api.masks.hollow))).toBe("[]");
	});

	it(
		"serializes the whole of a long array and all of an empty one for a module",
		async () => {
			api = await build();
			// The module reads through the view: every element, and none of an empty array.
			const madeBig = elementsOf(await api.looker.json("masks.big"));
			expect(madeBig).toHaveLength(70000);
			expect(madeBig[0]).toBe(0);
			expect(madeBig[69999]).toBe(69999);
			expect(await api.looker.json("masks.hollow")).toBe("[]");
		},
		// The module view's 70k serialization runs ~10s in a pod and over 30s on CI runners; give it room until
		// its speed is understood (the host twin answers inside 30s).
		120000
	);
});
