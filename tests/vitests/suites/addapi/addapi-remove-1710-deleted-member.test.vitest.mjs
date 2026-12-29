/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-remove-1710-deleted-member.test.vitest.mjs
 *	@Date: 2026-12-21T07:56:12-08:00 (1797868572)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T08:04:48-08:00 (1797869088)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host delete is an absent entry on the ownership stack (#1710).
 *
 * @description
 * The host deletes a member (`delete api.pair.second`, the base module's export). A module is then added at
 * that member's path, which stacks its share over what the path's ownership entries recorded. Removing that
 * module must leave the member as the host left it — absent — instead of restoring the retired entries below
 * the delete: the delete recorded an absent entry (a tombstone) on the path's stack, and stack order decides.
 * A host write-back or a re-add registers above the tombstone and stays when what stacks over it is removed;
 * a delete of a container covers the paths under it; and a reload replays the host's deletes the way it keeps
 * the host's writes, so the member stays absent through one.
 *
 * The contrasts pin the behaviour the tombstone must keep: a member the host did NOT delete comes back as the
 * base's own value when the module added over it is removed; a delete a permission refused leaves the member in
 * place, so the remove restores it as usual; and a delete a run made stays in the run, so the instance's member
 * is untouched.
 *
 * Runs across eager/lazy × async/live × permissions off/on × merge/replace collision.
 *
 * @module tests/vitests/suites/addapi/addapi-remove-1710-deleted-member
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

// Instance creation plus a delete, an add and a remove can exceed the default hook/test timeout on a
// loaded machine.
vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fixture folder, created next to this test file and removed after the run. The base holds the namespace
// whose member the host deletes, a root file whose default export makes the api itself callable (the issue's
// second repro), and a module whose code deletes the member so a permission rule can refuse it.
const testDir = path.join(__dirname, "temp-1710-tombstone");
const baseDir = path.join(testDir, "base");

beforeAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(baseDir, { recursive: true });
	await fs.writeFile(
		path.join(baseDir, "pair.mjs"),
		'export function first() {\n\treturn "first";\n}\nexport function second() {\n\treturn "second";\n}\nexport const word = "w";\n'
	);
	await fs.writeFile(path.join(baseDir, "solo.mjs"), 'export default function solo() {\n\treturn "solo";\n}\n');
	await fs.writeFile(
		path.join(baseDir, "remover.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\n\nexport function removeSecond() {\n\tdelete self.pair.second;\n\treturn "removed";\n}\n'
	);
	// A module whose code creates a member beside its own paths, for the runtime-created rows (finding 4).
	await fs.writeFile(
		path.join(baseDir, "maker.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\n\nexport function makeMemo() {\n\tself.pair.memo = () => "memo";\n\treturn "made";\n}\n'
	);
});

afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

// The full row matrix: eager/lazy × async/live × permissions off/on × merge/replace.
const MATRIX = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of [false, true]) {
			for (const collision of ["merge", "replace"]) {
				MATRIX.push({
					name: `${mode.toUpperCase()}_${runtime.toUpperCase()}_${permissions ? "PERM" : "NOPERM"}_${collision.toUpperCase()}`,
					mode,
					runtime,
					permissions,
					collision
				});
			}
		}
	}
}

