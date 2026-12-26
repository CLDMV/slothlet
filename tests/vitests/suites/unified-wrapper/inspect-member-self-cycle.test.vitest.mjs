/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-member-self-cycle.test.vitest.mjs
 *	@Date: 2026-12-21T12:07:57-08:00 (1797883677)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:52:59-08:00 (1797889979)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-cycle reached as a member inspects like plain JS (#1891).
 *
 * A member read on a builder-copied node hands the member's value itself, not a wrapper of it, so
 * the render must mark the repeat as `[Circular]`, as plain JS does, instead of printing the value's
 * content a second time. The collapse compares the member's value itself, by value identity,
 * against the node's own value and an ancestor node's. The rows cover the node as
 * a member (a), the cycle member inspected itself (b), a member's own self-cycle (c), the k.me +
 * k.up = s object assigned once with the kid in place, a node reached through a nested member
 * (api.z = { w: { x: s } }), and the self member inspected itself, each against the exact text a
 * plain twin built by the same factory prints, in eager/lazy × async/live at depths 0, 1, 3 and
 * null, plus showHidden.
 * @module tests/vitests/suites/unified-wrapper/inspect-member-self-cycle
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const DEPTHS = [0, 1, 3, null];

function buildSelfCycle() {
	const s = { v: 1 };
	s.self = s;
	return s;
}

function buildMemberSelfCycle() {
	const r = { kid: {} };
	r.kid.self = r.kid;
	return r;
}

function buildNullProtoAncestor() {
	const a = { kid: Object.create(null) };
	a.kid.up = a;
	return a;
}

function buildNullProtoSelf() {
	const b = { kid: Object.create(null) };
	b.kid.self = b.kid;
	return b;
}

describe.each(CONFIGS)("util.inspect of a self-cycle reached as a member (#1891) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("a node as a member of a plain container prints as the plain twin does at every depth", async () => {
		// Guards a shape next already prints right: the node as a member of a plain container.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.s = buildSelfCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect({ o: api.s }, { depth })).toBe(util.inspect({ o: buildSelfCycle() }, { depth }));
		}
	});

	it("a node as a member prints as the plain twin does with showHidden", async () => {
		// Guards a shape next already prints right with showHidden: the node as a member of a plain container.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.s = buildSelfCycle();
		expect(util.inspect({ o: api.s }, { showHidden: true, depth: null })).toBe(
			util.inspect({ o: buildSelfCycle() }, { showHidden: true, depth: null })
		);
	});

	it("inspecting the cycle member itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildMemberSelfCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.m.kid, { depth })).toBe(util.inspect(buildMemberSelfCycle().kid, { depth }));
		}
	});

	it("inspecting the cycle member itself prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildMemberSelfCycle();
		expect(util.inspect(api.m.kid, { showHidden: true, depth: null })).toBe(
			util.inspect(buildMemberSelfCycle().kid, { showHidden: true, depth: null })
		);
	});

	it("a member's own self-cycle prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildMemberSelfCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.m, { depth })).toBe(util.inspect(buildMemberSelfCycle(), { depth }));
		}
	});

	it("a member's own self-cycle prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildMemberSelfCycle();
		expect(util.inspect(api.m, { showHidden: true, depth: null })).toBe(
			util.inspect(buildMemberSelfCycle(), { showHidden: true, depth: null })
		);
	});

	it("a null-prototype member pointing back to an ancestor prints as the plain twin does at every depth", async () => {
		// The label from #1892 and the [Circular] from this PR together: a null-prototype object a member
		// read hands, whose own member leads back to an ancestor, keeps the label and collapses the link.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildNullProtoAncestor();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildNullProtoAncestor(), { depth }));
		}
	});

	it("a null-prototype member with its own self-cycle prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.b = buildNullProtoSelf();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.b, { depth })).toBe(util.inspect(buildNullProtoSelf(), { depth }));
		}
	});

	it("a member's own self-cycle two levels down prints as the plain twin does", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const buildDeep = () => {
			const r = { kid: { sub: {} } };
			r.kid.sub.self = r.kid.sub;
			return r;
		};
		api.d = buildDeep();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.d, { depth })).toBe(util.inspect(buildDeep(), { depth }));
		}
	});

	it("a member pointing back to its parent two levels down prints as the plain twin does", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const buildDeep = () => {
			const r = { kid: { sub: {} } };
			r.kid.sub.up = r.kid;
			return r;
		};
		api.d = buildDeep();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.d, { depth })).toBe(util.inspect(buildDeep(), { depth }));
		}
		expect(util.inspect(api.d.kid.sub, { depth: null })).toBe(util.inspect(buildDeep().kid.sub, { depth: null }));
	});

	it("a nested member holding the node prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.z = { w: { x: buildSelfCycle() } };
		const plain = () => ({ w: { x: buildSelfCycle() } });
		for (const depth of DEPTHS) {
			expect(util.inspect(api.z, { depth })).toBe(util.inspect(plain(), { depth }));
		}
	});

	it("a nested member holding the node prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.z = { w: { x: buildSelfCycle() } };
		const plain = () => ({ w: { x: buildSelfCycle() } });
		expect(util.inspect(api.z, { showHidden: true, depth: null })).toBe(util.inspect(plain(), { showHidden: true, depth: null }));
	});

	it("the self member inspected itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.s = buildSelfCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.s.self, { depth })).toBe(util.inspect(buildSelfCycle().self, { depth }));
		}
	});

	it("the self member inspected itself prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.s = buildSelfCycle();
		expect(util.inspect(api.s.self, { showHidden: true, depth: null })).toBe(
			util.inspect(buildSelfCycle().self, { showHidden: true, depth: null })
		);
	});

	it("the k.me + k.up object assigned once with the kid in place prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const buildK = () => {
			const s = { v: 1 };
			s.self = s;
			const k = {};
			k.me = k;
			k.up = s;
			s.kid = k;
			return s;
		};
		api.s = buildK();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.s, { depth })).toBe(util.inspect(buildK(), { depth }));
		}
	});

	it("the k.me + k.up object assigned once with the kid in place prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const buildK = () => {
			const s = { v: 1 };
			s.self = s;
			const k = {};
			k.me = k;
			k.up = s;
			s.kid = k;
			return s;
		};
		api.s = buildK();
		expect(util.inspect(api.s, { showHidden: true, depth: null })).toBe(util.inspect(buildK(), { showHidden: true, depth: null }));
	});
});
