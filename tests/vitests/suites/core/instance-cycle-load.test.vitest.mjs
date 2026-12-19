/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/instance-cycle-load.test.vitest.mjs
 *	@Date: 2026-12-12T02:44:51-08:00 (1797072291)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:11:04-08:00 (1797127864)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An exported class instance whose members cycle back to it loads as a plain object's cycle does (#1375).
 * @description
 * In eager mode a base folder whose module exports a class instance that refers back to itself — directly, through
 * a child of the instance, or as one of two instances referring to each other — never finished loading, where a
 * plain object with the same cycle loads in under 0.2 s. Every row asks the same three questions through the cycle
 * (does following it land on the member itself, does a member read carry, does a write through it reach the
 * member) of the instance fixture and of the plain object that holds the same cycle, in a child process under a
 * hard timeout — a composition that never finishes kills its child and fails its row, not the run — and requires
 * the instance's answers to be the plain object's. The shapes cover the file's default export, a folder's
 * composition layer, an array holding itself, an object with a prototype of its own, an instance behind a getter,
 * a cycle through a Map (which only has to load), and one instance added at two names — each against the plain
 * object that holds the same cycle.
 *
 * @module tests/vitests/suites/core/instance-cycle-load
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { runLoadProbe } from "../../setup/load-probe.mjs";

const SELF_CYCLE = resolve("api_tests/api_test_instance_self_cycle");
const CHILD_CYCLE = resolve("api_tests/api_test_instance_child_cycle");
const MUTUAL_CYCLE = resolve("api_tests/api_test_instance_mutual_cycle");
const DEFAULT_CYCLE = resolve("api_tests/api_test_instance_default_cycle");
const NS_CYCLE = resolve("api_tests/api_test_instance_ns_cycle");
const ARRAY_CYCLE = resolve("api_tests/api_test_instance_array_cycle");
const PROTO_CYCLE = resolve("api_tests/api_test_instance_proto_cycle");
const GETTER_CYCLE = resolve("api_tests/api_test_instance_getter_cycle");
const MAP_CYCLE = resolve("api_tests/api_test_instance_map_cycle");
const PLAIN_SELF = resolve("api_tests/api_test_plain_self_cycle");
const PLAIN_CHILD = resolve("api_tests/api_test_plain_child_cycle");
const PLAIN_MUTUAL = resolve("api_tests/api_test_plain_mutual_cycle");
const PLAIN_DEFAULT = resolve("api_tests/api_test_plain_default_cycle");
const PLAIN_NS = resolve("api_tests/api_test_plain_ns_cycle");
const PLAIN_ARRAY = resolve("api_tests/api_test_plain_array_cycle");
const PLAIN_PROTO = resolve("api_tests/api_test_plain_proto_cycle");
const PLAIN_PROTO_FILE = resolve("api_tests/api_test_plain_proto_cycle/made.mjs");
const PLAIN_GETTER = resolve("api_tests/api_test_plain_getter_cycle");
const PLAIN_MAP = resolve("api_tests/api_test_plain_map_cycle");
const SELF_CYCLE_FILE = resolve("api_tests/api_test_instance_self_cycle/box.mjs");
const PLAIN_CYCLE_FILE = resolve("api_tests/api_test_plain_self_cycle/plain.mjs");
const SHARED_TWO_FILES = resolve("api_tests/api_test_instance_shared_two_files");
const PLAIN_SHARED_TWO_FILES = resolve("api_tests/api_test_plain_shared_two_files");
const SHARED_BACK = resolve("api_tests/api_test_instance_shared_back");
const PLAIN_SHARED_BACK = resolve("api_tests/api_test_plain_shared_back");

