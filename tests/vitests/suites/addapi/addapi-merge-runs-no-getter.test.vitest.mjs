/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-merge-runs-no-getter.test.vitest.mjs
 *	@Date: 2026-12-20T23:56:19-08:00 (1797839779)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:01:53-08:00 (1797850913)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An add in merge or merge-replace mode, a replace add, and the remove of one read members by descriptor: no getter on either module's default-export object runs (#1846).
 *
 * @description
 * Each row mounts a base module and adds a second at the same path. A getter counter stays at 0 through the add and the remove, nested getters
 * included, with permissions off and on, and the accessor is carried over as an accessor: a read afterwards runs it once, as a read of a plain
 * object's accessor does.
 *
 * @module tests/vitests/suites/addapi/addapi-merge-runs-no-getter
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_getter_merge");
const COUNTS = Symbol.for("slothlet.test.i1846.counts");
const count = () => globalThis[COUNTS] ?? {};

const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { mode: "on", policy: "allow", rules: [] }],
	["permissions on, a gated getter", { mode: "on", policy: "allow", rules: [{ caller: "**", target: "h.box.live2", effect: "deny" }] }]
];

for (const { config, name } of getMatrixConfigs()) {
	describe.each(PERMISSIONS)(`an add and a remove run no getter > ${name} > %s`, (_label, permissions) => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
			delete globalThis[COUNTS];
		});

		it.each(["merge", "merge-replace", "replace"])("%s", async (mode) => {
			delete globalThis[COUNTS];
			api = await slothlet({
				...config,
				base: path.join(ROOT, "base"),
				silent: true,
				...(permissions ? { permissions } : {}),
				api: { ...config.api, collision: { mode: { initial: "merge", api: mode } }, mutations: { add: true, remove: true } }
			});
			await api.slothlet.api.add("h", path.join(ROOT, "add", "h"), { id: "x" });
			expect(count()).toEqual({});
			// The members the added module's getters define are on the node as accessors, the shape Object.defineProperty copies give a plain object.
			const shapeOf = (descriptor) => ({
				getter: typeof descriptor?.get === "function",
				value: descriptor !== undefined && "value" in descriptor,
				enumerable: descriptor?.enumerable,
				configurable: descriptor?.configurable
			});
			const added = (await import(pathToFileURL(path.join(ROOT, "add", "h", "box.mjs")).href)).default;
			const twin = { nested: {} };
			Object.defineProperty(twin, "live2", Object.getOwnPropertyDescriptor(added, "live2"));
			Object.defineProperty(twin.nested, "deep2", Object.getOwnPropertyDescriptor(added.nested, "deep2"));
			expect(shapeOf(Object.getOwnPropertyDescriptor(api.h.box, "live2"))).toEqual(shapeOf(Object.getOwnPropertyDescriptor(twin, "live2")));
			expect(shapeOf(Object.getOwnPropertyDescriptor(api.h.box.nested, "deep2"))).toEqual(
				shapeOf(Object.getOwnPropertyDescriptor(twin.nested, "deep2"))
			);
			expect(shapeOf(Object.getOwnPropertyDescriptor(api.h.box, "live2")).getter).toBe(true);
			expect(shapeOf(Object.getOwnPropertyDescriptor(api.h.box, "live2")).value).toBe(false);
			expect(count()).toEqual({});
			// The host's read is not checked by the rules and the getter answers it once. A module's read is checked: refused where a rule names the accessor, answered where none does.
			expect(api.h.box.live2).toBe("a");
			expect(count()["add.live2"]).toBe(1);
			delete globalThis[COUNTS];
			if (_label.includes("gated")) {
				await expect((async () => api.r.read.live2())()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			} else {
				expect(await api.r.read.live2()).toBe("a");
			}
			delete globalThis[COUNTS];
			await api.slothlet.api.remove("x");
			expect(count()).toEqual({});
			// What the base held stays, and a read afterwards runs the getter once, as a read of a plain object's accessor does.
			expect(api.h.box.plain).toBe(1);
			expect(api.h.box.live).toBe("b");
			expect(count()["base.live"]).toBe(1);
		});
	});
}
