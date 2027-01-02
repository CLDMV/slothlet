/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-clone-module-proxy.test.vitest.mjs
 *	@Date: 2026-11-30T05:39:37-08:00 (1796045977)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:51-08:00 (1798825611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The platform's cloning functions refuse a module's own Proxy read through the api, as they refuse it on
 * the module's own export (#1095).
 * @description
 * `structuredClone` cannot clone a Proxy: plain JS throws `DataCloneError` for one. A file whose default export is a
 * Proxy, read through the api, gives the same error in every mode, runtime and permission setting. A plain exported
 * object still clones.
 * @module tests/vitests/suites/proxies/api-node-clone-module-proxy
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_clone_module_proxy/api");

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
 * A fresh copy of one of the fixture's files, imported as a plain module.
 * @param {string} file - The file name.
 * @returns {Promise<object>} Its namespace.
 */
const plainModule = (file) => import(`${pathToFileURL(join(API, file)).href}?twin=${twins++}`);

/**
 * What cloning a value gives: the copy, or the name of the error thrown.
 * @param {*} value - The value.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
const cloneOutcome = (value) => {
	try {
		return { copy: structuredClone(value) };
	} catch (error) {
		return { error: error.name };
	}
};

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("structuredClone of a module's Proxy ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	const load = async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		if (mode === "lazy") {
			await api.prox;
			await api.holder;
		}
	};

	it("a default export that is a Proxy is refused, as the module's own export is", async () => {
		await load();
		const plain = cloneOutcome((await plainModule("prox.mjs")).default);
		expect(plain).toEqual({ error: "DataCloneError" });
		expect(cloneOutcome(api.prox)).toEqual(plain);
	});

	it("a plain exported object is still copied", async () => {
		await load();
		const twin = await plainModule("holder.mjs");
		expect(cloneOutcome(api.holder.plain)).toEqual(cloneOutcome(twin.plain));
	});
});
