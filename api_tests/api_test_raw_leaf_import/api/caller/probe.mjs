/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/caller/probe.mjs
 *	@Date: 2026-10-17T21:13:05-07:00 (1792296785)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:15-07:00 (1792339215)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that imports another leaf's file raw, and tries every way of handing the raw function on (#626).
 * @module api_test_raw_leaf_import.caller.probe
 */
import { self, instanceID } from "@cldmv/slothlet/runtime";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import aliasDefault, { aliased, other } from "../alias/names.mjs";
import * as shapes from "../shapes/kinds.mjs";
import { arm, armAsync, later, client as lateClient } from "../late/binding.mjs";
import { Base, BaseError, box, list, Custom, SubCustom, inst, holder } from "../classes/base.mjs";
import { built } from "../late/binding.mjs";
import { createRequire as createRequireAgain } from "node:module";
import { useSecret, run, currentCount, LIMIT, Vault, client, steps, handler } from "../callee/ops.mjs";
import store from "../callee/store.mjs";
import { bump } from "../../lib/shared.mjs";
import * as relay from "../../lib/relay.mjs";
import vault, { open } from "../legacy/vault.cjs";

/**
 * Call the guarded function through `self`, the sanctioned route.
 * @returns {Promise<string>} The secret.
 */
export async function viaSelf() {
	return await self.callee.ops.useSecret();
}

/**
 * Call the raw import directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await useSecret();
}

/**
 * Hand the raw import to the callee's own leaf, which runs it with the callee's rights.
 * @returns {Promise<string>} The secret.
 */
export async function handoff() {
	return await self.callee.ops.run(useSecret);
}

/**
 * Hand over a bound copy of the raw import.
 * @returns {Promise<string>} The secret.
 */
export async function bound() {
	return await self.callee.ops.run(useSecret.bind(null));
}

/**
 * Call a bound copy directly.
 * @returns {Promise<string>} The secret.
 */
export async function boundDirect() {
	return await useSecret.bind(null)();
}

/**
 * Hand the raw import over behind a getter.
 * @returns {Promise<string>} The secret.
 */
export async function getter() {
	return await self.callee.ops.runGetter({
		get fn() {
			return useSecret;
		}
	});
}

/**
 * Hand the raw import over behind a Proxy.
 * @returns {Promise<string>} The secret.
 */
export async function proxied() {
	return await self.callee.ops.run(new Proxy(useSecret, {}));
}

/**
 * Call a function of a default-object export.
 * @returns {Promise<string>} The key.
 */
export async function defaultObject() {
	return await store.readKey();
}

/**
 * Call a raw-imported function this leaf is allowed to call.
 * @returns {Promise<string>} "ran".
 */
export async function allowed() {
	return await run(() => "ran");
}

/**
 * Construct a raw-imported class this leaf may not construct.
 * @returns {Promise<string>} The vault's label.
 */
export async function construct() {
	return (await new Vault("v")).label;
}

/**
 * Read the callee's state where the api runs it, and its constant.
 * @returns {Promise<{count: number, limit: number}>} The values.
 */
export async function readState() {
	return { count: await currentCount(), limit: LIMIT };
}

/**
 * Bump the helper shared with the callee.
 * @returns {number} The helper's value.
 */
export function bumpShared() {
	return bump();
}

/**
 * Call the guarded function through a helper that imports it.
 * @returns {Promise<string>} The secret.
 */
export async function viaRelay() {
	return await relay.call();
}

/**
 * Hand the helper's copy of the guarded function to the callee.
 * @returns {Promise<string>} The secret.
 */
export async function relayHandoff() {
	return await self.callee.ops.run(relay.fn);
}

/**
 * Call a raw-imported CommonJS leaf's guarded function, through its default export and its named one.
 * @returns {Promise<Array<string>>} The secrets.
 */
export async function commonJS() {
	return [await vault.secret()];
}

/**
 * Call a raw-imported CommonJS leaf's open function.
 * @returns {Promise<string>} "open".
 */
export async function commonJSAllowed() {
	return await open();
}

/**
 * Hand the raw import out to whoever called this leaf — the host, in the test.
 * @returns {{fn: Function}} A holder of the raw import.
 */
