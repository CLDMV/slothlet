/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-kept-node-read.test.vitest.mjs
 *	@Date: 2026-12-21T03:10:48-08:00 (1797851448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T16:32:32-08:00 (1798072352)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reads a module makes through a node it kept, and the host's reads of the same node, under a read deny.
 *
 * @description
 * A module that awaits a class-instance node once and keeps it is refused every read of a primitive member through it
 * (`node.**:read` denied), not only the first. The host's read of the same members is answered as the plain instance
 * answers it: `_tok`, `str` and `map` read as they are, in eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/instance-member-kept-node-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeHolder } from "../../../../api_tests/api_test_instance_member_kept_read/lib/holder.mjs";

const BASE = resolve("api_tests/api_test_instance_member_kept_read/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NODES = ["ns", "proxied"];

describe.each(CONFIGS)("a node a module kept and the host's reads of it under a read deny ($mode, $runtime)", ({ mode, runtime }) => {
	const apis = [];
	afterEach(async () => {
		while (apis.length)
			await apis
				.pop()
				.shutdown()
				.catch(() => {});
	});

	/**
	 * Boot the fixture with the module denied every read below the node.
	 * @param {string} name - The node's name.
	 * @param {object} [privacy] - Permission settings added to the rule.
	 * @returns {Promise<object>} The api.
	 */
	async function boot(name, privacy = {}) {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: `${name}.**:read`, effect: "deny" }], ...privacy }
		});
		apis.push(api);
		return api;
	}

	it.each(NODES)("%s: every read the module makes through the node it kept is refused", async (name) => {
		const api = await boot(name);
		expect(await api.user.keptReads(name, "str", 3)).toEqual(["SlothletError", "SlothletError", "SlothletError"]);
		expect(await api.user.keptReads(name, "map", 3)).toEqual(["SlothletError", "SlothletError", "SlothletError"]);
	});

	it.each(NODES)("%s: the host, allowed private members, reads one as the plain instance gives it", async (name) => {
		const api = await boot(name, { private: { host: "allow" } });
		const node = await api[name];
		expect(makeHolder()._tok).toBe("T");
		expect(node._tok).toBe("T");
		expect(node._tok).toBe("T");
	});

	it.each(NODES)("%s: the host reads a primitive and a Map member as the plain instance gives them", async (name) => {
		const api = await boot(name);
		const node = await api[name];
		const plain = makeHolder();
		expect(node.str).toBe(plain.str);
		expect(node.str).toBe(plain.str);
		expect(node.map).toBeInstanceOf(Map);
		expect(node.map.get("k")).toBe(plain.map.get("k"));
	});
});
