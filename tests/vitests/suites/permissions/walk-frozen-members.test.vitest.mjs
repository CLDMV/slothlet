/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/walk-frozen-members.test.vitest.mjs
 *	@Date: 2026-12-27T17:28:32-08:00 (1798421312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T17:28:32-08:00 (1798421312)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A frozen value the reader is denied, or a denied member of one, is in nothing the reader serializes,
 * lists, spreads, clones or inspects: outside a run, in a run, and in runs nested in it. Printing a frozen value after a
 * run has written beside it shows the reader what printing it outside a run shows (docs/PERMISSIONS.md, "Read-Level
 * Gating").
 */
import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_walk_frozen");
const matrix = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const attribution of ["precise", "fast"]) matrix.push({ mode, runtime, attribution });
const deny = (target) => ({ caller: "reader.**", target, effect: "deny" });
const denied = [
	"owner.vault",
	"owner.vault.**",
	"owner.box.sealed",
	"owner.box.sealed.**",
	"owner.mixed.secret",
	"owner.list.0",
	"owner.holder.secret",
	"owner.deep.inner.secret",
	"owner.loose.secret",
	"owner.written.secret",
	"owner.planted.frozen.secret",
	"owner.planted.loose.secret"
];
const SECRETS = /S-(object|array|instance|nested|member|element|mixed-instance|deep|loose|written)\b/g;

describe.each(matrix)("denied frozen values in a reader's forms ($mode, $runtime, $attribution)", ({ mode, runtime, attribution }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async () => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "deny",
				caller: { attribution },
				rules: [
					{ caller: "**", target: "**:read", effect: "allow" },
					{ caller: "**", target: "**:call", effect: "allow" },
					{ caller: "owner.**", target: "**", effect: "allow" },
					...denied.map(deny)
				]
			}
		});
		for (const id of ["owner", "reader"]) {
			await api.slothlet.api.add(id, join(FIXTURE, id), { id });
			await api[id];
		}
	};
	const shown = async (where, found) => {
		const out = await api.reader.render();
		for (const [form, text] of Object.entries(out))
			for (const secret of text.match(SECRETS) ?? []) found.add(`${where} | ${form} | ${secret}`);
		return out;
	};
	const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
	const DEPTHS = ["outside a run", "in a run", "in a nested run", "three runs deep"];
	/**
	 * Run a callback at a depth of nested runs, each run on the way making its own writes first.
	 * @param {number} depth - How many runs to nest.
	 * @param {Array<Function>} writes - What each run on the way does, outermost first.
	 * @param {Function} body - The callback made at the depth.
	 * @returns {Promise<*>} The callback's answer.
	 */
	const atDepth = async (depth, writes, body) => {
		if (depth === 0) return body();
		const [write, ...rest] = writes;
		return scope(async () => {
			await write?.();
			return atDepth(depth - 1, rest, body);
		});
	};

	it.each(DEPTHS.map((where, depth) => [where, depth]))("serializes and lists nothing denied, %s", async (where, depth) => {
		await load();
		const found = new Set();
		const out = await atDepth(depth, [], () => shown(where, found));
		// The row reads something: the allowed members are there.
		expect(out["owner json"], where).toContain("OK-box");
		expect([...found]).toEqual([]);
	});

	it.each(DEPTHS.map((where, depth) => [where, depth]))(
		"printing each denied frozen value, with a member written in each run, shows what it shows outside a run, %s",
		async (where, depth) => {
			await load();
			const paths = ["vault.object", "vault.array", "vault.instance", "box.sealed", "deep", "deep.inner", "holder", "list", "mixed"];
			const writes = [
				async () => {
					await api.owner.touch("one");
					await api.owner.writeFrozen();
					await api.owner.plant();
				},
				() => api.owner.touch("two"),
				() => api.owner.touch("three")
			];
			const found = new Set();
			await atDepth(depth, writes, async () => {
				const out = await api.reader.render();
				for (const path of paths) {
					const form = `owner.${path} inspect`;
					for (const secret of out[form].match(SECRETS) ?? []) found.add(`${where} | ${form} | ${secret}`);
				}
			});
			expect([...found]).toEqual([]);
		},
		// These rows walk and serialize every denied frozen value at each run depth: the CI runner takes
		// them past the global 30s wall under full-shard load (the pod runs them in ~3s), so they carry an
		// explicit per-row timeout instead of the global one (user sign-off, 2026-12-29).
		120000
	);
});