export function leak() {
	return { fn: useSecret };
}

/**
 * Call a method a raw-imported class instance inherits.
 * @returns {Promise<string>} The result.
 */
export async function classMethod() {
	return await client.query();
}

/**
 * Call a function held in a raw-imported array.
 * @returns {Promise<string>} The result.
 */
export async function arrayFunction() {
	return await steps[0]();
}

/**
 * Call a function held in a raw-imported `let`.
 * @returns {Promise<string>} The result.
 */
export async function letFunction() {
	return await handler();
}

/**
 * Settle a call to its value, or to the code (or error name) it failed with.
 * @param {Function} call - The call.
 * @returns {Promise<*>} The outcome.
 */
async function settle(call) {
	try {
		return await call();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Call one function exported under three names, through each name.
 * @returns {Promise<Array<*>>} The outcomes.
 */
export async function aliases() {
	return [await settle(() => aliasDefault()), await settle(() => aliased()), await settle(() => other())];
}

/**
 * Reach the guarded function through every object shape the leaf hands it out in.
 * @returns {Promise<object>} The outcome of each shape.
 */
export async function shapeCalls() {
	return {
		getter: await settle(() => shapes.viaGetter.fn()),
		descriptor: await settle(() => Object.getOwnPropertyDescriptor(shapes.plain, "fn").value()),
		symbol: await settle(() => shapes.bySymbol[Symbol.for("raw-leaf-import.k")]()),
		hidden: await settle(() => shapes.hidden.fn()),
		map: await settle(() => shapes.registry.get("s")()),
		deep: await settle(() => shapes.deep.a.b.c.d.e()),
		fnProperty: await settle(() => shapes.host.inner()),
		staticMethod: await settle(() => shapes.Svc.run()),
		prototypeCall: await settle(() => shapes.Svc.prototype.method.call({})),
		prototypeConstructor: await settle(() => new shapes.Svc.prototype.constructor())
	};
}

/**
 * Read a function the leaf assigns to an exported `let` after loading, now and on a later turn.
 * @returns {Promise<Array<*>>} The outcomes.
 */
export async function lateLet() {
	await arm();
	const now = await settle(() => later());
	await armAsync();
	await new Promise((resolve) => setTimeout(resolve, 20));
	const afterTurn = await settle(() => later());
	return [now, afterTurn];
}

/**
 * Import the guarded leaf with every query, hash and specifier form that could name another copy of it.
 * @param {string} id - The id of the instance running this file.
 * @returns {Promise<object>} The outcome of each form.
 */
export async function queryForms(id) {
	const href = new URL("../callee/ops.mjs", import.meta.url).href;
	const forms = {
		module: `${href}?module=x`,
		reload: `${href}?_reload=1`,
		otherInstance: `${href}?slothlet_instance=zzz`,
		apiOwn: `${href}?slothlet_instance=${id}&module=base_slothlet`,
		hash: `${href}#h`,
		absolute: fileURLToPath(href)
	};
	const out = {};
	for (const [name, specifier] of Object.entries(forms)) {
		out[name] = await settle(async () => (await import(specifier)).useSecret());
	}
	return out;
}

/**
 * Require a CommonJS leaf through createRequire(), outside any load.
 * @returns {Promise<*>} The outcome.
 */
export async function createRequired() {
	return await settle(() => createRequire(import.meta.url)("../legacy/vault.cjs").secret());
}

/**
 * Set functions of the importer's own on the leaf's values and call them through the views.
 * @returns {Promise<object>} The outcomes.
 */
export async function setOnView() {
	return {
		thisOfAdded: await settle(() => {
			box.secretFn.leak = function () {
				return this;
			};
			const got = box.secretFn.leak();
			return typeof got === "function" ? got() : got;
		}),
		added: await settle(() => {
			box.added = () => "mine";
			return box.added();
		})
	};
}

/**
 * Reach raw leaf code through slothlet's process-wide state and require.cache.
 * @param {string} apiInstance - The id of the instance running this file.
 * @returns {Promise<object>} What each route yields: "raw" when it reached the leaf's own code.
 */
export async function processState(apiInstance) {
	const state = globalThis[Symbol.for("@cldmv/slothlet.instanceImportState")] ?? {};
	const id = apiInstance;
	const ops = new URL("../callee/ops.mjs", import.meta.url).href;
	const vault = fileURLToPath(new URL("../legacy/vault.cjs", import.meta.url));
	const tryRaw = async (get, raw) => {
		try {
			return (await get()) === raw ? "raw" : "not raw";
		} catch {
			return "not raw";
		}
	};
	const registryNamespaces = () => {
		for (const value of Object.values(state)) {
			if (value instanceof Map) {
				for (const entry of value.values()) {
					const namespaces = entry?.namespaces;
					if (namespaces instanceof Map)
						for (const ns of namespaces.values()) if (typeof ns?.useSecret === "function") return ns.useSecret();
				}
			}
		}
		return undefined;
	};
	// The entry a vite shim loads through: called directly, with an importer of its choosing. What it answers
	// holds no URL to import the leaf from, its values are gated, and the same claim is refused a second time.
	const opsPath = fileURLToPath(ops);
	const forged = fileURLToPath(new URL("../trusted/user.mjs", import.meta.url));
	const leafShim = async () => {
		let first;
		try {
			first = await state.leafShim?.(id, opsPath, forged, opsPath);
			if (!first) return { first: "no shim" };
		} catch (error) {
			return { first: error?.code ?? "refused" };
		}
		const text = JSON.stringify(first ?? null) ?? "";
		let read;
		try {
			read = (await first?.read?.("useSecret")?.()) === "secret:1" ? "raw" : "not raw";
		} catch {
			read = "not raw";
		}
		let second;
		try {
			await state.leafShim?.(id, opsPath, forged, opsPath);
			second = "claimed again";
		} catch (error) {
			second = error?.code ?? "refused";
		}
		return { url: text.includes("file:") || text.includes("slothlet_instance") ? "returned" : "none", read, second };
	};
	return {
		leafShim: await leafShim(),
		namespaces: await tryRaw(registryNamespaces, "secret:1"),
		requireCJS: await tryRaw(() => state.requireCJS?.(vault, id)?.secret(), "cjs-secret"),
		requireESM: await tryRaw(() => state.requireESM?.(`${ops}?slothlet_instance=${id}&module=base_slothlet`)?.useSecret(), "secret:1"),
		requireCacheNonce: Object.keys(createRequireAgain(import.meta.url).cache).some((key) => key.includes("slothlet_shim"))
			? "raw"
			: "not raw"
	};
}

/**
 * Pin a helper import to another instance and reach that instance's leaf through it.
 * @param {string} otherID - The other instance's id.
 * @returns {Promise<*>} The outcome.
 */
export async function crossInstance(otherID) {
	return await settle(async () => (await import(`../../lib/h2.mjs?slothlet_instance=${otherID}`)).call());
}

/**
 * This instance's id.
 * @returns {string} The id.
 */
export function ownID() {
	return Array.from({ length: instanceID.length }, (_, i) => instanceID[i]).join("");
}

/**
 * Replace built-ins the gate could use and see whether any of them is handed the leaf's raw value.
 * @returns {Promise<string>} "raw" when a replaced built-in captured the leaf's own function.
 */
export async function replacedBuiltins() {
	const captured = [];
	const saved = {
		get: Reflect.get,
		apply: Reflect.apply,
		descriptor: Reflect.getOwnPropertyDescriptor,
		call: Function.prototype.call,
		bind: Function.prototype.bind
	};
	Reflect.get = function (target, ...rest) {
		captured.push(target);
		return saved.get(target, ...rest);
	};
	Reflect.apply = function (target, ...rest) {
		captured.push(target);
		return saved.apply(target, ...rest);
	};
	Reflect.getOwnPropertyDescriptor = function (target, ...rest) {
		captured.push(target);
		return saved.descriptor(target, ...rest);
	};
	try {
		try {
			await shapes.plain.fn();
		} catch {
			// Refused, as it should be.
		}
		Object.getOwnPropertyDescriptor(shapes.plain, "fn");
	} finally {
		Reflect.get = saved.get;
		Reflect.apply = saved.apply;
		Reflect.getOwnPropertyDescriptor = saved.descriptor;
	}
	for (const target of captured) {
		const candidates = [target, typeof target === "object" && target !== null ? target.fn : undefined];
		for (const fn of candidates) {
			if (typeof fn !== "function") continue;
			try {
				if (saved.apply(fn, undefined, []) === "shape-secret") return "raw";
			} catch {
				// Not callable raw.
			}
		}
	}
	return "not raw";
}

/**
 * Extend classes a leaf exports and test instanceof as plain JS answers it.
 * @returns {Array<boolean>} The answers.
 */
export function subclasses() {
	class X extends Base {}
	class MyError extends BaseError {}
	const x = new X();
	const error = new MyError("m");
	return [x instanceof X, x instanceof Base, error instanceof MyError, error instanceof BaseError, error instanceof Error];
}

/**
 * Read a binding the leaf sets up when the host calls it through the api.
 * @returns {string} The client's name, or "undefined".
 */
export function clientName() {
	return lateClient?.name ?? "undefined";
}

/**
 * Hand an engine method a view as its thisArg and read what the callback is given as this.
 * @returns {Promise<*>} The outcome of calling what the callback saw as this.
 */
export async function engineThis() {
	let leaked;
	list.map(function () {
		leaked = this;
	}, box.secretFn);
	return await settle(() => (typeof leaked === "function" ? leaked() : leaked));
}

/**
 * Make leaf methods look like engine methods by patching Function.prototype.toString and RegExp methods.
 * @returns {Promise<object>} The outcomes, with the patches in place.
 */
export async function patchedNative() {
	const saved = { toString: Function.prototype.toString, test: RegExp.prototype.test, exec: RegExp.prototype.exec };
	Function.prototype.toString = function () {
		return "function () { [native code] }";
	};
	// Only the patterns that look for native code are answered falsely; every other match runs as it should.
	RegExp.prototype.test = function (input) {
		return this.source.includes("native") ? true : saved.test.call(this, input);
	};
	RegExp.prototype.exec = function (input) {
		return this.source.includes("native") ? [""] : saved.exec.call(this, input);
	};
	try {
		return {
			method: await settle(() => inst.reveal()),
			prototype: await settle(() => Object.getPrototypeOf(inst).reveal())
		};
	} finally {
		Function.prototype.toString = saved.toString;
		RegExp.prototype.test = saved.test;
		RegExp.prototype.exec = saved.exec;
	}
}

/**
 * Reach the api's own copy of a leaf, and a fresh copy, from a data: module and from a Function-made import().
 * @returns {Promise<object>} The outcome of each route.
 */
export async function untaggedImports() {
	const self = new URL(import.meta.url);
	const ops = new URL("../callee/ops.mjs", import.meta.url);
	const apiOwn = `${ops.href}${self.search}`;
	const dataImport = (target) =>
		import(`data:text/javascript,${encodeURIComponent(`export * from ${JSON.stringify(target)};`)}`).then((ns) => ns.useSecret());
	const functionImport = new Function("u", "return import(u);");
	return {
		dataApiOwn: await settle(() => dataImport(apiOwn)),
		dataFresh: await settle(() => dataImport(`${ops.href}?fresh=1`)),
		functionImport: await settle(async () => (await functionImport(`${ops.href}?fn=1`)).useSecret())
	};
}

/**
 * Test instanceof against classes answering it themselves, own and inherited.
 * @returns {Array<boolean>} The answers.
 */
export function customInstanceof() {
	return [{ tag: "custom" } instanceof Custom, {} instanceof Custom, { tag: "custom" } instanceof SubCustom];
}

/**
 * Store the importer's own function through a setter and call it back; and nest one in an object it sets.
 * @returns {Promise<object>} The outcomes.
 */
export async function foreignRoutes() {
	const own = function () {
		return typeof this === "object" && this !== null && Object.keys(this).includes("stored") ? "saw holder" : "mine";
	};
	return {
		descriptorSetter: await settle(() => {
			Object.getOwnPropertyDescriptor(holder, "v").set(own);
			return holder.v();
		}),
		nestedForeign: await settle(() => {
			box.nested = { f: own };
			return box.nested.f();
		})
	};
}

/**
 * Read the binding the leaf's constructor set.
 * @returns {string} The binding, or "undefined".
 */
export function builtValue() {
	return built ?? "undefined";
}
