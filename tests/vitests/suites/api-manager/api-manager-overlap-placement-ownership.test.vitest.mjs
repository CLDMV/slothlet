/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-overlap-placement-ownership.test.vitest.mjs
 *	@Date: 2026-12-23T20:54:36-08:00 (1798088076)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:19:58-08:00 (1798233598)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Overlapping adds: ownership follows who LANDS, not who starts (#2139). Two adds called in one order
 * can land in the other — the second one called finishes loading and places its content first — and the live tree is
 * composed in landing order. The live value and the module a path answers as follow who placed first; when the live
 * one is removed and others had lost the merge to it, the one whose add landed first takes the leaf. Each module's
 * own leaf reads the shared leaf's private member (`_secret`), so the rows also pin the module-private answer under
 * permissions: the module whose content is live at the member's path reads it, the other is refused
 * (docs/PERMISSIONS.md, "Module-private exports").
 *
 * The owner is asked at the leaf and at the folder that holds it, and the two can differ. Only a leaf has one winner: a
 * "container/namespace instead merges children (no single winner)" (docs/API-RULES/API-COLLISION-CONDITIONS.md, O08), so
 * the module whose value stands owns the leaf, while the folder belongs to the last module whose content landed in it, the
 * last on its stack (docs/API-RULES.md, "Ownership Stack").
 * @module tests/vitests/suites/api-manager/api-manager-overlap-placement-ownership
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2139-overlap-placement");
let seq = 0;
const caseDir = (name, files) => {
	const dir = path.join(ROOT, `${++seq}-${name}`);
	for (const [rel, body] of Object.entries(files)) {
		const file = path.join(dir, rel);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, body);
	}
	return dir;
};

/**
 * The module the path answers as: ownership's current owner.
 * @param {object} api - The instance.
 * @param {string} apiPath - The dotted path to read the owner of.
 * @returns {string|null} The current owner's moduleID, or null when nothing owns the path.
 */
function currentOwnerOf(api, apiPath) {
	const first = apiPath.split(".")[0];
	const raw = resolveWrapper(api[first]);
	return raw?.____slothlet?.handlers?.ownership?.getCurrentOwner?.(apiPath)?.moduleID ?? null;
}

/**
 * The path's stack as `id:rank` pairs for a failure message: a `*` marks a shadowed entry, a `!` a merge
 * loss.
 * @param {object} api - The instance.
 * @param {string} apiPath - The dotted path.
 * @returns {string} The dump, or "empty" when nothing is registered at the path.
 */
function stackDump(api, apiPath) {
	const first = apiPath.split(".")[0];
	const raw = resolveWrapper(api[first]);
	const stack = raw?.____slothlet?.handlers?.ownership?.getPathHistory?.(apiPath) ?? [];
	return (
		stack.map((entry) => `${entry.moduleID}:${entry.rank ?? "?"}${entry.shadowedBy ? "*" : ""}${entry.isMergeLoss ? "!" : ""}`).join(",") ||
		"empty"
	);
}

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Start two adds of one directory each, called in the order a then b, and let b land first: both
 * module files park on a global gate until released, so b's content is placed while a's is still
 * waiting. The caller lands a itself with the release this returns.
 * @param {object} api - The instance.
 * @param {object} dir - The case directory holding a/ and b/.
 * @param {string} mountPath - The path both adds mount at.
 * @param {object} [options] - Options both adds share (the ids are "a" and "b").
 * @returns {Promise<{aAdd: Promise<object>, releaseA: Function}>} a's pending add promise and its
 *   gate release.
 */
const overlapAB = async (api, dir, mountPath, options = {}) => {
	let releaseA, releaseB;
	globalThis.__overlapGateA = new Promise((resolve) => (releaseA = resolve));
	globalThis.__overlapGateB = new Promise((resolve) => (releaseB = resolve));
	const aAdd = api.slothlet.api.add(mountPath, path.join(dir, "a"), { id: "a", ...options });
	const bAdd = api.slothlet.api.add(mountPath, path.join(dir, "b"), { id: "b", ...options });
	releaseB();
	await bAdd;
	return { aAdd, releaseA };
};

