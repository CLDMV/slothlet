/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/merge-remove-first-waiting-2523.test.vitest.mjs
 *	@Date: 2027-01-01T00:53:44-08:00 (1798793624)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T01:06:30-08:00 (1798794390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2523 — after a module is removed, the member it held goes to the last module added instead of the
 * first one waiting. With modules merged at one path, removing the live holder hands the member to the next in line:
 * the first module waiting for the member takes it, value and owner together, and a reload keeps it that way. It went
 * to the last module added instead, and, in lazy mode with permissions, the wrong module then counted as the owner of
 * a private member. A composed container goes back to the contributor its merge joined, not to the last module added,
 * whichever way the replace holder is removed — by its path or by its module id, eager or lazy.
 *
 * @description
 * Fixtures `api_test_2523_first_waiting` (three modules a, b, c each exporting `x`, merged into `h`), and
 * `api_test_2523_first_waiting_overlap` (the adds overlap, the files finish loading in the order b, a, c, driven by
 * top-level gates on globalThis), and `api_test_2523_first_waiting_privacy` (each module has `shared/box.mjs` with
 * `plain` and the private `_secret`, and an `act<id>` leaf reading the private member through the shared path; b also
 * carries a `main.mjs` default function — the privacy rows run it lazy with policy deny and owner checks).
 *
 * @module tests/vitests/suites/ownership/merge-remove-first-waiting-2523
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests");

/**
 * Call code from the host, reporting a refusal by its code.
 * @param {Function} fn - The code.
 * @returns {Promise<*>} What it returned, or the code of what it threw.
 */
const settle = async (fn) => {
	try {
		return await fn();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

describe.each(getMatrixConfigs())(
	"Ownership > a removed module's member goes to the first module waiting > $name (#2523)",
	({ config }) => {
		it("with three modules merged at one path, removing the first hands the member to the second, and a reload keeps it", async () => {
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "api_test_2523_first_waiting/base"),
				api: { collision: { override: true } },
				silent: true
			});
			for (const id of ["a", "b", "c"])
				await api.slothlet.api.add("h", path.join(ROOT, `api_test_2523_first_waiting/${id}`), { id, collision: { mode: "merge" } });
			await api.slothlet.api.remove("a");
			expect(await settle(() => api.h.x())).toBe("b");
			await api.slothlet.reload("h");
			expect(await settle(() => api.h.x())).toBe("b");
			await api.slothlet.shutdown();
		});

		it("with the adds overlapping and the files finishing b, a, c, removing b hands the member to a", async () => {
			delete globalThis.__g2523a;
			delete globalThis.__g2523c;
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "api_test_2523_first_waiting_overlap/base"),
				api: { collision: { override: true } },
				silent: true
			});
			const adds = Promise.all(
				["a", "b", "c"].map((id) =>
					api.slothlet.api.add("h", path.join(ROOT, `api_test_2523_first_waiting_overlap/${id}`), { id, collision: { mode: "merge" } })
				)
			);
			// b's file finishes first; a waits for the test's word, then c for a's.
			await new Promise((resolve) => {
				const wait = () => (globalThis.__g2523a ? resolve() : setTimeout(wait, 5));
				wait();
			});
			globalThis.__g2523a();
			await new Promise((resolve) => {
				const wait = () => (globalThis.__g2523c ? resolve() : setTimeout(wait, 5));
				wait();
			});
			globalThis.__g2523c();
			await adds;
			await api.slothlet.api.remove("b");
			expect(await api.h.box.plain).toBe("a");
			await api.slothlet.shutdown();
		});

		it("removing the replace holder of a composed container hands the container back to the module its merge joined", async () => {
			const api = await slothlet({
				...config,
				base: path.join(ROOT, "api_test_2523_first_waiting_privacy/base"),
				api: { collision: { override: true } },
				silent: true
			});
			await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/a"), { id: "a" });
			await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/b"), { id: "b", collision: { mode: "merge" } });
			await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/c"), {
				id: "c",
				collision: { mode: "replace" }
			});
			await api.slothlet.api.remove("c");
			const box = await api.h.shared.box;
			expect(box.plain).toBe("a1");
			expect(await settle(() => api.h.acta())).toBe("s-a1");
			await api.slothlet.shutdown();
		});

		it("after the replace holder and the merge are removed in either order, the last module left keeps its own member", async () => {
			for (const [first, second] of [
				["c", "b"],
				["b", "c"]
			]) {
				const api = await slothlet({
					...config,
					base: path.join(ROOT, "api_test_2523_last_member_left/base"),
					api: { collision: { override: true } },
					silent: true
				});
				await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_last_member_left/a"), { id: "a" });
				await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_last_member_left/b"), { id: "b", collision: { mode: "merge" } });
				await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_last_member_left/c"), { id: "c", collision: { mode: "replace" } });
				await api.slothlet.api.remove(first);
				await api.slothlet.api.remove(second);
				const box = await api.h.box;
				expect(await settle(() => box.name())).toBe("a");
				expect(await settle(() => box.onlya())).toBe("a");
				await api.slothlet.shutdown();
			}
		});
	}
);

describe("Ownership > the first waiter takes the member with its owner, lazy with permissions (#2523)", () => {
	it("after the live module is removed, the value is a's, the owner is a, and the private member answers by the owner", async () => {
		const api = await slothlet({
			base: path.join(ROOT, "api_test_2523_first_waiting_privacy/base"),
			mode: "lazy",
			runtime: "async",
			silent: true,
			api: { collision: { override: true } },
			permissions: { mode: "on", policy: "deny", owner: true, rules: [] }
		});
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/b"), { id: "b", collision: { mode: "merge" } });
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/c"), { id: "c", collision: { mode: "replace" } });
		await api.slothlet.api.remove("h");
		const box = await api.h.shared.box;
		expect(box.plain).toBe("a1");
		expect(await settle(() => api.h.acta())).toBe("s-a1");
		expect(await settle(() => api.h.actb())).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});

	it("removing the replace holder by its module id hands the composed container back to the module its merge joined", async () => {
		const api = await slothlet({
			base: path.join(ROOT, "api_test_2523_first_waiting_privacy/base"),
			mode: "lazy",
			runtime: "async",
			silent: true,
			api: { collision: { override: true } },
			permissions: { mode: "on", policy: "deny", owner: true, rules: [] }
		});
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/b"), { id: "b", collision: { mode: "merge" } });
		await api.slothlet.api.add("h", path.join(ROOT, "api_test_2523_first_waiting_privacy/c"), { id: "c", collision: { mode: "replace" } });
		await api.slothlet.api.remove("c");
		const box = await api.h.shared.box;
		expect(box.plain).toBe("a1");
		expect(await settle(() => api.h.acta())).toBe("s-a1");
		expect(await settle(() => api.h.actb())).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});
});
