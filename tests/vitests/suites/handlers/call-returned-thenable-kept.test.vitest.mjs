/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-kept.test.vitest.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T18:00:00-08:00 (1798077600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call whose leaf returns a hand-written thenable hands the caller the object itself (#1369).
 *
 * @description
 * Fixture `api_test_1369_returned_builder`: module `q`'s leaves are plain functions returning objects that
 * carry a `then` and members of their own — a builder with chaining members and a `started` flag, a plain
 * thenable, one that rejects, one that never settles — plus the `getter` module's thenable whose `then` is
 * a getter (and one whose `then` getter throws), the `nested` module's thenable that resolves an inner
 * thenable whose `then` is a getter (read through the vault `v`, so under the caller-flow rows' deny policy
 * the read tells the caller's flow from the leaf's), and the native-Promise (`q/native`) and `async`
 * controls. As in plain JS, the caller gets the object the leaf returned: its own members answer, the query
 * starts (and `then` is read and called) only when somebody awaits.
 *
 * The deferral is what a synchronous hand-out does with hooks too: a hooked call hands back a view of the
 * object whose `then` runs the call's reactions once, at the caller's `await`, and an around hook that
 * passes the target through hands the same view on. A hook that returns a thenable of its own keeps the
 * immediate observation the around contract pins (#607: the recording views, the kind preservation and
 * the failure sources of a thenable that passes hooks).
 *
 * The native-Promise and `async` leaves are controls: a caller who contracted a promise keeps getting one.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-kept
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1369_returned_builder");

describe.each(getMatrixConfigs({}))("call-returned thenable kept (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true });
		return api;
	}

	it("a hand-written thenable's own methods answer on what the call hands back", async () => {
		await load();
		expect(typeof api.q.own().where).toBe("function");
		expect(typeof api.q.own().then).toBe("function");
	});

	it("the thenable's then is neither read nor called during the call — plain JS order", async () => {
		await load();
		const order = [];
		const made = await (async () => {
			const held = api.getter.thenable(order);
			order.push("after-call");
			return held;
		})();
		expect(order).toEqual(["after-call", "read-then", "then"]);
		expect(await made).toBe(1);
	});

	it("the call hands back the object, and the query starts only at the await", async () => {
		await load();
		const order = [];
		const builder = api.q.rows(order);
		expect(builder.started).toBe(false);
		expect(await builder).toEqual(["r1", "r2"]);
		expect(order).toEqual(["query"]);
	});

	it("a chained builder keeps its methods and runs at the await", async () => {
		await load();
		expect(await api.q.rows().where("id", 1).limit(10)).toEqual(["r1", "r2"]);
	});

	it("await still resolves the settled value", async () => {
		await load();
		expect(await api.q.own()).toBe(1);
		expect(await api.q.value(2)).toBe(2);
	});

	it("a rejection is still delivered at the await", async () => {
		await load();
		const reason = new Error("rejected");
		await expect(api.q.rejects(reason)).rejects.toBe(reason);
	});

	it("a thenable that never calls back stays pending", async () => {
		await load();
		let settled = false;
		api.q.never().then(
			() => {
				settled = true;
			},
			() => {
				settled = true;
			}
		);
		// The gate is a turn the test controls: awaits of a settled call give the hand-out's `then` every
		// microtask it would settle through, with no clock to wait out.
		await api.q.own();
		await api.q.own();
		expect(settled).toBe(false);
	});

	it("an inner thenable is resolved by the outer then, and its then read at the resolution", async () => {
		await load();
		const order = [];
		expect(await api.nested.deep(order)).toBe("inner");
		// The outer `then` is the code the leaf handed back and runs as the leaf's module (#599); the inner
		// getter's read happens at the resolution, inside the resolve, before the outer `then` returns. With no
		// permission policy the read of the vault is allowed, so it records the token.
		expect(order).toEqual(["outer leaf:nested.deep", "inner ok t", "inner-then"]);
	});

	it("control: a native Promise result is handed back as a Promise", async () => {
		await load();
		expect(api.q.native(7)).toBeInstanceOf(Promise);
		expect(await api.q.native(7)).toBe(7);
	});

	it("control: an async leaf resolves to its value", async () => {
		await load();
		expect(await api.async.leaf(3)).toBe(3);
	});

	it("a method that returns the object chains on the hand-out itself, as plain JS does", async () => {
		await load();
		const r = api.q.own();
		expect(r.where()).toBe(r);
	});

	it("a method on the hand-out reports the method's own length, as plain JS does", async () => {
		await load();
		expect(api.q.rows().where.length).toBe(1);
	});

	it("a method on the hand-out reports the method's own name, as plain JS does", async () => {
		await load();
		expect(api.q.own().where.name).toBe("where");
		expect(api.q.rows().where.name).toBe("where");
	});

	it("the constructor is handed on unbound, so its name is the class's", async () => {
		await load();
		const r = api.q.klass();
		expect(r.constructor.name).toBe("B");
	});

	it("an object whose then is not callable answers its real then and settles on the object", async () => {
		await load();
		const order = [];
		const made = api.q.plain(order);
		expect(typeof made.then).toBe("number");
		expect(order).toEqual(["read-then"]);
		const settled = await made;
		// The await reads `then` again, as plain JS does, and settles on the object itself.
		expect(order).toEqual(["read-then", "read-then"]);
		expect(settled).toBe(made);
	});

	it("a proxy that answers then settles at the await like a thenable does", async () => {
		await load();
		const order = [];
		const made = api.q.proxied(order);
		expect(order).toEqual([]);
		expect(await made).toBe("proxied");
		expect(order).toEqual(["read-then", "then"]);
	});

	it("a method the object replaces between the reads is answered as the replacement", async () => {
		await load();
		const r = api.q.swapped();
		expect(r.where()).toBe("first");
		expect(await r).toBe("swapped");
		expect(r.where()).toBe("second");
	});

	it("a frozen instance's own method answers as it is", async () => {
		await load();
		const r = api.q.frozen();
		expect(r.where()).toBe("frozen");
		expect(await r).toBe("frozen");
	});

	it("a function member keeps its own properties", async () => {
		await load();
		const r = api.q.fnMember();
		expect(r.helper.marker).toBe("mine");
		expect(r.helper()).toBe("helped");
	});

	it("a class member can be constructed", async () => {
		await load();
		const r = api.q.klassMember();
		const made = new r.Klass();
		expect(made.tag).toBe("made");
		expect(r.Klass.name).toBe("Named");
	});

	it("a returned Proxy with no then is handed back as itself", async () => {
		await load();
		const made = api.q.heldProxy();
		expect(made.tag).toBe("proxy");
		// Held twice, it is the same value: nothing without a `then` is ever given a view.
		expect(api.q.heldProxy()).toBe(made);
	});

	it("a returned class instance with no then is handed back as itself", async () => {
		await load();
		const made = api.q.heldInstance();
		expect(made.tag).toBe("held");
		expect(api.q.heldInstance()).toBe(made);
	});

	it("a method that runs on the object keeps its own properties, name and length", async () => {
		await load();
		const made = api.q.methodMarked();
		expect(made.where.marker).toBe("mine");
		expect(made.where.name).toBe("where");
		expect(made.where.length).toBe(0);
		expect(made.where()).toBe(made);
		expect(await made).toBe("settled");
	});

	it("the then getter is read at the await, as plain JS reads it", async () => {
		await load();
		const order = [];
		const made = api.getter.thenable(order);
		order.push("after-call");
		const drive = (async () => {
			await made;
		})();
		// The read is synchronous with the await, as plain JS's is; the call of `then` comes a job after.
		expect(order).toEqual(["after-call", "read-then"]);
		await drive;
		expect(order).toEqual(["after-call", "read-then", "then"]);
	});

	// With a hook on the api every hand-out is a view of its own: the held thenable's identity is kept only without.
	it.skipIf(config.hook?.enabled)("a thenable the leaf holds comes back as itself on every call", async () => {
		await load();
		expect(api.q.heldThenable()).toBe(api.q.heldThenable());
	});
});