/** The questions asked through the plain object's cycle and through the instance's. */
const QUESTIONS = { leaf: "s", leafValue: "S", writeKey: "extra", writeValue: 1 };

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("an instance cycle loads as a plain object's cycle does — $mode, $runtime", ({ mode, runtime }) => {
	/** @type {{ base: string, mode: string, runtime: string, leaf: string, leafValue: string, writeKey: string, writeValue: number }} */
	const spec = { mode, runtime, ...QUESTIONS };

	/** The plain object holding the same cycle, at the member and through the chain the row asks. */
	function plain(base, member, chain, target) {
		return runLoadProbe({ ...spec, base, member, chain, ...(target ? { target } : {}) });
	}

	it("an exported instance that refers back to itself loads and answers as a plain object's cycle does", async () => {
		const control = await plain(PLAIN_SELF, "plain", ["parent"]);
		const got = await runLoadProbe({ ...spec, base: SELF_CYCLE, member: "box", chain: ["parent"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("a child of the instance that refers back to it loads and answers as a plain object's cycle does", async () => {
		const control = await plain(PLAIN_CHILD, "holder", ["child", "back"]);
		const got = await runLoadProbe({ ...spec, base: CHILD_CYCLE, member: "box", chain: ["child", "back"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("two instances that refer to each other load and answer as plain objects' cycle does", async () => {
		const control = await plain(PLAIN_MUTUAL, "pair", ["left", "other", "other"], ["pair", "left"]);
		const got = await runLoadProbe({
			...spec,
			base: MUTUAL_CYCLE,
			member: "pair",
			chain: ["left", "other", "other"],
			target: ["pair", "left"]
		});
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("the same instance added with api.add loads and answers as a plain object's cycle does", async () => {
		const control = await plain(PLAIN_SELF, "plain", ["parent"]);
		const got = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			adds: [{ name: "box", path: SELF_CYCLE_FILE }],
			member: "box",
			chain: ["parent"]
		});
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("one instance added at two names loads, and each name's cycle answers as the plain object's does", async () => {
		const oneControl = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			adds: [
				{ name: "one", path: PLAIN_CYCLE_FILE },
				{ name: "two", path: PLAIN_CYCLE_FILE }
			],
			member: "one",
			chain: ["parent"]
		});
		const twoControl = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			adds: [
				{ name: "one", path: PLAIN_CYCLE_FILE },
				{ name: "two", path: PLAIN_CYCLE_FILE }
			],
			member: "two",
			chain: ["parent"]
		});
		const adds = [
			{ name: "one", path: SELF_CYCLE_FILE },
			{ name: "two", path: SELF_CYCLE_FILE }
		];
		const one = await runLoadProbe({ ...spec, base: PLAIN_SELF, adds, member: "one", chain: ["parent"] });
		const two = await runLoadProbe({ ...spec, base: PLAIN_SELF, adds, member: "two", chain: ["parent"] });
		expect(one.timedOut).toBe(false);
		expect(two.timedOut).toBe(false);
		expect(oneControl.timedOut).toBe(false);
		expect(twoControl.timedOut).toBe(false);
		expect(one.answer).not.toBeNull();
		expect(oneControl.answer).not.toBeNull();
		expect(two.answer).not.toBeNull();
		expect(twoControl.answer).not.toBeNull();
		expect(one.answer).toEqual(oneControl.answer);
		expect(two.answer).toEqual(twoControl.answer);
	});

	it("an instance exported by two files loads, and each file's cycle answers as the plain object's does", async () => {
		const oneControl = await runLoadProbe({ ...spec, base: PLAIN_SHARED_TWO_FILES, member: "one", chain: ["parent"] });
		const twoControl = await runLoadProbe({ ...spec, base: PLAIN_SHARED_TWO_FILES, member: "two", chain: ["parent"] });
		const one = await runLoadProbe({ ...spec, base: SHARED_TWO_FILES, member: "one", chain: ["parent"] });
		const two = await runLoadProbe({ ...spec, base: SHARED_TWO_FILES, member: "two", chain: ["parent"] });
		expect(one.timedOut).toBe(false);
		expect(two.timedOut).toBe(false);
		expect(oneControl.timedOut).toBe(false);
		expect(twoControl.timedOut).toBe(false);
		expect(one.answer).not.toBeNull();
		expect(oneControl.answer).not.toBeNull();
		expect(two.answer).not.toBeNull();
		expect(twoControl.answer).not.toBeNull();
		expect(one.answer).toEqual(oneControl.answer);
		expect(two.answer).toEqual(twoControl.answer);
	});

	it("the file's default export instance loads and answers as the plain object's does", async () => {
		const control = await plain(PLAIN_DEFAULT, "defaulted", ["parent"]);
		const got = await runLoadProbe({ ...spec, base: DEFAULT_CYCLE, member: "boxed", chain: ["parent"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("the instance behind a folder's composition layer loads and answers as the plain object's does", async () => {
		const control = await plain(PLAIN_NS, "ns", ["box", "parent"], ["ns", "box"]);
		const got = await runLoadProbe({ ...spec, base: NS_CYCLE, member: "ns", chain: ["box", "parent"], target: ["ns", "box"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("an array holding itself loads and answers as the plain object's does", async () => {
		const control = await runLoadProbe({ ...spec, base: PLAIN_ARRAY, member: "listed", chain: ["1"], leaf: "0", leafValue: "x" });
		const got = await runLoadProbe({ ...spec, base: ARRAY_CYCLE, member: "list", chain: ["1"], leaf: "0", leafValue: "x" });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("an object with a prototype of its own loads and answers as the plain object's does", async () => {
		const control = await plain(PLAIN_PROTO, "made", ["parent"]);
		const got = await runLoadProbe({ ...spec, base: PROTO_CYCLE, member: "made", chain: ["parent"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("the instance behind a getter loads and answers as the plain object's does", async () => {
		const control = await plain(PLAIN_GETTER, "held", ["inside"]);
		const got = await runLoadProbe({ ...spec, base: GETTER_CYCLE, member: "held", chain: ["inside"] });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer).not.toBeNull();
		expect(control.answer).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("a cycle through a Map just loads", async () => {
		const control = await runLoadProbe({ ...spec, base: PLAIN_MAP });
		const got = await runLoadProbe({ ...spec, base: MAP_CYCLE });
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
	});

	it("a caller refused the box is refused through the cycle, as the plain object's caller is", async () => {
		const control = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			permissions: { mode: "on", rules: [{ caller: "reader.**", target: "plain.**", effect: "deny" }] },
			invoke: { member: "reader", withMember: "plain" }
		});
		const got = await runLoadProbe({
			...spec,
			base: SELF_CYCLE,
			permissions: { mode: "on", rules: [{ caller: "reader.**", target: "box.**", effect: "deny" }] },
			invoke: { member: "reader", withMember: "box" }
		});
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer?.invoked).not.toBeNull();
		expect(control.answer?.invoked).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
		// Every read into the box, through the cycle included, is refused with the same code.
		for (const key of ["direct", "through", "deep", "call"]) {
			expect(got.answer?.invoked?.[key]?.error).toBe("PERMISSION_DENIED");
		}
	});

	it("a caller allowed the box reads it through the cycle, as the plain object's caller does", async () => {
		const control = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			permissions: { policy: "allow" },
			invoke: { member: "reader", withMember: "plain" }
		});
		const got = await runLoadProbe({
			...spec,
			base: SELF_CYCLE,
			permissions: { policy: "allow" },
			invoke: { member: "reader", withMember: "box" }
		});
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer?.invoked).not.toBeNull();
		expect(control.answer?.invoked).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
		// Every read into the box, through the cycle included, answers as plain JS's does.
		for (const key of ["direct", "through", "deep"]) {
			expect(got.answer?.invoked?.[key]?.value).toBe("S");
		}
		expect(got.answer?.invoked?.call?.value).toBe("M");
	});

	it("a write through the cycle in a run stays in the run and shows on the member, as the plain object's does", async () => {
		const control = await runLoadProbe({
			...spec,
			base: PLAIN_SELF,
			run: { member: ["plain"], chain: ["parent"], leaf: "s", leafValue: "S", writeKey: "s", writeValue: 1 }
		});
		const got = await runLoadProbe({
			...spec,
			base: SELF_CYCLE,
			run: { member: ["box"], chain: ["parent"], leaf: "s", leafValue: "S", writeKey: "s", writeValue: 1 }
		});
		expect(got.timedOut).toBe(false);
		expect(control.timedOut).toBe(false);
		expect(got.answer?.run).not.toBeNull();
		expect(control.answer?.run).not.toBeNull();
		expect(got.answer).toEqual(control.answer);
	});

	it("the plain object's own cycle keeps answering itself", async () => {
		const control = await plain(PLAIN_SELF, "plain", ["parent"]);
		expect(control.timedOut).toBe(false);
		expect(control.answer).toEqual({ identity: true, read: true, write: true });
	});
});

describe("the cycle's node is held by nothing once the object lets it go (#1375)", () => {
	it("a reload keeps the cycle answering on the reloaded tree", async () => {
		// The reloads are asked in a child process under a hard timeout: when the record is missing the reload
		// never finishes, and the row must fail, not hang the run (#1375). 20 rounds, as a snapshot-reading
		// consumer reloads; each builds the module's new instance.
		const probe = await runLoadProbe({
			base: SELF_CYCLE,
			mode: "eager",
			runtime: "live",
			reloads: { path: "box", rounds: 20 },
			member: "box",
			chain: ["parent"],
			...QUESTIONS
		});
		// The reloaded tree answers through the cycle as the first build did.
		expect(probe.timedOut).toBe(false);
		expect(probe.answer).toEqual({ identity: true, read: true, write: true });
	});

	it("the record is no retainer once the api lets the node go: every mount added and removed is collected", async () => {
		// The child is started with --expose-gc (see runLoadProbe): the collection is forced there, where no frame
		// of this run holds a node. The fixture is the object with a prototype of its own: it is no module's object
		// (#746), so its node is held by the cycle record and the api tree, and by nothing else — the record's
		// release on remove is what lets each removed mount's node go.
		const probe = await runLoadProbe({ release: { file: PLAIN_PROTO_FILE, rounds: 20 } });
		expect(probe.timedOut).toBe(false);
		expect(probe.answer).toEqual({ kept: 0, rounds: 20 });
	});
});

describe.each(matrix)("a member that refers back to the box answers the box at the path read — $mode, $runtime", ({ mode, runtime }) => {
	/** @type {{ mode: string, runtime: string, leaf: string, leafValue: string, writeKey: string, writeValue: number }} */
	const spec = { mode, runtime, ...QUESTIONS };

	it("the shared instance's child.back is the box at the path read, as the plain object's is", async () => {
		const plain = await runLoadProbe({
			...spec,
			base: PLAIN_SHARED_BACK,
			member: "one",
			chain: ["box", "child", "back"],
			target: ["one", "box"]
		});
		const one = await runLoadProbe({ ...spec, base: SHARED_BACK, member: "one", chain: ["box", "child", "back"], target: ["one", "box"] });
		const two = await runLoadProbe({ ...spec, base: SHARED_BACK, member: "two", chain: ["box", "child", "back"], target: ["two", "box"] });
		expect(plain.timedOut).toBe(false);
		expect(one.timedOut).toBe(false);
		expect(two.timedOut).toBe(false);
		expect(plain.answer).not.toBeNull();
		expect(one.answer).toEqual(plain.answer);
		expect(two.answer).toEqual(plain.answer);
	});
});
