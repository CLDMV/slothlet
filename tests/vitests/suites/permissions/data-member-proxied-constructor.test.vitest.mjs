/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-proxied-constructor.test.vitest.mjs
 *	@Date: 2026-12-08T02:28:22-08:00 (1796725702)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:01-08:00 (1798581121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A module's class whose `prototype.constructor` is a Proxy over the class is the module's own class:
 * its methods run on the object, as those of the same class with its own constructor do.
 *
 * @description
 * `owner` holds a `Map` subclass instance whose prototype's `constructor` is a Proxy over the class, and one of a
 * class identical but for that. `reader` has no write rule for `owner`. A Proxy over a function reports native code
 * with no name from `Function.prototype.toString`, so a prototype whose constructor is one is no realm's built-in
 * prototype: a method the class defines there is the class's own and runs on the object, as plain JS runs it, and its
 * write is the owner's code writing its own data. A method a module put on a built-in prototype runs on the reader's
 * view, and the reader's write rules decide it; neither case changes here.
 * @module tests/vitests/suites/permissions/data-member-proxied-constructor
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ name: `${mode}/${runtime}`, mode, runtime });

/**
 * Run `fn`, answering its value or the code of what it threw.
 * @param {Function} fn - The call.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const settle = (fn) => {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: error?.code ?? String(error?.message ?? error) };
	}
};

describe.each(MATRIX)("data member reads: a class whose prototype's constructor is a Proxy over it > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load `owner` holding one instance of each class, and `reader`.
	 * @param {boolean} frozen - Whether the owner's holder is frozen.
	 * @returns {Promise<object>} The api.
	 */
	async function load(frozen) {
		api = await slothlet({
			mode,
			runtime,
			silent: true,
			permissions: { rules: [{ caller: "writer.**", target: "owner.**:write", effect: "allow" }] }
		});
		class Proxied extends Map {
			put(key, value) {
				this.set(key, value);
				return this.size;
			}
		}
		Proxied.prototype.constructor = new Proxy(Proxied, {});
		class Plain extends Map {
			put(key, value) {
				this.set(key, value);
				return this.size;
			}
		}
		const holder = { proxied: new Proxied(), plain: new Plain() };
		if (frozen) Object.freeze(holder);
		await api.slothlet.api.add(
			"owner",
			{ exports: { holder, sizes: () => ({ proxied: holder.proxied.size, plain: holder.plain.size }) } },
			{ id: "owner" }
		);
		await api.slothlet.api.add(
			"reader",
			{
				exports: {
					put: () => {
						const read = self.owner.holder;
						return { proxied: settle(() => read.proxied.put("k", 1)), plain: settle(() => read.plain.put("k", 1)) };
					}
				}
			},
			{ id: "reader" }
		);
		return api;
	}

	for (const frozen of [false, true]) {
		it(`runs the class's own method on the object, as for the class with its own constructor (${frozen ? "frozen" : "open"} holder)`, async () => {
			await load(frozen);
			expect(await api.reader.put()).toEqual({ proxied: { value: 1 }, plain: { value: 1 } });
			expect(await api.owner.sizes()).toEqual({ proxied: 1, plain: 1 });
		});
	}
});
