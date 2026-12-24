/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/root-accessor-half-decision.test.vitest.mjs
 *	@Date: 2026-12-24T02:20:00-08:00 (1798107600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T07:17:53-08:00 (1798125473)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The rows of the #2386 review (1921-review-d1fa7d12c.md): a root accessor's half answers by its
 * reader, in a run as outside one; a write-only deny refuses the write, not the read or the listing; the host's own
 * definitions answer like plain JavaScript in every mode, and a definition that names a set and fixes a root accessor
 * non-configurable is refused while the permission system is on (#1793, the user's yes of 2026-12-21); a half a
 * module kept decides for the half it stands for; and `self` answers checked stand-ins for what that leaves (option
 * C). Each row names the tree it is red on: `next` hands over what the fix refuses (the review's RAN answers), the
 * PR's head breaks what plain JavaScript and next answer.
 *
 * A non-configurable accessor on an open root is reached the way the review's own probes reach it once the
 * definition refusal stands: defined while the system was off, then turned on — the host's own definition of one is
 * refused (the rows of #1793 below), and a seal or a freeze closes the root, so an open one is the only shape left.
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_1921_root_accessor");
/** The fixture's api folder, the base the instances load. */
const BASE = resolve(FIXTURE, "api");

/** The getter and setter the host defines, as the rows name them. */
const g = () => "G";
const s = () => {};

/** The rule that refuses `reader` the read of `acc` (and everything about it, as the read carries). */
const denyAcc = [{ caller: "reader.**", target: "acc", effect: "deny" }];

/** The rule that refuses `reader` only the write of `acc`. */
const denyWrite = [{ caller: "reader.**", target: "acc:write", effect: "deny" }];

/** The rules that leave `reader` everything but what a row is about, under a deny policy. */
const allowReader = [{ caller: "reader.**", target: "**", effect: "allow" }];

/** The accessor descriptor the host defines, both halves. */
const bothHalves = { get: g, set: s, enumerable: true, configurable: true };

describe.each(getMatrixConfigs({}))("a root accessor's half answers by its reader — $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the instance with the reader and other modules mounted, with the accessor held as `hold` puts it.
	 * @param {object[]} rules - The permission rules.
	 * @param {function(object, object): void} [hold] - How the host holds the accessor on the root.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(rules, hold = (root, descriptor) => Object.defineProperty(root, "acc", descriptor)) {
		api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "deny", rules } });
		await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
		await api.slothlet.api.add("other", resolve(BASE, "other.mjs"), { id: "O" });
		hold(api, bothHalves);
		return api;
	}

	/**
	 * Load the instance with the accessor held non-configurable on an open root, the way the review's probes reach
	 * one once the definition refusal stands: defined while the system was off, then turned on, and the rules added.
	 * @param {object[]} rules - The permission rules, added once the system is on.
	 * @returns {Promise<object>} The composed api.
	 */
	async function loadFixed(rules) {
		// The block is present at boot with the mode off, so the read gate is on at its documented default
		// (docs/PERMISSIONS.md, Read-Level Gating: on by default whenever a permissions block is configured); a boot
		// with no section at all leaves it off, and mode("on") does not switch it. Without it the getter half could
		// not be decided for a reader the read refuses, which is what these rows hold it to.
		api = await slothlet({ base: BASE, silent: true, ...config, permissions: { mode: "off" } });
		await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
		await api.slothlet.api.add("other", resolve(BASE, "other.mjs"), { id: "O" });
		Object.defineProperty(api, "acc", { ...bothHalves, configurable: false });
		api.slothlet.permissions.control.mode("on");
		for (const rule of rules) api.slothlet.permissions.rules.add(rule);
		return api;
	}

	describe("a run hands a refused reader only what it may run (H1)", () => {
		it("in one full run, the reader that describes after another module is refused the halves", async () => {
			await loadFixed(denyAcc);
			const inRun = async () => {
				await api.other.probeDescriptors();
				const kept = api.reader.keepHalves();
				return { kept: kept.kept, get: api.reader.runKeptGet(), set: api.reader.runKeptSet() };
			};
			const outcomes = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: inRun });
			// red on next and on the PR head: both hand the reader the real halves and run them ("G", the setter ran).
			// The singular form describes; the plural form's refusal is H2's own row.
			expect(outcomes).toEqual({ kept: true, get: "PERMISSION_DENIED", set: "PERMISSION_DENIED" });
		});

		it("in a full run, a member the host adds after the run started does not hand the refused reader the halves", async () => {
			await load(denyAcc);
			const inRun = async () => {
				await api.other.probeDescriptors();
				api.after = 1;
				const kept = api.reader.keepHalves();
				return { kept: kept.kept, get: api.reader.runKeptGet(), set: api.reader.runKeptSet() };
			};
			const outcomes = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: inRun });
			// red on next and on the PR head: open root, configurable accessor, the getter runs on both. The
			// description may drop the setter a reader the write check refuses is handed none of.
			expect(outcomes).toEqual({ kept: true, get: "PERMISSION_DENIED", set: "none" });
		});

		it("in a full run, the same holds for a non-configurable accessor", async () => {
			await loadFixed(denyAcc);
			const inRun = async () => {
				await api.other.probeDescriptors();
				api.after = 1;
				const kept = api.reader.keepHalves();
				return { kept: kept.kept, get: api.reader.runKeptGet(), set: api.reader.runKeptSet() };
			};
			const outcomes = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: inRun });
			// red on next and on the PR head: open root, non-configurable accessor, the getter runs on both. The member
			// is one the invariants bind, so the run's description keeps the setter as a stand-in that refuses at its
			// call as the write it stands for, and the read it answers refuses with it.
			expect(outcomes).toEqual({ kept: true, get: "PERMISSION_DENIED", set: "PERMISSION_DENIED" });
		});
	});

	describe("a write-only deny refuses the write, not the read or the listing (H2)", () => {
		it("the reader that may read but not write runs the getter, and its own write is refused", async () => {
			await loadFixed(denyWrite);
			// red on the PR head: the head refuses the whole description when the write is refused (the plural form
			// and the singular lookup both throw), so the getter never runs for this reader. Red on next too: next
			// hands the raw setter of a non-configurable accessor, and the kept one runs.
			expect(api.reader.keepHalves()).toEqual({ kept: true, get: true, set: true });
			expect(api.reader.runKeptGet()).toBe("ran:G");
			expect(api.reader.runKeptSet()).toBe("PERMISSION_DENIED");
		});

		it("the reader's listings list the member", async () => {
			await loadFixed(denyWrite);
			// red on the PR head: Object.keys(self) throws for that module. Next lists every member whatever the
			// rules say (its own keys trap has no per-member filter), so the member is listed among the rest.
			const listed = api.reader.probeList().keys;
			expect(listed.startsWith("ok:[")).toBe(true);
			expect(listed).toContain("acc");
		});
	});

	describe("the host's own definitions answer like plain JS (H3, M3)", () => {
		it("sealing keeps the host's getter: redefining the same getter answers like plain JS", async () => {
			await load(allowReader, (root, descriptor) => {
				Object.defineProperty(root, "acc", descriptor);
				Object.seal(root);
				Object.defineProperty(root, "acc", { get: g, set: s, enumerable: true, configurable: false });
			});
			// red on the PR head: the engine TypeError at the redefinition.
			expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(g);
		});

		it("freezing keeps the host's pair: redefining the same pair answers like plain JS", async () => {
			await load(allowReader, (root, descriptor) => {
				Object.defineProperty(root, "acc", descriptor);
				Object.freeze(root);
				Object.defineProperty(root, "acc", { get: g, set: s, enumerable: true, configurable: false });
			});
			// red on the PR head: the engine TypeError at the redefinition.
			expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(g);
		});

		it("preventExtensions: a definition that fixes the accessor while it holds a setter is refused (#1793)", async () => {
			await load(allowReader, (root, descriptor) => {
				Object.defineProperty(root, "acc", descriptor);
				Object.preventExtensions(root);
				let thrown = null;
				try {
					Object.defineProperty(root, "acc", { get: () => "NG", set: s, enumerable: true, configurable: false });
				} catch (error) {
					thrown = error;
				}
				// red on the PR head: the engine TypeError at the redefinition, not the refusal.
				expect(thrown?.code).toBe("PERMISSION_MEMBER_FIXED_ACCESSOR");
			});
			// plain JS would land the new getter and fix the accessor; the system on refuses the fix (the review's
			// option B), and the accessor keeps its getter. With the system off the definition is plain JavaScript.
			expect(api.acc).toBe("G");
		});

		it("preventExtensions keeps the member: acc becomes a data member", async () => {
			await load(allowReader, (root, descriptor) => {
				Object.defineProperty(root, "acc", descriptor);
				Object.preventExtensions(root);
				Object.defineProperty(root, "acc", { value: 7, enumerable: true, configurable: false });
			});
			// red on the PR head: the data definition throws ("Cannot both specify accessors and a value"). A data
			// definition names no setter, so the refusal does not reach it.
			expect(api.acc).toBe(7);
		});

		it("preventExtensions then seal: the refused fix leaves the member's getter the one that runs", async () => {
			await load(allowReader, (root, descriptor) => {
				Object.defineProperty(root, "acc", descriptor);
				Object.preventExtensions(root);
				let thrown = null;
				try {
					Object.defineProperty(root, "acc", { get: () => "L2", set: s, enumerable: true, configurable: false });
				} catch (error) {
					thrown = error;
				}
				// red on the PR head: the engine TypeError at the redefinition, not the refusal.
				expect(thrown?.code).toBe("PERMISSION_MEMBER_FIXED_ACCESSOR");
				Object.seal(root);
			});
			// the fix refused, the member keeps its getter, and the close still takes it: the seal names no half.
			expect(api.acc).toBe("G");
		});

		it("a setter the host adds to a getter-only member is refused, and the seal still takes the member (#1793)", async () => {
			await load(allowReader, (root) => {
				Object.defineProperty(root, "acc", { get: g, enumerable: true, configurable: true });
				Object.preventExtensions(root);
				let thrown = null;
				try {
					Object.defineProperty(root, "acc", { get: g, set: s, enumerable: true, configurable: false });
				} catch (error) {
					thrown = error;
				}
				// red on the PR head: the engine TypeError at the redefinition, not the refusal.
				expect(thrown?.code).toBe("PERMISSION_MEMBER_FIXED_ACCESSOR");
				Object.seal(root);
			});
			// the fix refused, the member stays getter-only through the close.
			const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
			expect(descriptor.set).toBe(undefined);
			expect(descriptor.get).toBe(g);
		});

		it("permissions off: sealing keeps the host's getter (M3)", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { mode: "off" } });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			await api.slothlet.api.add("other", resolve(BASE, "other.mjs"), { id: "O" });
			Object.defineProperty(api, "acc", bothHalves);
			Object.seal(api);
			// red on the PR head in every mode: the host reads back a stand-in, not its own getter.
			const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
			expect(descriptor.get).toBe(g);
			expect(descriptor.get.name).toBe("g");
		});
	});

	describe("a half a module kept decides for the half it stands for (M1)", () => {
		it("a kept setter is refused once the host redefines the accessor with a getter only", async () => {
			// The reader is allowed everything at the keep, so the write is granted and the reader is handed the
			// setter that re-checks the write on every call; the host's redefinition is plain JavaScript only on a
			// configurable accessor, and the deny takes the write back before the call.
			await load(allowReader);
			const kept = api.reader.keepHalves();
			Object.defineProperty(api, "acc", { get: g, enumerable: true, configurable: true });
			api.slothlet.permissions.rules.add(denyWrite[0]);
			// red on the PR head: the kept setter runs — the stand-in decides from the member as it stands now, and
			// with no setter there it answers "not decided". The kept half decides for the write it stands for,
			// whatever the member holds now.
			expect(api.reader.runKeptSet()).toBe("PERMISSION_DENIED");
			expect(kept.set).toBe(true);
		});

		it("a kept half runs once the host deletes the member", async () => {
			await load(allowReader);
			const kept = api.reader.keepHalves();
			delete api.acc;
			// pinned as the review reports it: with the member gone, both kept halves run (they are the module's own
			// functions; the write they stand for is granted, and a member that does not exist yet is judged as the
			// read of it would be once written).
			expect(api.reader.runKeptGet()).toBe("ran:G");
			expect(api.reader.runKeptSet()).toBe("ran");
			expect(kept.get).toBe(true);
		});
	});

	describe("the host's configurable:false root accessor definition is refused with permissions on (#1793)", () => {
		it("one step: the definition is refused, and the member is not on the root", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "deny", rules: allowReader } });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			// red on next: next takes the definition.
			let thrown = null;
			try {
				Object.defineProperty(api, "acc", { get: g, set: s, enumerable: true, configurable: false });
			} catch (error) {
				thrown = error;
			}
			expect(thrown?.code).toBe("PERMISSION_MEMBER_FIXED_ACCESSOR");
			expect(thrown).toBeInstanceOf(TypeError);
			expect(Object.hasOwn(api, "acc")).toBe(false);
		});

		it("two steps: making an existing accessor non-configurable is refused too", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "deny", rules: allowReader } });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			Object.defineProperty(api, "acc", bothHalves);
			// red on next: next takes the second definition.
			let thrown = null;
			try {
				Object.defineProperty(api, "acc", { get: g, set: s, enumerable: true, configurable: false });
			} catch (error) {
				thrown = error;
			}
			expect(thrown?.code).toBe("PERMISSION_MEMBER_FIXED_ACCESSOR");
			expect(Object.getOwnPropertyDescriptor(api, "acc").configurable).toBe(true);
		});

		it("permissions off: the definition is plain JavaScript", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { mode: "off" } });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			Object.defineProperty(api, "acc", { get: g, set: s, enumerable: true, configurable: false });
			expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(g);
		});
	});

	describe("self answers listings and identity for a non-configurable accessor (C)", () => {
		it("keys and ownKeys list the member, and the reader allowed the read runs the getter", async () => {
			await loadFixed([{ caller: "reader.**", target: "acc:read", effect: "allow" }]);
			// red on the PR head: the listings throw and the description is refused for a reader allowed the read.
			const listed = api.reader.probeList();
			expect(listed.keys.startsWith("ok:[")).toBe(true);
			expect(listed.keys).toContain("acc");
			expect(listed.ownKeys.startsWith("ok:[")).toBe(true);
			expect(listed.ownKeys).toContain("acc");
			expect(api.reader.probeWhole().getCall).toBe("ran:G");
		});
	});
});
