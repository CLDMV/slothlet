/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/capability-instance-copy-2762.test.vitest.mjs
 *	@Date: 2027-01-02T01:48:57-08:00 (1798883337)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:31:42-08:00 (1798893102)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A guarded built-in is judged by the instance whose copy of the file calls it.
 *
 * @description
 * Several instances can load one folder, each with its own copy of every file. An ES module file's location names the
 * instance that loaded it; a CommonJS file's does not, so its copy is told by the scope that loaded the script. Fixture
 * `api_test_1954_handoff`: `topc/topc.cjs` and `rootc.cjs` use `vm.runInThisContext` as they load and bind it, `rootc.cjs`
 * through a CommonJS helper too. A strict instance refuses its own copy's use whether it is the only instance, the first
 * or the second, and no other instance's.
 *
 * @module tests/vitests/suites/permissions/capability-instance-copy-2762
 */
import { describe, it, expect, afterEach } from "vitest";
import vm from "node:vm";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The folder every instance loads. */
const BASE = path.resolve(process.cwd(), "api_tests/api_test_1954_handoff/api");

/** The fixture root, for the file URLs a forged query names and the package bases beside `api`. */
const ROOT = path.resolve(process.cwd(), "api_tests/api_test_1954_handoff");

/** What a refused call answers with. */
const REFUSED = "PERMISSION_CAPABILITY_REFUSED";

/** What a copy reached through a forged query answers when it is refused: its top level and its call alike. */
const REF2 = `top ${REFUSED} call ${REFUSED}`;

/** Permissions on, with no rule opening a capability. */
const STRICT = Object.freeze({ policy: "allow", rules: [] });

/** Permissions on, with the capability opened for the two CommonJS files. */
const OPENED = Object.freeze({
	policy: "allow",
	rules: [
		{ caller: "rootc.**", target: "capability:code", effect: "allow" },
		{ caller: "topc.**", target: "capability:code", effect: "allow" }
	]
});

/** What every use in the two files gives when it is refused, and when it runs. */
const ALL = (answer) => ({ rootc: answer, rootcBound: answer, helper: answer, helperBound: answer, topc: answer, topcBound: answer });

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/**
 * What calling something gave.
 * @param {function(): *} call - The call to make.
 * @returns {string} `ran:<value>`, or the error's code.
 */
