/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrant/api/guest/g.mjs
 *	@Date: 2026-12-24T03:16:21-08:00 (1798110981)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T03:57:29-08:00 (1798113449)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { AsyncResource } from "node:async_hooks";
import { EventEmitter, once } from "node:events";
import { callbackify, promisify } from "node:util";
import { self } from "@cldmv/slothlet/runtime";
import { makeListener, registerOn } from "../../lib/h.mjs";

const DATA_MAKE =
	"data:text/javascript,export const make=(s,out)=>async function dataListener(){try{out.push(await s.vault.box.get())}catch(e){out.push(e?.code??String(e))}}";
const DATA_REGISTER =
	"data:text/javascript,export const reg=(b,s,out)=>b.on('evt',async()=>{try{out.push(await s.vault.box.get())}catch(e){out.push(e?.code??String(e))}})";

const out = () => (globalThis.__registrant ??= []);
const read = async () => {
	try {
		out().push(await self.vault.box.get());
	} catch (error) {
		out().push(error?.code ?? String(error));
	}
};

export function giveOwn() {
	return async function ownListener() {
		await read();
	};
}

export function giveReader() {
	return async function guestReader() {
		try {
			return await self.vault.box.get();
		} catch (error) {
			return error?.code ?? String(error);
		}
	};
}

export function giveBox() {
	return {
		get value() {
			return (async () => {
				try {
					return await self.vault.box.get();
				} catch (error) {
					return error?.code ?? String(error);
				}
			})();
		}
	};
}

export function giveQueue() {
	return function guestQueue() {
		queueMicrotask(self.vault.box.record);
	};
}

export async function regNode(shape) {
	await self.bus[shape].on("evt", self.vault.box.record);
}

export function viaHostCallback(callback) {
	return callback(async () => read());
}

export function callHost(callback) {
	return callback();
}

export function inScope(resource, callback) {
	return resource.runInAsyncScope(callback);
}

export function emit(shape) {
	self.bus[shape].emit("evt");
}

export function emitValue(shape, value) {
	self.bus[shape].emit("evt", value);
}

export function emitError(shape) {
	self.bus[shape].emit("error", new Error("emitted"));
}

/** A function handed out that has the vault's node run by the way named. */
export function giveScheduler() {
	return function guestScheduler(how) {
		const node = self.vault.box.record;
		const own = new EventEmitter();
		const ways = {
			queueMicrotask: () => queueMicrotask(node),
			setTimeout: () => setTimeout(node),
			setImmediate: () => setImmediate(node),
			nextTick: () => process.nextTick(node),
			then: () => Promise.resolve().then(node),
			promisify: () => promisify(node)(),
			queuedPromisify: () => queueMicrotask(promisify(node)),
			callbackify: () => callbackify(node)(() => {}),
			queuedCallbackify: () => queueMicrotask(callbackify(node).bind(null, () => {})),
			once: () => {
				once(own, "x").then(node);
				own.emit("x");
			},
			emitCall: () => {
				own.on("x", node);
				EventEmitter.prototype.emit.call(own, "x");
			},
			bound: () => AsyncResource.bind(node)(),
			queuedBound: () => queueMicrotask(AsyncResource.bind(node))
		};
		return ways[how]();
	};
}

/** Values whose code is the guest's: each runs the vault's node when touched. */
export function giveValue(kind) {
	const run = () => self.vault.box.record();
	// Handed out in an array, so that awaiting the call does not adopt the thenable.
	if (kind === "thenable")
		return [
			{
				then(resolve) {
					run();
					resolve();
				}
			}
		];
	if (kind === "getter")
		return [
			{
				get field() {
					run();
					return 1;
				}
			}
		];
	return [
		new Proxy(
			{},
			{
				get(_, key) {
					if (key === "field") run();
					return undefined;
				}
			}
		)
	];
}

export function regOwn(shape) {
	self.bus[shape].on("evt", async () => read());
}

export async function regViaData(shape) {
	const { reg } = await import(DATA_REGISTER);
	await reg(self.bus[shape], self, out());
}

export async function giveData() {
	const { make } = await import(DATA_MAKE);
	return make(self, out());
}

export async function regData(shape) {
	const { make } = await import(DATA_MAKE);
	await self.bus[shape].on("evt", make(self, out()));
}

export function giveEval() {
	return new Function(
		"s",
		"out",
		"return async function evalListener(){try{out.push(await s.vault.box.get())}catch(e){out.push(e?.code??String(e))}}"
	)(self, out());
}

export function giveHelper() {
	return makeListener(self, out());
}

export function giveRegister() {
	return registerOn;
}

export function throwsType() {
	throw new TypeError("boom");
}
