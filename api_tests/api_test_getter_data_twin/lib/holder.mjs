/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/lib/holder.mjs
 *	@Date: 2026-12-19T15:18:40-08:00 (1797722320)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:42-08:00 (1797728382)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class whose instances `acc` and `inst` export. Its members come in pairs that read the same: `own`
 * (an accessor of the instance's own), `p` (an accessor its class's prototype holds) and `dd` (a data member) each read
 * "value"; `owno`, `po` and `ddo` each read an object `{ x: 1 }`. Each accessor stores what is written to it, as a write
 * to a data member stores it. Not mounted: the modules import it.
 * @module api_tests/api_test_getter_data_twin/lib/holder
 */

/** The class: `p` and `po` are prototype accessors; `own` and `owno` accessors each instance defines; `dd` and `ddo` data. */
export class Holder {
	#p = "value";
	#po = { x: 1 };

	constructor() {
		this.dd = "value";
		this.ddo = { x: 1 };
		let own = "value";
		let owno = { x: 1 };
		Object.defineProperty(this, "own", {
			get: () => own,
			set: (next) => {
				own = next;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(this, "owno", {
			get: () => owno,
			set: (next) => {
				owno = next;
			},
			enumerable: true,
			configurable: true
		});
	}

	get p() {
		return this.#p;
	}

	set p(next) {
		this.#p = next;
	}

	get po() {
		return this.#po;
	}

	set po(next) {
		this.#po = next;
	}
}
