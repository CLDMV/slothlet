/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/walker/walker.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:58:25-08:00 (1797821905)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The walked module of the walk-window rows: a Proxy whose trap, for the member an add's walk reads
 * (`mod`), makes the one call the row's shape names — a call to the svc module, whose body's own
 * settlement is the caller's, or a call to the denied module in the maker's own reaction shapes. The
 * trap runs as this module's own code from the read the add's walk makes, the way the #1705 repro's
 * traps do. The call is made once per arm: the framework's own tree walks after the add read the same
 * members, and a call one of them made outside every walk window is nobody's to collect.
 * @module api_test_1705_lazy_add_refusal/walker
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The call the trap makes, by the shape the row armed: the name of the svc leaf, or the denied module's
 * reaction shape.
 * @returns {string} The armed shape.
 */
const shape = () => globalThis.__walkShape ?? "none";

export default {
	/**
	 * A plain container holding the Proxy, the shape the walk's own refusal reaches the add through.
	 */
	probed: new Proxy(
		{ a: 1 },
		{
			/**
			 * Makes the armed call for the read the walk makes of `mod`, once per arm.
			 * @param {object} target - The proxy's target.
			 * @param {string|symbol} key - The member read.
			 * @returns {*} What the member answers.
			 */
			get(target, key) {
				if (key === "mod" && globalThis.__walkArmed && globalThis.__walkShot !== true) {
					globalThis.__walkShot = true;
					const kind = shape();
					if (kind === "forever") void self.svc.forever();
					else if (kind === "boomLate") void self.svc.boomLate();
					else if (kind === "boomNow") void self.svc.boomNow();
					else if (kind === "rejectNow") void self.svc.rejectNow();
					else if (kind === "syncThrow") void self.svc.syncThrow();
					else if (kind === "denied") void self.secret.peek();
					else if (kind === "reactedRefused") {
						// The maker's own reaction on the first refused call, attached while the walk still runs: the
						// call is the maker's to record, and the second one is the walk's own refusal. The first was
						// refused before its body ran — the walk's own enforcement — and its maker holds it, yet it
						// neither keeps the add mounted nor masks the second call's refusal.
						const held = self.secret.peek();
						held.catch(() => {});
						void self.secret.peek();
					} else if (kind === "then") void self.secret.peek().then(() => {});
					else if (kind === "finally") void self.secret.peek().finally(() => {});
					else if (kind === "finallyHang")
						// A `finally` whose own promise never settles: the refusal passes through it to a promise
						// nothing reacts to, so the walk refuses with it and nothing of the maker's is waited on.
						void self.secret.peek().finally(() => new Promise(() => {}));
					else if (kind === "catchHang")
						// A catch whose own promise never settles: the maker's reaction records the refusal, and
						// nothing of the maker's is waited on.
						void self.secret.peek().catch(() => new Promise(() => {}));
					else if (kind === "finallyThrow")
						// A `finally` that throws its own error: the refusal passes through it, and the error it
						// threw is the maker's own, reported the way plain JavaScript reports it.
						void self.secret.peek().finally(() => {
							throw new Error("finally-x");
						});
					else if (kind === "catchRethrow")
						// A catch that rethrows: the maker's reaction records the refusal, and the error it threw
						// is the maker's own, reported the way plain JavaScript reports it.
						void self.secret.peek().catch(() => {
							throw new Error("catch-x");
						});
					else if (kind === "thenCatch")
						void self.secret
							.peek()
							.then(() => {})
							.catch(() => {});
					else if (kind === "chain")
						void self.secret
							.peek()
							.then(() => {})
							.then(() => {})
							.then(() => {});
					else if (kind === "all") void Promise.all([self.secret.peek()]);
					else if (kind === "lateCatch") {
						const call = self.secret.peek();
						setTimeout(() => call.catch(() => {}), 5);
					} else if (kind === "followHang")
						// The maker's catch records the refusal and hands back a promise that never settles: the
						// chain's end is the maker's own, and nothing of the walk's is to wait for it past the
						// instance's end.
						void self.secret.peek().catch(() => new Promise(() => {}));
					else if (kind === "followThrow")
						// The maker's catch records the refusal by throwing its own: the chain's end rejects with
						// an error that is not the call's refusal, as plain JavaScript's own chain would.
						void self.secret.peek().catch(() => {
							throw new Error("follow-x");
						});
				}
				return target[key];
			}
		}
	)
};
