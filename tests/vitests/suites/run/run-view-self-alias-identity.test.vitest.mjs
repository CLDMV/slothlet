/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-self-alias-identity.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:02:01-08:00 (1797040921)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of a node that is the node itself (a file's default exported beside a named alias of the
 * same object) answers the node for the host, and a run's view must keep that identity too (#1304): plain JavaScript
 * answers the same object both ways, and a write through the alias lands on the one object. A member holding a node
 * above it (a back-reference to its parent) is the same: the view the reader came through answers it, before and after
 * the run has a tree of its own. The fixture is written by the suite, since no shared fixture carries these shapes.
 * @module tests/vitests/suites/run/run-view-self-alias-identity
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "run-view-self-alias-base");
// A module the rows mount in the run, which gives the run a tree of its own.
const EXTRA = path.join(ROOT, "tmp", "run-view-self-alias-extra");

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
	mkdirSync(path.join(BASE, "ns", "c"), { recursive: true });
	mkdirSync(path.join(BASE, "ns", "f"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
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
	writeFileSync(
		path.join(BASE, "ns", "c", "c.mjs"),
		[
			HEADER("ns/c/c.mjs"),
			"/** An object whose members hold the object above them: the default, and its inner object. */",
			"const c = { inner: { k: 1, deep: {} } };",
			"c.inner.up = c;",
			"c.inner.deep.top = c;",
			"c.inner.deep.upInner = c.inner;",
			"",
			"export default c;",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "ns", "f", "f.mjs"),
		[
			HEADER("ns/f/f.mjs"),
			"/** The default and a named alias of the same function. */",
			"function f() {",
			"\treturn 1;",
			"}",
			"",
			"export default f;",
			"export { f as fn };",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(EXTRA, "extra.mjs"),
		[HEADER("../run-view-self-alias-extra/extra.mjs"), "/** A module mounted in the run. */", "export const e = 1;", ""].join("\n")
	);
});

/**
 * The identities the rows read, as plain JavaScript answers them for the same shapes: the reference every config is
 * held to.
 * @returns {Record<string, boolean>} Each identity's answer.
 */
const plainTwin = () => {
	const o = { x: 1 };
	const p = { y: 1 };
	const c = { inner: { k: 1, deep: {} } };
	c.inner.up = c;
	c.inner.deep.top = c;
	c.inner.deep.upInner = c.inner;
	function f() {
		return 1;
	}
	const ns = { o: Object.assign(o, { obj: o }), p: Object.assign(p, { a1: p, a2: p }), c, f: Object.assign(f, { fn: f }) };
	return identities({ ns });
};

/**
 * The identities a tree answers: an alias of the node itself, and a member holding a node above it.
 * @param {object} tree - The tree (the host's api, a run's view, or the plain twin).
 * @returns {Record<string, boolean>} Each identity's answer.
 */
const identities = (tree) => ({
	alias: tree.ns.o.obj === tree.ns.o,
	partial1: tree.ns.p.a1 === tree.ns.p,
	partial2: tree.ns.p.a2 === tree.ns.p,
	fnAlias: tree.ns.f.fn === tree.ns.f,
	up: tree.ns.c.inner.up === tree.ns.c,
	top: tree.ns.c.inner.deep.top === tree.ns.c,
	upInner: tree.ns.c.inner.deep.upInner === tree.ns.c.inner,
	upTwice: tree.ns.c.inner.up.inner.up === tree.ns.c
});

/**
 * Writes through an alias and through a member holding a node above it, read back where plain JavaScript reads them.
 * @param {object} tree - The tree written.
 * @returns {Record<string, *>} What reads back.
 */
const writesThroughAliases = (tree) => {
	tree.ns.o.obj.z = 1;
	tree.ns.c.inner.up.w = 3;
	tree.ns.c.inner.deep.upInner.v = 4;
	return { viaAlias: tree.ns.o.obj.z, viaNode: tree.ns.o.z, upW: tree.ns.c.w, innerV: tree.ns.c.inner.v };
};

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	rmSync(EXTRA, { recursive: true, force: true });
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
			await api.ns.c;
			await api.ns.f;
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

		it("the host answers every alias and back-reference as plain JS does", async () => {
			const instance = await load();
			expect(identities(instance)).toEqual(plainTwin());
		});

		it("a run's view answers a member holding a node above it with the view it came through, as plain JS does", async () => {
			const instance = await load();
			const seen = await instance.slothlet.context.run.self({}, (view) => identities(view));
			expect(seen).toEqual(plainTwin());
		});

		it("a run with a tree of its own answers every alias and back-reference as plain JS does", async () => {
			const instance = await load();
			const seen = await instance.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA);
				return identities(view);
			});
			expect(seen).toEqual(plainTwin());
		});

		it("writes through an alias or a back-reference land on the node the view answers, and stay in the run", async () => {
			const instance = await load();
			const twin = { ns: { o: { x: 1 }, c: { inner: { k: 1, deep: {} } } } };
			twin.ns.o.obj = twin.ns.o;
			twin.ns.c.inner.up = twin.ns.c;
			twin.ns.c.inner.deep.upInner = twin.ns.c.inner;
			const seen = await instance.slothlet.context.run.self({}, (view) => writesThroughAliases(view));
			expect(seen).toEqual(writesThroughAliases(twin));
			expect([instance.ns.o.z, instance.ns.c.w, instance.ns.c.inner.v], "the instance takes no run write").toEqual([
				undefined,
				undefined,
				undefined
			]);
		});

		it("writes through an alias or a back-reference land on the run's own tree's node, once the run has one", async () => {
			const instance = await load();
			const twin = { ns: { o: { x: 1 }, c: { inner: { k: 1, deep: {} } } } };
			twin.ns.o.obj = twin.ns.o;
			twin.ns.c.inner.up = twin.ns.c;
			twin.ns.c.inner.deep.upInner = twin.ns.c.inner;
			const seen = await instance.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA);
				return writesThroughAliases(view);
			});
			expect(seen).toEqual(writesThroughAliases(twin));
			expect([instance.ns.o.z, instance.ns.c.w, instance.ns.c.inner.v], "the instance takes no run write").toEqual([
				undefined,
				undefined,
				undefined
			]);
		});
	}
);
