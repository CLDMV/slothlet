/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/instance-echo-identity.test.vitest.mjs
 *	@Date: 2026-12-14T02:49:30-08:00 (1797245370)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:28:35-08:00 (1797665315)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance's own echo answers the node, and only the node, on both runtimes (#1448).
 *
 * @description
 * `api.m.box.me === api.m.box` — a getter of an exported class instance that returns `this` — held on the live runtime
 * and in plain JavaScript, but on the async runtime the instance came back as its #328 context wrapper instead of the
 * node: the async handback wraps every class instance a module's code returns, so the receiver's own instance was
 * wrapped where the live runtime hands it back raw and the read's own cycle check maps it to the node. The handback
 * now answers the node for an instance the node itself fronts, as the read of it does, on both runtimes, with the
 * permission system off and on.
 *
 * The echo is held to the node the call was made on: two exports of one instance, two instances sharing one object and
 * runs each register their own receiver for the instance, so an echo that outlives its call would answer a foreign
 * node. A method's result is a call's, not a read's: with the permission system on it is attributed and answers the
 * node; with the system off the live runtime hands it back as the instance itself, so its private fields survive
 * (#597, #625), and the async runtime hands it as it handed it before (#328) — which the contrast rows pin. The
 * private-field shapes the results are read through (`peek`, a `#secret` argument) hold as the live runtime holds
 * them. Eager and lazy mode, async and live runtime.
 * @module tests/vitests/suites/context/instance-echo-identity
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_instance_echo_identity/mod");
const DENIED = "PERMISSION_DENIED";

const DENY_STORE = [{ caller: "guest.**", target: "box.store", effect: "deny" }];
const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of [null, { policy: "allow", rules: DENY_STORE }]) MATRIX.push({ mode, runtime, permissions });
const OFF = MATRIX.filter(({ permissions }) => permissions === null);
const ON = MATRIX.filter(({ permissions }) => permissions !== null);

/**
 * Boot the fixture with the box module and the guest loaded, under the matrix's settings.
 * @param {object} settings - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }) {
	const api = await slothlet({
		base: FIXTURE,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.box;
	await api.guest.probe();
	return api;
}

/** What reading a member answers, or the error code reading it threw. */
const read = (node, member) => {
	try {
		return { value: node[member] };
	} catch (error) {
		return { code: error.code ?? error.message };
	}
};

describe.each(MATRIX)("a class instance's own echo answers the node > $mode / $runtime / permissions $permissions", (settings) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	it("a getter that returns this gives back the node", async () => {
		api = await boot(settings);
		const box = await api.box;
		expect(box.me).toBe(box);
		// Every read of the getter runs it again, and each answers the node.
		expect(box.me).toBe(box);
	});

	it("a member is held to the node's own rules through the echo as it is directly", async () => {
		api = await boot(settings);
		const box = await api.box;
		// The host's own reads are not gated: the member answers through `this` as it does directly.
		expect(read(box, "store")).toEqual({ value: 1 });
		const me = box.me;
		expect(read(me, "store")).toEqual({ value: 1 });
		// A module the rules deny the member is refused both ways, and the echo it reads through is still the node.
		const denied = settings.permissions ? DENIED : 1;
		expect(await api.guest.probe()).toEqual({ me: true, who: true, store: denied, throughThis: denied });
	});
});

describe.each(MATRIX.filter(({ runtime, permissions }) => runtime === "async" && permissions !== null))(
	"a method of the instance that returns this answers the node on the async runtime with the permission system on > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(box.who()).toBe(box);
		});

		it("an async method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(await box.whoAsync()).toBe(box);
		});
	}
);

describe.each(OFF.filter(({ runtime }) => runtime === "async"))(
	"with the permission system off, the async runtime hands a method's receiver back as it handed it before > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		// A method's result is a call's, not a read's: the live runtime hands it back as the instance itself with the
		// permission system off, so its private fields survive (#597, #625), and the async runtime hands it as it
		// handed it before (#328), whose context-preserving methods still run the class's own code.
		it("a method that returns this does not give back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			const who = box.who();
			expect(who).not.toBe(box);
			// The handed-back form still runs the class's own code with the instance as `this`, so its private
			// fields survive as they do on the live runtime (#597, #625).
			expect(who.secret()).toBe(42);
		});

		it("an async method that returns this does not give back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			const who = await box.whoAsync();
			expect(who).not.toBe(box);
			expect(who.secret()).toBe(42);
		});
	}
);

describe.each(OFF.filter(({ runtime }) => runtime === "live"))(
	"with the permission system off, the live runtime hands a method's receiver back as the instance itself > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		// Deliberate (#597, #625): a module's method comes back raw so the instance's private fields survive, as the
		// getter's echo is not part of. The instance is what the reader would hold outside a run.
		it("a method that returns this hands back the instance, not the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			const who = box.who();
			expect(who).not.toBe(box);
			// The instance handed back runs the class's own code with itself as `this`.
			expect(who.who()).toBe(who);
		});
	}
);

describe.each(ON.filter(({ runtime }) => runtime === "live"))(
	"with the permission system on, a method of the instance answers the node on the live runtime > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(box.who()).toBe(box);
		});
	}
);

