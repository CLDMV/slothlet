/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/node-callbacks.mjs
 *	@Date: 2026-11-30T23:42:13-08:00 (1796110933)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:34-08:00 (1796123014)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The Node callback patch: the callback-style functions of `node:fs`, `node:dns` and `node:crypto` pin
 * their trailing callback to the flow and caller that handed it in. Its body is in `helpers/node-callback-context`.
 * @module @cldmv/slothlet/patches/node-callbacks
 * @internal
 *
 * @description
 * Only instances on the live runtime hold this patch: Node's native layer calls these callbacks from the event loop
 * with an empty stack, so no promise job, timer or listener carries the caller, and the async runtime needs no pinning
 * of its own — its `AsyncLocalStorage` carries the store into the callback. The APIs whose callbacks Node already
 * delivers through a carried boundary are left alone. Node-only: a browser has none of these modules, and the helper
 * patches nothing there.
 */

import { internals as patchDeclarationInternals } from "#helpers/patch-declaration";
import { internals as nodeCallbackInternals } from "#helpers/node-callback-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { definePatch } = patchDeclarationInternals("lib/patches/node-callbacks");

const { disableNodeCallbackPatching, enableNodeCallbackPatching } = nodeCallbackInternals("lib/patches/node-callbacks");

export default definePatch({
	name: "node-callbacks",
	order: 170,
	runtimes: "live",
	hosts: "node",
	keys: [
		["node:fs", "access"],
		["node:fs", "appendFile"],
		["node:fs", "chmod"],
		["node:fs", "chown"],
		["node:fs", "close"],
		["node:fs", "copyFile"],
		["node:fs", "exists"],
		["node:fs", "fchmod"],
		["node:fs", "fchown"],
		["node:fs", "fdatasync"],
		["node:fs", "fstat"],
		["node:fs", "fsync"],
		["node:fs", "ftruncate"],
		["node:fs", "futimes"],
		["node:fs", "lchmod"],
		["node:fs", "lchown"],
		["node:fs", "link"],
		["node:fs", "lstat"],
		["node:fs", "lutimes"],
		["node:fs", "mkdir"],
		["node:fs", "mkdtemp"],
		["node:fs", "mkstemp"],
		["node:fs", "open"],
		["node:fs", "opendir"],
		["node:fs", "read"],
		["node:fs", "readdir"],
		["node:fs", "readFile"],
		["node:fs", "readlink"],
		["node:fs", "readv"],
		["node:fs", "realpath"],
		["node:fs", "rename"],
		["node:fs", "rm"],
		["node:fs", "rmdir"],
		["node:fs", "stat"],
		["node:fs", "statfs"],
		["node:fs", "symlink"],
		["node:fs", "truncate"],
		["node:fs", "unlink"],
		["node:fs", "utimes"],
		["node:fs", "write"],
		["node:fs", "writeFile"],
		["node:fs", "writev"],
		["node:fs.realpath", "native"],
		["node:fs.Dir.prototype", "read"],
		["node:fs.Dir.prototype", "close"],
		["node:dns", "lookup"],
		["node:dns", "lookupService"],
		["node:dns", "resolve"],
		["node:dns", "resolve4"],
		["node:dns", "resolve6"],
		["node:dns", "resolveAny"],
		["node:dns", "resolveCaa"],
		["node:dns", "resolveCname"],
		["node:dns", "resolveMx"],
		["node:dns", "resolveNaptr"],
		["node:dns", "resolveNs"],
		["node:dns", "resolvePtr"],
		["node:dns", "resolveSoa"],
		["node:dns", "resolveSrv"],
		["node:dns", "resolveTlsa"],
		["node:dns", "resolveTxt"],
		["node:dns", "reverse"],
		["node:dns.Resolver.prototype", "resolve"],
		["node:dns.Resolver.prototype", "resolve4"],
		["node:dns.Resolver.prototype", "resolve6"],
		["node:dns.Resolver.prototype", "resolveAny"],
		["node:dns.Resolver.prototype", "resolveCaa"],
		["node:dns.Resolver.prototype", "resolveCname"],
		["node:dns.Resolver.prototype", "resolveMx"],
		["node:dns.Resolver.prototype", "resolveNaptr"],
		["node:dns.Resolver.prototype", "resolveNs"],
		["node:dns.Resolver.prototype", "resolvePtr"],
		["node:dns.Resolver.prototype", "resolveSoa"],
		["node:dns.Resolver.prototype", "resolveSrv"],
		["node:dns.Resolver.prototype", "resolveTlsa"],
		["node:dns.Resolver.prototype", "resolveTxt"],
		["node:dns.Resolver.prototype", "reverse"],
		["node:crypto", "argon2"],
		["node:crypto", "checkPrime"],
		["node:crypto", "decapsulate"],
		["node:crypto", "diffieHellman"],
		["node:crypto", "encapsulate"],
		["node:crypto", "generateKey"],
		["node:crypto", "generateKeyPair"],
		["node:crypto", "generatePrime"],
		["node:crypto", "hkdf"],
		["node:crypto", "pbkdf2"],
		["node:crypto", "randomBytes"],
		["node:crypto", "randomFill"],
		["node:crypto", "randomInt"],
		["node:crypto", "scrypt"],
		["node:crypto", "sign"],
		["node:crypto", "verify"]
	],
	install: enableNodeCallbackPatching,
	uninstall: disableNodeCallbackPatching
});