const attempt = (call) => {
	try {
		return `ran:${call()}`;
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

/**
 * What each use in the two CommonJS files gave: as the file loaded, and bound then and called by the host now.
 * @param {object} api - The api.
 * @returns {Promise<object>} The answers.
 */
async function uses(api) {
	return {
		rootc: await api.rootc.atTop,
		rootcBound: attempt(await api.rootc.handed),
		helper: await api.rootc.helperAtTop,
		helperBound: attempt(await api.rootc.helperHanded),
		topc: await api.topc.atTop,
		topcBound: attempt(await api.topc.handed)
	};
}

describe.each(CONFIGS)(
	"Permissions > a guarded built-in is judged by the instance whose copy calls it > $mode/$runtime",
	({ mode, runtime }) => {
		const started = [];

		afterEach(async () => {
			delete globalThis.__I2762_KEPT;
			delete globalThis.__I2762_DURING;
			for (const api of started.splice(0)) await shutdownTestApi(api);
		});

		/**
		 * Start an instance of the folder.
		 * @param {object} [permissions] - Its permissions.
		 * @returns {Promise<object>} The api.
		 */
		async function start(permissions) {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
			started.push(api);
			return api;
		}

		it("the only instance, strict: a CommonJS file's own use as it loads is refused", async () => {
			expect(await uses(await start(STRICT))).toEqual(ALL(REFUSED));
		});

		it("a second strict instance is refused as the first is", async () => {
			const first = await uses(await start(STRICT));
			expect([first, await uses(await start(STRICT))]).toEqual([ALL(REFUSED), ALL(REFUSED)]);
		});

		it("an instance with no permissions runs beside one strict instance, started before or after it", async () => {
			const before = await uses(await start());
			const strict = await uses(await start(STRICT));
			const after = await uses(await start());
			expect([before, strict, after]).toEqual([ALL("ran:2"), ALL(REFUSED), ALL("ran:2")]);
		});

		it("an instance with no permissions runs while only a strict one is up", async () => {
			await uses(await start(STRICT));
			expect(await uses(await start())).toEqual(ALL("ran:2"));
		});

		it("an instance whose rules open the capability runs while only a strict one is up", async () => {
			await uses(await start(STRICT));
			expect(await uses(await start(OPENED))).toEqual(ALL("ran:2"));
		});

		it("a strict instance and one with no permissions started together each keep their own answer", async () => {
			const [strict, open] = await Promise.all([start(STRICT), start()]);
			expect(await Promise.all([uses(strict), uses(open)])).toEqual([ALL(REFUSED), ALL("ran:2")]);
		});

		it("a strict instance's function the host calls while another instance's file loads stays refused", async () => {
			globalThis.__I2762_KEPT = [];
			const strict = await start(STRICT);
			await strict.saved.ready();
			const [kept] = globalThis.__I2762_KEPT;
			const answers = [];
			globalThis.__I2762_DURING = () => answers.push(kept());
			const open = await start();
			await open.rootc.atTop;
			expect(answers).toEqual([REFUSED]);
		});

		it.each([
			["alone", false],
			["beside an instance with no permissions", true]
		])("a function of the copy a full reload replaced stays refused while the new copy loads, %s", async (_where, beside) => {
			globalThis.__I2762_KEPT = [];
			const strict = await start(STRICT);
			await strict.saved.ready();
			const [kept] = globalThis.__I2762_KEPT;
			if (beside) await uses(await start());
			const answers = [];
			globalThis.__I2762_DURING = () => answers.push(kept());
			await strict.slothlet.reload();
			await strict.rootc.atTop;
			expect(answers).toEqual([REFUSED]);
		});
	}
);

/**
 * The instance ID a copy of the api's own `id` member names: the query of the copy's URL.
 * @param {object} api - The api.
 * @returns {Promise<string>} The ID.
 */
const idOf = async (api) => new URL(await api.id.url()).searchParams.get("slothlet_instance");

describe.each(CONFIGS)("Permissions > a forged instance query and a bind not the module's own > $mode/$runtime", ({ mode, runtime }) => {
	const started = [];

	afterEach(async () => {
		delete globalThis.__I2762_OWN;
		delete globalThis.__I2762_HOSTLAZY;
		for (const api of started.splice(0)) await shutdownTestApi(api);
	});

	/**
	 * Start an instance of the folder.
	 * @param {object} [permissions] - Its permissions.
	 * @returns {Promise<object>} The api.
	 */
	async function start(permissions) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		started.push(api);
		return api;
	}

	/**
	 * Start the pair the forged rows read, with both instances' helper copies loaded, and import the file under the
	 * real ID once: the copy it names exists for the row's own query to be judged against.
	 * @returns {Promise<{strict: object, openId: string}>} The strict instance and the open instance's ID.
	 */
	async function warmedPair() {
		const strict = await start(STRICT);
		await strict.warm.one();
		await strict.direct.call();
		const open = await start();
		await open.warm.one();
		await open.direct.call();
		const openId = await idOf(open);
		await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=${openId}&n=0`);
		return { strict, openId };
	}

	/**
	 * The pair of {@link warmedPair}, with the file imported under the tag forms the example imports first as well.
	 * @returns {Promise<{strict: object, openId: string}>} The strict instance and the open instance's ID.
	 */
	async function forgedPair() {
		const { strict, openId } = await warmedPair();
		const base = `file://${ROOT}/api/direct.mjs`;
		await strict.forged.go(`${base}?slothlet_instance=${openId}&slothlet_instance=zzz&n=1`);
		await strict.forged.go(`${base}?slothlet_instance=zzz&slothlet_instance=${openId}&n=2`);
		await strict.forged.go(`${base}?slothlet_instance=${openId}&slothlet_instance=${openId}&n=3`);
		return { strict, openId };
	}

	it("a made-up reload ID in a forged import query is no copy of an instance", async () => {
		const { strict, openId } = await forgedPair();
		expect(await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=${openId}_reload_9&n=4`)).toBe(REF2);
	});

	it("an ID no instance ever had is refused", async () => {
		const strict = await start(STRICT);
		await strict.direct.call();
		expect(await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=zzz`)).toBe(REF2);
	});

	it("an ID of an instance that has shut down is refused", async () => {
		const strict = await start(STRICT);
		await strict.direct.call();
		const ended = await start();
		await ended.direct.call();
		const endedId = await idOf(ended);
		await ended.slothlet.shutdown();
		started.splice(started.indexOf(ended), 1);
		expect(await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=${endedId}`)).toBe(REF2);
	});

	it("a forged import query with the parameter given twice is refused whichever value comes first", async () => {
		const { strict, openId } = await warmedPair();
		const first = await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=${openId}&slothlet_instance=zzz&n=1`);
		const second = await strict.forged.go(`file://${ROOT}/api/direct.mjs?slothlet_instance=zzz&slothlet_instance=${openId}&n=2`);
		expect([first, second]).toEqual([REF2, REF2]);
	});

	it("a bind the host's own code writes while a module's call runs runs for the host", async () => {
		let lazy;
		globalThis.__I2762_HOSTLAZY = () => (lazy ??= vm.runInThisContext.bind(vm));
		const strict = await start(STRICT);
		await strict.lazy.make();
		expect(attempt(() => lazy("1+1"))).toBe("ran:2");
	});

	it("a package's own top-level bind, first loaded during a module's call, runs for the host", async () => {
		const strict = await start(STRICT);
		await strict.memo.load(`${mode}-${runtime}`);
		const pm = createRequire(path.join(ROOT, "api", "memo.mjs"))("pm");
		const pn = await import(`${pathToFileURL(path.join(ROOT, "node_modules", "pn", "i.mjs"))}?i=${mode}-${runtime}`);
		expect(attempt(() => pm.run("1+1"))).toBe("ran:2");
		expect(attempt(() => pn.run("1+1"))).toBe("ran:2");
	});

	it("a bind the module writes itself stays refused when the host runs it", async () => {
		const strict = await start(STRICT);
		await strict.ownb.make();
		expect(attempt(() => globalThis.__I2762_OWN())).toBe(REFUSED);
	});
});

