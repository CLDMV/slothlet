/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_calls/api/data/data.mjs
 *	@Date: 2026-12-09T21:30:00-08:00 (1796880600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T21:30:00-08:00 (1796880600)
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
	}
};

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
