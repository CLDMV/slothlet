/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-held-function.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function a file exported before a reload keeps running as its own leaf while the reload's copy of the
 * file is still evaluating its top level.
 *
 * @description
 * Fixture (written to tmp/): `win/d2/w.mjs` (mounted as module `w`) waits on a gate the test controls at its top level on its
 * second load, then compiles a string with `vm`. Its `f()` compiles a string with `vm` too. Rules open the capability to
 * `w.d2.**` and deny it to `w.d2.w.f`. A function held from before the reload stays refused while the new top level is
 * waiting, and a rule on the folder still opens the new top level.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-held-function");
const OPEN = { caller: "**", target: "**", effect: "allow" };
const REFUSED = "refused";
const KEY = "__reloadHeldFunction1496";

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const mode of ["eager", "lazy"]) MATRIX.push({ runtime, mode });
}

const GATED = `import vm from "node:vm";
const gate = globalThis.${KEY};
gate.loads++;
if (gate.loads > 1) {
	gate.reached();
	await gate.wait;
}
let top;
try {
	top = vm.runInThisContext("1+1");
} catch {
	top = "refused";
}
export function f() {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
}
export function g() {
	return top;
}
`;

const STAMPED = `const log = globalThis.${KEY};
log.urls.push(new Error().stack);
export function f() {
	return 1;
}
`;

const PLAIN = `import vm from "node:vm";
let outcome;
try {
	outcome = vm.runInThisContext("1+1");
} catch {
	outcome = "refused";
}
export function f() {
	return outcome;
}
`;

const PLAIN_JS_ESM = `import vm from "node:vm";
export function f() {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
}
`;

const PLAIN_TS = `import vm from "node:vm";
export function f(): unknown {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
}
`;

const PLAIN_JS_CJS = `const vm = require("node:vm");
module.exports = {
	f() {
		try {
			return vm.runInThisContext("1+1");
		} catch {
			return "refused";
		}
	}
};
`;

const TOP_CALL = (body) => `const vm = require("node:vm");
const gate = globalThis.${KEY};
gate.loads++;
if (gate.loads > 1 && gate.held) gate.results.push(gate.held());
${body}
`;

const CJS_BODY = `module.exports = {
	f() {
		try {
			return vm.runInThisContext("1+1");
		} catch {
			return "refused";
		}
	}
};`;

const CJS_HELPER_BODY = `function helper() {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
}
module.exports = {
	f() {
		return helper();
	}
};`;

const HAND_A = `module.exports = {
	run() {
		return globalThis.${KEY}.b();
	}
};
`;

const HAND_B = `const vm = require("node:vm");
globalThis.${KEY}.b = () => {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
};
module.exports = {
	f() {
		return 1;
	}
};
`;