// With the permission system on, `precise` wraps what a leaf hands out (a Proxy export, a class instance)
// and `fast` wraps nothing; either way a value with no `then` anywhere comes back as itself, never as a
// view of it, so holding it twice is holding the same value.
const ALLOW_ALL_POLICY = { mode: "on", policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] };

describe.each(
	getMatrixConfigs().flatMap(({ name, config }) =>
		["precise", "fast"].map((attribution) => ({
			name: `${name}_${attribution.toUpperCase()}`,
			config: { ...config, permissions: { ...ALLOW_ALL_POLICY, caller: { attribution } } }
		}))
	)
)("call-returned thenable kept, handed back as itself under permissions (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api under the allow-all policy.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: config.permissions });
		return api;
	}

	it("a returned Proxy comes back as itself", async () => {
		await load();
		expect(api.q.heldProxy()).toBe(api.q.heldProxy());
	});

	it("a returned class instance comes back as itself", async () => {
		await load();
		expect(api.q.heldInstance()).toBe(api.q.heldInstance());
	});
});

describe.each(getMatrixConfigs({ hook: { enabled: true } }))(
	"call-returned thenable kept with hooks (#1369): Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		/**
		 * Load the fixture api.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ ...config, base: FIXTURE, silent: true });
			return api;
		}

		// A hook of each kind that leaves the call's value alone.
		const HOOK_KINDS = [
			["before", (path) => api.slothlet.hook.on(`${path}:before`, () => {})],
			["after", (path) => api.slothlet.hook.on(`${path}:after`, () => {})],
			["around", (path) => api.slothlet.hook.on(`${path}:around`, ({ next }) => next())]
		];

		it("the then is the object's own: the caller's callback runs behind the call's reactions, and it returns what the object's then returns", async () => {
			await load();
			const got = [];
			api.slothlet.hook.on("q.value:after", () => "R");
			// Plain JS: `obj.then(cb)` calls the object's own `then` with `cb` behind the call's reactions, and
			// returns whatever that `then` returns — here nothing, so the expression is undefined. The
			// callback gets what the reactions make of the value, and the await of the call settles with it.
			const returned = api.q.value(2).then((value) => got.push(value));
			expect(returned).toBeUndefined();
			expect(got).toEqual(["R"]);
			expect(await api.q.value(2)).toBe("R");
		});

		it("a chain off what the then returns throws, as plain JS's does", async () => {
			await load();
			// Plain JS: the object's `then` returns whatever it returns — here nothing, so there is no
			// promise to chain a `catch`, a `finally` or another `then` on.
			expect(() =>
				api.q
					.value(2)
					.then(() => {})
					.catch(() => {})
			).toThrow(TypeError);
			expect(() =>
				api.q
					.value(2)
					.then(() => {})
					.finally(() => {})
			).toThrow(TypeError);
			expect(() =>
				api.q
					.value(2)
					.then(() => {})
					.then(() => {})
			).toThrow(TypeError);
		});

		it("a before hook fires once, during the call", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:before", () => fired.push("before"));
			const r = api.q.own();
			expect(fired).toEqual(["before"]);
			expect(await r).toBe(1);
			expect(fired).toEqual(["before"]);
		});

		it("an after hook fires once, at the await, with the settled value", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", ({ result }) => fired.push(result));
			const r = api.q.own();
			expect(fired).toEqual([]);
			expect(await r).toBe(1);
			expect(fired).toEqual([1]);
		});

		it("an always hook fires once, at the await", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:always", () => fired.push("always"));
			const r = api.q.own();
			expect(fired).toEqual([]);
			expect(await r).toBe(1);
			expect(fired).toEqual(["always"]);
		});

		it("a result nobody awaits fires neither its after nor its always hooks", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", () => fired.push("after"));
			api.slothlet.hook.on("q.own:always", () => fired.push("always"));
			api.q.own();
			// The gate: a call whose leaf is an async function flushes the flows a wrong reaction would run
			// on, and its own settlement fires no q.own hooks, so `fired` stays empty.
			await api.async.leaf(3);
			expect(fired).toEqual([]);
		});

		it("two calls with different args each report their own after hook", async () => {
			await load();
			const fired = [];
			// The after hook transforms in the sync pipeline, so the hook returns nothing and only records.
			api.slothlet.hook.on("q.value:after", ({ result }) => {
				fired.push(result);
			});
			const x = api.q.value("x");
			const y = api.q.value("y");
			expect(await y).toBe("y");
			expect(await x).toBe("x");
			expect(fired).toEqual(["y", "x"]);
		});

		it("two leaves that return one object each report their own after hook", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("thief.getThen:after", () => {
				fired.push("getThen");
			});
			api.slothlet.hook.on("thief.getShared:after", () => {
				fired.push("getShared");
			});
			const x = api.thief.getThen();
			const y = api.thief.getShared();
			expect(await y).toBe("thief");
			expect(await x).toBe("thief");
			expect(fired).toEqual(["getShared", "getThen"]);
		});

		it("awaiting a chained hand-out runs its always hook once", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("thief.chain:always", () => fired.push("always"));
			expect(await api.thief.chain().where()).toBe("chained");
			expect(fired).toEqual(["always"]);
		});

		it("a throwing then getter still rejects at the await with its reason", async () => {
			await load();
			await expect(api.getter.throws()).rejects.toThrow("then getter threw");
		});

		it("an object whose then is not callable fires its after and always hooks once, at its first read", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.plain:after", () => {
				fired.push("after");
			});
			api.slothlet.hook.on("q.plain:always", () => {
				fired.push("always");
			});
			const made = api.q.plain();
			expect(fired).toEqual([]);
			// The read fires them, once: the object is what the await settles on, and there is no `then` to
			// run them at.
			expect(typeof made.then).toBe("number");
			expect(fired).toEqual(["after", "always"]);
			await made;
			// A later read of `then` fires nothing more.
			expect(fired).toEqual(["after", "always"]);
		});

		it("a returned Proxy fires its after and always hooks sync, and an after hook's replacement is kept", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.heldProxy:after", () => {
				fired.push("after");
				return "REPLACED";
			});
			api.slothlet.hook.on("q.heldProxy:always", () => fired.push("always"));
			const made = api.q.heldProxy();
			// No await: the hooks are the sync call's, and they fire before the call returns.
			expect(fired).toEqual(["after", "always"]);
			expect(made).toBe("REPLACED");
		});

		it("a returned class instance fires its after and always hooks sync, with the instance", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.heldInstance:after", ({ result }) => {
				fired.push(result.tag);
			});
			api.slothlet.hook.on("q.heldInstance:always", () => {
				fired.push("always");
			});
			const made = api.q.heldInstance();
			expect(fired).toEqual(["held", "always"]);
			expect(made.tag).toBe("held");
		});

		it("awaiting a hand-out twice fires its hooks once", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", () => {
				fired.push("after");
			});
			api.slothlet.hook.on("q.own:always", () => {
				fired.push("always");
			});
			const made = api.q.own();
			await made;
			await made;
			// The second await calls the object's own `then` again, as plain JS does, and settles with what
			// it gives; the call's reactions are the hand-out's, and they fire once.
			expect(fired).toEqual(["after", "always"]);
		});

		it("the builder's own catch and finally answer, and no reaction runs for them", async () => {
			await load();
			const fired = [];
			const order = [];
			api.slothlet.hook.on("q.withCatch:after", () => {
				fired.push("after");
			});
			api.slothlet.hook.on("q.withCatch:always", () => {
				fired.push("always");
			});
			const made = api.q.withCatch(order);
			expect(made.catch(() => {})).toBe("caught");
			expect(made.finally(() => {})).toBe("finished");
			// The reactions never ran for them: the members answered, and the thenable's own `then` never ran.
			expect(fired).toEqual([]);
			expect(order).toEqual(["catch", "finally"]);
			// The hand-out's own await still runs them once.
			expect(await made).toBe("settled");
			expect(fired).toEqual(["after", "always"]);
		});

		it("a new object a method returned carries no reaction of the call", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.fresh:after", () => {
				fired.push("after");
			});
			api.slothlet.hook.on("q.fresh:always", () => {
				fired.push("always");
			});
			const made = api.q.fresh();
			const branched = made.next();
			expect(branched.fresh).toBe(true);
			await branched;
			expect(fired).toEqual([]);
			await made;
			expect(fired).toEqual(["after", "always"]);
		});

		it("an around hook that passes the target through hands back the object, and the hooks fire at the await", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", () => fired.push("after"));
			api.slothlet.hook.on("q.own:always", () => fired.push("always"));
			api.slothlet.hook.on("q.own:around", ({ next }) => next());
			const made = api.q.own();
			expect(typeof made.where).toBe("function");
			expect(fired).toEqual([]);
			expect(await made).toBe(1);
			expect(fired).toEqual(["after", "always"]);
		});

		it("a thenable that never settles keeps the call pending under an around hook", async () => {
			await load();
			api.slothlet.hook.on("q.never:around", ({ next }) => next());
			let settled = false;
			api.q.never().then(
				() => {
					settled = true;
				},
				() => {
					settled = true;
				}
			);
			// The gate is a turn the test controls: the pending call gets every microtask its `then` would
			// settle through, with no clock to wait out.
			await api.q.own();
			await api.q.own();
			expect(settled).toBe(false);
		});

		it("an after hook on the leaf that relays a hand-out leaves the awaited call settling", async () => {
			await load();
			const fired = [];
			// The relaying leaf's hand-out carries its call's reactions: the after hook fires once, at the
			// await, and the await settles with the thenable's value as it does with no hook.
			api.slothlet.hook.on("f.hand:after", () => fired.push("after"));
			expect(await api.g.throughF()).toBe(1);
			expect(fired).toEqual(["after"]);
		});

		it.each(HOOK_KINDS)("a then getter is read once, at the await, with a %s hook on the leaf", async (_kind, hook) => {
			await load();
			hook("getter.thenable");
			const order = [];
			const made = api.getter.thenable(order);
			// Plain JS reads nothing during the call: the getter runs at the await, once.
			expect(order).toEqual([]);
			expect(await made).toBe(1);
			expect(order).toEqual(["read-then", "then"]);
		});

		it.each(HOOK_KINDS)("a hand-out frozen after the call settles with its own then, with a %s hook", async (_kind, hook) => {
			await load();
			hook("q.value");
			const made = api.q.value(1);
			Object.freeze(made);
			expect(await made).toBe(1);
		});

		it.each(HOOK_KINDS)(
			"fires the after and always hooks once, at the await, for a hand-out frozen after the call, with a %s hook",
			async (_kind, hook) => {
				await load();
				const fired = [];
				api.slothlet.hook.on("q.value:after", () => {
					fired.push("after");
				});
				api.slothlet.hook.on("q.value:always", () => {
					fired.push("always");
				});
				hook("q.value");
				const made = api.q.value(1);
				Object.freeze(made);
				expect(await made).toBe(1);
				expect(fired).toEqual(["after", "always"]);
			}
		);

		it.each(HOOK_KINDS)("freezing a hand-out freezes the object, and its then stays one function, with a %s hook", async (_kind, hook) => {
			await load();
			hook("q.value");
			const made = api.q.value(1);
			expect(Object.isFrozen(made)).toBe(false);
			Object.freeze(made);
			expect(Object.isFrozen(made)).toBe(true);
			expect(made.then).toBe(made.then);
			expect(await made).toBe(1);
		});

		it.each(HOOK_KINDS)(
			"two reads of a hand-out's then answer one function, and a replaced then another, with a %s hook",
			async (_kind, hook) => {
				await load();
				hook("q.value");
				hook("q.heldThenable");
				const made = api.q.value(1);
				const first = made.then;
				expect(made.then).toBe(first);
				made.then = (resolve) => resolve("replaced");
				const second = made.then;
				expect(second).not.toBe(first);
				expect(made.then).toBe(second);
				expect(await made).toBe("replaced");
				// The function belongs to the hand-out: two hand-outs of one object answer their own.
				expect(api.q.heldThenable().then === api.q.heldThenable().then).toBe(false);
			}
		);

		it.each(HOOK_KINDS)(
			"a hand-out closed by its module answers for its keys as the plain object does after a delete, with a %s hook",
			async (_kind, hook) => {
				await load();
				hook("q.closable");
				const plain = await import(pathToFileURL(path.join(FIXTURE, "q.mjs")).href);
				const questions = [
					(made) => "b" in made,
					(made) => Object.getOwnPropertyDescriptor(made, "b"),
					(made) => Reflect.ownKeys(made),
					(made) => Object.keys(made),
					(made) => Object.keys({ ...made }),
					(made) => JSON.stringify(made)
				];
				const drops = [(made) => made.drop("b"), (made) => delete made.b];
				for (const listedBefore of [false, true]) {
					for (const drop of drops) {
						for (const question of questions) {
							const answers = (make) => {
								const made = make();
								made.close();
								if (listedBefore) Reflect.ownKeys(made);
								drop(made);
								return [question(made), Reflect.ownKeys(made), Object.isExtensible(made)];
							};
							expect(answers(() => api.q.closable())).toEqual(answers(() => plain.closable()));
						}
					}
				}
			}
		);

		it.each(HOOK_KINDS)("a then that throws before it settles throws from the caller's then call, with a %s hook", async (_kind, hook) => {
			await load();
			const errors = [];
			api.slothlet.hook.on("q.thenThrows:error", ({ error }) => errors.push(error.message));
			hook("q.thenThrows");
			const callbacks = [];
			const made = api.q.thenThrows();
			expect(() =>
				made.then(
					() => callbacks.push("fulfilled"),
					() => callbacks.push("rejected")
				)
			).toThrow("then threw");
			expect(callbacks).toEqual([]);
			expect(errors).toEqual(["then threw"]);
		});

		it.each(HOOK_KINDS)("a then that throws before it settles rejects the await once, with a %s hook", async (_kind, hook) => {
			await load();
			const errors = [];
			api.slothlet.hook.on("q.thenThrows:error", ({ error }) => errors.push(error.message));
			hook("q.thenThrows");
			let caught;
			try {
				await api.q.thenThrows();
			} catch (error) {
				caught = error;
			}
			expect(caught.message).toBe("then threw");
			expect(errors).toEqual(["then threw"]);
		});

		it("a thenable the leaf holds is a new hand-out on every call", async () => {
			await load();
			api.slothlet.hook.on("q.heldThenable:after", () => {});
			expect(api.q.heldThenable() === api.q.heldThenable()).toBe(false);
			expect(await api.q.heldThenable()).toBe("held");
		});

		it("an around hook that passes through a thenable whose then calls neither callback reports nothing to the error and always hooks", async () => {
			await load();
			const errors = [];
			const always = [];
			api.slothlet.hook.on("q.neverRejects:error", ({ error }) => errors.push(error.message));
			api.slothlet.hook.on("q.neverRejects:always", () => always.push("always"));
			api.slothlet.hook.on("q.neverRejects:around", ({ next }) => next());
			// Plain JS: the object's `then` returns the promise that rejects, and neither callback runs.
			const returned = api.q.neverRejects().then(
				() => errors.push("fulfilled"),
				() => errors.push("rejected")
			);
			await expect(returned).rejects.toThrow("unseen");
			expect(errors).toEqual([]);
			expect(always).toEqual([]);
		});
	}
);

