/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_r4/api/data/data.mjs
 *	@Date: 2026-12-10T02:00:00-08:00 (1796896800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T02:00:00-08:00 (1796896800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1277: a setter, a module Proxy with traps, symbol-keyed methods, and members that use a view they are handed, all reporting the run they run in.
 */

import { self, context } from "@cldmv/slothlet/runtime";

export const obj = { x: 7 };

export const setter = {
	set who(value) {
		globalThis.r4log?.push([value, context.who, self.data.obj.x]);
	}
};

export const trapped = new Proxy(
	{ k: 1 },
	{
		has(target, key) {
			globalThis.r4log?.push(["has", String(key), context.who]);
			return Reflect.has(target, key);
		},
		get(target, key, receiver) {
			globalThis.r4log?.push(["get", String(key), context.who]);
			return Reflect.get(target, key, receiver);
		},
		set(target, key, value) {
			globalThis.r4log?.push(["set", String(key), context.who]);
			target[key] = value;
			return true;
		},
		defineProperty(target, key, descriptor) {
			globalThis.r4log?.push(["defineProperty", String(key), context.who]);
			return Reflect.defineProperty(target, key, descriptor);
		},
		deleteProperty(target, key) {
			globalThis.r4log?.push(["deleteProperty", String(key), context.who]);
			return Reflect.deleteProperty(target, key);
		}
	}
);

export const prim = {
	[Symbol.toPrimitive]() {
		return "P" + context.who;
	}
};

export class Klass {
	static [Symbol.hasInstance]() {
		globalThis.r4log?.push(context.who);
		return true;
	}
}

export const acc = {
	get viaCapB() {
		const view = globalThis.capB;
		return [view.data.who(), view.data.obj.x, view.data.readX()];
	}
};

export function who() {
	return context.who;
}

export function readX() {
	return self.data.obj.x;
}

export function useView(view) {
	return [view.data.who(), view.data.obj.x, view.data.readX()];
}

export function both() {
	return [context.who, self.data.obj.x];
}

export const host = {
	get both() {
		return [context.who, self.data.obj.x];
	},
	*steps() {
		yield [context.who, self.data.obj.x];
	},
	[Symbol.toPrimitive]() {
		return JSON.stringify([context.who, self.data.obj.x]);
	},
	*[Symbol.iterator]() {
		yield [context.who, self.data.obj.x];
	}
};

export class Probe {
	static [Symbol.hasInstance]() {
		globalThis.r5seen = [context.who, self.data.obj.x];
		return true;
	}
}
