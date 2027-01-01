/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/member-tojson-own-rights.test.vitest.mjs
 *	@Date: 2026-12-26T10:49:31-08:00 (1798310971)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:51-08:00 (1798825551)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whose rights a `toJSON` on a member of a module's data runs under (#2442).
 * @description
 * A module serializing another module's object must not give the member's `toJSON` the reader's rights: the code
 * belongs to the module that defines it (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller").
 * An array element's `toJSON` already runs as its own module; an object member's, and one reached by name or on a
 * value of its own, run the same way, so the owner's value comes through and the reader is never refused for the
 * member's own read.
 * @module tests/vitests/suites/permissions/member-tojson-own-rights
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = resolve("api_tests/api_test_2442_member_tojson");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Load the root module and mount `owner`, `reader` and `vault`, with the reader denied the vault.
 * @param {object} config - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function mount(config) {
	const loaded = await slothlet({
		base: join(ROOT, "host"),
		silent: true,
		permissions: {
			policy: "allow",
			rules: [{ caller: "reader.**", target: "vault.**", effect: "deny" }]
		},
		...config
	});
	await loaded.slothlet.api.add("owner", join(ROOT, "owner"), { id: "owner" });
	await loaded.slothlet.api.add("reader", join(ROOT, "reader"), { id: "reader" });
	await loaded.slothlet.api.add("vault", join(ROOT, "vault"), { id: "vault" });
	await loaded.owner;
	await loaded.reader;
	await loaded.vault;
	return loaded;
}

describe.each(matrix)("a member's toJSON runs as its own module (#2442) ($mode, $runtime)", ({ mode, runtime }) => {
	it("an object member's toJSON reads as its owner, not as the reader", async () => {
		api = await mount({ mode, runtime });
		const { text } = await api.reader.member();
		expect(text).toBe('{"m":"OWNER-SECRET"}');
	});

	it("an array element's toJSON reads as its owner", async () => {
		api = await mount({ mode, runtime });
		const { text } = await api.reader.element();
		expect(text).toBe('["OWNER-SECRET"]');
	});

	it("a value with its own toJSON reads as its owner", async () => {
		api = await mount({ mode, runtime });
		const { text } = await api.reader.ownToJSON();
		expect(text).toBe('"OWNER-SECRET"');
	});

	it("the member's toJSON called by name reads as its owner", async () => {
		api = await mount({ mode, runtime });
		const { text } = await api.reader.callMemberToJSON();
		expect(text).toBe('"OWNER-SECRET"');
	});
});
