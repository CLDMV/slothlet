/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/frozen-callable-values/api/closed.mjs
 *	@Date: 2026-12-07T03:38:38-08:00 (1796643518)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T03:44:42-08:00 (1796643882)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Functions and classes a module closes itself: frozen, sealed and made non-extensible, each holding one own member.
 * No closing action ever goes through the api.
 */
const frozenFn = () => 1;
frozenFn.tag = "a";
Object.freeze(frozenFn);

const sealedFn = () => 2;
sealedFn.tag = "b";
Object.seal(sealedFn);

const closedFn = () => 3;
closedFn.tag = "c";
Object.preventExtensions(closedFn);

class FrozenClass {
	static tag = "d";
}
Object.freeze(FrozenClass);

class SealedClass {
	static tag = "e";
}
Object.seal(SealedClass);

class ClosedClass {
	static tag = "f";
}
Object.preventExtensions(ClosedClass);

export { frozenFn, sealedFn, closedFn, FrozenClass, SealedClass, ClosedClass };