const HAND_Z = `const gate = globalThis.${KEY};
gate.loads++;
if (gate.loads > 1 && gate.held) gate.results.push(gate.held());
module.exports = {
	f() {
		return 1;
	}
};
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "win", "d2"), { recursive: true });
	mkdirSync(path.join(ROOT, "mod", "d2"), { recursive: true });
	mkdirSync(path.join(ROOT, "base"), { recursive: true });
	for (const [dir, file, pkg, body] of [
		["cjsext", "w.cjs", "{}", CJS_BODY],
		["cjsjs", "w.js", "{}", CJS_BODY],
		["cjstype", "w.js", '{"type":"commonjs"}', CJS_BODY],
		["cjshelp", "w.cjs", "{}", CJS_HELPER_BODY]
	]) {
		mkdirSync(path.join(ROOT, dir, "d2"), { recursive: true });
		writeFileSync(path.join(ROOT, dir, "package.json"), pkg + "\n");
		writeFileSync(path.join(ROOT, dir, "d2", file), TOP_CALL(body));
	}
	mkdirSync(path.join(ROOT, "hand", "d2"), { recursive: true });
	writeFileSync(path.join(ROOT, "hand", "package.json"), "{}\n");
	writeFileSync(path.join(ROOT, "hand", "d2", "a.cjs"), HAND_A);
	writeFileSync(path.join(ROOT, "hand", "d2", "b.cjs"), HAND_B);
	writeFileSync(path.join(ROOT, "hand", "d2", "z.cjs"), HAND_Z);

	writeFileSync(path.join(ROOT, "base", "plain.mjs"), "export function p() {\n\treturn 1;\n}\n");
	writeFileSync(path.join(ROOT, "win", "d2", "w.mjs"), GATED);
	mkdirSync(path.join(ROOT, "stamp", "d2"), { recursive: true });
	writeFileSync(path.join(ROOT, "stamp", "d2", "w.mjs"), STAMPED);
	writeFileSync(path.join(ROOT, "mod", "d2", "evil.mjs"), PLAIN);
	mkdirSync(path.join(ROOT, "ts", "d2"), { recursive: true });
	writeFileSync(path.join(ROOT, "ts", "d2", "w.ts"), PLAIN_TS);
	for (const [dir, source] of [
		["jsesm", PLAIN_JS_ESM],
		["jscjs", PLAIN_JS_CJS]
	]) {
		mkdirSync(path.join(ROOT, dir, "d2"), { recursive: true });
		writeFileSync(path.join(ROOT, dir, "package.json"), "{}\n");
		writeFileSync(path.join(ROOT, dir, "d2", "w.js"), source);
	}
});

afterAll(() => {
	delete globalThis[KEY];
	rmSync(ROOT, { recursive: true, force: true });
});

function newGate() {
	const gate = { loads: 0 };
	gate.arrived = new Promise((resolve) => {
		gate.reached = resolve;
	});
	gate.wait = new Promise((resolve) => {
		gate.open = resolve;
	});
	globalThis[KEY] = gate;
	return gate;
}

function boot(entry, base, rules) {
	return slothlet({
		base: path.join(ROOT, base),
		runtime: entry.runtime,
		mode: entry.mode,
		silent: true,
		permissions: { policy: "deny", caller: { attribution: "precise" }, rules: [OPEN, ...rules] }
	});
}

describe("a function held from before a reload while the reload's top level waits", () => {
	it.each(MATRIX)(
		"stays refused where its own rule denies, and the folder's rule opens the new top level [$runtime/$mode]",
		async (entry) => {
			const gate = newGate();
			const api = await boot(entry, "base", [
				{ caller: "w.d2.**", target: "capability:code", effect: "allow" },
				{ caller: "w.d2.w.f", target: "capability:code", effect: "deny" }
			]);
			try {
				await api.slothlet.api.add("w", path.join(ROOT, "win"), { id: "w" });
				const held = api.w.d2.w.f;
				expect(await held()).toBe(REFUSED);
				const reload = api.slothlet.api.reload("w.d2");
				// A lazy tree evaluates the file on the first read after the reload, not during it.
				let read = null;
				if (entry.mode === "lazy") {
					await reload;
					read = api.w.d2.w.g();
				}
				await gate.arrived;
				const during = held();
				gate.open();
				await reload;
				await read;
				expect(await during).toBe(REFUSED);
				expect(await api.w.d2.w.g()).toBe(2);
				expect(await held()).toBe(REFUSED);
			} finally {
				gate.open();
				await api.shutdown();
			}
		}
	);
});

describe("a rule on a bare file does not open its top level", () => {
	it.each(MATRIX)("before or after the reload [$runtime/$mode]", async (entry) => {
		const api = await boot(entry, "base", [{ caller: "m.d2.evil", target: "capability:code", effect: "allow" }]);
		try {
			await api.slothlet.api.add("m", path.join(ROOT, "mod"), { id: "m" });
			const before = await api.m.d2.evil.f();
			await api.slothlet.api.reload("m.d2");
			const after = await api.m.d2.evil.f();
			expect({ before, after }).toEqual({ before: REFUSED, after: REFUSED });
		} finally {
			await api.shutdown();
		}
	});
});

describe("a function held from before a reload of a .js file, called while the reload is pending", () => {
	const JS_MATRIX = [];
	for (const entry of MATRIX) {
		for (const dir of ["jsesm", "jscjs"]) JS_MATRIX.push({ ...entry, dir });
	}
	it.each(JS_MATRIX)("is never granted what its own rule denies [$runtime/$mode/$dir]", async (entry) => {
		const api = await boot(entry, "base", [
			{ caller: "w.d2.**", target: "capability:code", effect: "allow" },
			{ caller: "w.d2.w.f", target: "capability:code", effect: "deny" }
		]);
		try {
			await api.slothlet.api.add("w", path.join(ROOT, entry.dir), { id: "w" });
			const held = api.w.d2.w.f;
			expect(await held()).toBe(REFUSED);
			let granted = 0;
			let calls = 0;
			for (let round = 0; round < 8; round++) {
				let pending = true;
				const reload = api.slothlet.api.reload("w.d2").finally(() => {
					pending = false;
				});
				for (let tick = 0; pending && tick < 5000; tick++) {
					await new Promise((resolve) => setImmediate(resolve));
					calls++;
					if ((await held()) !== REFUSED) granted++;
				}
				await reload;
			}
			expect(calls).toBeGreaterThan(0);
			expect(granted).toBe(0);
		} finally {
			await api.shutdown();
		}
	});
});

describe("reloads of one file started back to back", () => {
	it.each([
		{ runtime: "live", mode: "eager" },
		{ runtime: "async", mode: "eager" }
	])("each import the file under its own stamp, also when started in the same millisecond [$runtime/$mode]", async (entry) => {
		globalThis[KEY] = { urls: [] };
		const api = await boot(entry, "base", []);
		try {
			await api.slothlet.api.add("w", path.join(ROOT, "stamp"), { id: "w" });
			await Promise.all([api.slothlet.api.reload("w.d2"), api.slothlet.api.reload("w.d2"), api.slothlet.api.reload("w.d2")]);
			const stamps = globalThis[KEY].urls.map((stack) => /[?&]_reload=([^&#:)\s]+)/.exec(stack)?.[1] ?? null);
			const reloaded = stamps.filter((stamp) => stamp !== null);
			expect(reloaded.length).toBe(3);
			expect(new Set(reloaded).size).toBe(3);
		} finally {
			await api.shutdown();
		}
	});
});

describe("a function held from before a reload of a .ts file, called while the reload is pending", () => {
	const TS_MATRIX = [];
	for (const entry of MATRIX) TS_MATRIX.push({ ...entry });
	it.each(TS_MATRIX)("is never granted what its own rule denies [$runtime/$mode]", async (entry) => {
		const api = await slothlet({
			base: path.join(ROOT, "base"),
			runtime: entry.runtime,
			mode: entry.mode,
			silent: true,
			typescript: "fast",
			permissions: {
				policy: "deny",
				caller: { attribution: "precise" },
				rules: [
					OPEN,
					{ caller: "w.d2.**", target: "capability:code", effect: "allow" },
					{ caller: "w.d2.w.f", target: "capability:code", effect: "deny" }
				]
			}
		});
		try {
			await api.slothlet.api.add("w", path.join(ROOT, "ts"), { id: "w" });
			const held = api.w.d2.w.f;
			expect(await held()).toBe(REFUSED);
			let granted = 0;
			let calls = 0;
			for (let round = 0; round < 8; round++) {
				let pending = true;
				const reload = api.slothlet.api.reload("w.d2").finally(() => {
					pending = false;
				});
				for (let tick = 0; pending && tick < 5000; tick++) {
					await new Promise((resolve) => setImmediate(resolve));
					calls++;
					if ((await held()) !== REFUSED) granted++;
				}
				await reload;
			}
			expect(calls).toBeGreaterThan(0);
			expect(granted).toBe(0);
		} finally {
			await api.shutdown();
		}
	});
});

describe("a CommonJS copy's top level calling a function held from before the reload", () => {
	const CJS_MATRIX = [];
	for (const entry of MATRIX) {
		for (const dir of ["cjsext", "cjsjs", "cjstype", "cjshelp"]) CJS_MATRIX.push({ ...entry, dir });
	}
	it.each(CJS_MATRIX)("the held function stays refused every time [$runtime/$mode/$dir]", async (entry) => {
		const gate = { loads: 0, results: [], held: null };
		globalThis[KEY] = gate;
		const api = await boot(entry, "base", [
			{ caller: "w.d2.**", target: "capability:code", effect: "allow" },
			{ caller: "w.d2.w.f", target: "capability:code", effect: "deny" }
		]);
		try {
			await api.slothlet.api.add("w", path.join(ROOT, entry.dir), { id: "w" });
			gate.held = api.w.d2.w.f;
			expect(await gate.held()).toBe(REFUSED);
			for (let round = 0; round < 3; round++) {
				await api.slothlet.api.reload("w.d2");
				await api.w.d2.w.f();
			}
			const results = await Promise.all(gate.results);
			expect(results).toEqual([REFUSED, REFUSED, REFUSED]);
		} finally {
			await api.shutdown();
		}
	});
});

describe("a closure a file handed out, reached through a held function while a CommonJS reload runs", () => {
	it.each(MATRIX)("is decided as the file whose code it is (b), with a's call as its ceiling [$runtime/$mode]", async (entry) => {
		const gate = { loads: 0, results: [], held: null };
		globalThis[KEY] = gate;
		const api = await boot(entry, "base", [
			{ caller: "hand.d2.b.**", target: "capability:code", effect: "allow" },
			{ caller: "hand.d2.a.**", target: "capability:code", effect: "deny" }
		]);
		try {
			await api.slothlet.api.add("hand", path.join(ROOT, "hand"), { id: "hand" });
			gate.held = api.hand.d2.a.run;
			// The closure is decided as the file whose code it is (b, which is allowed), under the leaf whose call it runs inside (a,
			// which is denied): refused through a held function of a, at rest and while another file's CommonJS reload runs.
			const atRest = await gate.held();
			expect(atRest).toBe(REFUSED);
			for (let round = 0; round < 3; round++) {
				await api.slothlet.api.reload("hand.d2");
				await api.hand.d2.a.run();
			}
			const results = await Promise.all(gate.results);
			expect(results).toEqual([atRest, atRest, atRest]);
		} finally {
			await api.shutdown();
		}
	});
});

describe("a reload, a remove and a re-add in a row", () => {
	it("each import the file under its own stamp [live/eager]", async () => {
		globalThis[KEY] = { urls: [] };
		const api = await boot({ runtime: "live", mode: "eager" }, "base", []);
		try {
			await api.slothlet.api.add("w", path.join(ROOT, "stamp"), { id: "w" });
			for (let round = 0; round < 5; round++) {
				await api.slothlet.api.reload("w.d2");
				await api.slothlet.api.remove("w");
				await api.slothlet.api.add("w", path.join(ROOT, "stamp"), { id: "w" });
			}
			const reloaded = globalThis[KEY].urls
				.map((stack) => /[?&]_reload=([^&#:)\s]+)/.exec(stack)?.[1] ?? null)
				.filter((stamp) => stamp !== null);
			expect(reloaded.length).toBe(10);
			expect(new Set(reloaded).size).toBe(10);
		} finally {
			await api.shutdown();
		}
	});
});
