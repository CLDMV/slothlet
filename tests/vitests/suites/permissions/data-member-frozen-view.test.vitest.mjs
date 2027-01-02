/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-frozen-view.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:35-08:00 (1798825535)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A frozen member's view is its reader's, the owner keeps the object itself, and a plain prototype of an
 * owner export answers as a member of the holder does.
 *
 * @description
 * Fixture `api_test_data_member_reads`: the owner exports a frozen holder, an unfrozen one, and a frozen holder whose
 * prototype is a plain object; `reader` reads them through `self` with no write rule; `writer` holds a `:write` rule
 * for the owner's subtree.
 *
 * A frozen member's view is held to the module that read it as well as to the one executing, so a bound built-in the
 * reader hands to the owner or to the writer — which has no frame of the reader's — writes nothing, and the reader's
 * view handed to the writer is refused like the open member's is. The owner keeps the object itself for a member it
 * holds fixed, so the platform's own functions that need the object (`TextDecoder`, `crypto`, `fs.write`) and
 * `util.types` work for it as its direct reference does; the writer is handed a view, because a grant can be revoked,
 * so native code refuses it and `util.types` answers as it answers a view. A plain object a holder's prototype is,
 * and the open object a frozen prototype holds, are the owner's data reached at the holder's path: a reader without
 * the write is refused a change to either, and reads them. Reading `__proto__` through a frozen holder answers what
 * `Object.getPrototypeOf` answers.
 *
 * @module tests/vitests/suites/permissions/data-member-frozen-view
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_member_reads");

/** Grants the writer every write in the owner's subtree, and opens the realm the modules share. */
const RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" }
	// The realm the modules share is made inside the calls that need it: a rule naming the capability opens it for
];

/** The refusal a change a reader without the write may not make is answered with. */
const REFUSED = { error: "LOOSE_SET_NOT_OWNED" };

/** The refusal native code answers a view it is handed with (a `TypeError`, reported as Node answers it). */
const NATIVE_REFUSED = { error: "ERR_INVALID_ARG_TYPE" };

describe.each(getMatrixConfigs({}))(
	"data member reads: a frozen member's view and its holder's prototype > Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Load the base, `owner`, `reader` and `writer`.
		 * @param {object} [permissions=RULES] - The permission settings.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(permissions = { permissions: { rules: RULES } }) {
			api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, ...permissions });
			await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
			await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"), { id: "reader" });
			await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
			return api;
		}

		it("refuses a bound built-in the reader hands to the owner or to the writer", async () => {
			await load();
			const before = await api.owner.deepState();
			const report = await api.reader.deputy();
			expect(report).toEqual({
				boundWriter: REFUSED,
				boundOwner: REFUSED,
				boundOpenWriter: REFUSED,
				giveToWriter: REFUSED,
				giveToOwner: REFUSED
			});
			expect(await api.owner.deepState()).toEqual(before);
		});

		it("refuses the reader's frozen view handed to the writer to write through", async () => {
			await load();
			const before = await api.owner.deepState();
			expect(await api.reader.frozenToWriter()).toEqual(REFUSED);
			// The writer's own method writing a member into what it is handed is refused the same way.
			expect(await api.reader.frozenMapToWriter()).toEqual(REFUSED);
			expect(await api.owner.deepState()).toEqual(before);
		});

		it("hands the owner the object itself, so the platform's own functions work for it", async () => {
			await load();
			expect(await api.owner.nativeDecode()).toEqual({ value: "\u0000\u0000\u0000\u0000" });
			expect(await api.owner.nativeHash()).toEqual({ value: expect.stringMatching(/^[0-9a-f]{6}$/u) });
			expect(await api.owner.nativeFsWrite()).toEqual({ value: "ok" });
			expect(await api.owner.nativeTypes()).toEqual({ value: "true/true" });
		});

		it("hands the writer a view of a frozen member, so native code refuses it and the classifiers answer a view", async () => {
			await load();
			const before = await api.owner.deepState();
			expect(await api.writer.nativeDecode()).toEqual(NATIVE_REFUSED);
			expect(await api.writer.nativeHash()).toEqual(NATIVE_REFUSED);
			expect(await api.writer.nativeFsWrite()).toEqual(NATIVE_REFUSED);
			expect(await api.writer.nativeTypes()).toEqual({ value: "false/false" });
			expect(await api.owner.deepState()).toEqual(before);
		});

		it("hands a reader without the write a view, so native code refuses it and the classifiers answer a view", async () => {
			await load();
			const before = await api.owner.deepState();
			expect(await api.reader.nativeDecode()).toEqual(NATIVE_REFUSED);
			expect(await api.reader.nativeHash()).toEqual(NATIVE_REFUSED);
			expect(await api.reader.nativeFsWrite()).toEqual(NATIVE_REFUSED);
			expect(await api.reader.nativeTypes()).toEqual({ value: "false/false" });
			expect(await api.owner.deepState()).toEqual(before);
		});

		it("answers `__proto__` through a frozen holder as `Object.getPrototypeOf` does", async () => {
			await load();
			const dunder = await api.reader.protoDunder();
			const lookup = await api.reader.protoGetPrototypeOf();
			// Both answer, and answer the same object.
			expect(dunder.error).toBeUndefined();
			expect(lookup.error).toBeUndefined();
			expect(await api.reader.protoDunderSame()).toEqual({ value: true });
			// A change through the `__proto__` read is refused as a change through the prototype read is.
			const before = await api.owner.deepState();
			expect(await api.reader.protoDunderSet()).toEqual(REFUSED);
			expect(await api.owner.deepState()).toEqual(before);
		});
	}
);