/** a's add outcome word, once it settles: "resolved", or "rejected" when the add failed. */
const outcomeOf = (aAdd) =>
	aAdd.then(
		() => "resolved",
		() => "rejected"
	);

// (a) Two adds hold h/sub/box.mjs between them; a's add is called first, b's lands first. Each
// module's own leaf (ra.mjs / rb.mjs — files the other never carries, so both survive the merge
// modes; a full replace takes the losing module's own file off the api, where it stays until the
// overriding module is removed) reads the shared leaf's private member, and the host reads the
// shared leaf's public one.
const PRIVATE_FIXTURE = {
	"base/idx.mjs": "export const baseValue = 1;\n",
	"a/h/sub/box.mjs": 'await globalThis.__overlapGateA;\nexport const plain = "a";\nexport const _secret = "secret-a";\n',
	"a/h/sub/ra.mjs":
		'import { self } from "@cldmv/slothlet/runtime";\nexport const read = async () => { try { return (await self.h.sub.box)._secret; } catch (e) { return `DENIED:${e.code ?? e?.message}`; } };\n',
	"b/h/sub/box.mjs": 'await globalThis.__overlapGateB;\nexport const plain = "b";\nexport const _secret = "secret-b";\n',
	"b/h/sub/rb.mjs":
		'import { self } from "@cldmv/slothlet/runtime";\nexport const read = async () => { try { return (await self.h.sub.box)._secret; } catch (e) { return `DENIED:${e.code ?? e?.message}`; } };\n'
};

