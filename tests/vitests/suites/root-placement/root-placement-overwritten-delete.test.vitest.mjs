/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-overwritten-delete.test.vitest.mjs
 *	@Date: 2026-12-19T14:51:54-08:00 (1797720714)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:24:31-08:00 (1797722671)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A key an `api.slothlet.api.add()` placed on the api root, replaced by the host and then deleted (#1717).
 * @description
 * Once the host replaces the member at a key an add placed (the key an add at the root put on the root, the path a
 * plain add was made at, a versioned add's version tag), the key no longer holds the add's node, so a delete of it is
 * announced with `impl:removed` like any member put on the root at runtime. The event names the module of what was
 * deleted (`null` for what the host wrote), never the add's, which stays registered: the user metadata it registered
 * under the key is kept. The replacement itself is announced with `impl:changed` naming the add's module, for an add at
 * the root as for a plain or versioned one. A key the folder of an add at the root gains before a full reload is a key
 * that add placed. Eager and lazy, async and live, permissions off and on. The answers a delete gives match a plain
 * object's.
 *
 * Fixtures: `api_tests/api_test_root_placement` (`base/`, `other/`), and
 * `tmp/root-placement-overwritten-delete/rootadd` (written at run time: `alpha.mjs`, then `beta.mjs` before a reload).
 *
 * @module tests/vitests/suites/root-placement/root-placement-overwritten-delete
 */
import { describe, it, expect, afterEach, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");
const SCRATCH = path.join(process.cwd(), "tmp", "root-placement-overwritten-delete");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

/** Each way an add puts a key on the root: the add, and the key it placed. */
const LAYOUTS = {
	"an add at the root of in-memory exports": {
		add: (api) => api.slothlet.api.add("", { exports: { rootping: () => "rp" } }, { metadata: { tag: "t" } }),
		key: "rootping"
	},
	"an add at the root of a folder": {
		add: (api) => api.slothlet.api.add("", path.join(FIXTURE, "other"), { metadata: { tag: "t" } }),
		key: "tools"
	},
	"a plain add": {
		add: (api) => api.slothlet.api.add("plug", path.join(FIXTURE, "other"), { metadata: { tag: "t" } }),
		key: "plug"
	},
	"a versioned add": {
		add: (api) => api.slothlet.api.add("authv", path.join(FIXTURE, "other"), { version: { tag: "v1" }, metadata: { tag: "t" } }),
		key: "v1"
	}
};

afterAll(() => {
	rmSync(SCRATCH, { recursive: true, force: true });
});

/**
 * The same replace-then-delete on a plain object holding the key, for the answers the language gives.
 * @param {*} value - The value the host writes.
 * @returns {Array<*>} What the delete answered, and whether the key is left.
 */
function plainTwin(value) {
	const twin = { held: {} };
	twin.held = value;
	return [delete twin.held, "held" in twin];
}

describe.each(MATRIX)(
	"a placed root key replaced by the host, then deleted — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the base and record every runtime `impl:*` event from then on.
		 * @param {string} [base] - The base folder.
		 * @returns {Promise<Array<string>>} The record, one `event:path:module` line per event.
		 */
		async function load(base = path.join(FIXTURE, "base")) {
			const config = { base, mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
			api = await slothlet(config);
			return record();
		}

		/**
		 * Record every runtime `impl:*` event from now on.
		 * @returns {Array<string>} The record, one `event:path:module` line per event.
		 */
		function record() {
			const events = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => {
					if (data.source === "runtime") events.push(`${event.slice(5)}:${data.path.join(".")}:${data.module}`);
				});
			return events;
		}

		const userMetadataKeys = () =>
			[...resolveWrapper(api.seed).____slothlet.handlers.metadata.exportUserState().userMetadataStore.keys()].sort();

		describe.each(Object.entries(LAYOUTS))("%s", (_name, { add, key }) => {
			it("an object the host wrote over the key is announced when deleted, as the host's, and the add keeps its metadata", async () => {
				const events = await load();
				const id = await add(api);
				const metadataBefore = userMetadataKeys();
				api[key] = { v: 9 };
				const answers = [delete api[key], key in api];
				expect(answers).toEqual(plainTwin({ v: 9 }));
				expect(events).toEqual([`changed:${key}:${id}`, `removed:${key}:null`]);
				expect(userMetadataKeys()).toEqual(metadataBefore);
			});

			it("a primitive the host wrote over the key is announced when deleted, as the host's", async () => {
				const events = await load();
				const id = await add(api);
				api[key] = 5;
				const answers = [delete api[key], key in api];
				expect(answers).toEqual(plainTwin(5));
				expect(events).toEqual([`changed:${key}:${id}`, `removed:${key}:null`]);
			});

			it("a definition the host made over the key is announced when deleted, as the host's", async () => {
				const events = await load();
				const id = await add(api);
				Object.defineProperty(api, key, { value: { v: 9 }, writable: true, enumerable: true, configurable: true });
				expect(Reflect.deleteProperty(api, key)).toBe(true);
				expect(key in api).toBe(false);
				expect(events).toEqual([`changed:${key}:${id}`, `removed:${key}:null`]);
			});
		});

		it("a key the folder of an add at the root gains before a full reload is a key that add placed", async () => {
			const folder = path.join(SCRATCH, `${mode}-${runtime}-${permissions}`, "rootadd");
			rmSync(folder, { recursive: true, force: true });
			mkdirSync(folder, { recursive: true });
			writeFileSync(path.join(folder, "alpha.mjs"), `export function alpha() {\n\treturn "alpha";\n}\n`);
			await load();
			await api.slothlet.api.add("", folder, { metadata: { tag: "t" } });
			writeFileSync(path.join(folder, "beta.mjs"), `export function beta() {\n\treturn "beta";\n}\n`);
			await api.slothlet.reload();
			expect(api.beta()).toBe("beta");
			const metadataBefore = userMetadataKeys();
			// The reload gives the instance new lifecycle handlers: the record is subscribed to them.
			const events = record();
			expect(delete api.beta).toBe(true);
			expect(delete api.alpha).toBe(true);
			expect(events).toEqual([]);
			expect(userMetadataKeys()).toEqual(metadataBefore);
		});
	}
);
