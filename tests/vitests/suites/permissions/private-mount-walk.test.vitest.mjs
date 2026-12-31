/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/private-mount-walk.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T18:15:59-08:00 (1798683359)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview api.add mounts a module whose exported objects hold private members, under permissions on.
 *
 * @description
 * The walk that records who owns a new mount's members reads them through the api, where module privacy
 * refuses a host read of a private member (secure default deny, #260) — so the read refused the mount
 * itself for two shapes (#2383): an object with a setter-only private member, which the listing shows
 * where a getter-less accessor is not withheld, and a private member of a sealed object, whose listing
 * the engine's invariant asks exactly. The walk hands nothing out, so it does not make a read the gate
 * would refuse: the module mounts, and its private members stay private to it — the module reads and
 * writes its own, the host is refused. The seal is the ingredient, not the self-link: a sealed object
 * with no self-link reaches the walk the same way, and an unsealed one is withheld by the listing
 * whatever it links to. Verified in eager and lazy modes, on the async and live runtimes.
 * @module tests/vitests/suites/permissions/private-mount-walk
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = [
	{ name: "eager/async", mode: "eager", runtime: "async" },
	{ name: "eager/live", mode: "eager", runtime: "live" },
	{ name: "lazy/async", mode: "lazy", runtime: "async" },
	{ name: "lazy/live", mode: "lazy", runtime: "live" }
];

/** The fixture file texts, written into the scratch directory. */
const FIXTURES = {
	"base/quiet.mjs":
		"/** A leaf the base holds, so the folder exists and the modules arrive by add alone. */\nexport const ready = () => true;\n",
	"boot-base/quiet.mjs": "/** A leaf the boot base holds beside the sealed module. */\nexport const ready = () => true;\n",
	"boot-base/things.mjs":
		"/** The sealed module, pre-placed in the instance's own base: the boot's walk is the host's. */\nconst sealed = { _priv: () => \"priv\" };\nsealed.self = sealed;\nObject.seal(sealed);\nexport const x = { sealed };\n",
	"data/data.mjs":
		"/** The issue's shape: an object with a data member and a setter-only private member, and leaves that use them. */\nexport const priv = {\n\t_p: 1,\n\tset _s(v) {\n\t\tthis._p = v;\n\t}\n};\n\n/** The module reads its own private data. */\nexport const readP = () => priv._p;\n\n/** The module writes its own private member through its own setter. */\nexport const bump = () => {\n\tpriv._s = 2;\n\treturn priv._p;\n};\n",
	"things/things.mjs":
		'/** The comment shape: a sealed object holding a private function and itself, and a leaf that calls it. */\nconst sealed = { _priv: () => "priv" };\nsealed.self = sealed;\nObject.seal(sealed);\nexport const x = { sealed };\n\n/** The module calls its own private function. */\nexport const callPriv = () => x.sealed._priv();\n',
	"plain/plain.mjs":
		"/** A sealed object whose private member is a plain object, and a leaf that uses it. */\nconst sealed = { _data: { n: 0 } };\nObject.seal(sealed);\nexport const x = { sealed };\n\n/** The module writes and reads beneath its own private member. */\nexport const fill = () => {\n\tx.sealed._data.n = 7;\n\treturn x.sealed._data.n;\n};\n"
};

/** A module file whose export holds `body` under `x.holder`, written into a scratch module dir. */
const moduleDir = (root, name, body) => {
	const dir = path.join(root, name);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, "m.mjs"), `${body}\n`);
	return dir;
};

