/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_resumed_call_run_callback/r/r.mjs
 *	@Date: 2026-12-19T11:51:39-08:00 (1797709899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:10:45-08:00 (1797804645)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

/** Fixture for #1639: one leaf still pending while a plain same-file call of a resumed leaf opens a run. */
const code = (f) => {
	try {
		return Promise.resolve(f()).catch((e) => e?.code ?? String(e?.message ?? e));
	} catch (e) {
		return Promise.resolve(e?.code ?? String(e?.message ?? e));
	}
};

/** A leaf that is still pending while the run's callback makes its calls. */
export const slow = async () => {
	for (let i = 0; i < 8; i++) await null;
	return 1;
};

/** A leaf that resumes and makes a plain same-file call: that call opens the run for it. */
export const relay = (place = "partial") =>
	(async () => {
		await null;
		return third(place);
	})();

/** A leaf that hands its own async job to `q.hand`: the job resumes inside the handed call and opens the run. */
export const handoff = (place = "partial") => {
	const job = async () => {
		await null;
		return third(place);
	};
	return self.q.hand(job);
};

/** A third export of the same file, which the resumed leaf calls to open the run. */
export const third = (place = "partial") => {
	const fn = () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())]);
	if (place === "run") return self.slothlet.context.run({}, fn);
	return self.slothlet.context.scope({ context: {}, fn, isolation: place });
};

/** A run of the given isolation around the callback, as `third` opens it. */
const openRun = (place, fn) => {
	if (place === "run") return self.slothlet.context.run({}, fn);
	return self.slothlet.context.scope({ context: {}, fn, isolation: place });
};

/** A leaf that resumes and opens a run whose callback runs a function of `q`'s: `make`'s by route, or `opener`'s, which opens the run itself. */
export const x = async (kind = "make", place = "partial", route = "global") => {
	await null;
	if (kind === "make") {
		const f = route === "global" ? globalThis.__slothlet1639make : await self.q.make();
		return openRun(place, () => Promise.all([code(() => self.a.l5()), code(() => f())]));
	}
	const open = route === "global" ? globalThis.__slothlet1639opener : await self.q.opener(place);
	return open();
};

/** A leaf that stays pending for a while: calls of it that a tie is held over while another job runs. */
export const hold = (ms = 400) =>
	(async () => {
		await new Promise((resolve) => setTimeout(resolve, ms));
		return 1;
	})();

/** A leaf whose run is opened from a timer it registered, after its own call has ended. */
export const timed = (place = "partial") =>
	new Promise((resolve) => {
		setTimeout(() => resolve(third(place)), 0);
	});

/** A leaf whose run is opened from an event listener it registered. */
export const listened = (place = "partial") => {
	const emitter = new EventEmitter();
	const done = new Promise((resolve) => emitter.once("go", () => resolve(third(place))));
	queueMicrotask(() => emitter.emit("go"));
	return done;
};

/** A leaf whose resumed job opens the run from a promise callback of its own. */
export const thenOpen = (place = "partial") =>
	(async () => {
		await null;
		return Promise.resolve().then(() => third(place));
	})();

/** A leaf that hands its own async job to `q.hand`; the job resumes and opens a run inside which its callback opens a second run. */
export const nested = (place = "partial") => {
	const job = async () => {
		await null;
		return self.slothlet.context.run({}, () => third(place));
	};
	return self.q.hand(job);
};

/** A leaf whose resumed job opens a run whose callback calls back into the host through the function handed to it. */
export const callbackHost = (place = "partial", fn = null) =>
	(async () => {
		await null;
		return self.slothlet.context.scope({
			context: {},
			fn: () => Promise.all([code(() => self.a.l5()), fn ? code(() => fn()) : Promise.resolve(42)]),
			isolation: place
		});
	})();
