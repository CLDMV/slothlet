/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/refused-op-proxy-traps-1523.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T22:32:13-08:00 (1798871533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A refused operation on a module's own Proxy runs none of the Proxy's traps before it refuses (#1523),
 * and a caller denied a member of a parent runs none of that member's traps when it reads it (#1540's refusal rows).
 *
 * Fixture: `api_tests/api_test_1523_refused_op_proxy_traps`. The owner module exports its own Proxy with a
 * trap-recording forwarding handler; the reader module is denied the node. Every operation clears the trap log first,
 * so each log attributes to its own operation. The two rows the tip already answers (a refused member read and a
 * refused `Object.freeze` under the plain deny) are pinned as regression controls.
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_1523_refused_op_proxy_traps");
const BASE = path.join(FIXTURE, "base");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The plain deny: the node and everything beneath it. */
const PLAIN = [
	{ caller: "reader.**", target: "owner.p", effect: "deny" },
	{ caller: "reader.**", target: "owner.p.**", effect: "deny" }
];

/** The call-only deny (#1523's freeze row and #1540's denied member). */
const CALL = [
	{ caller: "reader.**", target: "owner.p:call", effect: "deny" },
	{ caller: "reader.**", target: "owner.p.**:call", effect: "deny" }
];

/** #1540: the caller is denied a call on the parent's Proxy members. */
const CALLER = [
	{ caller: "caller.**", target: "host.parent.fn:call", effect: "deny" },
	{ caller: "caller.**", target: "host.parent.frozen:call", effect: "deny" }
];

/** The stale-state deny: the node's `toJSON` and `then` reads, and the member the module adds to its own target afterwards. */
const LATE = [
	{ caller: "reader.**", target: "owner.p.toJSON", effect: "deny" },
	{ caller: "reader.**", target: "owner.p.then", effect: "deny" },
	{ caller: "reader.**", target: "owner.p.late", effect: "deny" }
];

/**
 * Whether an answer records a refusal, and with which code.
 * @param {string} answer - The recorded answer.
 * @returns {string|null} The refusal's code, or null when it was not refused.
 */
const refusalOf = (answer) => (answer.startsWith("REFUSED:") ? answer.slice("REFUSED:".length) : null);

describe.each(CONFIGS)("a refused operation on a module's own Proxy runs none of its traps — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<void>}
	 */
	async function load(rules) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.owner;
		await api.reader;
		await api.host;
		await api.caller;
	}

	it("a refused String(node) and JSON.stringify(node) run no traps and no getter", async () => {
		await load(PLAIN);
		await api.reader.capture();
		const rows = await api.reader.rows();
		for (const name of ["string", "json"]) {
			expect(refusalOf(rows[name].answer), `${name} is refused`).toBe("PERMISSION_DENIED");
			expect(rows[name].traps, `${name} runs no traps`).toEqual([]);
		}
	});

	it("a refused member read runs no traps and no getter (control, already correct at the tip)", async () => {
		await load(PLAIN);
		await api.reader.capture();
		const rows = await api.reader.rows();
		expect(refusalOf(rows.readG.answer), "the member read is refused").toBe("PERMISSION_DENIED");
		expect(rows.readG.traps, "the member read runs no traps").toEqual([]);
	});

	it("a refused Object.freeze under the plain deny runs no traps and leaves the target extensible (control, already correct at the tip)", async () => {
		await load(PLAIN);
		await api.reader.capture();
		const rows = await api.reader.rows();
		expect(refusalOf(rows.freeze.answer), "the freeze is refused").toBe("PERMISSION_DENIED");
		expect(rows.freeze.traps, "the freeze runs no traps").toEqual([]);
		expect(await api.owner.targetExtensible(), "the target stays extensible").toBe(true);
	});

	it("a refused node read runs no traps, on the second read too", async () => {
		await load(PLAIN);
		await api.reader.capture();
		const rows = await api.reader.rows();
		for (const name of ["nodeRead1", "nodeRead2"]) {
			expect(refusalOf(rows[name].answer), `${name} is refused`).toBe("PERMISSION_DENIED");
			expect(rows[name].traps, `${name} runs no traps`).toEqual([]);
		}
	});

	it("a member the module adds to its own Proxy's target after the state was made is refused with none of its traps", async () => {
		await load(LATE);
		await api.reader.capture();
		const rows = await api.reader.rows();
		// The member's path alone is denied, with no kind left at it: the machinery would run the Proxy's traps to
		// answer the ask, and the rules leave the path neither read nor call, so every member ask — the late
		// `toJSON` the serialization probes, the late `late` the read reads — is refused before anything is asked
		// of the Proxy. A member whose path the rules leave a kind at is not refused here: a reader denied only
		// the read of it reads a member the Proxy does not hold as `undefined`, and a member the module adds to
		// its own target after the state was made reads for a reader allowed to read it (the next row).
		expect(refusalOf(rows.lateJson.answer), "the member-denied serialization is refused").toBe("PERMISSION_DENIED");
		expect(rows.lateJson.traps, "the member-denied serialization runs no traps").toEqual([]);
		expect(rows.lateJson.answer, "the late toJSON is left out of the serialization").not.toContain("J2");
		expect(refusalOf(rows.readLate.answer), "the stale member read is refused").toBe("PERMISSION_DENIED");
		expect(rows.readLate.traps, "the stale member read runs no traps").toEqual([]);
		expect(rows.thenAwait.answer, "the awaited node settles, nothing of the module's asked").toBe("object");
		expect(rows.thenAwait.traps, "the await asks no trap of the Proxy").toEqual([]);
	});

	it("a member the module adds to its own target after the state was made reads for a reader allowed to read it", async () => {
		await load([{ caller: "reader.**", target: "owner.p.toJSON", effect: "deny" }]);
		await api.reader.capture();
		const rows = await api.reader.rows();
		// The state was made over the target as it was, before the module added `late` to it: the ask still goes
		// to the Proxy, so the member the reader is allowed to read reads as it reads on the plain object —
		// `undefined` before the module adds it, its value after.
		expect(rows.preLate.answer, "the member is not there before the module adds it").toBe("undefined");
		expect(rows.readLate.answer, "the member added after the first read reads").toBe("L");
	});

	it("a refused Object.freeze under a :call deny runs no traps and leaves the target unfrozen", async () => {
		await load(CALL);
		await api.reader.capture();
		const rows = await api.reader.rows();
		expect(refusalOf(rows.freeze.answer), "the freeze is refused").toBe("PERMISSION_DENIED");
		expect(rows.freeze.traps, "the freeze runs no traps").toEqual([]);
		expect(await api.owner.targetExtensible(), "the target stays unfrozen").toBe(true);
	});

	it("a caller denied a member runs none of that member's traps reading it, the second read too (#1540)", async () => {
		await load(CALLER);
		const rows = await api.caller.rows();
		for (const name of ["readFn", "readFn2"]) {
			expect(refusalOf(rows[name].answer), `${name} is refused`).toBe("PERMISSION_DENIED");
			expect(rows[name].traps, `${name} runs no traps`).toEqual([]);
		}
		expect(refusalOf(rows.callFn.answer), "the call is refused").toBe("PERMISSION_DENIED");
	});
});