for (const { name, mode, runtime, permissions, collision } of MATRIX) {
	describe(`A host delete is a tombstone on the ownership stack (#1710) > ${name}`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Create an instance with this suite's matrix config and every mutation enabled.
		 * @param {Array<object>} [rules=[]] - Permission rules for the permissions-on configs.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance(rules = [], config = {}) {
			return slothlet({
				mode,
				runtime,
				base: baseDir,
				silent: true,
				...(permissions ? { permissions: { mode: "on", policy: "allow", rules } } : {}),
				diagnostics: config.diagnostics === true,
				api: {
					collision: { mode: { initial: collision, api: collision } },
					mutations: { add: true, remove: true, reload: true }
				}
			});
		}

		it("leaves the member absent after removing a module added at the member the host deleted (repro A)", async () => {
			api = await createInstance();

			// The base member is live, then a module is added at its path, then the host deletes it, then
			// another module is added there. Removing the second module unwinds to the delete, not to the
			// entry the delete retired.
			await api.slothlet.api.add("pair.second", () => "m0", { id: "m0" });
			// Under merge an add over the live member does not go live, so the member keeps the base's
			// content until the delete; under replace it carries the added module's content.
			expect(await api.pair.second()).toBe(collision === "merge" ? "second" : "m0");
			expect(delete api.pair.second).toBe(true);
			expect("second" in api.pair).toBe(false);

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");

			await api.slothlet.api.remove("m1");

			expect("second" in api.pair).toBe(false);
			expect(api.pair?.second).toBeUndefined();
			expect(await api.pair.first()).toBe("first");
		});

		it("leaves the member absent in the issue's shape with a callable root (repro B)", async () => {
			api = await createInstance();

			// The base's root file default export makes the api itself callable; the shape the issue reported
			// sits below it.
			expect(typeof api).toBe("function");

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);
			expect("second" in api.pair).toBe(false);

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");

			await api.slothlet.api.remove("m1");

			expect("second" in api.pair).toBe(false);
			expect(api.pair?.second).toBeUndefined();
			expect(typeof api).toBe("function");
		});

		it("keeps the host's write-back when the module added over it is removed", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);

			// The host writes the member back over its own delete: that write stands above the tombstone, and
			// removing the module added later unwinds to it, not to the delete.
			api.pair.second = () => "host";
			expect(await api.pair.second()).toBe("host");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			// Under merge the add over the live write-back does not go live; under replace it does.
			expect(await api.pair.second()).toBe(collision === "merge" ? "host" : "added");

			await api.slothlet.api.remove("m1");

			expect(await api.pair.second()).toBe("host");
		});

		it("keeps the host's write-back of a primitive when the module added over it is removed", async () => {
			api = await createInstance();

			expect(api.pair.word).toBe("w");
			expect(delete api.pair.word).toBe(true);

			// The host writes the primitive back over its own delete: that write is an entry like any other
			// host write, and removing the module added later unwinds to it, not to the delete.
			api.pair.word = "host";
			expect(api.pair.word).toBe("host");

			await api.slothlet.api.add("pair.word", () => "added", { id: "m1" });
			// Under merge the add over the live write-back does not go live; under replace it does — the
			// member reads through what stands there, a function or the write-back's primitive.
			const afterAdd = api.pair.word;
			expect(typeof afterAdd === "function" ? await afterAdd() : afterAdd).toBe(collision === "merge" ? "host" : "added");

			await api.slothlet.api.remove("m1");

			// Removing the module unwinds to the write-back under merge. Under replace what the add replaced
			// is not restored on next yet (finding 9 of the review: a next bug of its own) — the row pins only
			// that the deleted base value stays gone.
			const afterRemove = api.pair.word;
			if (collision === "merge") expect(afterRemove).toBe("host");
			else expect(afterRemove).not.toBe("w");
		});

		it("keeps the host's write-back of the container when the module added under it is removed", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair).toBe(true);
			expect("pair" in api).toBe(false);

			// The host writes the whole container back over its own delete: the container and the member it
			// holds are entries like any other host write, and removing the module added at the child unwinds
			// to them, not to the delete of the container.
			api.pair = { second: () => "host" };
			expect(await api.pair.second()).toBe("host");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe(collision === "merge" ? "host" : "added");

			await api.slothlet.api.remove("m1");

			// Removing the module unwinds to the write-back under merge. Under replace what the add replaced
			// is not restored on next yet (finding 9 of the review: a next bug of its own) — the row pins only
			// that the deleted base content stays gone.
			if (collision === "merge") {
				expect(await api.pair.second()).toBe("host");
			} else {
				expect(await api.pair?.second?.()).not.toBe("second");
			}
			expect(api.pair?.first).toBeUndefined();
		});

		it("keeps the re-added module's content when a later add at the member is removed", async () => {
			api = await createInstance();

			await api.slothlet.api.add("pair.second", () => "m0", { id: "m0" });
			// Under merge an add over the live member does not go live; under replace it does.
			expect(await api.pair.second()).toBe(collision === "merge" ? "second" : "m0");
			expect(delete api.pair.second).toBe(true);
			expect("second" in api.pair).toBe(false);

			// The same module re-registers over its own delete: its content is live again, above the tombstone.
			await api.slothlet.api.add("pair.second", () => "m0b", { id: "m0" });
			expect(await api.pair.second()).toBe("m0b");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");

			// Removing the later module unwinds to the re-added module's content under merge: the entries
			// stack, so what the re-add placed is what stands — never the removed module's own answer. Under
			// replace what the re-add replaced is not restored on next yet (finding 9 of the review: a next
			// bug of its own) — the row pins only that the deleted member's content stays gone.
			if (collision === "merge") {
				expect(await api.pair.second()).toBe("m0b");
			} else {
				expect(await api.pair.second()).not.toBe("second");
			}
		});

		it("keeps the member absent through a full reload", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);
			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);

			await api.slothlet.reload();

			// The reload replays the host's deletes the way it keeps the host's writes: the member the host
			// deleted stays absent, and the member beside it is untouched. A module added after the reload is
			// live over the tombstone, and removing it leaves the member absent again.
			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");
		});

		it("keeps the member absent through a root reload", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);
			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);

			await api.slothlet.api.reload(".");

			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");
		});

		it("keeps the member absent through a path reload", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);
			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);

			await api.slothlet.api.reload("pair");

			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");
			await api.slothlet.api.remove("m1");
			expect("second" in api.pair).toBe(false);
			expect(await api.pair.first()).toBe("first");
		});

		it("keeps the parent absent when a module added at a child of the deleted parent is removed", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair).toBe(true);
			expect("pair" in api).toBe(false);

			// The delete of the container covers the paths under it: the add at the child stacks over the
			// tombstone at the parent, and removing it leaves the parent and the child absent.
			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			expect(await api.pair.second()).toBe("added");

			await api.slothlet.api.remove("m1");

			expect("pair" in api).toBe(false);
			expect(api.pair).toBeUndefined();
		});

		it("leaves the member beside the deleted one unaffected", async () => {
			api = await createInstance();

			expect(await api.pair.first()).toBe("first");
			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");

			// One member's delete records only that member: the sibling keeps its own content.
			expect(await api.pair.first()).toBe("first");
			expect("second" in api.pair).toBe(false);
		});

		it("keeps a later module's content when only the first add at the deleted member is removed", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			expect(delete api.pair.second).toBe(true);

			await api.slothlet.api.add("pair.second", { exports: { a: () => "a" } }, { id: "m1" });
			expect(await api.pair.second?.a()).toBe("a");
			await api.slothlet.api.add("pair.second", { exports: { b: () => "b" } }, { id: "m2" });
			if (collision === "merge") {
				// Under merge the second add's members merge into the member: both stand.
				expect(await api.pair.second?.a()).toBe("a");
				expect(await api.pair.second?.b()).toBe("b");
			} else {
				// Under replace the second add replaces the member outright: only m2's members remain.
				expect(await api.pair.second?.b()).toBe("b");
				expect(api.pair?.second?.a).toBeUndefined();
			}

			await api.slothlet.api.remove("m1");

			// m2 still stands at the member above the tombstone; only m1's own member goes.
			expect(await api.pair.second?.b()).toBe("b");
			expect(api.pair?.second?.a).toBeUndefined();
		});

		it("keeps the records a host delete retired reported, the marker never showing", async () => {
			api = await createInstance([], { diagnostics: true });

			expect(await api.pair.second()).toBe("second");
			const before = [...api.slothlet.diag.owner.get("pair.second")];
			expect(delete api.pair.second).toBe(true);

			// The records the delete retired stay reported (the host-delete contract, the #2281-era rows):
			// the absent marker is the framework's own record of the delete, it shows as nobody's and never
			// appears in the set. The member added over it and removed again leaves the records the same.
			expect([...api.slothlet.diag.owner.get("pair.second")]).toEqual(before);

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");

			expect([...api.slothlet.diag.owner.get("pair.second")]).toEqual(before);
			expect(api.slothlet.diag.owner.list().conflicts.filter((conflict) => conflict.path.join(".") === "pair.second")).toEqual([]);
		});

		it("forgets the creator of a member the host deletes, so whoever creates it anew owns it", { skip: permissions }, async () => {
			api = await createInstance([], { diagnostics: true });

			await api.maker.makeMemo();
			expect(await api.pair.memo()).toBe("memo");
			expect(delete api.pair.memo).toBe(true);

			// Every entry at the path was created at runtime, so the delete drops them and records no
			// tombstone (rule 4): nothing below can come back. The module that creates the member anew
			// creates it as its own, as on next.
			await api.slothlet.api.add("pair.memo", () => "memo2", { id: "mD" });
			expect(await api.pair.memo()).toBe("memo2");
			expect([...api.slothlet.diag.owner.get("pair.memo")]).toEqual(["mD"]);

			await api.slothlet.api.remove("mD");
			expect(api.pair.memo).toBeUndefined();
		});

		it("keeps the ownership stack bounded through many delete and write-back rounds", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");
			const ownership = resolveWrapper(api.pair).____slothlet.handlers.ownership;

			for (let round = 0; round < 2000; round++) {
				delete api.pair.second;
				api.pair.second = () => "host";
			}

			// Every round retires what the one before it stacked: the path's stack holds the base record the
			// delete kept (the host-delete contract), the tombstone, and the live write-back's two records —
			// the placement and its creation record — never one entry per round, and the delete of an
			// already-absent member adds nothing (rule 4).
			const stack = ownership.getPathHistory("pair.second");
			expect(stack.length).toBeLessThanOrEqual(4);
			expect(await api.pair.second()).toBe("host");

			await api.slothlet.reload();
			expect(await api.pair.second()).toBe("host");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");
			expect(await api.pair.second()).toBe("host");
		});

		it("leaves a member a permission refused in place, so the remove restores it", { skip: !permissions }, async () => {
			api = await createInstance([{ caller: "remover.**", target: "pair.second", effect: "deny" }]);

			expect(await api.pair.second()).toBe("second");

			// The module's delete meets its write rule and is refused: nothing is recorded, so removing a
			// module added over the member restores it as if no delete had happened.
			await api.slothlet.api.add("remover", `${baseDir}/remover.mjs`, { id: "remover" });
			let refused = false;
			try {
				await api.remover.removeSecond();
			} catch {
				refused = true;
			}
			expect(refused).toBe(true);

			expect(await api.pair.second()).toBe("second");

			await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
			await api.slothlet.api.remove("m1");

			expect(typeof api.pair.second).toBe("function");
			expect(await api.pair.second()).toBe("second");
		});

		it("leaves the instance tree alone when a run's own view deletes the member", async () => {
			api = await createInstance();

			expect(await api.pair.second()).toBe("second");

			// A run's own view is what module code's self resolves to there: a delete made through
			// it stays in the run, and the instance's stack records nothing. (A delete through api
			// inside a run is the host's own change and reaches the instance by design.)
			await api.slothlet.context.run.self({}, (view) => {
				expect(delete view.pair.second).toBe(true);
				expect("second" in view.pair).toBe(false);
			});

			expect(typeof api.pair.second).toBe("function");
			expect(await api.pair.second()).toBe("second");
		});

		it("records the member absent when a run deletes it through the api", async () => {
			api = await createInstance([], { diagnostics: true });

			expect(await api.pair.second()).toBe("second");

			// A delete the run makes through `api` is the host's own change to the instance: it reaches the
			// instance and pushes the tombstone, exactly as a delete made outside a run does — the member is
			// gone from the instance, and the records the delete retired stay reported, the marker never
			// showing in the set.
			const before = [...api.slothlet.diag.owner.get("pair.second")];
			await api.slothlet.context.run.self({}, () => {
				expect(delete api.pair.second).toBe(true);
				expect("second" in api.pair).toBe(false);
			});

			expect("second" in api.pair).toBe(false);
			expect([...api.slothlet.diag.owner.get("pair.second")]).toEqual(before);
		});

		// The no-delete contrast holds under the merge collision only: under merge the add over the
		// live member never goes live, so the row pins that the member keeps the base's content
		// through the add and the remove alike.
		describe.skipIf(collision !== "merge")("contrasts (no delete, merge collision)", () => {
			it("restores the member when the host did not delete it", async () => {
				api = await createInstance();

				await api.slothlet.api.add("pair.second", () => "added", { id: "m1" });
				expect(await api.pair.second()).toBe("second");

				await api.slothlet.api.remove("m1");

				// Nothing was deleted before the add, so the base's own member is the value again.
				expect(typeof api.pair.second).toBe("function");
				expect(await api.pair.second()).toBe("second");
			});
		});
	});
}
