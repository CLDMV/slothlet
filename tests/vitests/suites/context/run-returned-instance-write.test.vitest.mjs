/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-returned-instance-write.test.vitest.mjs
 *	@Date: 2026-12-17T22:50:29-08:00 (1797576629)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:52:45-08:00 (1797583965)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write made through the class instance a method returns inside a full-isolation run stays in the run
 * (#1538), as a direct write through `self` does.
 *
 * @description
 * Module code and host code write `self.box.store`, `self.box.who().store` and `self.box[boxTag]().store` inside a
 * full-isolation run (`run()`, `scope({ isolation: "full" })`), then the host reads `api.box.store` after the run. Each
 * write stays in the run whichever reference it goes through: the instance is unchanged afterwards, and the run reads
 * its own write back while it is open. The string-keyed and symbol-keyed methods go through the run view's member
 * hand-out on different branches, so both are read. The class instance is a full-isolation fixture member (a leaf
 * file's class-instance default), read in eager and lazy mode, in the async and live runtimes, with permissions off and
 * on; the symbol-keyed rows run on the eager async configuration with permissions off.
 *
 * Fixture: `api_tests/api_test_1538_returned_instance_write/box.mjs`.
 */
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const FIXTURE = "api_tests/api_test_1538_returned_instance_write";

/** The symbol key the fixture holds a method at, read through the registry (`box.mjs` exports the same one). */
const boxTag = Symbol.for("slothlet-1538-box-tag");

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, permissions });
	}
}

/**
 * Build an instance for a configuration.
 * @param {{mode: string, runtime: string, permissions: string}} config - The configuration.
 * @returns {Promise<object>} The api.
 */
async function mount({ mode, runtime, permissions }) {
	const perms = permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {};
	return slothlet({ base: FIXTURE, mode, runtime, silent: true, ...perms });
}

describe.each(CONFIGS)(
	"a write through the instance a method returns stays in a full run ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		it("a module write through the returned instance stays in the run, as a direct write does", async () => {
			const api = await mount({ mode, runtime, permissions });
			await api.box;
			const seen = await api.slothlet.context.run({}, () => api.box.bumpReturned());
			expect(seen).toBe(9);
			expect(api.box.store).toBe(1);
		});

		it("a module write through self stays in the run (control)", async () => {
			const api = await mount({ mode, runtime, permissions });
			await api.box;
			const seen = await api.slothlet.context.run({}, () => api.box.bumpDirect());
			expect(seen).toBe(9);
			expect(api.box.store).toBe(1);
		});

		it("a host write through the returned instance stays in the run, as a direct write does", async () => {
			const api = await mount({ mode, runtime, permissions });
			await api.box;
			const seen = await api.slothlet.context.run({}, () => {
				self.box.who().store = 9;
				return self.box.store;
			});
			expect(seen).toBe(9);
			expect(api.box.store).toBe(1);
		});

		it("a host write through self stays in the run (control)", async () => {
			const api = await mount({ mode, runtime, permissions });
			await api.box;
			const seen = await api.slothlet.context.run({}, () => {
				self.box.store = 9;
				return self.box.store;
			});
			expect(seen).toBe(9);
			expect(api.box.store).toBe(1);
		});
	}
);

describe.each(CONFIGS)(
	"the run hands the returned instance out with its run state ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		it("who() returns the run's own view of the instance: the run's write reads back through it", async () => {
			const api = await mount({ mode, runtime, permissions });
			const seen = await api.slothlet.context.run({}, () => {
				self.box.store = 9;
				return self.box.who().store;
			});
			expect(seen).toBe(9);
			expect(api.box.store).toBe(1);
		});

		it("outside a run the same steps answer as plain JavaScript does", async () => {
			const api = await mount({ mode, runtime, permissions });
			await api.box;
			expect(api.box.bumpReturned()).toBe(9);
			expect(api.box.store).toBe(9);
		});
	}
);

describe("a write through the instance a symbol-keyed method returns stays in a full run", () => {
	// A symbol-keyed method of the layered node reaches the run view's member hand-out at its symbol branch, not the
	// string-key fall-through the rows above read the string-keyed method through. Eager, the async runtime, permissions
	// off.
	const config = { mode: "eager", runtime: "async", permissions: "off" };

	it("a module write through the instance the symbol-keyed method returns stays in the run", async () => {
		const api = await mount(config);
		await api.box;
		const seen = await api.slothlet.context.run({}, () => api.box.bumpSymbolReturned());
		expect(seen).toBe(9);
		expect(api.box.store).toBe(1);
	});

	it("a host write through the instance the symbol-keyed method returns stays in the run", async () => {
		const api = await mount(config);
		await api.box;
		const seen = await api.slothlet.context.run({}, () => {
			self.box[boxTag]().store = 9;
			return self.box.store;
		});
		expect(seen).toBe(9);
		expect(api.box.store).toBe(1);
	});
});
