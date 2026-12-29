/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/probe-conditions.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:01-08:00 (1798581961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The runner's own `--conditions` arguments, for spawning child processes that match the run.
 * @module tests/vitests/setup/probe-conditions
 */

/**
 * The runner's own `--conditions` arguments, in spawn order.
 * @returns {string[]} The flags to pass to a child process.
 */
export function probeConditions() {
	const conditions = [];
	process.execArgv.forEach((arg, index, all) => {
		if (arg.startsWith("--conditions=")) conditions.push(arg);
		else if ((arg === "--conditions" || arg === "-C") && all[index + 1]) conditions.push(`--conditions=${all[index + 1]}`);
	});
	return conditions;
}

/**
 * The runner's own `--conditions` arguments in spawn order, or the package's condition when the runner carries none.
 * @returns {string[]} The flags to pass to a child process.
 */
export function conditions() {
	const found = [];
	process.execArgv.forEach((arg, index, all) => {
		if (arg.startsWith("--conditions=")) found.push(arg);
		else if ((arg === "--conditions" || arg === "-C") && all[index + 1]) found.push(`--conditions=${all[index + 1]}`);
	});
	return found.length ? found : ["--conditions=slothlet-dev"];
}

/**
 * The runner's own `--conditions` arguments in spawn order, kept as written.
 * @returns {string[]} The flags to pass to a child process.
 */
export function conditionFlags() {
	const flags = [];
	const argv = process.execArgv;
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg.startsWith("--conditions=") || arg.startsWith("-C=")) flags.push(arg);
		else if ((arg === "--conditions" || arg === "-C") && index + 1 < argv.length) flags.push(arg, argv[++index]);
	}
	return flags;
}
