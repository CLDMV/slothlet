/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-structure-close-kept.test.vitest.mjs
 *	@Date: 2026-12-20T16:53:49-08:00 (1797814429)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:26:34-08:00 (1797816394)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The write rules a loaded node applies reach a change a module makes through a reference it kept from
 * before the node loaded: a module a rule denies closing the node, or defining a non-configurable member on it, is
 * refused with `PERMISSION_DENIED` — the answer a direct close gives — not with the structure refusal, and the
 * descriptor the definition names is not read before the caller is checked.
 * @module tests/vitests/suites/permissions/permissions-structure-close-kept
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothletInstance from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_kept_close");
const RUNTIMES = ["async", "live"];
const DENY = { rules: [{ caller: "closer.**", target: "vault.**", effect: "deny" }] };

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): this file's own code runs in the host, and
 * under vitest vite transforms it, so it cannot be verified as the host's own source and provenance would refuse it.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

describe.each(RUNTIMES)("a denied module closes a node through a kept reference (lazy, $runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each([
		["Object.freeze", "freeze"],
		["Object.seal", "seal"],
		["Object.preventExtensions", "preventExtensions"]
	])("%s of the kept folder is PERMISSION_DENIED, as a direct close is", async (_name, kind) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true, permissions: DENY });
		await api.closer.keepTarget("folder");
		await api.vault;
		expect(await api.closer.closeKept(kind)).toBe("PERMISSION_DENIED");
		expect(await api.closer.closeDirect(kind, "folder")).toBe("PERMISSION_DENIED");
		expect(Object.isExtensible(api.vault)).toBe(true);
	});

	it.each([
		["with configurable named false", { value: 5, writable: true, enumerable: true, configurable: false }],
		["with configurable left out", { value: 5, writable: true, enumerable: true }]
	])("a non-configurable definition on the kept folder is PERMISSION_DENIED %s", async (_name, descriptor) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true, permissions: DENY });
		await api.closer.keepTarget("folder");
		await api.vault;
		expect(await api.closer.defineKept(descriptor)).toBe("PERMISSION_DENIED");
		expect("fixed" in api.vault).toBe(false);
	});
});
