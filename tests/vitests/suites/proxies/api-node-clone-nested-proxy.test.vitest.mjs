/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-clone-nested-proxy.test.vitest.mjs
 *	@Date: 2026-11-30T08:17:24-08:00 (1796055444)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:46-08:00 (1798581166)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The platform's cloning functions refuse a module's Proxy held inside an exported object (#1096).
 * @description
 * `structuredClone` and `v8.serialize` refuse a Proxy wherever it sits in the value. An exported object holding one,
 * read through the api or by another module through `self`, gives the same refusal. A plain object, and an error whose
 * cause another module reads through `self`, still clone as they do on the module's own values.
 * @module tests/vitests/suites/proxies/api-node-clone-nested-proxy
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import v8 from "node:v8";
import slothlet from "@cldmv/slothlet";

const ROOT = resolve("api_tests/api_test_clone_nested_proxy");

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "permissions on", permissions: { policy: "allow" } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

let twins = 0;

/**
 * The owner's file imported as a plain module.
 * @returns {Promise<object>} Its namespace.
 */
const plainOwner = () => import(`${pathToFileURL(join(ROOT, "owner", "owner.mjs")).href}?twin=${twins++}`);

/**
 * What a cloning function gives for a value: the copy, or the name of the error thrown.
 * @param {function(*): *} clone - The function.
 * @param {*} value - The value.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
const outcome = (clone, value) => {
	try {
		return { copy: clone(value) };
	} catch (error) {
		return { error: error.name };
	}
};

/**
 * The parts of a cloned error that compare across realms: its name, message and cause.
 * @param {{copy: *}|{error: string}} result - A clone's outcome.
 * @returns {object} The comparable form.
 */
const errorShape = (result) =>
	"copy" in result ? { name: result.copy.name, message: result.copy.message, cause: result.copy.cause } : result;

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("cloning a Proxy nested in an exported object ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	const mount = async () => {
		api = await slothlet({ base: join(ROOT, "host"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		for (const name of ["owner", "reader"]) await api.slothlet.api.add(name, join(ROOT, name), { id: name });
		await api.owner;
		await api.reader;
	};

	it("structuredClone and v8.serialize of the object read through the api refuse it, as on the module's own", async () => {
		await mount();
		const twin = await plainOwner();
		expect(outcome(structuredClone, api.owner.box)).toEqual(outcome(structuredClone, twin.box));
		expect(outcome(v8.serialize, api.owner.box).error).toBe(outcome(v8.serialize, twin.box).error);
		expect(outcome(structuredClone, twin.box)).toHaveProperty("error");
	});

	it("another module cloning it through self is refused too", async () => {
		await mount();
		const twin = await plainOwner();
		expect(await api.reader.cloneOf("box")).toEqual(outcome(structuredClone, twin.box));
	});

	it.each(["deep", "mapped", "proxied"])("a Proxy deeper in %s is refused, from the host and through self", async (key) => {
		await mount();
		const twin = await plainOwner();
		const plain = outcome(structuredClone, twin[key]);
		expect(plain).toHaveProperty("error");
		expect(outcome(structuredClone, api.owner[key])).toEqual(plain);
		expect(await api.reader.cloneOf(key)).toEqual(plain);
	});

	it("a plain object, and an error's cause read through self, still clone", async () => {
		await mount();
		const twin = await plainOwner();
		expect(outcome(structuredClone, api.owner.plain)).toEqual(outcome(structuredClone, twin.plain));
		expect(await api.reader.cloneOf("plain")).toEqual(outcome(structuredClone, twin.plain));
		expect(errorShape(await api.reader.cloneOf("failure"))).toEqual(errorShape(outcome(structuredClone, twin.failure)));
	});
});