describe.each(matrix)("overlapping adds: ownership follows who lands ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	const plainOf = async () => {
		const box = mode === "lazy" ? await api.h.sub.box : api.h.sub.box;
		return box.plain;
	};

	it("(a) merge, with permissions on: the private member answers the module that is live at the leaf", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = caseDir("private-overlap", PRIVATE_FIXTURE);
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", rules: [] }
		});
		const { aAdd, releaseA } = await overlapAB(api, dir, "h");
		releaseA();
		expect(await outcomeOf(aAdd)).toBe("resolved");
		// Merge keeps what was placed first: b's leaf is the live one, so b reads its own private
		// member and a is refused b's.
		expect(await plainOf(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("b");
		expect(await api.h.sub.rb.read(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("secret-b");
		expect(await api.h.sub.ra.read(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("DENIED:PERMISSION_DENIED");
		expect(currentOwnerOf(api, "h.sub.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box.plain")}`).toBe("b");
		expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
		if (mode === "eager") {
			// A reload of one id changes nothing: a's re-placed content loses the merge to what was
			// live again, so the leaf, its owner, and the private member all stay b's — a private
			// member answers the module that owns its path (docs/PERMISSIONS.md, "Module-private
			// exports"), and that is still b.
			await api.slothlet.api.reload("a");
			expect(await plainOf(), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("b");
			expect(await api.h.sub.ra.read(), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe(
				"DENIED:PERMISSION_DENIED"
			);
			expect(await api.h.sub.rb.read(), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("secret-b");
			expect(
				currentOwnerOf(api, "h.sub.box.plain"),
				`mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box.plain")}`
			).toBe("b");
			expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("a");
		}
	});

	it.each(["merge-replace", "replace"])(
		"(a) %s: the claim that landed last takes the leaf and its private member over",
		async (collision) => {
			restoreDebugOutput = suppressSlothletDebugOutput();
			const dir = caseDir(`private-overlap-${collision}`, PRIVATE_FIXTURE);
			api = await slothlet({
				base: path.join(dir, "base"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", rules: [] },
				api: { collision: { mode: { api: collision } } }
			});
			const { aAdd, releaseA } = await overlapAB(api, dir, "h");
			releaseA();
			expect(await outcomeOf(aAdd)).toBe("resolved");
			// The claim that landed last is live: a's content took the leaf over, so a reads its own
			// private member. A full replace takes b's own file off the api — it is not refused, it is
			// gone, and it comes back only when a is removed; merge-replace keeps b's file, so b reads
			// the leaf and is refused a's private member.
			expect(await plainOf(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
			expect(currentOwnerOf(api, "h.sub.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box.plain")}`).toBe("a");
			expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
			expect(await api.h.sub.ra.read(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("secret-a");
			if (collision === "replace") {
				expect(api.h.sub.rb, `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBeUndefined();
			} else {
				expect(await api.h.sub.rb.read(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe(
					"DENIED:PERMISSION_DENIED"
				);
			}
		}
	);

	it.each(["skip", "warn", "error"])(
		"(a) %s: the add that landed second is refused whole and the first lander keeps its leaf",
		async (collision) => {
			restoreDebugOutput = suppressSlothletDebugOutput();
			const dir = caseDir(`private-overlap-${collision}`, PRIVATE_FIXTURE);
			api = await slothlet({
				base: path.join(dir, "base"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", rules: [] },
				api: { collision: { mode: { api: collision } } }
			});
			const { aAdd, releaseA } = await overlapAB(api, dir, "h");
			releaseA();
			// a's add found b live at the leaf: skip and warn complete having mounted nothing, error
			// refuses the add outright — either way nothing of a's is mounted, and b's leaf is untouched.
			expect(await outcomeOf(aAdd)).toBe(collision === "error" ? "rejected" : "resolved");
			expect(await plainOf(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("b");
			expect(currentOwnerOf(api, "h.sub.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box.plain")}`).toBe("b");
			expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("b");
			expect(await api.h.sub.rb.read(), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("secret-b");
		}
	);
});

describe.each(matrix)("overlapping adds: the leaf below an unloaded folder ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("(b) merge: the first lander's value stays across a reload of the other id", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = caseDir("lazy-folder-merge", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/h/sub/box.mjs": 'await globalThis.__overlapGateA;\nexport const plain = "a";\n',
			"b/h/sub/box.mjs": 'await globalThis.__overlapGateB;\nexport const plain = "b";\n'
		});
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime, silent: true });
		const { aAdd, releaseA } = await overlapAB(api, dir, "h");
		releaseA();
		await aAdd;
		// b placed first, so b's value is the live one and b owns it; a landed last in the folder that holds it.
		const box = await api.h.sub.box;
		expect(box.plain, `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("b");
		expect(currentOwnerOf(api, "h.sub.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box.plain")}`).toBe("b");
		expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
		// The reload of one id changes nothing: the value and its owner stay b's.
		await api.slothlet.api.reload("a");
		const reloaded = await api.h.sub.box;
		expect(reloaded.plain, `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("b");
		expect(
			currentOwnerOf(api, "h.sub.box.plain"),
			`mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box.plain")}`
		).toBe("b");
		expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("a");
	});

	it("(b) merge-replace: the claim that landed last is live, and a reload changes nothing", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = caseDir("lazy-folder-merge-replace", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/h/sub/box.mjs": 'await globalThis.__overlapGateA;\nexport const plain = "a";\n',
			"b/h/sub/box.mjs": 'await globalThis.__overlapGateB;\nexport const plain = "b";\n'
		});
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { api: "merge-replace" } } }
		});
		const { aAdd, releaseA } = await overlapAB(api, dir, "h");
		releaseA();
		await aAdd;
		// a's claim landed last, so a's value is live and a is who the path answers as.
		const box = await api.h.sub.box;
		expect(box.plain, `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
		expect(currentOwnerOf(api, "h.sub.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box.plain")}`).toBe("a");
		expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.sub.box")}`).toBe("a");
		await api.slothlet.api.reload("a");
		const reloaded = await api.h.sub.box;
		expect(reloaded.plain, `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("a");
		expect(
			currentOwnerOf(api, "h.sub.box.plain"),
			`mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box.plain")}`
		).toBe("a");
		expect(currentOwnerOf(api, "h.sub.box"), `mode ${mode} runtime ${runtime} after reload: ${stackDump(api, "h.sub.box")}`).toBe("a");
	});
});

describe.each(matrix)("overlapping adds: removing the live one ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("(c) merge: the first of the members that lost takes the leaf when the live one is removed", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = caseDir("remove-live-overlap", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/h/box.mjs": 'await globalThis.__overlapGateA;\nexport const plain = "a";\n',
			"b/h/box.mjs": 'await globalThis.__overlapGateB;\nexport const plain = "b";\n',
			"c/h/box.mjs": 'await globalThis.__overlapGateC;\nexport const plain = "c";\n'
		});
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime, silent: true });
		let releaseA, releaseB, releaseC;
		globalThis.__overlapGateA = new Promise((resolve) => (releaseA = resolve));
		globalThis.__overlapGateB = new Promise((resolve) => (releaseB = resolve));
		globalThis.__overlapGateC = new Promise((resolve) => (releaseC = resolve));
		const aAdd = api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		const bAdd = api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		const cAdd = api.slothlet.api.add("h", path.join(dir, "c"), { id: "c" });
		releaseB();
		await bAdd;
		releaseA();
		await aAdd;
		releaseC();
		await cAdd;
		// Landing order b, a, c: b placed first and is live; a and c lost the merge to it.
		const box = await api.h.box;
		expect(box.plain, `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.box")}`).toBe("b");
		// The owner assert is last on purpose: the rows above it say what the leaf and its stack answer
		// first, so a red owner assert reads against answers already on record.
		expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.box.plain")}`).toBe("b");
		expect(currentOwnerOf(api, "h.box"), `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.box")}`).toBe("c");
		// Removing the live one: a and c both lost the merge to it. a comes before c, by start and by
		// landing, so a's member takes the freed leaf. The removal takes nothing from c at h.box.
		await api.slothlet.api.remove("b");
		const after = await api.h.box;
		expect(after.plain, `mode ${mode} runtime ${runtime} after remove: ${stackDump(api, "h.box")}`).toBe("a");
		expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} runtime ${runtime} after remove: ${stackDump(api, "h.box.plain")}`).toBe("a");
		expect(currentOwnerOf(api, "h.box"), `mode ${mode} runtime ${runtime} after remove: ${stackDump(api, "h.box")}`).toBe("c");
	});
});

describe.each(matrix)("one id at two mounts: the re-add takes its own landing number ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("(d) merge-replace: a re-added at the mount it was removed from is live there again", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = caseDir("two-mounts-re-add", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/h/box.mjs": 'export const plain = "a";\n',
			"a/g/box.mjs": 'export const plain = "a";\n',
			"b/h/box.mjs": 'export const plain = "b";\n'
		});
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { api: "merge-replace" } } }
		});
		await api.slothlet.api.add("g", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		// b's claim at h landed after a's, so b is live at h.
		const before = await api.h.box;
		expect(before.plain, `mode ${mode} runtime ${runtime}: ${stackDump(api, "h.box")}`).toBe("b");
		// a stays mounted at g, so its id keeps its record; the re-add at h is a new mount of its own
		// and takes a landing number of its own, above b's.
		await api.slothlet.api.remove("h", "a");
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		const after = await api.h.box;
		expect(after.plain, `mode ${mode} runtime ${runtime} after re-add: ${stackDump(api, "h.box")}`).toBe("a");
		expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} runtime ${runtime} after re-add: ${stackDump(api, "h.box.plain")}`).toBe("a");
		expect(currentOwnerOf(api, "h.box"), `mode ${mode} runtime ${runtime} after re-add: ${stackDump(api, "h.box")}`).toBe("a");
		// The g mount never went away: a's member there is untouched.
		const atG = await api.g.box;
		expect(atG.plain, `mode ${mode} runtime ${runtime} at g: ${stackDump(api, "g.box")}`).toBe("a");
	});
});
