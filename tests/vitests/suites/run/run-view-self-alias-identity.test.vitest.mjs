/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-self-alias-identity.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T00:00:00-08:00 (1796976000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of a node that is the node itself (a file's default exported beside a named alias of the
 * same object) answers the node for the host, and a run's view must keep that identity too (#1304): plain JavaScript
 * answers the same object both ways, and a write through the alias lands on the one object. The fixture is written by
 * the suite, since no shared fixture carries the alias shape.
 * @module tests/vitests/suites/run/run-view-self-alias-identity
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "run-view-self-alias-base");

const HEADER = (name) =>
	[
		"/**",
		" *",
		" *\t@Project: @cldmv/slothlet",
		` *\t@Filename: tmp/run-view-self-alias-base/${name}`,
		" *\t@Date: 2026-12-11T00:00:00-08:00 (1796976000)",
		" *\t@Author: Nate Corcoran <CLDMV>",
		" *\t@Email: <Shinrai@users.noreply.github.com>",
		" *\t-----",
		" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
		" *\t@Last modified time: 2026-12-11T00:00:00-08:00 (1796976000)",
		" *\t-----",
		" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
		" *",
		" */",
		""
	].join("\n");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns", "o"), { recursive: true });
	mkdirSync(path.join(BASE, "ns", "p"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ns", "o", "o.mjs"),
		[
			HEADER("ns/o/o.mjs"),
			"/** The default and a named alias of the same object. */",
			"const o = { x: 1 };",
			"",
			"export default o;",
			"export { o as obj };",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "ns", "p", "p.mjs"),
		[
			HEADER("ns/p/p.mjs"),
			"/** The default and two named aliases of the same object. */",
			"const p = { y: 1 };",
			"",
			"export default p;",
			"export { p as a1, p as a2 };",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)(
	"a node's self-referential member keeps its identity through a run's view ($mode, $runtime)",
	({ mode, runtime }) => {
		let api = null;

		afterEach(async () => {
			await api?.slothlet?.shutdown();
			api = null;
		});

		const load = async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, hook: { enabled: false } });
			// A lazy node is loaded first, so the rows measure loaded-node answers; a stand-in answers what #1298 covers.
			await api.ns.o;
			await api.ns.p;
			return api;
		};

		it("the host answers the node for the alias, as plain JS does", async () => {
			const instance = await load();
			expect(instance.ns.o.obj, "host alias identity").toBe(instance.ns.o);
			expect(instance.ns.p.a1, "host partial alias").toBe(instance.ns.p);
			expect(instance.ns.p.a2, "host second partial alias").toBe(instance.ns.p);
		});

		it("a run's view answers the run's node for the alias, as plain JS does", async () => {
			const instance = await load();
			const seen = await instance.slothlet.context.run.self({}, (view) => ({
				alias: view.ns.o.obj === view.ns.o,
				partial1: view.ns.p.a1 === view.ns.p,
				partial2: view.ns.p.a2 === view.ns.p
			}));
			// Plain JS answers the same object both ways: the alias is the node, through a run's view too.
			expect(seen.alias, `seen=${JSON.stringify(seen)}`).toBe(true);
			expect(seen.partial1, `seen=${JSON.stringify(seen)}`).toBe(true);
			expect(seen.partial2, `seen=${JSON.stringify(seen)}`).toBe(true);
		});

		it("a write through the view's alias lands on the object the view's node answers", async () => {
			const instance = await load();
			const seen = await instance.slothlet.context.run.self({}, (view) => {
				view.ns.o.obj.z = 1;
				return { viaAlias: view.ns.o.obj.z, viaNode: view.ns.o.z };
			});
			// The alias is the node: a write through it lands on the one object the view answers — the run's own copy,
			// which the instance's object does not see (a full run's writes stay its own).
			expect(seen.viaAlias, `seen=${JSON.stringify(seen)}`).toBe(1);
			expect(seen.viaNode, `seen=${JSON.stringify(seen)}`).toBe(1);
			expect(instance.ns.o.z, "the instance's object takes no run write").toBeUndefined();
		});
	}
);
