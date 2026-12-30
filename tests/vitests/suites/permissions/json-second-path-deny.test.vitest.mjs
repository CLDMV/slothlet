/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/json-second-path-deny.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T15:10:37-08:00 (1798672237)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a rule denies of a node the host assigned at a second path is left out of the JSON the
 * node's holder serializes, as the direct read of it through the second path is refused (#1952).
 *
 * @description
 * Fixture `api_test_1952_json_second_path`: `data` exports two objects, `box` and `plain`; `plain` holds `a`. The
 * host assigns `api.data.box.p = api.data.plain`, and a rule denies `reader.**` the member `data.plain.a`. The
 * reader's direct read `self.data.box.p.a` is refused with `PERMISSION_DENIED`; `JSON.stringify(self.data.box)`
 * answered `{"own":1,"p":{"a":1,"b":2}}`, including the denied member — the JSON decides the members of the node's
 * data at the path it was reached through (`data.box.p.a`), where no rule answers, while the direct read decides
 * them at the node's own path (`data.plain.a`), where the deny does. Expected: the JSON leaves `a` out, answering
 * `{"own":1,"p":{"b":2}}`, the same members the direct reads allow. Eager only for the JSON rows: on lazy, the
 * serialization of a node the host assigned throws the circular `TypeError` before any member is decided
 * (observed on next at 561684626; a separate defect, not this one). Async and live.
 * @module tests/vitests/suites/permissions/json-second-path-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = resolve("api_tests/api_test_1952_json_second_path/api");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const configs = MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));
const eagerConfigs = configs.filter(({ mode }) => mode === "eager");

describe.each(configs)("a denied member of a node assigned at a second path (#1952) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the instance under the deny and make the host's assignment of the second path.
	 * @returns {Promise<object>} The api.
	 */
	const build = async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "reader.**", target: "data.plain.a", effect: "deny" }]
			}
		});
		api.data.box.p = api.data.plain;
		return api;
	};

	it("the direct read of the denied member through the second path is refused", async () => {
		await build();
		expect(await api.reader.read()).toBe("PERMISSION_DENIED");
	});
});

describe.each(eagerConfigs)("the JSON of the holder leaves the denied member out (#1952) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the instance under the deny and make the host's assignment of the second path.
	 * @returns {Promise<object>} The api.
	 */
	const build = async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "reader.**", target: "data.plain.a", effect: "deny" }]
			}
		});
		api.data.box.p = api.data.plain;
		return api;
	};

	it("the JSON of the holder answers the members the direct reads allow", async () => {
		await build();
		expect(JSON.parse(await api.reader.json())).toEqual({ own: 1, p: { b: 2 } });
	});

	it("the JSON of the node itself answers the members the direct reads allow", async () => {
		await build();
		expect(JSON.parse(await api.reader.jsonPlain())).toEqual({ b: 2 });
	});
});
