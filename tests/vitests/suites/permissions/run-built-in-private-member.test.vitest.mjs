/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-built-in-private-member.test.vitest.mjs
 *	@Date: 2027-01-01T00:00:00-08:00 (1798790400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T01:31:29-08:00 (1798795889)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A private member (`_key`) of a Map or a Date a file exports as default is held to its module in a full
 * run, as it is outside one (#2584). The guest reads, lists and writes the member through `self` inside
 * `slothlet.context.run()` — with nothing mounted, and with the run mounting a module of its own — and every answer is
 * the same the read gets outside the run.
 *
 * @description
 * The bug (#2584, seen on b1de3462f): outside a run and in a partial run the guest's read of the Map's or the Date's
 * `_key` throws `PERMISSION_DENIED`, the name is not listed, and the write is refused. In a full run the read answers
 * `"K"` and the name is listed; when the run has also mounted something, the write goes through too, and the owner then
 * reads the written value in that run. The rows pin the issue's expected table: in both full runs the read is
 * `PERMISSION_DENIED`, `_key` is not listed, and the write is refused — with no rule, with `guest.**` allowed
 * `**:write`, and under `policy: "deny"` with an allow on `**` — eager and lazy, on both runtimes.
 *
 * @module tests/vitests/suites/permissions/run-built-in-private-member
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** The module's files: the Map and the Date exported as default, a Map with no private member, the owner module, and the guest module of its own. The guest's leaves are single-word and name what they act on by argument. */
const FILES = {
	"api/map.mjs": `const value = new Map([["a", 1]]);
value._key = "K";
export default value;
`,
	"api/date.mjs": `const value = new Date(0);
value._stamp = "S";
export default value;
`,
	"api/plain.mjs": `export default new Map([["a", 1]]);
`,
	"api/own.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const key = () => self.map._key;
export const stamp = () => self.date._stamp;
`,
	"guest/look/read.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const read = (target) => target.split(".").reduce((value, name) => value[name], self);
`,
	"guest/look/list.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const list = (name, member) => Object.keys(self[name]).includes(member);
`,
	"guest/look/write.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const write = (name, member, value) => (self[name][member] = value);
`,
	"guest/look/descriptor/read.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const read = (name, member) => Object.getOwnPropertyDescriptor(self, name).value[member];
`,
	"guest/look/descriptor/list.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const list = (name, member) => Object.keys(Object.getOwnPropertyDescriptor(self, name).value).includes(member);
`,
	"guest/look/descriptor/write.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const write = (name, member, value) => (Object.getOwnPropertyDescriptor(self, name).value[member] = value);
`,
	"guest/look/map.mjs": `import { self } from "@cldmv/slothlet/runtime";
import { types } from "node:util";
export const entry = () => self.map.get("a");
export const viewed = () => types.isProxy(self.map);
`,
	"guest/look/plain.mjs": `import { self } from "@cldmv/slothlet/runtime";
import { types } from "node:util";
export const entry = () => self.plain.get("a");
export const viewed = () => types.isProxy(self.plain);
`
};

/**
 * A read, a listing answer or a write, or the code that names what it threw.
 * @param {Function} step - The operation.
 * @returns {Promise<string|*>} The answer, or `ERR:`-prefixed code.
 */
async function answer(step) {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.constructor?.name}`;
	}
}

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])(
	"a private member of a default-exported Map or Date is held to its module in a full run (#2584) > $mode-$runtime",
	({ mode, runtime }) => {
		let opened = [];
		let roots = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
			for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
		});

		/**
		 * Open the api over the issue's files, with the permission options given.
		 * @param {{rules?: Array<object>, policy?: string}} [options] - The rules, and the policy when not `"allow"`.
		 * @returns {Promise<object>} The api.
		 */
		async function openApi({ rules = [], policy = "allow" } = {}) {
			const root = makeTestTmpDirSync("run-built-in-private-member");
			roots.push(root);
			for (const [file, source] of Object.entries(FILES)) {
				mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
				writeFileSync(path.join(root, file), source);
			}
			const api = await slothlet({
				base: path.join(root, "api"),
				mode,
				runtime,
				permissions: { mode: "on", policy, rules },
				silent: true
			});
			opened.push(api);
			await api.slothlet.api.add("guest", path.join(root, "guest"));
			return api;
		}

		/**
		 * The guest's answers for the Map's `_key` and the Date's `_stamp`, read and written inside the run given. The
		 * write is held to one of two refusal codes, both of them a refusal: the ownership check answers
		 * `LOOSE_SET_NOT_OWNED` where it fires first, the member's privacy `PERMISSION_DENIED` where it does. The rows
		 * whose rules grant the guest's write standing pin the privacy code alone, the one refusal left there.
		 * @param {object} api - The api.
		 * @param {Function} inRun - Runs a step inside the run under test.
		 * @returns {Promise<object>} What the guest got.
		 */
		async function guestAnswers(api, inRun) {
			return {
				readKey: await inRun(() => answer(() => api.guest.look.read("map._key"))),
				readStamp: await inRun(() => answer(() => api.guest.look.read("date._stamp"))),
				listKey: await inRun(() => answer(() => api.guest.look.list("map", "_key"))),
				listStamp: await inRun(() => answer(() => api.guest.look.list("date", "_stamp"))),
				writeKey: await inRun(() => answer(() => api.guest.look.write("map", "_key", "W"))),
				writeStamp: await inRun(() => answer(() => api.guest.look.write("date", "_stamp", "W")))
			};
		}

		it("a full run answers as the read outside it does", async () => {
			const api = await openApi();
			const outside = await guestAnswers(api, (step) => step());
			expect(outside.readKey).toBe("ERR:PERMISSION_DENIED");
			expect(outside.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(outside.listKey).toBe(false);
			expect(outside.listStamp).toBe(false);
			expect(
				["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"],
				`outside writes (${outside.writeKey} / ${outside.writeStamp})`
			).toContain(outside.writeKey);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"]).toContain(outside.writeStamp);
			const inside = await guestAnswers(api, (step) => api.slothlet.context.run({}, step));
			expect(inside.readKey, `full-run read (${inside.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(inside.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(inside.listKey, `full-run list (${inside.listKey})`).toBe(false);
			expect(inside.listStamp).toBe(false);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"], `full-run writes (${inside.writeKey} / ${inside.writeStamp})`).toContain(
				inside.writeKey
			);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"]).toContain(inside.writeStamp);
		});

		it("a full run that mounted something answers as the read outside it does", async () => {
			const api = await openApi();
			const guest = path.join(roots.at(-1), "guest");
			const inside = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return guestAnswers(api, (run) => run());
			});
			expect(inside.readKey, `mounted-run read (${inside.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(inside.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(inside.listKey, `mounted-run list (${inside.listKey})`).toBe(false);
			expect(inside.listStamp).toBe(false);
			expect(
				["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"],
				`mounted-run writes (${inside.writeKey} / ${inside.writeStamp})`
			).toContain(inside.writeKey);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"]).toContain(inside.writeStamp);
			expect(await api.own.key(), "the owner reads what it held").toBe("K");
			expect(await api.own.stamp()).toBe("S");
		});

		it("a write rule does not lift the member's privacy in a full run", async () => {
			const api = await openApi({ rules: [{ caller: "guest.**", target: "**:write", effect: "allow" }] });
			const inside = await guestAnswers(api, (step) => api.slothlet.context.run({}, step));
			expect(inside.readKey, `read under the write rule (${inside.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(inside.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(inside.listKey).toBe(false);
			expect(inside.listStamp).toBe(false);
			// The rule grants the write standing, so the ownership check passes and the member's privacy is the only refusal
			// left: the write answers PERMISSION_DENIED, deterministically.
			expect(inside.writeKey, `write under the rule (${inside.writeKey} / ${inside.writeStamp})`).toBe("ERR:PERMISSION_DENIED");
			expect(inside.writeStamp).toBe("ERR:PERMISSION_DENIED");
			const guest = path.join(roots.at(-1), "guest");
			const mounted = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return guestAnswers(api, (run) => run());
			});
			expect(mounted.readKey, `mounted read under the write rule (${mounted.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(mounted.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(mounted.listKey).toBe(false);
			expect(mounted.listStamp).toBe(false);
			expect(mounted.writeKey, `mounted write under the rule (${mounted.writeKey} / ${mounted.writeStamp})`).toBe("ERR:PERMISSION_DENIED");
			expect(mounted.writeStamp).toBe("ERR:PERMISSION_DENIED");
		});

		it("a deny policy with an allow on everything answers the same in a full run", async () => {
			const api = await openApi({ policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] });
			const inside = await guestAnswers(api, (step) => api.slothlet.context.run({}, step));
			expect(inside.readKey, `read under the deny policy (${inside.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(inside.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(inside.listKey).toBe(false);
			expect(inside.listStamp).toBe(false);
			// Under the deny policy the ownership check, not the write rule, answers the write: it fires LOOSE_SET_NOT_OWNED
			// (observed on every runtime), and the row holds the write to a refusal by either check rather than pin which
			// fires first — the member is held either way, which the reads and the listings above pin.
			expect(
				["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"],
				`writes under the deny policy (${inside.writeKey} / ${inside.writeStamp})`
			).toContain(inside.writeKey);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"]).toContain(inside.writeStamp);
			const guest = path.join(roots.at(-1), "guest");
			const mounted = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return guestAnswers(api, (run) => run());
			});
			expect(mounted.readKey, `mounted read under the deny policy (${mounted.readKey})`).toBe("ERR:PERMISSION_DENIED");
			expect(mounted.readStamp).toBe("ERR:PERMISSION_DENIED");
			expect(mounted.listKey).toBe(false);
			expect(mounted.listStamp).toBe(false);
			expect(
				["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"],
				`mounted writes under the deny policy (${mounted.writeKey} / ${mounted.writeStamp})`
			).toContain(mounted.writeKey);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"]).toContain(mounted.writeStamp);
		});

		it("the member is held through a member descriptor in a run that mounted something", async () => {
			const api = await openApi();
			const guest = path.join(roots.at(-1), "guest");
			const answers = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return {
					read: await answer(() => api.guest.look.descriptor.read("map", "_key")),
					list: await answer(() => api.guest.look.descriptor.list("map", "_key")),
					write: await answer(() => api.guest.look.descriptor.write("map", "_key", "W"))
				};
			});
			expect(answers.read, `descriptor read (${answers.read})`).toBe("ERR:PERMISSION_DENIED");
			expect(answers.list, `descriptor list (${answers.list})`).toBe(false);
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"], `descriptor write (${answers.write})`).toContain(answers.write);
			expect(await api.own.key(), "the owner reads what it held").toBe("K");
		});

		it("the Map still works as a Map through the view in a run that mounted something", async () => {
			const api = await openApi();
			const guest = path.join(roots.at(-1), "guest");
			const got = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return { entry: await api.guest.look.map.entry(), viewed: await api.guest.look.map.viewed() };
			});
			expect(got.entry, `the entry the view answers (${got.entry})`).toBe(1);
			expect(got.viewed, "the view is the reader's, and it answers the Map's own reads").toBe(true);
		});

		it("a Map with no private member is handed as itself to a module the write rules grant", async () => {
			const api = await openApi({ rules: [{ caller: "guest.**", target: "**:write", effect: "allow" }] });
			const guest = path.join(roots.at(-1), "guest");
			const got = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", guest);
				return { bare: await api.guest.look.plain.viewed(), entry: await answer(() => api.guest.look.plain.entry()) };
			});
			expect(got.bare, "the bare copy, not a view").toBe(false);
			expect(got.entry, `the plain Map's own entry (${got.entry})`).toBe(1);
		});
	}
);
