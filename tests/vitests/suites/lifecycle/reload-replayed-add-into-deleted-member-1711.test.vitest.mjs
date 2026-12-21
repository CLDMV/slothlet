/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-replayed-add-into-deleted-member-1711.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00+00:00 (1797638400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:28:06-08:00 (1797794886)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload does not bring a member the host deleted back under a merging add (#1711).
 *
 * @description
 * The host deletes a member the base load put on the tree (`pair.second`, a file's node) and then adds a
 * module at that member's path. With the instance's merging collision mode the add finds nothing standing
 * there, so it mounts on its own: `api.pair.second.v()` reads the added value, and the base file's other
 * export stays gone. A full reload rebuilds the base node from its file and replays the recorded add, which
 * currently merges into the rebuilt node — the member the host deleted is back, so the read gives the base
 * file's own value. The reload must give the same answer the same steps give without one: the deleted
 * member stays deleted and the add stands alone. A per-call `merge-replace` mode without the config's
 * `api.collision.override` is locked and runs as the instance's mode, so it reads the same.
 *
 * The take-off reads the ownership records the reload carried over per add: a second add that merged into
 * the first one's mount must not mask the delete the first add stood over, and the invalidated state the
 * first take-off leaves must survive the next reload, so the member stays deleted across every reload. A
 * member whose value is a primitive — the file's default export is a number — leaves no invalidated node
 * behind, so the delete is recorded on the path's ownership entries themselves, and the same steps keep the
 * add standing for it too. A member only the impl holds — a class-instance prototype getter on a module's
 * default export, or a getter export an add mounted — deletes without its getter running or throwing:
 * presence is read from the descriptor, never the value, so the host's `delete` carries no getter side
 * effect, a throwing getter cannot turn it into a throw, and the delete is still recorded so the reload
 * does not resurrect the member. A root member the host defined as an accessor deletes the same way — the
 * root's delete reads the member off its own descriptor, never its value, so the getter never runs for
 * the delete and the member stays gone through a reload. A member whose value is a module's own Proxy — the file default-exports
 * an object holding Proxies whose handler counts every ask each sees, one over an object and one over a
 * function — deletes with no trap ask but the Proxy's own `deleteProperty`: plain JS asks a Proxy nothing
 * else on the way to a delete, so the presence check reads what the wrapper's own data answers (the
 * composition layer's record for a layer, the impl's own descriptor otherwise) instead of asking the
 * Proxy's `getOwnPropertyDescriptor`, and the function-impl fixed-property check skips a Proxy impl
 * entirely — a plain function's own descriptor answers it, and the Proxy's is never asked. A
 * member whose value is `undefined` — one the host set to `undefined`
 * before deleting it — is held too: presence, not the value, decides, so the add keeps standing over it
 * as well. A base-module reload
 * (`api.slothlet.api.reload(".")`, with or without a path) rebuilds the base's tree in place rather than
 * replaying the history: the member the host deleted must not come back under the add's mount there
 * either, and a full reload after it must keep the add standing. A replace-mode add overwrites whatever
 * stands at the path anyway, so its reload takes nothing off first and emits no `impl:removed` — the
 * answers it reads stay the ones the old flow gave. Where the namespace keeps a sibling member the
 * delete never empties it and the prune never fires, so the sibling shape works the same with and
 * without the fix — a pin on the scope of the prune the take-off skips.
 *
 * The contrast pins the behaviour the fix must keep: at a member the host did NOT delete, a merging add
 * keeps merging into what the base load rebuilt, in eager and lazy mode alike.
 *
 * @module tests/vitests/suites/lifecycle/reload-replayed-add-into-deleted-member-1711
 */

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const testDir = path.join(__dirname, "temp-1711-deleted-member");
const baseDir = path.join(testDir, "base");
// A variant of the base whose `pair` namespace keeps a second member: there the empty-parent prune never
// fires (the namespace is not emptied by the delete), so the take-off carrier survives on its own — the
// prune change's scope is the emptied namespace, and this base pins that the sibling shape keeps working.
const baseDirWithSibling = path.join(testDir, "base-sibling");
// A variant whose `pair.second` member is a primitive (the file's default export is a number): the delete
// of a primitive leaves no invalidated node behind — the ownership record holds the raw value — so the
// reload's take-off must find the delete another way, and the same steps must keep the add standing.
const baseDirPrimitive = path.join(testDir, "base-primitive");
// The primitive base with a sibling member in the namespace, so the delete never empties `pair`.
const baseDirPrimitiveWithSibling = path.join(testDir, "base-primitive-sibling");
// A base whose `second` member sits at the api root (a file at the base's top level): the delete of a root
// member runs the root's own delete trap, whose record the reload's replay reads like a node's (#1711).
const baseDirRoot = path.join(testDir, "base-root");
// The root base with a primitive `second` (the file's default export is a number): the root's delete record
// is the only one a primitive leaves, so the reload's replay must find it there too.
const baseDirRootPrimitive = path.join(testDir, "base-root-primitive");
// A base whose `deep.a` namespace holds two file members: the delete of the ancestor takes the whole subtree
// off, and an add mounted at the descendant `deep.a.b` stands where the delete left — a reload must not
// bring the ancestor's other member, or the descendant's own base members, back under the add.
const baseDirDeep = path.join(testDir, "base-deep");
// A base whose `box` member is a class instance a module default-exports: its `x` getter lives on the
// prototype, so the wrapper does not hold it — only the impl does — and its `boom` getter throws.
const baseDirClass = path.join(testDir, "base-class");
// A base whose module default-exports an object holding the module's own Proxies (over a module-private
// object, and over a module-private function) beside controls that read back the asks each Proxy's
// handler has seen: a delete of a member a Proxy holds must ask it nothing but its own `deleteProperty`.
const baseDirProxy = path.join(testDir, "base-proxy");

beforeAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(path.join(baseDir, "pair"), { recursive: true });
	await fs.writeFile(
		path.join(baseDir, "pair", "second.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			'export const v = () => "second";',
			'export const w = () => "base-w";',
			"// A delete module code makes of the member the module itself holds, for the rows a module makes the delete.",
			"export const drop = () => {",
			"	delete self.pair.second;",
			"	return true;",
			"};",
			""
		].join("\n")
	);
	await fs.mkdir(path.join(baseDirWithSibling, "pair"), { recursive: true });
	await fs.writeFile(path.join(baseDirWithSibling, "pair", "second.mjs"), 'export const v = () => "second";\n');
	await fs.writeFile(path.join(baseDirWithSibling, "pair", "first.mjs"), 'export const u = () => "first";\n');
	await fs.mkdir(path.join(baseDirPrimitive, "pair"), { recursive: true });
	await fs.writeFile(path.join(baseDirPrimitive, "pair", "second.mjs"), "export default 42;\n");
	await fs.mkdir(path.join(baseDirPrimitiveWithSibling, "pair"), { recursive: true });
	await fs.writeFile(path.join(baseDirPrimitiveWithSibling, "pair", "second.mjs"), "export default 42;\n");
	await fs.writeFile(path.join(baseDirPrimitiveWithSibling, "pair", "first.mjs"), 'export const u = () => "first";\n');
	await fs.mkdir(baseDirRoot, { recursive: true });
	await fs.writeFile(
		path.join(baseDirRoot, "second.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			'export const v = () => "second";',
			'export const w = () => "base-w";',
			"// What the module keeps of its own root member, and the deletes and put-backs the rows make it make.",
			"let kept;",
			"export const keep = () => {",
			"	kept = self.second;",
			"	return true;",
			"};",
			"export const drop = () => {",
			"	delete self.second;",
			"	return true;",
			"};",
			"export const putBack = () => {",
			"	self.second = kept;",
			"	return true;",
			"};",
			"export const move = () => {",
			"	self.moved = self.second;",
			"	delete self.second;",
			"	return true;",
			"};",
			""
		].join("\n")
	);
	await fs.mkdir(baseDirRootPrimitive, { recursive: true });
	await fs.writeFile(path.join(baseDirRootPrimitive, "second.mjs"), "export default 42;\n");
	await fs.mkdir(path.join(baseDirDeep, "deep", "a"), { recursive: true });
	await fs.writeFile(path.join(baseDirDeep, "deep", "a", "c.mjs"), 'export const v = () => "base-c";\n');
	await fs.writeFile(path.join(baseDirDeep, "deep", "a", "b.mjs"), 'export const b1 = () => "base-b1";\n');
	await fs.mkdir(baseDirClass, { recursive: true });
	await fs.writeFile(
		path.join(baseDirClass, "box.mjs"),
		[
			"const events = [];",
			"class Box {",
			'	get x() { events.push("x"); return 1; }',
			'	get boom() { throw new Error("getter boom"); }',
			"}",
			"export default new Box();",
			"export const readEvents = () => events.length;",
			""
		].join("\n")
	);
	await fs.mkdir(baseDirProxy, { recursive: true });
	await fs.writeFile(
		path.join(baseDirProxy, "pd.mjs"),
		[
			"const target = { vis: 1 };",
			'const fn = () => "fp";',
			"fn.customProp = 1;",
			"const asks = { del: 0, has: 0, gopd: 0, get: 0 };",
			"const count = {",
			"	deleteProperty(t, key) { asks.del += 1; return Reflect.deleteProperty(t, key); },",
			"	has(t, key) { asks.has += 1; return Reflect.has(t, key); },",
			"	getOwnPropertyDescriptor(t, key) { asks.gopd += 1; return Reflect.getOwnPropertyDescriptor(t, key); },",
			"	get(t, key) { asks.get += 1; return Reflect.get(t, key); }",
			"};",
			"export default {",
			"	l2h: new Proxy(target, count),",
			"	fp: new Proxy(fn, count),",
			"	ctl: {",
			"		asks: () => ({ ...asks })",
			"	}",
			"};",
			""
		].join("\n")
	);
});

afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

for (const { config, name } of getMatrixConfigs()) {
	describe(`A reload replays a merging add into a member the host deleted (#1711) > ${name}`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Create an instance with this suite's matrix config and every mutation enabled.
		 * @param {object} [extra] - Extra api config merged over the matrix config's.
		 * @param {string} [base] - The base directory to load; the empty-namespace base unless given.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance(extra = {}, base = baseDir) {
			return slothlet({
				...config,
				base,
				silent: true,
				api: {
					...config.api,
					mutations: { add: true, remove: true, reload: true },
					...extra
				}
			});
		}

		it("keeps the add standing alone when the host deleted the member before it", async () => {
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("reads the same when the add asks for merge-replace without the override", async () => {
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } }, { collision: { mode: "merge-replace" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("reads the same when the add asks for merge-replace with the override", async () => {
			api = await createInstance({ collision: { ...config.api?.collision, override: true } });
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } }, { collision: { mode: "merge-replace" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("still merges into a member the host did not delete", async () => {
			api = await createInstance();
			await api.pair;
			await api.slothlet.api.add("pair.second", { exports: { u: () => "added" } });
			expect(api.pair.second.v()).toBe("second");
			expect(api.pair.second.u()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("second");
			expect(api.pair.second.u()).toBe("added");
		});

		it("keeps the first add standing when a second add merged into it before the reload", async () => {
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added-a" } });
			await api.slothlet.api.add("pair.second", { exports: { u: () => "added-b" } });
			expect(api.pair.second.v()).toBe("added-a");
			expect(api.pair.second.u()).toBe("added-b");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added-a");
			expect(api.pair.second.u()).toBe("added-b");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the add standing across a second reload", async () => {
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the take-off working when the namespace keeps a sibling member", async () => {
			// With a second member still in `pair`, the delete never empties the namespace, so the prune the
			// take-off skips never fired here in the first place — the carrier survives on its own, and both
			// reloads keep the add standing while the sibling still reads its base value.
			api = await createInstance({}, baseDirWithSibling);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
		});

		it("keeps the add standing when the member the host deleted is a primitive export", async () => {
			// `pair.second` is the file's default export, a raw number: a delete of it leaves no invalidated node
			// behind — the ownership record holds the raw value — so the reload's take-off must find the delete
			// another way, and the same steps must keep the add standing across every reload.
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			expect(api.pair.second).toBe(42);
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("reads the same for a primitive member when the add asks for merge-replace without the override", async () => {
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } }, { collision: { mode: "merge-replace" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("reads the same for a primitive member when the add asks for merge-replace with the override", async () => {
			api = await createInstance({ collision: { ...config.api?.collision, override: true } }, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } }, { collision: { mode: "merge-replace" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("keeps the add standing for a primitive member when the namespace keeps a sibling", async () => {
			api = await createInstance({}, baseDirPrimitiveWithSibling);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.first.u()).toBe("first");
		});

		it("deletes a member only the impl holds without invoking its getter", async () => {
			// `box.x` is a class-instance prototype getter and the module default-exports the instance, so only
			// the impl holds the member: the delete must not read its value — plain JS `delete` never runs a
			// getter, and a delete that runs one carries the getter's side effect into the host's `delete`,
			// including on deletes a later branch refuses.
			api = await createInstance({}, baseDirClass);
			await api.box;
			expect(api.box.readEvents()).toBe(0);
			expect(delete api.box.x).toBe(true);
			expect(api.box.readEvents()).toBe(0);
		});

		it("deletes a member only the impl holds without running a throwing getter", async () => {
			api = await createInstance({}, baseDirClass);
			await api.box;
			let deleted;
			expect(() => {
				deleted = delete api.box.boom;
			}).not.toThrow();
			expect(deleted).toBe(true);
		});

		it("deletes an impl-held getter export without invoking it and keeps it deleted across the reload", async () => {
			// The add's `w` is a getter the tree snapshotted to its value while the add mounted, so this row
			// holds with and without the fix: the delete never reads the getter, and the delete is still
			// recorded on presence, so the reload replays the add without the member the host took off — the
			// add stands, `w` stays gone, and the base's own `v` stays gone too. The reload's replay reads the
			// getter once more while it mounts the add (a second run), so the count after the reload is 2.
			let getterRuns = 0;
			api = await createInstance();
			await api.pair;
			delete api.pair.second.v;
			await api.slothlet.api.add("pair.second.v", {
				exports: {
					get w() {
						getterRuns += 1;
						return "added-w";
					}
				}
			});
			expect(api.pair.second.v.w).toBe("added-w");
			expect(getterRuns).toBe(1);
			expect(delete api.pair.second.v.w).toBe(true);
			expect(getterRuns).toBe(1);
			await api.slothlet.reload();
			await api.pair;
			expect(typeof api.pair.second.v).toBe("object");
			expect(api.pair.second.v.w).toBeUndefined();
			expect(getterRuns).toBe(2);
		});

		it("deletes a member of a module's own Proxy with no trap ask but the delete itself", async () => {
			// Plain JS `delete proxy.member` asks the Proxy nothing but `deleteProperty` — no `has`, no
			// `getOwnPropertyDescriptor`, no `get` on the way. The presence check for the delete record reads
			// what the wrapper's own data answers (the composition layer's record for a layer, the impl's own
			// descriptor otherwise), so the asks the Proxy sees over the delete are one `deleteProperty` and
			// nothing else — the counts are read as deltas, since loading the node asks the Proxy's
			// `getOwnPropertyDescriptor` while the build materializes it.
			api = await createInstance({}, baseDirProxy);
			await api.pd.l2h;
			const before = await api.pd.ctl.asks();
			delete api.pd.l2h.vis;
			const after = await api.pd.ctl.asks();
			expect(after.del - before.del).toBe(1);
			expect(after.has - before.has).toBe(0);
			expect(after.gopd - before.gopd).toBe(0);
			expect(after.get - before.get).toBe(0);
		});

		it("deletes a member of a module's own Proxy over a function with no trap ask but the delete itself", async () => {
			// The function-Proxy shape: the node's impl is the callable layer over the Proxy, and the
			// function-impl fixed-property check skips a Proxy impl — a plain function's own descriptor
			// answers it, and the Proxy's is never asked — where it used to run the Proxy's
			// `getOwnPropertyDescriptor` through the layer. The asks the Proxy sees over the delete are one
			// `deleteProperty` and nothing else, as for the object shape above; the counts are read as deltas,
			// since loading the node asks the Proxy's `getOwnPropertyDescriptor` while the build materializes it.
			api = await createInstance({}, baseDirProxy);
			await api.pd.fp;
			const before = await api.pd.ctl.asks();
			delete api.pd.fp.customProp;
			const after = await api.pd.ctl.asks();
			expect(after.del - before.del).toBe(1);
			expect(after.has - before.has).toBe(0);
			expect(after.gopd - before.gopd).toBe(0);
			expect(after.get - before.get).toBe(0);
		});

		it("keeps the add standing when the deleted member's value is undefined", async () => {
			// The host sets the member to `undefined` before deleting it: the wrapper holds the member with an
			// undefined value, and the record is made on PRESENCE, not on a defined value, so the reload keeps
			// the add standing instead of merging it into the resurrected member.
			api = await createInstance();
			await api.pair;
			api.pair.second = undefined;
			expect(api.pair.second).toBeUndefined();
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the add standing when the base module is reloaded by path", async () => {
			// A base-module reload (`api.slothlet.api.reload(".")`) rebuilds the base's tree in place: the member
			// the host deleted must not come back under the add's mount, and a full reload after it must keep the
			// add standing too.
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.api.reload(".");
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the add standing when the base module is reloaded without a path", async () => {
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.api.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the add standing when a base-module reload rebuilds a primitive member", async () => {
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.api.reload(".");
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("keeps the add standing for a primitive member across a base-module reload and a full reload after it", async () => {
			// Shape A: the delete is made, the add mounts over it, a base-module reload rebuilds the base member
			// and takes it off again with the kept delete — and a full reload after that replays the add against
			// what the delete left, so the rebuilt member never merges into the add.
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.api.reload(".");
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("keeps the member deleted for a primitive member when a base-module reload runs before the add", async () => {
			// Shape I: the delete is made and a base-module reload rebuilds the base member — the kept delete
			// takes it off again, and the reload's replay must still find the delete when the add mounts over
			// it afterwards, so a full reload after the add keeps it standing.
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.reload(".");
			await api.pair;
			expect(api.pair.second).toBeUndefined();
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("keeps the member deleted for a primitive member when a full reload runs before the add", async () => {
			// Shape J: the delete is made and a full reload rebuilds the base member — the kept delete takes it
			// off again, and the delete's record must live on the reload's own records, so the add that mounts
			// over it afterwards stands alone across the next full reload.
			api = await createInstance({}, baseDirPrimitive);
			await api.pair;
			delete api.pair.second;
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second).toBeUndefined();
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
		});

		it("keeps the add standing when the host deleted a root member and a full reload rebuilds it", async () => {
			// `second` is a file at the base's top level, so the delete runs the root's own delete trap: the
			// record it makes is what the replayed add's take-off reads, for a node member and, with nothing
			// to invalidate, for a primitive one.
			api = await createInstance({}, baseDirRoot);
			await api;
			delete api.second;
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
		});

		it("keeps the add standing when the host deleted a root member and a base-module reload rebuilds it", async () => {
			api = await createInstance({}, baseDirRoot);
			await api;
			delete api.second;
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
			await api.slothlet.api.reload(".");
			await api;
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
		});

		it("keeps the add standing when the host deleted a primitive root member and a full reload rebuilds it", async () => {
			api = await createInstance({}, baseDirRootPrimitive);
			await api;
			expect(api.second).toBe(42);
			delete api.second;
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("added");
		});

		it("keeps the add standing when the host deleted a primitive root member and a base-module reload rebuilds it", async () => {
			api = await createInstance({}, baseDirRootPrimitive);
			await api;
			delete api.second;
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			await api.slothlet.api.reload(".");
			await api;
			expect(api.second.v()).toBe("added");
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("added");
		});

		it("deletes a root accessor member without invoking its getter and keeps it gone through a reload", async () => {
			// A root member the host defined as an accessor (`rootDefine` accepts an accessor descriptor): the
			// root's delete must not read the member's value — presence is read from the own descriptor, never
			// the value, so the getter never runs — and the delete is still recorded, so the member stays gone
			// through a reload.
			let calls = 0;
			api = await createInstance();
			await api;
			Object.defineProperty(api, "ghost", {
				get: () => {
					calls += 1;
					return "ghost";
				},
				configurable: true
			});
			expect(api.ghost).toBe("ghost");
			expect(calls).toBe(1);
			expect(delete api.ghost).toBe(true);
			expect(api.ghost).toBeUndefined();
			expect(calls).toBe(1);
			await api.slothlet.reload();
			await api;
			expect(api.ghost).toBeUndefined();
			expect(calls).toBe(1);
		});

		it("deletes a root accessor member without running a throwing getter", async () => {
			// A throwing accessor getter must not turn the host's `delete` into a throw: the root's delete reads
			// the member's presence off its own descriptor, which runs nothing.
			api = await createInstance();
			await api;
			Object.defineProperty(api, "boom", {
				get: () => {
					throw new Error("no");
				},
				configurable: true
			});
			let deleted;
			expect(() => {
				deleted = delete api.boom;
			}).not.toThrow();
			expect(deleted).toBe(true);
			expect(api.boom).toBeUndefined();
		});

		it("keeps a member the host deleted gone when the add that stood over it is removed", async () => {
			// Removing the add reverts the spot to what the previous module had there (#1496): the host had
			// deleted the member, so the spot stays gone — not the rebuilt base member, and not after a reload
			// either.
			api = await createInstance();
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			await api.slothlet.api.remove("pair.second");
			await api.pair;
			expect(api.pair.second).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second).toBeUndefined();
		});

		it("keeps only what the add brings when the host deleted the member's ancestor", async () => {
			// The host deleted `deep.a`, the ancestor, and the add mounted at its descendant `deep.a.b`: the
			// replayed add's take-off reads the delete the ancestor's record holds, so a reload keeps the whole
			// deleted subtree off — the base members of `deep.a.b`, and the sibling `deep.a.c`, never come back
			// under the add.
			api = await createInstance({}, baseDirDeep);
			await api.deep;
			delete api.deep.a;
			await api.slothlet.api.add("deep.a.b", { exports: { x: () => "added-x" } });
			expect(api.deep.a.b.x()).toBe("added-x");
			await api.slothlet.reload();
			await api.deep;
			expect(api.deep.a.b.x()).toBe("added-x");
			expect(api.deep.a.b.b1).toBeUndefined();
			expect(api.deep.a.c).toBeUndefined();
		});

		it("keeps only what the add brings when the host deleted the member's ancestor and a base-module reload rebuilds it", async () => {
			api = await createInstance({}, baseDirDeep);
			await api.deep;
			delete api.deep.a;
			await api.slothlet.api.add("deep.a.b", { exports: { x: () => "added-x" } });
			expect(api.deep.a.b.x()).toBe("added-x");
			await api.slothlet.api.reload(".");
			await api.deep;
			expect(api.deep.a.b.x()).toBe("added-x");
			expect(api.deep.a.b.b1).toBeUndefined();
			expect(api.deep.a.c).toBeUndefined();
			await api.slothlet.reload();
			await api.deep;
			expect(api.deep.a.b.x()).toBe("added-x");
			expect(api.deep.a.b.b1).toBeUndefined();
			expect(api.deep.a.c).toBeUndefined();
		});

		it("replaces what the host deleted without taking the rebuilt member off first", async () => {
			// A runtime `lifecycle.on` subscriber is dropped with the replaced instance, so the removal a reload
			// announces is read through the config's own `lifecycle` subscribers, which every reload copy
			// registers again.
			const removed = [];
			api = await slothlet({
				...config,
				base: baseDir,
				silent: true,
				lifecycle: { "impl:removed": (data) => removed.push(data) },
				api: {
					...config.api,
					mutations: { add: true, remove: true, reload: true },
					collision: { ...config.api?.collision, override: true }
				}
			});
			await api.pair;
			delete api.pair.second;
			await api.slothlet.api.add("pair.second", { exports: { v: () => "replaced" } }, { collision: { mode: "replace" } });
			expect(api.pair.second.v()).toBe("replaced");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("replaced");
			expect(api.pair.second.w).toBeUndefined();
			expect(removed).toHaveLength(0);
		});

		it("keeps a module's put-back member whole through a reload", async () => {
			// The module keeps its own member's node, deletes it, and writes it back: the delete is recorded on
			// the path's ownership entries, the put-back write fills the empty spot and clears the record, and
			// the node put back answers as it did before the delete — through a reload too. The module's own
			// functions are held before the delete: the delete takes them off the api with the member.
			api = await createInstance({}, baseDirRoot);
			await api;
			const keep = api.second.keep;
			const drop = api.second.drop;
			const putBack = api.second.putBack;
			await keep();
			await drop();
			await putBack();
			expect(api.second.v()).toBe("second");
			expect(api.second.w()).toBe("base-w");
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("second");
			expect(api.second.w()).toBe("base-w");
		});

		it("keeps a root member the host moved to another member alive at its new place", async () => {
			// The host stored the member at `moved` before the delete took it off the root: the node is live at
			// its new place, and the delete leaves it answering there. Delete ruling (2026-12-20, the
			// maintainer's "A"): the delete follows remove()'s steps — the member comes off the api, and what
			// code moved of it before the delete is code's own; the move-then-delete note reads assign first,
			// then delete.
			api = await createInstance({}, baseDirRoot);
			await api;
			api.moved = api.second;
			delete api.second;
			expect(api.moved.v()).toBe("second");
			expect(api.moved.w()).toBe("base-w");
		});

		it("keeps a root member a module moved to another member alive at its new place", async () => {
			// The module moved its own member the same way (`self.moved = self.second`, then the delete): the
			// node answers at `moved` after the delete, as the host's move does.
			api = await createInstance({}, baseDirRoot);
			await api;
			await api.second.move();
			expect(api.moved.v()).toBe("second");
			expect(api.moved.w()).toBe("base-w");
		});

		it("restores the spot when the add over a member the host put back is removed", async () => {
			// The host deleted the member and wrote a fresh one back in its place: assigning a fresh value at
			// the key still works after the delete (delete ruling 2026-12-20 — putting the retired node itself
			// back is refused, which is #1795's to build), and the write fills the empty spot, so the delete's
			// record on the path's ownership entries is stale. Removing the add standing over the put-back
			// reverts the spot to what the previous module had there, and does not read it as still deleted
			// (#1496).
			api = await createInstance({}, baseDirRoot);
			await api;
			delete api.second;
			api.second = { v: () => "putback" };
			await api.slothlet.api.add("second", { exports: { u: () => "added" } });
			expect(api.second.v()).toBe("putback");
			expect(api.second.u()).toBe("added");
			await api.slothlet.api.remove("second");
			await api;
			expect(api.second).toBeDefined();
			expect(api.second.v()).toBe("second");
			expect(api.second.w()).toBe("base-w");
			expect(api.second.u).toBeUndefined();
		});

		it("keeps the add standing when a module deleted the root member and a full reload rebuilds it", async () => {
			// The module deletes the root member it holds itself, and the host adds at its path: the delete
			// must be recorded on the path's ownership entries the way the host's own delete records one, or
			// the rebuilt member merges back in under the replayed add.
			api = await createInstance({}, baseDirRoot);
			await api;
			await api.second.drop();
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
		});

		it("keeps the add standing when a module deleted the root member and a base-module reload rebuilds it", async () => {
			api = await createInstance({}, baseDirRoot);
			await api;
			await api.second.drop();
			await api.slothlet.api.add("second", { exports: { v: () => "added" } });
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
			await api.slothlet.api.reload(".");
			await api;
			expect(api.second.v()).toBe("added");
			expect(api.second.w).toBeUndefined();
		});

		it("keeps the add standing when a module deleted the member and a full reload rebuilds it", async () => {
			// The module deletes the member it holds itself: the node-level delete records on the path's
			// ownership entries, so the replayed add takes the rebuilt member off and stands alone.
			api = await createInstance();
			await api.pair;
			await api.pair.second.drop();
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.reload();
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("keeps the add standing when a module deleted the member and a base-module reload rebuilds it", async () => {
			api = await createInstance();
			await api.pair;
			await api.pair.second.drop();
			await api.slothlet.api.add("pair.second", { exports: { v: () => "added" } });
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
			await api.slothlet.api.reload(".");
			await api.pair;
			expect(api.pair.second.v()).toBe("added");
			expect(api.pair.second.w).toBeUndefined();
		});

		it("restores the spot when the add over a put-back member is removed after a reload", async () => {
			api = await createInstance({}, baseDirRoot);
			await api;
			delete api.second;
			api.second = { v: () => "putback" };
			await api.slothlet.reload();
			await api;
			expect(api.second.v()).toBe("putback");
			await api.slothlet.api.add("second", { exports: { u: () => "added" } });
			expect(api.second.u()).toBe("added");
			await api.slothlet.api.remove("second");
			await api;
			expect(api.second).toBeDefined();
			expect(api.second.v()).toBe("second");
			expect(api.second.w()).toBe("base-w");
			expect(api.second.u).toBeUndefined();
		});

		it("keeps a later add's mount when the earlier add over the same deleted ancestor is removed", async () => {
			// The host deleted `deep.a`; the first add mounted at its descendant `deep.a.b`, the second at
			// `deep.a.c`; the first was removed and a third mounted at `deep.a.d`. A reload replays every
			// operation: the later adds' mounts must survive the first add's replay, whose take-off reads the
			// delete the ancestor's record holds.
			api = await createInstance({}, baseDirDeep);
			await api.deep;
			delete api.deep.a;
			await api.slothlet.api.add("deep.a.b", { exports: { x: () => "added-x" } });
			await api.slothlet.api.add("deep.a.c", { exports: { y: () => "added-y" } });
			expect(api.deep.a.b.x()).toBe("added-x");
			expect(api.deep.a.c.y()).toBe("added-y");
			await api.slothlet.api.remove("deep.a.b");
			await api.deep;
			expect(api.deep.a.b).toBeUndefined();
			expect(api.deep.a.c.y()).toBe("added-y");
			await api.slothlet.api.add("deep.a.d", { exports: { z: () => "added-z" } });
			await api.slothlet.reload();
			await api.deep;
			expect(api.deep.a.b).toBeUndefined();
			expect(api.deep.a.c.y()).toBe("added-y");
			expect(api.deep.a.d.z()).toBe("added-z");
			expect(api.deep.a.c.v).toBeUndefined();
		});
	});
}
