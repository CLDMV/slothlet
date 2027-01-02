/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-path-registrations.test.vitest.mjs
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
 * @fileoverview What a reload by path keeps and drops of what module code registered (#1449).
 *
 * @description
 * A reload by path runs only the files a load of that path builds, so only the event subscriptions and permission
 * principals that code of those files registered are dropped (they would not be registered again). A file the reload
 * does not read keeps what it registered. A member of a file reloads the level that holds the file.
 *
 * @module tests/vitests/suites/api-manager/reload-path-registrations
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

const GLOBAL = "__reloadPathRegistrations1449";

/**
 * Write files under a root.
 * @param {string} root - Folder.
 * @param {Record<string, string>} files - Path to source.
 * @returns {void}
 */
function write(root, files) {
	for (const [rel, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
		writeFileSync(path.join(root, rel), text);
	}
}

/**
 * A file with a `listen` function that subscribes to `ping1449` and records its tag on each delivery.
 * @returns {string} Source.
 */
const listener = () =>
	`import { self } from "@cldmv/slothlet/runtime";
export function listen(tag) {
	self.slothlet.event.on("ping1449", async () => {
		globalThis.${GLOBAL}.push(tag);
	});
}
`;

/**
 * A file with a `setup` function that registers a principal.
 * @param {string} name - Principal name.
 * @returns {string} Source.
 */
const principal = (name) =>
	`import { self } from "@cldmv/slothlet/runtime";
export function setup() {
	self.slothlet.permissions.principal.register("${name}", { key: (ctx) => ctx.u ?? null, resolve: () => ({ ok: true }) });
}
`;

const GUEST = `export async function use(fn) {
	try {
		return { ok: true, value: await fn() };
	} catch (err) {
		return { ok: false, code: err.code ?? String(err.message).slice(0, 40) };
	}
}
`;

for (const { config, name } of CONFIGS) {
	describe(`reload by path keeps what files it does not read registered (#1449) - ${name}`, () => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		/**
		 * Build an instance whose module `mod` holds the files.
		 * @param {Record<string, string>} files - The module's files.
		 * @param {object} [extra] - Extra slothlet options.
		 * @returns {Promise<object>} The instance.
		 */
		async function build(files, extra = {}) {
			root = makeTestTmpDirSync("reload-path-registrations");
			write(path.join(root, "base"), { "guest.mjs": GUEST });
			write(path.join(root, "mod"), files);
			globalThis[GLOBAL] = [];
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true, permissions: true } };
			api = await slothlet({ ...config, base: path.join(root, "base"), silent: true, api: apiConfig, ...extra });
			await api.slothlet.api.add("mod", path.join(root, "mod"), { id: "mod-1" });
			return api;
		}

		/**
		 * Emit the event and return the tags the listeners recorded, sorted.
		 * @returns {Promise<string[]>} Tags.
		 */
		const deliveries = async () => {
			globalThis[GLOBAL].length = 0;
			await api.slothlet.event.emit("ping1449", {});
			return [...globalThis[GLOBAL]].sort();
		};

		it("a listener a file outside the reload registered still hears events; one a file it reads registered does not", async () => {
			await build({
				"a/ear.mjs": listener(),
				"a/val.mjs": 'export function val() { return "a1"; }\n',
				"b/ear.mjs": listener(),
				"b/val.mjs": 'export function val() { return "b1"; }\n'
			});
			await api.mod.a.ear.listen("a");
			await api.mod.b.ear.listen("b");
			expect(await deliveries()).toEqual(["a", "b"]);
			await api.slothlet.api.reload("mod.a.val");
			expect(await deliveries()).toEqual(["b"]);
			await api.mod.a.ear.listen("a2");
			expect(await deliveries()).toEqual(["a2", "b"]);
		});

		it("a reload of the module's mount drops the listeners of every file, as before", async () => {
			await build({ "a/ear.mjs": listener(), "a/val.mjs": 'export function val() { return "a1"; }\n', "b/ear.mjs": listener() });
			await api.mod.a.ear.listen("a");
			await api.mod.b.ear.listen("b");
			await api.slothlet.api.reload("mod");
			expect(await deliveries()).toEqual([]);
		});

		it("a principal a file outside the reload registered stays; one a file it reads registered sleeps until registered again", async () => {
			await build(
				{
					"a/reg.mjs": principal("pa"),
					"a/val.mjs": 'export function val() { return "a1"; }\n',
					"b/reg.mjs": principal("pb"),
					"b/val.mjs": 'export function val() { return "b1"; }\n',
					"tgt/ta.mjs": 'export function ta() { return "ta"; }\n',
					"tgt/tb.mjs": 'export function tb() { return "tb"; }\n'
				},
				{
					permissions: {
						policy: "deny",
						rules: [
							{ caller: "mod.**", target: "slothlet.permissions.principal.**", effect: "allow" },
							{
								caller: "guest.**",
								target: "mod.tgt.ta",
								effect: "allow",
								requires: ["pa"],
								condition: (ctx, { principals }) => principals.pa.ok === true
							},
							{
								caller: "guest.**",
								target: "mod.tgt.tb",
								effect: "allow",
								requires: ["pb"],
								condition: (ctx, { principals }) => principals.pb.ok === true
							}
						]
					}
				}
			);
			await api.mod.a.reg.setup();
			await api.mod.b.reg.setup();
			const as = (fn) => api.slothlet.context.run({ u: "u1" }, () => api.guest.use(fn));
			expect(await as(() => api.mod.tgt.ta())).toMatchObject({ ok: true });
			expect(await as(() => api.mod.tgt.tb())).toMatchObject({ ok: true });
			await api.slothlet.api.reload("mod.a.val");
			expect(await as(() => api.mod.tgt.ta())).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });
			expect(await as(() => api.mod.tgt.tb())).toMatchObject({ ok: true });
			await api.mod.a.reg.setup();
			expect(await as(() => api.mod.tgt.ta())).toMatchObject({ ok: true });
		});

		it("a member of a file reloads the level that holds the file, and reads no other level", async () => {
			await build({
				"a/vals.mjs": 'export function val() { return "a1"; }\nexport function extra() { return "e1"; }\n',
				"a/other.mjs": 'export function other() { return "o1"; }\n',
				"b/vals.mjs": 'export function val() { return "b1"; }\nexport function extra() { return "be1"; }\n',
				"b/other.mjs": 'export function other() { return "bo1"; }\n'
			});
			expect(await api.mod.a.vals.val()).toBe("a1");
			expect(await api.mod.b.vals.val()).toBe("b1");
			write(path.join(root, "mod"), {
				"a/vals.mjs": 'export function val() { return "a2"; }\nexport function extra() { return "e2"; }\n',
				"b/vals.mjs": 'export function val() { return "b2"; }\nexport function extra() { return "be2"; }\n'
			});
			await api.slothlet.api.reload("mod.a.vals.val");
			expect(await api.mod.a.vals.val()).toBe("a2");
			expect(await api.mod.a.vals.extra()).toBe("e2");
			expect(await api.mod.b.vals.val()).toBe("b1");
		});
	});
}
