/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/listing-stack-reads.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T14:03:36-08:00 (1796767416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A listing reads the stack once for its redaction, not once per key (#744, #774).
 *
 * @description
 * With read gating on, every key a listing withholds is decided by a read gate, and each gate resolved
 * who is listing on its own — one definer read per key, on the live runtime, wherever the listing runs
 * with no call to name its caller. The listing is one access: its first gate resolves who is making it,
 * and every later one takes that answer — within the one trap call the stack is synchronous and
 * unchanged, so the reused identity is the one a fresh resolution would give. The reads are counted by
 * slothlet's own count of the stacks it reads (`stackReadCount`).
 *
 * The counts are pinned on Node, in the live runtime, where the definer read runs: `Reflect.ownKeys`
 * gates through its redaction alone, and `Object.keys` adds one descriptor read per key, which is not
 * the listing's access and stays its own read. A further row lists from inside two modules' calls,
 * one of them refused the members, and each listing is redacted by its own caller, in either order.
 *
 * Fixture: `api_tests/api_test_listing_stack_reads` (`big`, a flat object of 40 scalar members).
 *
 * @module tests/vitests/suites/permissions/listing-stack-reads
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { stackReadCount } from "#helpers/stack-read";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_listing_stack_reads");

const MEMBERS = 40;

describe("listing stack reads (#744, #774) > live runtime, permissions on", () => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture instance with read gating on.
	 * @returns {Promise<object>} The api.
	 */
	async function boot() {
		api = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "live",
			silent: true,
			permissions: { policy: "allow" }
		});
		return api;
	}

	/**
	 * Count the stack reads one listing of the node makes, after warming the path (the first listing of
	 * a path resolves what later listings reuse).
	 * @param {object} node - The node listed.
	 * @param {Function} op - The listing operation.
	 * @returns {number} The reads the last listing made.
	 */
	function readsFor(node, op) {
		op(node);
		const before = stackReadCount();
		op(node);
		return stackReadCount() - before;
	}

	it("a listing's redaction reads the stack once for the listing, not once per key", async () => {
		await boot();
		// Reflect.ownKeys decides its keys through the redaction alone: one access for the listing, so
		// the definer read its gates pay is paid once at most — the keys' gates take the answer (40
		// definer reads before, one per key).
		expect(readsFor(api.big.flat, (node) => Reflect.ownKeys(node).length)).toBe(0);
	});

	it("a listing's redaction and its per-key descriptor reads are the only reads left", async () => {
		await boot();
		// Object.keys makes the redaction pass and one descriptor read per key; the descriptor read is
		// not the listing's access and stays its own (80 reads before, two per key).
		expect(readsFor(api.big.flat, (node) => Object.keys(node).length)).toBe(MEMBERS);
	});

	it("a listing inside one module's call redacts by that module's own rules, in either order", async () => {
		// The rules refuse `denied` the members of `big.flat` and leave `allowed` everything of it. Each
		// module lists the node inside its own call, and each listing is redacted by its own caller: the
		// access one listing resolved is not the answer of the next, whichever of the two listed first.
		const options = {
			base: ROOT,
			mode: "eager",
			runtime: "live",
			silent: true,
			permissions: {
				policy: "allow",
				rules: [{ caller: "denied.**", target: "big.flat.**", effect: "deny" }]
			}
		};
		api = await slothlet(options);
		expect(await api.denied.list()).toEqual([]);
		expect(await api.allowed.list()).toHaveLength(MEMBERS);
		await api.shutdown();
		api = await slothlet(options);
		expect(await api.allowed.list()).toHaveLength(MEMBERS);
		expect(await api.denied.list()).toEqual([]);
	});
});