describe.each(
	getMatrixConfigs({ hook: { enabled: true } }).map(({ name, config }) => ({
		name: `${name}_SUPPRESS`,
		config: { ...config, hook: { enabled: true, errors: "suppress" } }
	}))
)("call-returned thenable kept with hook.errors suppress (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true });
		return api;
	}

	it("a throwing then getter recovers: the rejected reaction's return resolves the await", async () => {
		await load();
		// Under `errors: "suppress"` the rejected reaction returns (undefined) to recover, so the await
		// resolves with that return — as the then-throws path already resolves — it does not reject with it.
		await expect(api.getter.throws()).resolves.toBeUndefined();
	});
});

// The deny policy the caller-flow rows run under: the host's own calls are exempt, `f` may call `nested`,
// and only `nested` may read the vault `v`. The inner then-getter's read is therefore allowed exactly when
// it is governed by the leaf's own module, and refused when it is governed by the caller — which tells the
// two flows apart.
const NESTED_POLICY = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "f.**", target: "nested.**", effect: "allow" },
		{ caller: "nested.**", target: "v.**", effect: "allow" }
	]
};

describe.each(getMatrixConfigs())(
	"call-returned thenable kept, the resolution in the caller's flow (#1369): Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		/**
		 * Load the fixture api under the nested policy.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: NESTED_POLICY });
			return api;
		}

		it("an inner thenable's then is read in the caller's flow, not the leaf's", async () => {
			await load();
			const order = [];
			expect(await api.f.callNested(order)).toBe("inner");
			// The resolution of the caller's promise reads the inner `then` in the caller's flow (#1455): module
			// `f`'s, which the deny policy holds to — the read of the vault is refused. Read in the leaf's flow it
			// would be module `nested`'s, which the policy allows.
			expect(order).toEqual(["outer leaf:nested.deep", "inner refused PERMISSION_DENIED", "inner-then"]);
		});
	}
);

