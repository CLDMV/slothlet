/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-stack-attribution.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call made deep in a stack is attributed to its module (#1481).
 *
 * @description
 * A module's call reaches slothlet through wrapper frames, and the stack read that names the calling module widens when it
 * was cut short. At a recursion depth of 200 and of 2,000 frames a module denied `vault.**` is still refused when it reads
 * `self.vault.secret`, calls `self.vault.get()` or writes `self.vault.x`, an allowed module still reads, and
 * `self.slothlet.metadata.caller()` still names the calling module (with permissions off as well). The same inside a run and
 * inside a getter the host reads. Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/permissions/deep-stack-attribution
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const seen = new Set();
const CONFIGS = getMatrixConfigs().filter(({ config }) => {
	const key = `${config.mode}/${config.runtime}`;
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
});

const DEPTHS = [200, 2000];

/**
 * The helper is outside the api folder, so it is host code: it recurses and then makes the access, which leaves the module's
 * own frame `depth` frames further out than slothlet's.
 */
const HELPER = `export function read(n, node) {
	if (n === 0) return node.secret;
	const result = read(n - 1, node);
	return result;
}

export function call(n, fn) {
	if (n === 0) return fn();
	const result = call(n - 1, fn);
	return result;
}

export function write(n, node) {
	if (n === 0) {
		node.x = 1;
		return "wrote";
	}
	const result = write(n - 1, node);
	return result;
}
`;

/** The module both `deep` (denied) and `ok` (allowed) are made from. */
const MODULE = `import { self } from "@cldmv/slothlet/runtime";
import { read as helperRead, call as helperCall, write as helperWrite } from "../lib/deep.mjs";

export function read(n) {
	return helperRead(n, self.vault);
}

export function call(n) {
	return helperCall(n, self.vault.get);
}

export function write(n) {
	return helperWrite(n, self.vault);
}

export function who(n) {
	return helperCall(n, self.helper.who);
}

export function run(cb) {
	return cb();
}

export function viaOk(n) {
	return self.ok.run(() => helperRead(n, self.vault));
}

export function viaOkCall(n) {
	return self.ok.run(() => helperCall(n, self.vault.get));
}

export function viaOkWrite(n) {
	return self.ok.run(() => helperWrite(n, self.vault));
}

export function viaOkWho(n) {
	return self.ok.run(() => helperCall(n, self.helper.who));
}

export const hosted = {
	get secret() {
		return helperRead(2000, self.vault);
	}
};
`;

const FILES = {
	"vault.mjs": 'export const secret = "s3";\nexport function get() {\n\treturn "g";\n}\n',
	"helper.mjs": 'import { self } from "@cldmv/slothlet/runtime";\nexport function who() {\n\treturn self.slothlet.metadata.caller();\n}\n',
	"deep.mjs": MODULE,
	"ok.mjs": MODULE
};

/**
 * A module that hands its work to the event loop from a call (a callback the loop runs later, in that call's flow), recursing `depth` frames of
 * host code before each access, so the module's own frame is far from slothlet's.
 * @param {number} depth - The recursion depth.
 * @returns {string} The module's text.
 */
const started = (depth) => `import { self } from "@cldmv/slothlet/runtime";
import { read as helperRead, call as helperCall, write as helperWrite } from "../lib/deep.mjs";

export function outcome() {
	return new Promise((resolve) => {
		setImmediate(() => {
		const out = {};
		const run = (name, step) => {
			try {
				out[name] = step();
			} catch (error) {
				out[name] = "threw " + (error?.code ?? error?.constructor?.name);
			}
		};
		run("read", () => helperRead(${depth}, self.vault));
		run("call", () => helperCall(${depth}, self.vault.get));
		run("write", () => helperWrite(${depth}, self.vault));
		run("who", () => JSON.stringify(helperCall(${depth}, self.helper.who)));
		resolve(out);
	});
	});
}
`;

/**
 * What a step answers: the value, or the code or name of what it threw.
 * @param {Function} step - The step.
 * @returns {Promise<*>} The answer.
 */
async function attempt(step) {
	try {
		return await step();
	} catch (error) {
		return `threw ${error?.code ?? error?.constructor?.name}`;
	}
}

for (const { config, name } of CONFIGS) {
	describe(`a call deep in the stack is attributed to its module (#1481) - ${name}`, () => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		/**
		 * Build the instance, with the deny rule on or the permission system off.
		 * @param {boolean} enforce - Whether permissions are on.
		 * @returns {Promise<object>} The instance.
		 */
		async function build(enforce, files = FILES) {
			root = makeTestTmpDirSync("deep-stack-attribution");
			mkdirSync(path.join(root, "api"), { recursive: true });
			mkdirSync(path.join(root, "lib"), { recursive: true });
			for (const [rel, text] of Object.entries(files)) writeFileSync(path.join(root, "api", rel), text);
			writeFileSync(path.join(root, "lib", "deep.mjs"), HELPER);
			const permissions = enforce ? { policy: "allow", rules: [{ caller: "deep.**", target: "vault.**", effect: "deny" }] } : undefined;
			api = await slothlet({ ...config, base: path.join(root, "api"), silent: true, ...(permissions ? { permissions } : {}) });
			return api;
		}

		describe.each(DEPTHS)("work a module hands to the event loop, at a depth of %i frames", (depth) => {
			it("a denied module is refused to read, call and write, and an allowed one is not", async () => {
				await build(true, { ...FILES, "deep.mjs": started(depth), "ok.mjs": started(depth) });
				const denied = await api.deep.outcome();
				for (const op of ["read", "call", "write"]) expect(String(denied[op]), `deep ${op}`).toContain("PERMISSION_DENIED");
				const allowed = await api.ok.outcome();
				expect(allowed.read).toBe("s3");
				expect(allowed.call).toBe("g");
				expect(allowed.write).toBe("wrote");
				expect(allowed.who).toContain("ok");
			});

			it("permissions off: the caller is still named and nothing is refused", async () => {
				await build(false, { ...FILES, "deep.mjs": started(depth), "ok.mjs": started(depth) });
				const answer = await api.deep.outcome();
				expect(answer.read).toBe("s3");
				expect(answer.who).toContain("deep");
			});
		});

		describe.each(DEPTHS)("at a depth of %i frames", (depth) => {
			it.each(["viaOk", "viaOkCall", "viaOkWrite"])("a denied module's callback run by an allowed module, %s, is refused", async (op) => {
				await build(true);
				expect(String(await attempt(() => api.deep[op](depth)))).toContain("PERMISSION_DENIED");
			});

			it("the same callback of an allowed module reads", async () => {
				await build(true);
				expect(await api.ok.viaOk(depth)).toBe("s3");
				expect(await api.ok.viaOkCall(depth)).toBe("g");
				expect(await api.ok.viaOkWrite(depth)).toBe("wrote");
			});

			it("metadata.caller() names the module whose callback made the call, an allowed module run by another", async () => {
				await build(true);
				expect(JSON.stringify(await api.ok.viaOkWho(depth))).toContain("ok");
			});

			it.each(["read", "call", "write"])("a module denied vault.** is refused to %s", async (op) => {
				await build(true);
				expect(String(await attempt(() => api.deep[op](depth)))).toContain("PERMISSION_DENIED");
			});

			it.each([
				["read", "s3"],
				["call", "g"],
				["write", "wrote"]
			])("an allowed module still can %s", async (op, answer) => {
				await build(true);
				expect(await api.ok[op](depth)).toBe(answer);
			});

			it("metadata.caller() names the calling module, permissions on and off", async () => {
				for (const enforce of [true, false]) {
					await build(enforce);
					const caller = await api.ok.who(depth);
					expect(JSON.stringify(caller)).toContain("ok");
					await api.shutdown();
					api = null;
					rmSync(root, { recursive: true, force: true });
				}
			});

			it("a denied module is refused inside a run as well", async () => {
				await build(true);
				const answer = await api.slothlet.context.run({}, () => attempt(() => api.deep.read(depth)));
				expect(String(answer)).toContain("PERMISSION_DENIED");
			});
		});

		it("a getter the host reads, deep in the stack, is attributed to its module: denied for deep", async () => {
			await build(true);
			expect(String(await attempt(() => api.deep.hosted.secret))).toContain("PERMISSION_DENIED");
		});

		it("a getter the host reads, deep in the stack, still reads for an allowed module", async () => {
			await build(true);
			expect(await api.ok.hosted.secret).toBe("s3");
		});
	});
}
