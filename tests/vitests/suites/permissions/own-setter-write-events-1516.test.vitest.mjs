/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-events-1516.test.vitest.mjs
 *	@Date: 2026-12-23T09:57:58-08:00 (1798048678)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:00:19-08:00 (1798048819)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter the host writes, under a write deny: the accepted write reports no denial, a refused one reports
 * exactly one, and a node another module mounted beneath the setter's own is refused for the base module too.
 * @module tests/vitests/suites/permissions/own-setter-write-events-1516
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-events-1516");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of ["base", "plug"]) mkdirSync(path.join(ROOT, dir), { recursive: true });
	writeFileSync(
		path.join(ROOT, "base", "cfg.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
export const obj = {
	store: 1,
	map: new Map(),
	date: new Date(0),
	set: new Set(),
	bytes: new Uint8Array(2),
	set mapped(v) { this.map.set("a", v); },
	set dated(v) { this.date.setTime(v); },
	set added(v) { this.set.add(v); },
	set filled(v) { this.bytes.fill(v); },
	set mappedLater(v) { const map = this.map; map.set("b", v); globalThis.__later1516 = Promise.resolve().then(() => map.set("c", v)).then(() => "ok", (error) => error.code); },
	set own(v) { this.store = v; },
	set leaf(v) { self.cfg.write(v); },
	set under(v) { self.cfg.obj.plug.st.val = v; }
};
export function write(v) { self.cfg.obj.store = v; }
`
	);
	writeFileSync(path.join(ROOT, "plug", "st.mjs"), "export const val = 0;\nexport const other = 1;\n");
	writeFileSync(path.join(ROOT, "plug", "zz.mjs"), "export const q = 1;\n");
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe.each(getMatrixConfigs({ hook: { enabled: true } }))(
	"a setter the host writes, its denials and what it owns ($name)",
	({ config }) => {
		it("reports a denial for the refused writes alone", async () => {
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "base"),
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "cfg.**:write", effect: "deny" }] }
			});
			try {
				await api.cfg.obj;
				const denied = [];
				api.slothlet.lifecycle.on("permission:denied", (event) => denied.push(event.target));

				api.cfg.obj.own = 2;
				expect(api.cfg.obj.store).toBe(2);
				expect(denied).toEqual([]);

				expect(() => (api.cfg.obj.leaf = 3)).toThrow(expect.objectContaining({ code: "PERMISSION_DENIED" }));
				expect(api.cfg.obj.store).toBe(2);
				expect(denied).toHaveLength(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("does not reach a node another module mounted beneath its own", async () => {
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "base"),
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "cfg.**:write", effect: "deny" }] }
			});
			try {
				await api.slothlet.api.add("cfg.obj.plug", path.join(ROOT, "plug"));
				await api.cfg.obj;
				await api.cfg.obj.plug.st;
				expect(() => (api.cfg.obj.under = 4)).toThrow(expect.objectContaining({ code: "PERMISSION_DENIED" }));
				expect(api.cfg.obj.plug.st.val).toBe(0);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("changes a built-in data member of its node in a run as the host does, and only while it runs", async () => {
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "base"),
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "cfg.**:write", effect: "deny" }] }
			});
			try {
				await api.cfg.obj;
				await api.slothlet.context.run.self({}, async (view) => {
					view.cfg.obj.mapped = 7;
					expect(view.cfg.obj.map.get("a")).toBe(7);
					view.cfg.obj.dated = 9;
					expect(view.cfg.obj.date.getTime()).toBe(9);
					view.cfg.obj.added = 5;
					expect(view.cfg.obj.set.has(5)).toBe(true);
					view.cfg.obj.filled = 6;
					expect(view.cfg.obj.bytes[1]).toBe(6);
					view.cfg.obj.mappedLater = 8;
					expect(view.cfg.obj.map.get("b")).toBe(8);
					expect(await globalThis.__later1516).toBe("PERMISSION_DENIED");
					expect(view.cfg.obj.map.has("c")).toBe(false);
				});
			} finally {
				delete globalThis.__later1516;
				await api.slothlet.shutdown();
			}
		});
	}
);
