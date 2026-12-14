/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-fixed-members-permissions.test.vitest.mjs
 *	@Date: 2026-12-14T03:00:00-08:00 (1797246000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T03:00:00-08:00 (1797246000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object-valued, read-only, non-configurable member of an object assigned below the root stays under the permission rules.
 * @description
 * The object holds `sec`, an object, as a read-only non-configurable member when it is assigned into the api. With the permission system on,
 * a module a rule denies the member cannot read what is beneath it (by a read, a description or a listing), and a module a rule denies the
 * write cannot write into it, so the host's object is left as it was. Each row holds the answers for one rule shape (a deny on the member,
 * on the caller's whole leaf and on `ns.**`, and a deny on writes only), in eager and lazy, async and live, through `self` and through
 * a full run, with the member described first or not.
 *
 * Fixture (written at run time): `reader.mjs`, the module the rules deny.
 * @module tests/vitests/suites/core/assigned-object-fixed-members-permissions
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-fixed-members-permissions");
const BASE = path.join(ROOT, "api");

const READER = `import { self } from "@cldmv/slothlet/runtime";

const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

export function describeFirst() {
	return attempt(() => typeof Object.getOwnPropertyDescriptor(self.ns.box, "sec"));
}

export function read() {
	return attempt(() => self.ns.box.sec.x);
}

export function described() {
	return attempt(() => Object.getOwnPropertyDescriptor(self.ns.box, "sec")?.value?.x);
}

export function entries() {
	return attempt(() => Object.entries(self.ns.box).find(([key]) => key === "sec")?.[1]?.x);
}

export function write() {
	return attempt(() => {
		self.ns.box.sec.x = 99;
		return true;
	});
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "reader.mjs"), READER);
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "file.mjs"), "export default { held: { a: 1 } };\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
// What each rule shape denies the module: the read of what is beneath the member, and the write into it.
const SHAPES = [
	{ name: "a deny on the member", rule: { caller: "reader.**", target: "ns.box.sec.**", effect: "deny" }, denyRead: true },
	{ name: "a deny on the caller's whole leaf", rule: { caller: "reader.**", target: "**", effect: "deny" }, denyRead: true },
	{ name: "a deny on ns.**", rule: { caller: "reader.**", target: "ns.**", effect: "deny" }, denyRead: true },
	{ name: "a deny on writes under ns.**", rule: { caller: "reader.**", target: "ns.**:write", effect: "deny" }, denyRead: false }
];
const ROUTES = ["self", "run"];

describe.each(configs)("an object-valued fixed member under the rules ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	describe.each(SHAPES)("$name", ({ rule, denyRead }) => {
		describe.each(ROUTES)("through %s", (route) => {
			it.each([true, false])("a module the rule denies reads and writes as the rule says (described first: %s)", async (first) => {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					permissions: {
						mode: "on",
						policy: "allow",
						rules: [{ caller: "**", target: "capability:code", effect: "allow" }, rule]
					}
				});
				const original = { a: 1 };
				Object.defineProperty(original, "sec", { value: { x: 1 }, enumerable: true });
				api.ns.box = original;
				const run = async () => {
					const out = {};
					if (first) await api.reader.describeFirst();
					out.read = await api.reader.read();
					out.described = await api.reader.described();
					out.entries = await api.reader.entries();
					out.write = await api.reader.write();
					return out;
				};
				const out = route === "run" ? await api.slothlet.context.run.self({}, run) : await run();
				// The host's own object is left as it was whatever the module tried.
				expect(original.sec.x).toBe(1);
				if (denyRead) for (const key of ["read", "described", "entries"]) expect(out[key].ok, key).not.toBe(1);
				expect(out.write.ok, "write").not.toBe(true);
			});
		});
	});
});