describe.each(CONFIGS)("api.add mounts a module holding private members — $name", ({ mode, runtime }) => {
	let root;
	let api;

	const build = async () =>
		slothlet({
			base: path.join(root, "base"),
			mode,
			runtime,
			silent: true,
			api: { mutations: { add: true, remove: true } },
			permissions: { mode: "on", private: { scope: "module" } }
		});

	/** Runs a leaf call, returning its error code (or null) and its value: the leaves throw or return synchronously. */
	const attempt = async (fn) => {
		try {
			return [null, await fn()];
		} catch (error) {
			return [error?.code ?? error?.name ?? String(error), null];
		}
	};

	beforeAll(async () => {
		root = await makeTestTmpDir("private-mount-walk");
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

	it("a setter-only private member does not refuse the mount", async () => {
		api = await build();
		await api.slothlet.api.add("data", path.join(root, "data"));
		expect(await api.data.readP()).toBe(1); // the module mounted, its leaf answers
	});

	it("the private members stay private to the module, which reads and writes its own", async () => {
		api = await build();
		await api.slothlet.api.add("data", path.join(root, "data"));
		expect((await attempt(() => api.data.priv._p))[0]).toBe("PERMISSION_DENIED"); // the host is refused
		expect(await api.data.readP()).toBe(1); // the module reads its own
		expect(await api.data.bump()).toBe(2); // the module writes through its own setter
	});

	it("a sealed object holding a private function and itself mounts", async () => {
		api = await build();
		await api.slothlet.api.add("things", path.join(root, "things"));
		// The mount landed: the sealed object is there, read through its public members only — a matcher
		// handed the api would walk it, and the walk is a host read a private member refuses.
		expect(api.things?.x?.sealed?.self).toBe(api.things?.x?.sealed);
	});

	it("the private function stays private to the module, which calls its own", async () => {
		api = await build();
		await api.slothlet.api.add("things", path.join(root, "things"));
		expect((await attempt(() => api.things.x.sealed._priv))[0]).toBe("PERMISSION_DENIED"); // the host is refused
		expect(await api.things.callPriv()).toBe("priv"); // the module calls its own
	});

	it("the seal is the ingredient, not the self-link", async () => {
		api = await build();
		// Sealed, private function, no self-link: the listing reaches the walk the same way.
		const sealedOnly = moduleDir(
			root,
			"sealed-only",
			'const sealed = { _priv: () => "priv" };\nObject.seal(sealed);\nexport const x = { sealed };\n'
		);
		await api.slothlet.api.add("sealedOnly", sealedOnly);
		expect(typeof api.sealedOnly?.m?.x?.sealed).toBe("object");
		// Self-linked, private function, not sealed: the listing withholds the private member.
		const selfOnly = moduleDir(root, "self-only", 'const obj = { _priv: () => "priv" };\nobj.self = obj;\nexport const x = { obj };\n');
		await api.slothlet.api.add("selfOnly", selfOnly);
		expect(typeof api.selfOnly?.m?.x?.obj).toBe("object");
		// Neither: the control mounts as it always has.
		const plain = moduleDir(root, "plain-fn", 'export const x = { holder: { _priv: () => "priv" } };\n');
		await api.slothlet.api.add("plainFn", plain);
		expect(typeof api.plainFn?.m?.x?.holder).toBe("object");
	});

	it("a module holding a sealed private member boots when it is pre-placed", async () => {
		// The sealed module sits in the instance's own base, so the boot's registration walk is the host's.
		api = await slothlet({
			base: path.join(root, "boot-base"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", private: { scope: "module" } }
		});
		expect(api.things?.x?.sealed?.self).toBe(api.things?.x?.sealed); // the boot mounted it
	});

	it("a mount holding private members removes cleanly", async () => {
		api = await build();
		await api.slothlet.api.add("things", path.join(root, "things"));
		expect(await api.slothlet.api.remove("things")).toBe(true);
		expect(api.things).toBeUndefined();
	});

	it("a sealed object whose private member is a plain object mounts, and its module uses it", async () => {
		api = await build();
		await api.slothlet.api.add("plain", path.join(root, "plain"));
		expect(typeof api.plain?.x?.sealed).toBe("object");
		expect(await api.plain.fill()).toBe(7); // the module writes and reads beneath its own private member
	});
});
