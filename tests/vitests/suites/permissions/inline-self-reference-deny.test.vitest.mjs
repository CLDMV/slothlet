/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/inline-self-reference-deny.test.vitest.mjs
 *	@Date: 2026-12-21T18:51:57-08:00 (1797907917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T18:51:57-08:00 (1797907917)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny beneath an added object holds through the object's own reference, as it does for a file's
 * export (#1951).
 *
 * @description
 * Fixture `api_test_1951_self_reference_deny`: `reader` reads every route a self-reference under `syn.x` opens;
 * the test adds the object inline (`api.slothlet.api.add("syn", { exports: { x } })`) and, for the same shapes,
 * from a folder (`api_tests/api_test_1951_self_reference_deny/mods/<shape>/syn.mjs`). A deny rule on `syn.x.**`
 * and one on the member's own path (`syn.x.secret`) both hold through the reference, in eager and lazy mode, in
 * both runtimes, under both values of `permissions.caller.attribution`: a read, a write and a delete through
 * `self.syn.x.self` are refused where the direct read is, the reference answers as the node itself, and the keys
 * and the descriptor a reader lists through it are the ones the file-export shape lists. A reader no rule denies
 * reads plain JavaScript through the reference. An array that holds the object and a class instance that holds
 * itself answer as the node does, as they already do for a file's export.
 *
 * @module tests/vitests/suites/permissions/inline-self-reference-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const READER_BASE = path.resolve("api_tests/api_test_1951_self_reference_deny/api");
const MODS = path.resolve("api_tests/api_test_1951_self_reference_deny/mods");

/** The refusal the denied reads are answered with. */
const DENIED = "throw: PERMISSION_DENIED";

/** The configs the rows run under: eager/lazy, async/live, and both values of `caller.attribution`. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);

/** A deny on the node's whole subtree, and a deny on the member's own path. */
const RULES = {
	all: [{ caller: "reader.**", target: "syn.x.**", effect: "deny" }],
	member: [{ caller: "reader.**", target: "syn.x.secret", effect: "deny" }]
};

/** The shapes the added object takes, built inline and mounted from a folder. */
const SHAPES = {
	self: {
		inline: () => {
			const x = { secret: "s" };
			x.self = x;
			return { x };
		},
		folder: path.resolve(MODS, "self")
	},
	array: {
		inline: () => {
			const x = { secret: "s" };
			x.list = [x];
			return { x };
		},
		folder: path.resolve(MODS, "array")
	},
	inst: {
		inline: () => {
			class C {
				constructor() {
					this.me = this;
				}
			}
			const x = { secret: "s", inst: new C() };
			return { x };
		},
		folder: path.resolve(MODS, "inst")
	}
};

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Load an instance and mount one shape at `syn`, inline or from a folder.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config the row runs under.
 * @param {Array<{caller: string, target: string, effect: string}>|null} rules - The deny rules, or null for a reader no rule denies.
 * @param {"inline"|"folder"} mount - How the shape is added.
 * @param {"self"|"array"|"inst"} shape - Which shape to add.
 * @returns {Promise<Object<string, string>>} What the reader's routes answered.
 */
async function probe(config, rules, mount, shape) {
	const spec = SHAPES[shape];
	api = await slothlet({
		base: READER_BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		permissions: {
			policy: "allow",
			...(rules ? { rules, caller: { attribution: config.attribution } } : {})
		}
	});
	if (mount === "inline") {
		await api.slothlet.api.add("syn", { exports: spec.inline() }, { id: "syn" });
	} else {
		await api.slothlet.api.add("syn", spec.folder, { id: "syn" });
	}
	return api.reader.probe();
}

describe.each(CONFIGS)(
	"a deny beneath an added object holds through the object's own reference ($mode, $runtime, $attribution)",
	(config) => {
		it("a deny on ** refuses every read through the reference of an object the host adds inline", async () => {
			const read = await probe(config, RULES.all, "inline", "self");
			expect(read.direct).toBe(DENIED);
			expect(read.selfRead).toBe(DENIED);
			expect(read.selfTwice).toBe(DENIED);
			expect(read.selfThrice).toBe(DENIED);
			expect(read.selfIdentity).toBe("node");
			expect(read.selfWrite).toBe(DENIED);
			expect(read.selfDelete).toBe(DENIED);
			expect(read.selfReadAfter).toBe(DENIED);
		});

		it("a deny on the member's own path refuses the same reads, and lists what the file-export shape lists", async () => {
			const read = await probe(config, RULES.member, "inline", "self");
			expect(read.direct).toBe(DENIED);
			expect(read.selfRead).toBe(DENIED);
			expect(read.selfTwice).toBe(DENIED);
			expect(read.selfThrice).toBe(DENIED);
			expect(read.selfIdentity).toBe("node");
			expect(read.selfHas).toBe("ok: true");
			expect(read.selfKeys).toBe("ok: self");
			expect(read.selfDescriptor).toBe("undefined");
			expect(read.selfWrite).toBe(DENIED);
			expect(read.selfDelete).toBe(DENIED);
			expect(read.selfReadAfter).toBe(DENIED);
			expect(read.listX).toBe("self");
		});

		it("a deny on ** lists no member of the node, as next and a folder add list none", async () => {
			const read = await probe(config, RULES.all, "inline", "self");
			expect(read.listX).toBe("");
			const folder = await probe(config, RULES.all, "folder", "self");
			expect(folder.listX).toBe("");
		});

		it("a folder add answers the same under a deny on ** and on the member's own path", async () => {
			const all = await probe(config, RULES.all, "folder", "self");
			expect(all.selfRead).toBe(DENIED);
			expect(all.selfTwice).toBe(DENIED);
			expect(all.selfThrice).toBe(DENIED);
			expect(all.selfIdentity).toBe("node");
			expect(all.selfWrite).toBe(DENIED);
			expect(all.selfDelete).toBe(DENIED);
			const member = await probe(config, RULES.member, "folder", "self");
			expect(member.selfRead).toBe(DENIED);
			expect(member.selfKeys).toBe("ok: self");
			expect(member.selfWrite).toBe(DENIED);
			expect(member.selfDelete).toBe(DENIED);
		});

		it("the reader no rule denies reads plain JavaScript through the reference", async () => {
			const read = await probe(config, null, "inline", "self");
			expect(read.direct).toBe("ok: s");
			expect(read.selfRead).toBe("ok: s");
			expect(read.selfTwice).toBe("ok: s");
			expect(read.selfThrice).toBe("ok: s");
			expect(read.selfIdentity).toBe("node");
			expect(read.selfKeys).toBe("ok: secret,self");
			expect(read.selfDescriptor).toBe("ok: s");
			expect(read.selfWrite).toBe("written");
			expect(read.selfDelete).toBe("deleted");
			expect(read.selfReadAfter).toBe("undefined");
		});
	}
);

describe.each(CONFIGS)(
	"an added object held through an array or a class instance answers as the node ($mode, $runtime, $attribution)",
	(config) => {
		it("an array that holds the object is refused under a deny on ** and on the member's own path, inline and from a folder", async () => {
			const denied = await probe(config, RULES.all, "inline", "array");
			expect(denied.arrayCycle).toBe(DENIED);
			const member = await probe(config, RULES.member, "inline", "array");
			expect(member.arrayCycle).toBe(DENIED);
			const folder = await probe(config, RULES.all, "folder", "array");
			expect(folder.arrayCycle).toBe(DENIED);
		});

		it("an array that holds the object reads plain JavaScript for a reader no rule denies", async () => {
			const read = await probe(config, null, "inline", "array");
			expect(read.arrayCycle).toBe("ok: s");
		});

		it("a class instance that holds itself answers as the node, as a file export does", async () => {
			const denied = await probe(config, RULES.all, "inline", "inst");
			expect(denied.instIdentity).toBe("node");
			expect(denied.instTwice).toBe("node");
			const folder = await probe(config, RULES.all, "folder", "inst");
			expect(folder.instIdentity).toBe("node");
			expect(folder.instTwice).toBe("node");
		});
	}
);
