/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-accessor-delete-deny.test.vitest.mjs
 *	@Date: 2026-12-18T22:29:22+00:00 (1797632962)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:29:22+00:00 (1797632962)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete of an accessor inside a full-isolation run is refused by a deny on the holder that holds it,
 * as the same delete outside the run is (#1624).
 *
 * @description
 * Fixture (written at run time): `data/obj.mjs` default-exports the object the deletes are made on — a data member
 * `x`, a getter and setter pair `sx` and a getter-only `gonly` over a closure value — and `mod.mjs` deletes a member
 * of `data.obj` or assigns `sx`, answering the error code, "ok", or "refused" when the change answered false without
 * throwing. A deny on `data.obj` with the suffixes that reach a member's delete (none, `:call`, `:access`, `:full`,
 * the same four that refuse the delete outside a run) refuses the delete of every accessor the node holds — the
 * module's own pair, its getter-only accessor, and one the host defined on the node — outside the run and inside one
 * (`context.run()`, full isolation). The delete used to go through inside the run and be kept in the run's record,
 * because the removal was recorded before the trap read the accessor, whose own gate refuses it; the member the node
 * holds is still there after the refused delete, and the run's view still shows it — the run kept none of it. The
 * controls: the same delete outside the run is refused, the assignment to `sx` inside the run is refused by the
 * setter's gate, with no deny at all the delete inside the run goes through and the run's view hides the member (the
 * node keeps it), and a deny on the member's own path refuses the delete inside the run as it did before. A member the
 * run defines itself is judged the same way in the run it is deleted in: a data member defined and deleted in the same
 * run is plain JS (the run's own data answers no accessor's gate), while an accessor defined over `sx` and deleted in
 * the same run answers the holder's call rule as the delete outside the run does, in the full run the host opens
 * (`context.run()` and `context.scope()`), in the `run.self` view, and as outside one. Eager and lazy; async and live
 * (#1624).
 *
 * @module tests/vitests/suites/permissions/run-accessor-delete-deny
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-accessor-delete-deny");
const BASE = path.join(ROOT, "api");

const DENIED = "PERMISSION_DENIED";

/** The deny suffixes on the holder that reach a member's delete (the issue's four). */
const REFUSING = ["", ":call", ":access", ":full"];

/** The accessors the node holds, by what they are and the member they answer. */
const KINDS = [
	["the module's getter and setter pair", "sx"],
	["the module's getter-only accessor", "gonly"],
	["the accessor the host defined", "hx"]
];

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The rules: a write grant on the data subtree, and a deny on `data.obj` with the suffix (null for no deny at all).
 * @param {string|null} suffix - The deny's suffix, or null for no deny.
 * @returns {Array<object>} The rules.
 */
const rules = (suffix) => [
	{ caller: "mod.**", target: "data.**:write", effect: "allow" },
	...(suffix === null ? [] : [{ caller: "mod.**", target: `data.obj${suffix}`, effect: "deny" }])
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "obj.mjs"),
		[
			"let stored = 1;",
			"",
			"const holder = {",
			"\tx: 1,",
			"\tget sx() {",
			"\t\treturn stored;",
			"\t},",
			"\tset sx(value) {",
			"\t\tstored = value;",
			"\t},",
			"\tget gonly() {",
			"\t\treturn stored;",
			"\t}",
			"};",
			"",
			"export default holder;"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "mod.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			'/** Deletes a member of `data.obj` as this module, and answers the error code, "ok" or "refused". */',
			"export function attemptDelete(member) {",
			"\ttry {",
			'\t\tif (!delete self.data.obj[member]) return "refused";',
			'\t\treturn "ok";',
			"\t} catch (error) {",
			'\t\treturn error?.code ?? error?.name ?? "threw";',
			"\t}",
			"}",
			"",
			'/** Assigns `data.obj.sx` as this module, and answers the error code or "ok". */',
			"export function attemptSet() {",
			"\ttry {",
			"\t\tself.data.obj.sx = 9;",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			'\t\treturn error?.code ?? error?.name ?? "threw";',
			"\t}",
			"}",
			"",
			"/** Defines `member` on `data.obj` as data or as an accessor, then deletes it in the same run. */",
			"export function defineThenDelete(member, kind) {",
			"\tconst out = { define: null, del: null };",
			"\ttry {",
			'\t\tif (kind === "data") {',
			"\t\t\tObject.defineProperty(self.data.obj, member, { value: 5, writable: true, enumerable: true, configurable: true });",
			"\t\t} else {",
			"\t\t\tObject.defineProperty(self.data.obj, member, {",
			"\t\t\t\tget: () => 5,",
			"\t\t\t\tset: () => {},",
			"\t\t\t\tenumerable: true,",
			"\t\t\t\tconfigurable: true",
			"\t\t\t});",
			"\t\t}",
			'\t\tout.define = "ok";',
			"\t} catch (error) {",
			'\t\tout.define = error?.code ?? error?.name ?? "threw";',
			"\t}",
			"\ttry {",
			'\t\tout.del = delete self.data.obj[member] ? "ok" : "refused";',
			"\t} catch (error) {",
			'\t\tout.del = error?.code ?? error?.name ?? "threw";',
			"\t}",
			"\treturn out;",
			"}",
			"",
			"/** Defines a partial descriptor over `member` (a `set` alone, or `get: undefined`), then deletes it in the same run. */",
			"export function definePartialThenDelete(member, shape) {",
			"\tconst out = { define: null, del: null };",
			"\ttry {",
			'\t\tObject.defineProperty(self.data.obj, member, shape === "set" ? { set() {} } : { get: undefined });',
			'\t\tout.define = "ok";',
			"\t} catch (error) {",
			'\t\tout.define = error?.code ?? error?.name ?? "threw";',
			"\t}",
			"\ttry {",
			'\t\tout.del = delete self.data.obj[member] ? "ok" : "refused";',
			"\t} catch (error) {",
			'\t\tout.del = error?.code ?? error?.name ?? "threw";',
			"\t}",
			"\treturn out;",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "owner.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"/** Reads whether `data.obj` still holds `member`, as this module — under no deny — sees the api. */",
			"export function holds(member) {",
			"\treturn member in self.data.obj;",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(matrix)("a delete of an accessor inside a run under a deny on its holder > $mode / $runtime", ({ mode, runtime }) => {
	/**
	 * Boot the fixture under `ruleList`, with the node loaded, the host's accessor defined when asked, and the module's
	 * leaf loaded.
	 * @param {Array<object>} ruleList - The rules.
	 * @param {boolean} withHostAccessor - Whether the host defines `hx` on the node.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (ruleList, withHostAccessor = false) => {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: ruleList }
		});
		await api.data.obj;
		if (withHostAccessor) {
			let held = 7;
			Object.defineProperty(api.data.obj, "hx", {
				get: () => held,
				set: (value) => {
					held = value;
				},
				enumerable: true,
				configurable: true
			});
		}
		await api.owner;
		await api.mod;
		return api;
	};

	it.each(REFUSING.flatMap((suffix) => KINDS.map(([label, key]) => [`${label} (deny${suffix || " with no suffix"})`, key, suffix])))(
		"refuses the delete of %s",
		async (_, key, suffix) => {
			const api = await boot(rules(suffix), key === "hx");
			const [code, heldInView] = await api.slothlet.context.run({}, () => [api.mod.attemptDelete(key), api.owner.holds(key)]);
			expect(code).toBe(DENIED);
			expect(heldInView).toBe(true);
			const obj = await api.data.obj;
			expect(key in obj).toBe(true);
		}
	);

	it("a control: the same delete outside the run is refused", async () => {
		const api = await boot(rules(""));
		expect(api.mod.attemptDelete("sx")).toBe(DENIED);
	});

	it("a control: the assignment to the accessor inside the run is refused", async () => {
		const api = await boot(rules(""));
		const code = await api.slothlet.context.run({}, () => api.mod.attemptSet());
		expect(code).toBe(DENIED);
		const obj = await api.data.obj;
		expect(obj.sx).toBe(1);
	});

	it("a control: with no deny at all the delete inside the run goes through", async () => {
		const api = await boot(rules(null));
		const [code, heldInView] = await api.slothlet.context.run({}, () => [api.mod.attemptDelete("sx"), api.owner.holds("sx")]);
		expect(code).toBe("ok");
		expect(heldInView).toBe(false);
		const obj = await api.data.obj;
		expect("sx" in obj).toBe(true);
	});

	it("a control: a deny on the member's own path refuses the delete inside the run", async () => {
		const api = await boot([
			{ caller: "mod.**", target: "data.**:write", effect: "allow" },
			{ caller: "mod.**", target: "data.obj.sx", effect: "deny" }
		]);
		const code = await api.slothlet.context.run({}, () => api.mod.attemptDelete("sx"));
		expect(code).toBe(DENIED);
		const obj = await api.data.obj;
		expect("sx" in obj).toBe(true);
	});

	/**
	 * The host runs the delete is probed in: the full run `context.run` opens, the one `context.scope` opens, and the
	 * `run.self` view the host hands the module's code.
	 * @param {object} api - The api.
	 * @param {function(): *} fn - The code to run inside.
	 * @returns {Promise<*>} What the code answered.
	 */
	const RUN_FLOWS = {
		"a full run the host opens (context.run)": (api, fn) => api.slothlet.context.run({}, fn),
		"a full run the host opens (context.scope)": (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }),
		"a run.self the host opens": (api, fn) => api.slothlet.context.run.self({}, fn)
	};

	it.each(Object.entries(RUN_FLOWS))("a data member the run defines and deletes in the same run is plain JS > %s", async (_, open) => {
		const api = await boot(rules(""));
		const [out, heldInView] = await open(api, () => [api.mod.defineThenDelete("nx", "data"), api.owner.holds("nx")]);
		expect(out.define).toBe("ok");
		expect(out.del).toBe("ok");
		expect(heldInView).toBe(false);
	});

	it.each(Object.entries(RUN_FLOWS))(
		"an accessor the run defines and deletes in the same run answers the holder's call rule > %s",
		async (_, open) => {
			const api = await boot(rules(""));
			const [out, heldInView] = await open(api, () => [api.mod.defineThenDelete("sx", "accessor"), api.owner.holds("sx")]);
			expect(out.define).toBe("ok");
			expect(out.del).toBe(DENIED);
			expect(heldInView).toBe(true);
			const obj = await api.data.obj;
			expect("sx" in obj).toBe(true);
		}
	);

	// A partial descriptor merges into the member the run's view holds, as it does in plain JS: a `set` alone keeps the getter, so the
	// delete answers the holder's call rule; `get: undefined` leaves none, so the delete goes through as it does outside the run.
	const FLOWS = { "outside a run": (api, fn) => fn(), ...RUN_FLOWS };

	it.each(Object.entries(FLOWS))(
		"a define with only a set over the pair, then a delete, answers the holder's call rule > %s",
		async (_, open) => {
			const api = await boot(rules(""));
			const [out, heldInView] = await open(api, () => [api.mod.definePartialThenDelete("sx", "set"), api.owner.holds("sx")]);
			expect(out.define).toBe("ok");
			expect(out.del).toBe(DENIED);
			expect(heldInView).toBe(true);
			const obj = await api.data.obj;
			expect("sx" in obj).toBe(true);
		}
	);

	it.each(Object.entries(FLOWS))(
		"a define of get: undefined over the pair, then a delete, goes through as it does outside a run > %s",
		async (_, open) => {
			const api = await boot(rules(""));
			const [out, heldInView] = await open(api, () => [api.mod.definePartialThenDelete("sx", "undefined"), api.owner.holds("sx")]);
			expect(out.define).toBe("ok");
			expect(out.del).toBe("ok");
			expect(heldInView).toBe(false);
		}
	);
});
