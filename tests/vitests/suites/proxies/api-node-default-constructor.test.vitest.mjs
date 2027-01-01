/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-default-constructor.test.vitest.mjs
 *	@Date: 2026-12-01T03:51:20-08:00 (1796125880)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:52-08:00 (1798825612)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A node of a file whose default export is built-in data answers `constructor` as the value does (#1124):
 * a typed array's node reads `Uint8Array`, not `Object`, as its prototype already says; and `__proto__` answers the
 * prototype `Object.getPrototypeOf` does, to the same reader (#1125).
 *
 * @description
 * The fixture's `single/` folder holds one file per kind of value, each the file's default export: a typed array of each
 * kind, a `DataView`, an `ArrayBuffer`, a `Map`, a `Set`, a `Date`, a `RegExp`, an `Error`, each boxed primitive, an array,
 * a plain object, an instance of a class written in the file and an object with no prototype. The host reads each node
 * through `api` and the `reader` module reads it through `self`, in eager and lazy mode, the async and live runtime, with
 * the permission system on (both attributions) and off. Both must answer what the value imported as plain JavaScript
 * answers: its `constructor` and that constructor's name, its prototype, `instanceof` against both, and whether
 * `__proto__` is the prototype `Object.getPrototypeOf` gives.
 * @module tests/vitests/suites/proxies/api-node-default-constructor
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { ask, askProto } from "../../../../api_tests/api_test_api_node_default_constructor/lib/ask.mjs";

const FIXTURE = resolve("api_tests/api_test_api_node_default_constructor");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const PERMISSIONS = [
	{ name: "permissions on, precise", permissions: { mode: "on", policy: "allow", caller: { attribution: "precise" } } },
	{ name: "permissions on, fast", permissions: { mode: "on", policy: "allow", caller: { attribution: "fast" } } },
	{ name: "permissions off", permissions: { mode: "off" } }
];

const configs = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => PERMISSIONS.map((entry) => ({ mode, runtime, ...entry }))));

/** Each fixture file, by the kind of value it exports by default. */
const VALUES = [
	"uint8",
	"uint8c",
	"int8",
	"uint16",
	"int16",
	"uint32",
	"int32",
	"float32",
	"float64",
	"bigint64",
	"biguint64",
	"dataview",
	"buffer",
	"map",
	"set",
	"date",
	"regexp",
	"error",
	"string",
	"number",
	"boolean",
	"bigint",
	"symbol",
	"array",
	"plain",
	"instance",
	"bare"
];

let twins = 0;

/**
 * The value a fixture file exports by default, imported as a module imports it, outside slothlet.
 * @param {string} key - The file's name.
 * @returns {Promise<*>} The value.
 */
async function twin(key) {
	return (await import(`${pathToFileURL(join(FIXTURE, "single", `${key}.mjs`)).href}?plain-twin-${++twins}`)).default;
}

/**
 * Build an instance with the files of single values and the reader mounted as modules of their own, the node asked
 * loaded.
 * @param {object} options - Instance options.
 * @param {string} key - The node the checks touch.
 * @returns {Promise<object>} The api.
 */
async function mount(options, key) {
	const api = await slothlet({ base: join(FIXTURE, "host"), silent: true, ...options });
	for (const name of ["single", "reader"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
	for (const name of ["single", "reader"]) await api[name];
	await api.single[key];
	return api;
}

describe.each(configs)(
	"a node of a file's default data answers constructor as the value does > $mode / $runtime / $name",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		it.each(VALUES)("through api and through self from another module: %s", async (key) => {
			const expected = ask(await twin(key));
			api = await mount({ mode, runtime, permissions }, key);
			expect(ask(api.single[key])).toEqual(expected);
			expect(await api.reader.constructorOf("single", key)).toEqual(expected);
		});

		it.each(VALUES)(
			"__proto__ answers what Object.getPrototypeOf does, through api and through self from another module: %s",
			async (key) => {
				const expected = askProto(await twin(key));
				api = await mount({ mode, runtime, permissions }, key);
				expect(askProto(api.single[key])).toEqual(expected);
				expect(await api.reader.protoOf("single", key)).toEqual(expected);
			}
		);
	}
);
