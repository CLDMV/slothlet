/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_calls/api/data/data.mjs
 *	@Date: 2026-12-09T21:30:00-08:00 (1796880600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T01:30:59-08:00 (1796895059)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1277: members whose bodies use `self` and the run's context, reached through a run's view.
 */

import { self, context } from "@cldmv/slothlet/runtime";

export const obj = { x: 7 };

export const box = {
	read() {
		return self.data.obj.x;
	},
	write(value) {
		self.data.obj.x = value;
		return self.data.obj.x;
	}
};

export const acc = {
	get viaSelf() {
		return self.data.obj.x;
	},
	set viaSelf(value) {
		self.data.obj.x = value;
	},
	// Reads through a view a test left on `globalThis` (a reference the run captured earlier), as a getter and as a method.
	get viaCaptured() {
		return globalThis.capturedA.data.readX();
	},
	viaCapturedMethod() {
		return globalThis.capturedA.data.readX();
	},
	get whoNow() {
		return context.who;
	},
	get whoCaptured() {
		return globalThis.capturedA.data.acc.whoNow;
	}
};

export const box2 = {
	v: 0,
	getV() {
		return this.v;
	}
};

export function makeReader() {
	return () => self.data.obj.x;
}

export async function readLater() {
	await 0;
	return self.data.obj.x;
}

export function* gen() {
	yield self.data.obj.x;
	yield context.who;
}

export async function* agen() {
	yield self.data.obj.x;
	await 0;
	yield context.who;
}

export function* genCatch() {
	try {
		yield self.data.obj.x;
	} catch (error) {
		yield [context.who, error];
	}
}

export function* genFinally() {
	try {
		yield self.data.obj.x;
	} finally {
		yield context.who;
	}
}

export async function* agenCatch() {
	try {
		yield self.data.obj.x;
	} catch (error) {
		yield [context.who, error];
	}
}

export async function* agenFinally() {
	try {
		yield self.data.obj.x;
	} finally {
		yield context.who;
	}
}

export function readX() {
	return self.data.obj.x;
}

export function writeX(value) {
	self.data.obj.x = value;
	return self.data.obj.x;
}

export function who() {
	return context.who;
}

export function whoElse() {
	return context.who;
}
