/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/array-self-reference-frozen.test.vitest.mjs
 *	@Date: 2026-12-23T05:02:07-08:00 (1798030927)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T16:28:32-08:00 (1798072112)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A frozen, sealed or non-extensible self-referencing array, and an array whose element is the object or
 * instance that holds it, answer as the plain shapes do (#2072): the element that is the array (or the holder) is the
 * node, also when the array was frozen or made non-extensible before or after the load, so a read, a copy, an index
 * and a print by the host answer as plain JavaScript does, and a rule that denies a member through the cycle holds.
 *
 * @description
 * A member read through a self-referencing array answers the node at its path whether or not the read left a node
 * cached on the wrapper, so a frozen array's shell never holds the module's own array and no read, write or print
 * through it runs outside the rules.
 *
 * Rows run eager/lazy × async/live (4 configurations). The frozen, sealed and non-extensible arrays live in the
 * fixture folder `api_test_2072_arr_locked`, the others in `api_test_2072_arr`. A non-extensible array prints with a
 * `Proxy(...)` label, so the sealed rows compare identity, reads, `indexOf` and `structuredClone`, not a print.
 *
 * Not covered here: a module's own print of a frozen or sealed array that holds itself. It nests hundreds of levels, where
 * plain JavaScript prints the cycle once (#2035).
 *
 * @module tests/vitests/suites/unified-wrapper/array-self-reference-frozen
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import util from "node:util";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const FIXTURE = resolve("api_tests/api_test_2072_arr");
const LOCKED = resolve("api_tests/api_test_2072_arr_locked");

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
});

describe.each(matrix)(
	"a frozen or non-extensible self-referencing array answers as the plain one does — $mode, $runtime",
	({ mode, runtime }) => {
		it("a frozen before the load: its element that is itself is the node, as plain JS answers", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.frozen;
			const twin = [{ s: 1 }, 2];
			twin.push(twin);
			Object.freeze(twin);
			expect(Object.isFrozen(api.frozen.list)).toBe(true);
			expect(twin[2]).toBe(twin);
			expect(api.frozen.list[2]).toBe(api.frozen.list);
		});

		it("a frozen before the load: a read through the cycle answers the member, as plain JS reads it", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.frozen;
			expect(api.frozen.list[2][0].s).toBe(1);
		});

		it("a frozen before the load: indexOf finds itself, as plain JS answers", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.frozen;
			const twin = [{ s: 1 }, 2];
			twin.push(twin);
			Object.freeze(twin);
			expect(api.frozen.list.indexOf(api.frozen.list)).toBe(twin.indexOf(twin));
		});

		it("a frozen before the load: structuredClone copies the cycle, as the plain array clones", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.frozen;
			const twin = [{ s: 1 }, 2];
			twin.push(twin);
			Object.freeze(twin);
			const twinCopy = structuredClone(twin);
			expect(twinCopy[2]).toBe(twinCopy);
			const copy = structuredClone(api.frozen.list);
			expect(copy[2]).toBe(copy);
			expect(copy[0].s).toBe(1);
		});

		it("frozen by the module after the load: the read before it answers, and the identity after it holds", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			await api.frozenLater;
			expect(api.frozenLater.list[2][0].s).toBe(1);
			api.frozenLater.freezeList();
			expect(Object.isFrozen(api.frozenLater.list)).toBe(true);
			expect(api.frozenLater.list[2]).toBe(api.frozenLater.list);
			expect(api.frozenLater.list[2][0].s).toBe(1);
		});

		it("non-extensible: its element that is itself is the node, as plain JS answers", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.extendable;
			expect(Object.isExtensible(api.extendable.list)).toBe(false);
			expect(api.extendable.list[2]).toBe(api.extendable.list);
		});

		it("a sealed one: its element that is itself is the node, as plain JS answers", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.sealed;
			const twin = [{ s: 1 }, 2];
			twin.push(twin);
			Object.seal(twin);
			expect(Object.isSealed(api.sealed.list)).toBe(Object.isSealed(twin));
			expect(twin[2]).toBe(twin);
			expect(api.sealed.list[2]).toBe(api.sealed.list);
			expect(api.sealed.list[2][0].s).toBe(twin[2][0].s);
		});

		it("a sealed one: indexOf and structuredClone answer as plain JS answers", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true });
			await api.sealed;
			const twin = [{ s: 1 }, 2];
			twin.push(twin);
			Object.seal(twin);
			expect(api.sealed.list.indexOf(api.sealed.list)).toBe(twin.indexOf(twin));
			const twinCopy = structuredClone(twin);
			const copy = structuredClone(api.sealed.list);
			expect(copy[2]).toBe(copy);
			expect(copy[0].s).toBe(twinCopy[0].s);
			expect(copy[1]).toBe(twinCopy[1]);
		});

		it("an array whose element is the object that holds it answers that object, as plain JS answers", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			await api.owner;
			const twin = {};
			twin.list = [1, 2];
			twin.list.push(twin);
			expect(api.owner.holder.list[2]).toBe(api.owner.holder);
			expect(util.inspect(api.owner.holder, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		});

		it("a class instance whose array holds the instance answers the instance, as plain JS answers", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			await api.box;
			// The twin's class carries the same name, so the prints' class names compare.
			class Box {
				constructor() {
					this.list = [1, 2];
					this.list.push(this);
				}
			}
			const twin = new Box();
			expect(api.box.box.list[2]).toBe(api.box.box);
			expect(util.inspect(api.box.box, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		});

		it("an element that is a frozen array holding the array answers the array, as plain JS answers", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			await api.frozenElement;
			expect(Object.isFrozen(api.frozenElement.a[2])).toBe(true);
			expect(api.frozenElement.a[2][0]).toBe(api.frozenElement.a);
		});

		it("a deny on a member through the cycle refuses the read, and the identity still holds", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow" } });
			await api.frozen;
			api.slothlet.permissions.rules.add({ caller: "**", target: "frozen.list.0.s", effect: "deny" });
			expect(api.reader.readInner()).toBe("PERMISSION_DENIED");
			expect(api.frozen.list[2]).toBe(api.frozen.list);
		});

		it("a deny on a member through the cycle refuses the write, and the member stands", async () => {
			api = await slothlet({ base: LOCKED, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow" } });
			await api.frozen;
			api.slothlet.permissions.rules.add({ caller: "**", target: "frozen.list.0.s", effect: "deny" });
			expect(api.reader.writeInner()).toBe("PERMISSION_DENIED");
			expect(api.frozen.list[2][0].s).toBe(1);
		});
	}
);