// The deny policy the handed-out thenable's flow rows run under: the definer's module `c` may read the vault
// `v`, the caller module `f` may call `c` but may not read `v`, and `g` may call `c` and `f`. A read the
// handed-out code makes is therefore allowed while it is governed by the leaf's module alone and refused once
// the caller is held to as well — which tells the two apart.
const HANDED_POLICY = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "c.**", target: "v.**", effect: "allow" },
		{ caller: "f.**", target: "c.**", effect: "allow" },
		{ caller: "g.**", target: "c.**", effect: "allow" },
		{ caller: "g.**", target: "f.**", effect: "allow" }
	]
};

// The control: the caller is allowed the vault too, so the same read is allowed — the definer's allowance and
// the caller's both hold.
const HANDED_POLICY_ALLOWED = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "c.**", target: "v.**", effect: "allow" },
		{ caller: "f.**", target: "c.**", effect: "allow" },
		{ caller: "f.**", target: "v.**", effect: "allow" },
		{ caller: "g.**", target: "c.**", effect: "allow" },
		{ caller: "g.**", target: "f.**", effect: "allow" },
		{ caller: "g.**", target: "v.**", effect: "allow" }
	]
};

describe.each(getMatrixConfigs())(
	"call-returned thenable kept, the handed-out thenable under the caller (#1369): Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		/**
		 * Load the fixture api under the handed-out thenable's deny policy.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: HANDED_POLICY });
			return api;
		}

		it("a hand-out's code runs as its definer under the caller that awaits it", async () => {
			await load();
			const order = [];
			expect(await api.f.aw(order)).toBe(1);
			// Module `c`'s leaf may read the vault and module `f` may not: held to the caller as well, the read
			// is refused. Under the leaf's module alone it would be allowed.
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("a leaf called with no argument settles as it does", async () => {
			await load();
			expect(await api.f.aw()).toBe(1);
		});

		it(
			"a hand-out's code runs under the caller whose leaf calls its then",
			// The `then` the leaf calls is the object's own: it runs the handed-out code where the leaf's call
			// runs, and it returns what the object's `then` returns — as plain JS `obj.then(cb)` does. In the
			// live runtime with permissions on the thenable settles during the call instead, as on next: the
			// read of `then` still runs the handed-out code inside module `f`'s call — refused there — and the
			// settled value reaches the await.
			{ skip: config.hook?.enabled !== true },
			async () => {
				await load();
				const order = [];
				const made = api.f.thenIt(order);
				expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
				expect(await made).toBe(config.runtime === "live" ? 1 : undefined);
			}
		);

		it("a hand-out handed on through another leaf runs under the caller that awaits it there", async () => {
			await load();
			const order = [];
			expect(await api.g.throughF(order)).toBe(1);
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("a hand-out one module hands another's leaf runs under the leaf that awaits it", async () => {
			await load();
			const order = [];
			expect(await api.g.give(order)).toBe(1);
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("the leaf function handed to another module's leaf runs under that leaf", async () => {
			await load();
			const order = [];
			expect(await api.g.giveLeaf(order)).toBe(1);
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("the leaf function the host hands a module runs under that module's call", async () => {
			await load();
			const order = [];
			expect(await api.f.callGiven(api.c.mk, order)).toBe(1);
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("a hand-out whose then is a getter runs as its definer under the caller that awaits it", async () => {
			await load();
			const order = [];
			expect(await api.f.awGetter(order)).toBe(1);
			// The read of the getter is the code the leaf handed back, held to the awaiting caller like the
			// data `then`'s run is.
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("a hand-out made and awaited inside a run runs under the caller that awaits it", async () => {
			await load();
			const order = [];
			await api.slothlet.context.run({}, async () => api.f.aw(order));
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});

		it("a hand-out made and awaited inside a scope runs under the caller that awaits it", async () => {
			await load();
			const order = [];
			await api.slothlet.context.scope({ context: {}, fn: async () => api.f.aw(order) });
			expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
		});
	}
);

// The same rows under `caller.attribution: "fast"`: nothing is wrapped, and the definer is told by its
// frames — the hand-out's ceiling is the awaiting caller's all the same.
describe.each(
	getMatrixConfigs().map(({ name, config }) => ({
		name: `${name}_FAST`,
		config: { ...config, permissions: { ...HANDED_POLICY, caller: { attribution: "fast" } } }
	}))
)("call-returned thenable kept, the handed-out thenable under the caller, fast (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api under the handed-out thenable's deny policy, attribution fast.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: config.permissions });
		return api;
	}

	it("a hand-out's code runs as its definer under the caller that awaits it", async () => {
		await load();
		const order = [];
		expect(await api.f.aw(order)).toBe(1);
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("a hand-out whose then is a getter runs as its definer under the caller that awaits it", async () => {
		await load();
		const order = [];
		expect(await api.f.awGetter(order)).toBe(1);
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("a leaf called with no argument settles as it does", async () => {
		await load();
		expect(await api.f.aw()).toBe(1);
	});

	it("a hand-out handed on through another leaf runs under the caller that awaits it there", async () => {
		await load();
		const order = [];
		expect(await api.g.throughF(order)).toBe(1);
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("a hand-out one module hands another's leaf runs under the leaf that awaits it", async () => {
		await load();
		const order = [];
		expect(await api.g.give(order)).toBe(1);
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("the leaf function the host hands a module runs under that module's call", async () => {
		await load();
		const order = [];
		expect(await api.f.callGiven(api.c.mk, order)).toBe(1);
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("a hand-out made and awaited inside a run runs under the caller that awaits it", async () => {
		await load();
		const order = [];
		await api.slothlet.context.run({}, async () => api.f.aw(order));
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});

	it("a hand-out made and awaited inside a scope runs under the caller that awaits it", async () => {
		await load();
		const order = [];
		await api.slothlet.context.scope({ context: {}, fn: async () => api.f.aw(order) });
		expect(order).toEqual(["leaf refused PERMISSION_DENIED"]);
	});
});

// The policy the receiver rows run under: the module that makes the hand-out (`g`) may read the vault too,
// and the module that awaits it (`f`) may not. What the read then gives tells whose rights the hand-out
// runs under: the awaiter's, as a plain closure's are — refused when the awaiter is denied, and allowed
// when the awaiter made the hand-out in its own call and is allowed the vault.
const HANDED_POLICY_RECEIVER = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "c.**", target: "v.**", effect: "allow" },
		{ caller: "f.**", target: "c.**", effect: "allow" },
		{ caller: "g.**", target: "c.**", effect: "allow" },
		{ caller: "g.**", target: "f.**", effect: "allow" },
		{ caller: "g.**", target: "v.**", effect: "allow" }
	]
};

describe.each(
	getMatrixConfigs().flatMap(({ name, config }) =>
		["precise", "fast"].map((attribution) => ({
			name: `${name}_${attribution.toUpperCase()}`,
			config: { ...config, permissions: { ...HANDED_POLICY_RECEIVER, caller: { attribution } } }
		}))
	)
)("call-returned thenable kept, the hand-out under the caller that awaits it (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api under the receiver's deny policy.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: config.permissions });
		return api;
	}

	it("a hand-out one module makes and another awaits runs under the awaiter, as the plain-closure twin does", async () => {
		await load();
		const order = [];
		// `g` may read the vault, `f` may not: `g` makes the hand-out and hands it to `f`, whose await runs
		// the read — refused, as the twin closure `f` runs is. In the live runtime with permissions on the
		// thenable settles during `g`'s own call instead, as on next: the read runs as the definer `c` under
		// the call's caller `g` and is allowed.
		expect(await api.g.give(order)).toBe(1);
		expect(order).toEqual(config.runtime === "live" ? ["leaf ok t"] : ["leaf refused PERMISSION_DENIED"]);
	});

	it("a hand-out one leaf makes and another awaits runs under the awaiter, as the closure and object twins do", async () => {
		await load();
		const order = [];
		// `f` makes the hand-out and hands it on to `g`, whose await runs the read: the code runs as its
		// definer `c` under the caller `g`, which is allowed the vault. The closure `g` calls and the
		// object method `g` runs do the same, so the three shapes answer alike. In the live runtime with
		// permissions on the thenable settles during `f`'s own call instead, as on next: the read runs
		// under `f`, which may not read the vault, and is refused.
		expect(await api.g.throughF(order)).toBe(1);
		expect(order).toEqual(config.runtime === "live" ? ["leaf refused PERMISSION_DENIED"] : ["leaf ok t"]);
	});

	it("the plain-closure twin a leaf hands on runs under the awaiter that calls it", async () => {
		await load();
		const order = [];
		expect(await api.g.throughFFn(order)).toBe(1);
		expect(order).toEqual(["leaf ok t"]);
	});

	it("the object-method twin a leaf hands on runs under the awaiter that calls it", async () => {
		await load();
		const order = [];
		expect(await api.g.throughFObj(order)).toBe(1);
		expect(order).toEqual(["leaf ok t"]);
	});

	it("a hand-out awaited by the caller that made it, allowed the vault, reads it", async () => {
		await load();
		const order = [];
		// `g` makes the hand-out in its own call and awaits it there: the read runs as the definer `c`
		// under `g`, which is allowed the vault, and nothing between handed the code down.
		expect(await api.g.own(order)).toBe(1);
		expect(order).toEqual(["leaf ok t"]);
	});
});

describe.each(getMatrixConfigs())(
	"call-returned thenable kept, the handed-out thenable under an allowed caller (#1369): Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		/**
		 * Load the fixture api under the policy that allows the caller the vault as well.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: HANDED_POLICY_ALLOWED });
			return api;
		}

		it("the definer's allowance and the caller's both hold, and the read is allowed", async () => {
			await load();
			const order = [];
			expect(await api.f.aw(order)).toBe(1);
			expect(order).toEqual(["leaf ok t"]);
		});
	}
);
