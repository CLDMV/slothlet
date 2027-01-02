/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_flow/o.mjs
 *	@Date: 2026-12-25T11:04:40-08:00 (1798225480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:04:40-08:00 (1798225480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self, context } from "@cldmv/slothlet/runtime";

const answer = (read) => {
	try {
		return read();
	} catch (error) {
		return error.code;
	}
};
const one = {
	then(resolve) {
		resolve("shared");
	}
};

/** @returns {string} Nothing but a way to load this file. */
export function ping() {
	return "pong";
}

/** @returns {{then: function}} A thenable that gives the context user its `then` sees. */
export function user() {
	return {
		then(resolve) {
			resolve(context.user ?? null);
		}
	};
}

/** @returns {{then: function}} A thenable whose `then` reads what this module may not. */
export function peek() {
	return {
		then(resolve) {
			resolve(answer(() => self.v.secret()));
		}
	};
}

/** @returns {{then: function}} A thenable whose `then` asks who it is. */
export function who() {
	return {
		then(resolve) {
			resolve(answer(() => self.v.whoami()));
		}
	};
}

/** @returns {{then: function}} A thenable whose `then` asks who it is from a microtask it queues. */
export function later() {
	return {
		then(resolve) {
			queueMicrotask(() => resolve(answer(() => self.v.whoami())));
		}
	};
}

/** @returns {{then: function}} The same thenable every time. */
export function shared() {
	return one;
}
