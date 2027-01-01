/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-alias-mount-ownership.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:13-08:00 (1798825393)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Ownership of an `api.add` mounted through an alias (#673).
 *
 * When a path holds another node — an alias (`api.guest.x.ref = api.victim.v`) — an add at a path
 * through it merges into the node the alias stands for, so the ownership of what the add placed is
 * recorded where the content landed (`victim.v.planted`), not at the path it was asked for
 * (`guest.x.ref`). Removing the added module then takes its content off the aliased node and leaves
 * the alias alone, and the module that stored the alias keeps its write rights at the alias path
 * while the permission system is on. In eager and lazy mode.
 *
 * @module tests/vitests/suites/addapi/addapi-alias-mount-ownership
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = [
	{ name: "eager", config: { mode: "eager" } },
	{ name: "lazy", config: { mode: "lazy" } }
];

let tempBase;
let baseDir;
let victimDir;
let guestDir;
let guestPermDir;

/**
 * The ownership handler of an instance, read off a composed leaf.
 * @param {object} api - The composed api.
 * @returns {object} The ownership handler.
 */
function ownershipOf(api) {
	return resolveWrapper(api.base.root).____slothlet.handlers.ownership;
}

/**
 * The module that currently owns an api path, or null.
 * @param {object} api - The composed api.
 * @param {string} apiPath - The api path.
 * @returns {string|null} The owning module's id.
 */
function ownerOf(api, apiPath) {
	return ownershipOf(api).getCurrentOwner(apiPath)?.moduleID ?? null;
}

beforeAll(() => {
	tempBase = makeTestTmpDirSync("addapi-alias-mount-ownership");
	baseDir = join(tempBase, "base");
	victimDir = join(tempBase, "victim");
	guestDir = join(tempBase, "guest");
	guestPermDir = join(tempBase, "guest-perm");
	mkdirSync(join(baseDir, "base"), { recursive: true });
	mkdirSync(join(victimDir, "v"), { recursive: true });
	mkdirSync(join(guestDir, "x"), { recursive: true });
	mkdirSync(guestPermDir, { recursive: true });
	writeFileSync(join(baseDir, "base", "root.mjs"), "export function root() { return 'root'; }\n");
	writeFileSync(join(victimDir, "v", "read.mjs"), "export function read() { return 'victim'; }\n");
	writeFileSync(
		join(victimDir, "beat.mjs"),
		'export const beat = () => { globalThis[Symbol.for("s1167.victim")] = (globalThis[Symbol.for("s1167.victim")] ?? 0) + 1; return "victim-beat"; };\n'
	);
	writeFileSync(join(guestDir, "x", "hold.mjs"), "export function hold() { return 'guest'; }\n");
	// The guest whose code stores the alias (#673 permissions case): the same shape the #625
	// permissions-module-alias fixture uses — the file's name is the node its exports sit on.
	writeFileSync(
		join(guestPermDir, "x.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"function attempt(change) {",
			"\ttry {",
			"\t\tchange();",
			'\t\treturn "done";',
			"\t} catch (error) {",
			"\t\treturn error?.code ?? error?.name ?? String(error);",
			"\t}",
			"}",
			"",
			"/**",
			" * Store the node at `target` at `key` on the node at `at`, read through `self`.",
			" */",
			"export function storeAlias(at, key, target) {",
			"\tconst read = (apiPath) => apiPath.split('.').reduce((value, part) => value[part], self);",
			"\treturn attempt(() => {",
			"\t\tread(at)[key] = read(target);",
			"\t});",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(tempBase, { recursive: true, force: true });
});

describe.each(CONFIGS)(
	"an add mounted through an alias joins the routine cascade and replays where it landed (#1167) — $name",
	({ config }) => {
		/** @type {object|null} The composed api. */
		let api = null;

		afterEach(async () => {
			api = await shutdownTestApi(api);
			globalThis[Symbol.for("s1167.victim")] = 0;
			globalThis[Symbol.for("s1167.inj")] = 0;
		});

		/**
		 * Boot, mount the victim and the guest, store the alias, and add the injected module through it.
		 * @param {object} extra - Extra init options (the routine config).
		 * @returns {Promise<object>} The composed api, with the add done.
		 */
		async function bootedWithAliasAdd(extra) {
			api = await slothlet({ ...config, base: baseDir, silent: true, ...extra });
			await api.slothlet.api.add("victim", victimDir, { id: "victim" });
			await api.slothlet.api.add("guest", guestDir, { id: "guest" });
			api.guest.x.ref = api.victim.v;
			await api.slothlet.api.add(
				"guest.x.ref",
				{
					exports: {
						planted: { ok: () => "p" },
						beat: () => {
							globalThis[Symbol.for("s1167.inj")] = (globalThis[Symbol.for("s1167.inj")] ?? 0) + 1;
							return "inj-beat";
						}
					}
				},
				{ id: "inj" }
			);
			return api;
		}

		it("the mounted module's routine contribution runs with the cascade right after the add", async () => {
			await bootedWithAliasAdd({ routines: { entries: [{ name: "beat", mode: "manual", recursive: true }] } });
			// The manual cascade runs every "beat" contribution, wherever it landed: the victim's own
			// leaf and the mounted module's, which landed at victim.v.beat through the alias.
			await api.beat();
			expect(globalThis[Symbol.for("s1167.victim")]).toBe(1);
			expect(globalThis[Symbol.for("s1167.inj")]).toBe(1);
		});

		it("a reload replays the add at the landing path, not at the alias path", async () => {
			await bootedWithAliasAdd({ routines: { entries: [{ name: "beat", mode: "manual", recursive: true }] } });
			await api.slothlet.reload();
			// The content lands where the mount landed, and answers there.
			expect(typeof api.victim.v.planted).toBe("object");
			expect(await api.victim.v.planted.ok()).toBe("p");
			// Not at the path the add was asked for: nothing of the mount is owned there. (The alias
			// itself is a write of the session, not a recorded operation, so whether it survives the
			// reload is not part of this answer — where the replayed content is owned is.)
			expect(ownerOf(api, "guest.x.ref.planted")).toBeNull();
			expect(ownerOf(api, "victim.v.planted")).toBe("inj");
		});

		it("a versioned add through an alias replays at the tag-prefixed path with no baked tag", async () => {
			api = await slothlet({ ...config, base: baseDir, silent: true });
			await api.slothlet.api.add("victim", victimDir, { id: "victim" });
			await api.slothlet.api.add("guest", guestDir, { id: "guest" });
			api.guest.x.ref = api.victim.v;
			await api.slothlet.api.add("guest.x.ref", { exports: { planted: { ok: () => "p" } } }, { id: "inj", version: { tag: "v1" } });

			// The versioned subtree mounts at the tag-prefixed path — exactly one tag.
			expect(Object.keys(api.v1.guest.x.ref)).toEqual(["planted"]);
			expect(api.slothlet.node(api.v1.guest.x.ref).path).toEqual(["v1", "guest", "x", "ref"]);

			await api.slothlet.reload();
			// The replay applies the tag once, from versionConfig — the recorded path keeps none of its
			// own, so the mount comes back at the same tag-prefixed path, not a doubly-tagged one.
			expect(Object.keys(api.v1.guest.x.ref)).toEqual(["planted"]);
			expect(api.slothlet.node(api.v1.guest.x.ref).path).toEqual(["v1", "guest", "x", "ref"]);
		});

		it("after remove and reload nothing of the mount is left at the landing path", async () => {
			await bootedWithAliasAdd({ routines: { entries: [{ name: "beat", mode: "manual", recursive: true }] } });
			await api.slothlet.api.remove("inj");
			await api.slothlet.reload();
			expect(api.victim.v.planted).toBeUndefined();
		});
	}
);

describe.each(CONFIGS)("an add mounted through an alias owns what it placed where it landed (#673) — $name", ({ config }) => {
	/** @type {object|null} The composed api. */
	let api = null;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("records the added module as the owner of the aliased node's new member, not of the alias path", async () => {
		api = await slothlet({ ...config, base: baseDir });
		await api.slothlet.api.add("victim", victimDir, { id: "victim" });
		await api.slothlet.api.add("guest", guestDir, { id: "guest" });

		// The alias: the guest holds the victim's node under its own path.
		api.guest.x.ref = api.victim.v;
		expect(await api.guest.x.ref.read()).toBe("victim");

		// The add runs at the alias path; the content merges into the node the alias stands for.
		await api.slothlet.api.add("guest.x.ref", { exports: { planted: { ok: () => "p" } } }, { id: "inj" });

		expect(await api.victim.v.planted.ok()).toBe("p");
		expect(ownerOf(api, "victim.v.planted")).toBe("inj");
		// The alias path itself is nobody's mount: the content is not there.
		expect(ownerOf(api, "guest.x.ref")).toBeNull();
	});

	it("removing the added module takes its content off the aliased node and leaves the alias alone", async () => {
		api = await slothlet({ ...config, base: baseDir });
		await api.slothlet.api.add("victim", victimDir, { id: "victim" });
		await api.slothlet.api.add("guest", guestDir, { id: "guest" });
		api.guest.x.ref = api.victim.v;
		await api.slothlet.api.add("guest.x.ref", { exports: { planted: { ok: () => "p" } } }, { id: "inj" });

		expect(await api.slothlet.api.remove("inj")).toBe(true);
		expect(api.victim.v.planted).toBeUndefined();
		// The victim's own member and the alias both stand.
		expect(await api.victim.v.read()).toBe("victim");
		expect(await api.guest.x.ref.read()).toBe("victim");
		// The guest module that stored the alias keeps its own content too.
		expect(await api.guest.x.hold()).toBe("guest");
	});

	it("a mount through an alias records its ownership like the same add at the aliased node's own path", async () => {
		api = await slothlet({ ...config, base: baseDir });
		await api.slothlet.api.add("victim", victimDir, { id: "victim" });
		await api.slothlet.api.add("guest", guestDir, { id: "guest" });
		api.guest.x.ref = api.victim.v;
		await api.slothlet.api.add("guest.x.ref", { exports: { planted: { ok: () => "p" } } }, { id: "inj" });

		// The aliased node's mount point reads as a merge contributor's: the same add made at
		// "victim.v" itself stacks the module onto the node's ownership and owns its members.
		expect(ownerOf(api, "victim.v.planted")).toBe("inj");
		expect(await api.slothlet.api.remove("inj")).toBe(true);
		expect(ownerOf(api, "victim.v.planted")).toBeNull();
		expect(ownerOf(api, "victim.v")).toBe("victim");
	});

	it("with permissions on, the module that stored the alias keeps its write rights at the alias path", async () => {
		api = await slothlet({ ...config, base: baseDir, permissions: { mode: "on" }, silent: true });
		await api.slothlet.api.add("victim", victimDir, { id: "victim" });
		await api.slothlet.api.add("guest", guestPermDir, { id: "guest" });

		// The guest module stores the alias in its own code.
		expect(await api.guest.x.storeAlias("guest.x", "ref", "victim.v")).toBe("done");
		// The host adds through the alias; the content lands on the aliased node.
		await api.slothlet.api.add("guest.x.ref", { exports: { planted: { ok: () => "p" } } }, { id: "inj" });
		expect(await api.victim.v.planted.ok()).toBe("p");
		expect(ownerOf(api, "victim.v.planted")).toBe("inj");
		expect(ownerOf(api, "guest.x.ref")).toBeNull();

		// The guest still writes the alias path itself: storing the alias again is its own write.
		expect(await api.guest.x.storeAlias("guest.x", "ref", "victim.v")).toBe("done");
	});
});
