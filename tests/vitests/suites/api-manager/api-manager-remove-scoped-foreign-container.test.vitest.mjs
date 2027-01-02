/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-remove-scoped-foreign-container.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:22-08:00 (1798825402)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview remove(apiPath, id) leaves a member another module added below the scoped path in place.
 *
 * @description
 * A scoped removal walks the paths the named module owns at and under the path. A container the module
 * solely owns can still hold a member another module added below it, so the walk leaves the container
 * standing for that descendant (#2409). What must not happen is the removal then taking the container's
 * member off the parent anyway: the kept node holds the foreign member, so taking the parent's member
 * takes it with it, while the ownership record stays — and the record brings the foreign member back
 * when another module is added at the path and removed. The same holds for module code: the module's
 * own scoped call leaves the foreign member, though its delete of that member is refused
 * (LOOSE_SET_NOT_OWNED) — the removal check answers for what the removal takes, and the walk consults
 * what others own below the path. Verified in eager and lazy modes.
 * @module tests/vitests/suites/api-manager/api-manager-remove-scoped-foreign-container
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = [
	{ name: "eager", mode: "eager" },
	{ name: "lazy", mode: "lazy" }
];

/** The fixture file texts, written into the scratch directory. */
const FIXTURES = {
	"base/quiet.mjs":
		"/** A leaf the base holds, so the folder exists and the modules arrive by add alone. */\nexport const ready = () => true;\n",
	"a/store.mjs":
		'/** A leaf of the store namespace, whose folder is the container C\'s member sits under. */\nexport const get = () => "store";\n',
	"a/top.mjs": '/** Another leaf of the store\'s parent, removed by the scoped call. */\nexport const get = () => "top";\n',
	"a/deep/sub.mjs": '/** A leaf of a deeper container, for the deep-path rows. */\nexport const get = () => "sub";\n',
	"extra.mjs": '/** The leaf module C adds below A\'s container. */\nexport const get = () => "extra";\n',
	"other.mjs": '/** The leaf module D adds at the same spot, then has removed. */\nexport const get = () => "other";\n',
	"a/act.mjs":
		'/** Module A\'s leaves that reach the scoped removal and the refused delete from module code. */\nimport { self } from "@cldmv/slothlet/runtime";\n\n/** The scoped removal, made by module code. */\nexport const remove = () => self.slothlet.api.remove("a.store", "A");\n\n/** A delete of the member another module added below the store. */\nexport const erase = () => delete self.a.store.extra;\n'
};

describe.each(CONFIGS)("remove(apiPath, id) leaves a foreign member below the scoped path — $name", ({ mode }) => {
	let root;
	let api;

	const build = async () =>
		slothlet({
			base: path.join(root, "base"),
			mode,
			silent: true,
			api: { mutations: { add: true, remove: true } },
			permissions: { policy: "allow" }
		});

	/** The base setup every row starts from: A's folder mounted at "a", C's member at "a.store.extra". */
	const seed = async () => {
		api = await build();
		await api.slothlet.api.add("a", path.join(root, "a"), { id: "A" });
		await api.slothlet.api.add("a.store.extra", path.join(root, "extra.mjs"), { id: "C" });
	};

	beforeAll(async () => {
		root = await makeTestTmpDir("remove-scoped-foreign");
		for (const [rel, text] of Object.entries(FIXTURES)) {
			fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
			fs.writeFileSync(path.join(root, rel), text);
		}
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a scoped removal leaves the foreign member and its container in place", async () => {
		await seed();
		expect(await api.a.store.extra.get()).toBe("extra");

		expect(await api.slothlet.api.remove("a.store", "A")).toBe(true);
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member stays
		expect(api.a?.store?.get).toBeUndefined(); // A's own leaf goes
		expect(await api.slothlet.owner.get("a.store.extra")).toEqual(new Set(["C"])); // C still owns it
	});

	it("the container goes when its last member goes", async () => {
		await seed();
		await api.slothlet.api.remove("a.store", "A");
		expect(await api.a.store.extra.get()).toBe("extra");

		await api.slothlet.api.remove("C");
		expect(api.a?.store?.extra?.get).toBeUndefined(); // C's member gone
		expect(api.a?.store).toBeUndefined(); // the kept container pruned once empty
	});

	it("a deeper foreign member under a deeper container is left in place too", async () => {
		await seed();
		await api.slothlet.api.add("a.deep.sub.x", path.join(root, "extra.mjs"), { id: "C" });
		expect(await api.a.deep.sub.x.get()).toBe("extra");

		await api.slothlet.api.remove("a.deep.sub", "A");
		expect(await api.a.deep.sub.x.get()).toBe("extra"); // C's member stays
		expect(api.a?.deep?.sub?.get).toBeUndefined(); // A's own leaf goes

		await api.slothlet.api.remove("a.deep", "A");
		expect(await api.a.deep.sub.x.get()).toBe("extra"); // still stays
	});

	it("removing A's whole mount leaves the foreign member under it", async () => {
		await seed();
		expect(await api.slothlet.api.remove("a", "A")).toBe(true);
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member stays
		expect(api.a?.store?.get).toBeUndefined();
		expect(api.a?.top?.get).toBeUndefined(); // A's own leaves go
	});

	it("module code's own scoped removal leaves the foreign member, and its delete of it is refused", async () => {
		await seed();
		expect(await api.a.act.remove()).toBe(true);
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member stays

		// The delete is refused — the leaf throws on the delete itself.
		let erased = null;
		try {
			api.a.act.erase();
		} catch (error) {
			erased = error?.code ?? String(error);
		}
		expect(erased).toBe("LOOSE_SET_NOT_OWNED");
		expect(await api.a.store.extra.get()).toBe("extra");
	});

	it("the owner record stays with the member that remains, through a re-add and its removal", async () => {
		// On the old behavior the member went but the record stayed, so the spot went dark and only
		// the record brought a member back. With the member left in place, D shares the node beneath
		// C's live member, and removing D leaves C's member standing with C's value.
		await seed();

		await api.slothlet.api.remove("a.store", "A");
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member stays
		expect(await api.slothlet.owner.get("a.store.extra")).toEqual(new Set(["C"]));

		await api.slothlet.api.add("a.store.extra", path.join(root, "other.mjs"), { id: "D" });
		await api.slothlet.api.remove("a.store.extra", "D");
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member, never taken
		expect(await api.slothlet.owner.get("a.store.extra")).toEqual(new Set(["C"]));
	});

	it("a whole-module remove(id) keeps the foreign member, as before", async () => {
		await seed();
		expect(await api.slothlet.api.remove("A")).toBe(true);
		expect(await api.a.store.extra.get()).toBe("extra"); // C's member stays
		expect(api.a?.store?.get).toBeUndefined();
		expect(api.a?.top?.get).toBeUndefined();
	});
});
