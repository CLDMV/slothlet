/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-accessor-delete-deny-closed-node.test.vitest.mjs
 *	@Date: 2026-12-30T20:46:26+00:00 (1798663586)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:43-08:00 (1798825603)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete of an accessor inside a full-isolation run is refused by a deny on its holder even when the
 * instance closed the node after the run started (#1641).
 *
 * @description
 * Fixture (written at run time): `data/obj.mjs` default-exports the object the deletes are made on — a data member
 * `x`, a getter and setter pair `sx`, a getter-only `gonly` over a closure value — and `mod.mjs` deletes a member of
 * `data.obj`, answering the error code, "ok", or "refused". `owner.mjs` reads whether the node holds a member. The
 * deny is the issue's pair: a write grant on the data subtree and a bare deny on `data.obj`.
 *
 * The instance closes `data.obj` — non-extensible, sealed, or frozen — AFTER the run started, and the module deletes
 * each accessor inside that run. The same delete outside the run is refused (a plain-JS TypeError once the close made
 * the member non-configurable, `PERMISSION_DENIED` under a preventExtensions close, whose members stay configurable),
 * and the same delete inside a run against an open node is refused by #1624's gate. After the close the run's
 * kept-write path never reached the accessor's own gate (#1641): the delete answered normally and the removal was
 * kept in the run's record while the instance kept the member. The fix reads the accessor's gate on the closed-node
 * path as the trap handoff does for an open node, so every close kind refuses with `PERMISSION_DENIED`, the run's
 * view still shows the member, and the instance keeps it. The controls: with no deny at all the delete inside the
 * run goes through and the run's view hides the member (the node keeps it), and a deny on the member's own path
 * refuses the delete after the close as it did before. Eager and lazy; async and live (#1641).
 *
 * @module tests/vitests/suites/permissions/run-accessor-delete-deny-closed-node
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-accessor-delete-deny-closed-node");
const BASE = path.join(ROOT, "api");

const DENIED = "PERMISSION_DENIED";

/** The accessors the node holds, by what they are and the member they answer. */
const KINDS = [
	["the module's getter and setter pair", "sx"],
	["the module's getter-only accessor", "gonly"],
	["the accessor the host defined", "hx"]
];

/** The closes the instance makes after the run started, by name. */
const CLOSES = [
	["preventExtensions", (obj) => Object.preventExtensions(obj)],
	["seal", (obj) => Object.seal(obj)],
	["freeze", (obj) => Object.freeze(obj)]
];

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The rules: a write grant on the data subtree, and a deny on `data.obj` (null for no deny at all).
 * @param {string|null} holderDeny - null for no deny at all.
 * @param {boolean} memberDeny - Whether to deny the member's own path instead.
 * @returns {Array<object>} The rules.
 */
const rules = (holderDeny, memberDeny = false) => [
	{ caller: "mod.**", target: "data.**:write", effect: "allow" },
	...(holderDeny === null ? [] : [{ caller: "mod.**", target: memberDeny ? "data.obj.sx" : "data.obj", effect: "deny" }])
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

describe.each(matrix)("a delete of an accessor inside a run after the node closed > $mode / $runtime", ({ mode, runtime }) => {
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

	it.each(CLOSES.flatMap(([closeName, close]) => KINDS.map(([label, key]) => [`${label} (${closeName})`, key, close])))(
		"refuses the delete of %s when the instance closed the node after the run started",
		async (_, key, close) => {
			const api = await boot(rules("data.obj"), key === "hx");
			const [code, heldInView] = await api.slothlet.context.run({}, async () => {
				close(await api.data.obj);
				return [api.mod.attemptDelete(key), api.owner.holds(key)];
			});
			expect(code).toBe(DENIED);
			expect(heldInView).toBe(true);
			const obj = await api.data.obj;
			expect(key in obj).toBe(true);
		}
	);

	it.each(CLOSES)("a control: the same delete outside the run is refused after a %s", async (_, close) => {
		const api = await boot(rules("data.obj"));
		close(await api.data.obj);
		// Under preventExtensions the member stays configurable, so the delete is refused by the rules; seal and
		// freeze make it non-configurable, and the strict delete fails as plain JavaScript does.
		const expected = Object.isSealed(await api.data.obj) ? "TypeError" : DENIED;
		expect(api.mod.attemptDelete("sx")).toBe(expected);
	});

	it("a control: with no deny at all the delete inside the run goes through after the close", async () => {
		const api = await boot(rules(null));
		const [code, heldInView] = await api.slothlet.context.run({}, async () => {
			Object.preventExtensions(await api.data.obj);
			return [api.mod.attemptDelete("sx"), api.owner.holds("sx")];
		});
		expect(code).toBe("ok");
		expect(heldInView).toBe(false);
		const obj = await api.data.obj;
		expect("sx" in obj).toBe(true);
	});

	it("a control: a deny on the member's own path refuses the delete after the close", async () => {
		const api = await boot(rules("data.obj", true));
		const code = await api.slothlet.context.run({}, async () => {
			Object.preventExtensions(await api.data.obj);
			return api.mod.attemptDelete("sx");
		});
		expect(code).toBe(DENIED);
		const obj = await api.data.obj;
		expect("sx" in obj).toBe(true);
	});
});