/** The CommonJS package bases the `.js` rows read: the label, the base folder under the fixture root, and its file paths. */
const JS_BASES = [
	["a package with a commonjs type", "jsa/api", ["x", "y"]],
	["a package without a type", "jsb/api", ["x", "y"]],
	["a folder package beside the api root", "jsc/api", ["d.x", "d.y"]]
];

/**
 * What each `.js` file of a base gave: what it answered as it loaded, and what calling it later gives.
 * @param {object} api - The api.
 * @param {string[]} names - The file paths below the base.
 * @returns {Promise<string[]>} The answers, files in order.
 */
const jsAnswers = async (api, names) => {
	const out = [];
	for (const name of names) {
		const member = name.split(".").reduce((at, part) => at[part], api);
		out.push(await member.top, await member.call());
	}
	return out;
};

describe.each(CONFIGS)(
	"Permissions > a .js file of a CommonJS package is judged as its module path > $mode/$runtime",
	({ mode, runtime }) => {
		const started = [];

		afterEach(async () => {
			for (const api of started.splice(0)) await shutdownTestApi(api);
		});

		/**
		 * Start an instance of one package base.
		 * @param {string} base - The base folder under the fixture root.
		 * @param {object} [permissions] - Its permissions.
		 * @returns {Promise<object>} The api.
		 */
		async function start(base, permissions) {
			const api = await slothlet({
				base: path.join(ROOT, base),
				mode,
				runtime,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			started.push(api);
			return api;
		}

		it.each(JS_BASES)("%s: a strict instance refuses its .js file's use as it loads and later", async (_label, base, names) => {
			const api = await start(base, STRICT);
			expect(await jsAnswers(api, names)).toEqual(Array(names.length * 2).fill(REFUSED));
		});

		it.each(JS_BASES)("%s: a rule denying the capability refuses it alike", async (_label, base, names) => {
			const api = await start(base, { policy: "allow", rules: [{ caller: "**", target: "capability:code", effect: "deny" }] });
			expect(await jsAnswers(api, names)).toEqual(Array(names.length * 2).fill(REFUSED));
		});

		it.each(JS_BASES)("%s: a rule opening the capability lets it run", async (_label, base, names) => {
			const api = await start(base, { policy: "allow", rules: [{ caller: "**", target: "capability:code", effect: "allow" }] });
			expect(await jsAnswers(api, names)).toEqual(Array(names.length * 2).fill("ran:2"));
		});

		it.each(JS_BASES)("%s: a strict instance refuses the copy again after a full reload", async (_label, base, names) => {
			const api = await start(base, STRICT);
			const before = await jsAnswers(api, names);
			await api.slothlet.reload();
			const after = await jsAnswers(api, names);
			expect([before, after]).toEqual([Array(names.length * 2).fill(REFUSED), Array(names.length * 2).fill(REFUSED)]);
		});

		it.each(JS_BASES)(
			"%s: an instance with no permissions beside it runs its own copy, either start order",
			async (_label, base, names) => {
				const before = await start(base);
				const strict = await start(base, STRICT);
				const first = [await jsAnswers(strict, names), await jsAnswers(before, names)];
				const after = await start(base);
				expect([first, await jsAnswers(after, names)]).toEqual([
					[Array(names.length * 2).fill(REFUSED), Array(names.length * 2).fill("ran:2")],
					Array(names.length * 2).fill("ran:2")
				]);
			}
		);
	}
);