describe.each(OFF)(
	"with the permission system off, the private-field shapes the results are read through hold as the live runtime holds them > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a method's result reads the instance's own private field", async () => {
			api = await boot(settings);
			const box = await api.box;
			// The method's result stands for the instance, so `peek` reads the `#secret` of what it handed in.
			expect(box.peek(box.who())).toBe(42);
		});

		it("a method given the instance's own echo node reads the instance's private field", async () => {
			api = await boot(settings);
			const box = await api.box;
			// The node handed to a method of its own instance reaches the instance, as the instance does in plain JS.
			expect(box.peek(box.me)).toBe(42);
		});

		it("a method read through the getter's echo reads its own private field", async () => {
			api = await boot(settings);
			const box = await api.box;
			// The echo is the node: the method read off it runs as the node's own, on the instance.
			expect(box.me.secret()).toBe(42);
		});
	}
);

describe.each(MATRIX)(
	"two exports of one instance each answer their own node > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a getter read on one export answers that export's node", async () => {
			api = await boot(settings);
			const a = await api.pair.a;
			const b = await api.pair.b;
			expect(a).not.toBe(b);
			expect(a.me).toBe(a);
			expect(b.me).toBe(b);
			expect(a.me).not.toBe(b);
			expect(b.me).not.toBe(a);
		});

		it("a method called on one export answers that export's node with the permission system on", async () => {
			api = await boot(settings);
			const a = await api.pair.a;
			const b = await api.pair.b;
			if (settings.permissions) {
				expect(a.who()).toBe(a);
				expect(b.who()).toBe(b);
				expect(a.who()).not.toBe(b);
			} else {
				// The call's result is handed as the call's, not as a read's (#597, #625).
				expect(a.who()).not.toBe(a);
				expect(b.who()).not.toBe(b);
			}
		});
	}
);

describe.each(MATRIX)(
	"two instances sharing one object each answer their own node > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("an echo registered for one instance's node never answers for the other's", async () => {
			const first = await slothlet({
				base: FIXTURE,
				mode: settings.mode,
				runtime: settings.runtime,
				silent: true,
				...(settings.permissions ? { permissions: settings.permissions } : {})
			});
			try {
				const second = await slothlet({
					base: FIXTURE,
					mode: settings.mode,
					runtime: settings.runtime,
					silent: true,
					...(settings.permissions ? { permissions: settings.permissions } : {})
				});
				try {
					const a1 = await first.pair.a;
					const a2 = await second.pair.a;
					expect(a1).not.toBe(a2);
					// Reading one instance's node never hands the other instance's out, whichever was registered last.
					expect(a1.me).toBe(a1);
					expect(a2.me).toBe(a2);
					expect(a2.me).not.toBe(a1);
					// A method of the shared instance runs as the instance that called it, and answers that instance's node
					// with the permission system on; with it off the call's result is handed as the call's (#597, #625).
					if (settings.permissions) {
						expect(a1.who()).toBe(a1);
						expect(a2.who()).toBe(a2);
					} else {
						expect(a1.who()).not.toBe(a1);
						expect(a2.who()).not.toBe(a2);
					}
					expect(a2.who()).not.toBe(a1);
				} finally {
					await second.slothlet.shutdown();
				}
			} finally {
				await first.slothlet.shutdown();
			}
		});
	}
);

describe.each(MATRIX)("a run reads its own instance as the run holds it > $mode / $runtime / permissions $permissions", (settings) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	it("a full run reads the getter and the method as its own", async () => {
		api = await boot(settings);
		expect(await api.slothlet.context.run({}, () => api.guest.probe())).toEqual({
			me: true,
			who: true,
			store: settings.permissions ? DENIED : 1,
			throughThis: settings.permissions ? DENIED : 1
		});
	});

	it("a run nested in another run reads the method as its own", async () => {
		api = await boot(settings);
		expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => api.guest.probe()))).toEqual({
			me: true,
			who: true,
			store: settings.permissions ? DENIED : 1,
			throughThis: settings.permissions ? DENIED : 1
		});
	});

	it("a run with a tree of its own reads the getter and the method as its own", async () => {
		api = await boot(settings);
		expect(
			await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra1448", { mark: () => "x" });
				return api.guest.probe();
			})
		).toEqual({
			me: true,
			who: true,
			store: settings.permissions ? DENIED : 1,
			throughThis: settings.permissions ? DENIED : 1
		});
	});
});

describe.each(ON)(
	"with the permission system on, a method given its own instance's echo node reads the private field > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("answers the private field the host may read", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(box.peek(box.me)).toBe(42);
			expect(box.peek(box.who())).toBe(42);
		});
	}
);

describe.each(ON)(
	"with the permission system on, a node handed through a method of its instance stays the node for a caller denied its members > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("forwarded to the caller's own leaf, the member is still refused", async () => {
			api = await boot(settings);
			expect(await api.guest.forwardLeaf()).toBe(DENIED);
		});

		it("forwarded to a callback the caller wrote, the member is still refused", async () => {
			api = await boot(settings);
			expect(await api.guest.forwardCallback()).toBe(DENIED);
		});

		it("a caller no rule refuses still reaches the private field through the node", async () => {
			api = await boot(settings);
			expect(await api.friend.peek()).toBe(42);
		});
	}
);

describe.each(ON)(
	"with the permission system on, an instance's method that hands its own instance on gives the caller's choice of receiver the instance > $mode / $runtime",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a caller no rule refuses forwards the node through a method, and the guest's leaf reads the member", async () => {
			api = await boot(settings);
			// The friend may read the node in full, so the method is passed the instance itself and hands that on.
			expect(await api.friend.forward()).toBe(1);
			// The guest, refused the member, starting the same chain still gets the node.
			expect(await api.guest.forwardLeaf()).toBe(DENIED);
		});
	}
);
