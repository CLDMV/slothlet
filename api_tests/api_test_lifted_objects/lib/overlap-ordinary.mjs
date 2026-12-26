/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/lib/overlap-ordinary.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:59:03-08:00 (1797580743)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the rows lift onto a folder: one factory per shape. Every method of every shape has a body of its
 * own, written where it is used (no helper shared between shapes), so the code that runs is told by where it is written.
 * @module api_test_lifted_objects/lib/overlap-ordinary
 */

import { self, context } from "@cldmv/slothlet/runtime";

class Box {
	#hidden = "H";
	constructor() {
		this.token = "S";
	}
	call() {
		return `box:${this.token}`;
	}
	peek() {
		return this.#hidden;
	}
	who() {
		try {
			const me = self.slothlet.metadata.self();
			return (me.path ?? []).join(".");
		} catch (error) {
			return `ERR ${error?.code ?? error?.name}`;
		}
	}
	ctx() {
		try {
			return context?.user ?? null;
		} catch (error) {
			return `ERR ${error?.code ?? error?.name}`;
		}
	}
	reads() {
		const read = (name) => {
			try {
				return self[name].secret;
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		};
		return { a: read("vaultA"), b: read("vaultB") };
	}
}

class Plain {
	constructor() {
		this.token = "S";
	}
	call() {
		return `inst:${this.token}`;
	}
	who() {
		try {
			const me = self.slothlet.metadata.self();
			return (me.path ?? []).join(".");
		} catch (error) {
			return `ERR ${error?.code ?? error?.name}`;
		}
	}
	ctx() {
		try {
			return context?.user ?? null;
		} catch (error) {
			return `ERR ${error?.code ?? error?.name}`;
		}
	}
	reads() {
		const read = (name) => {
			try {
				return self[name].secret;
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		};
		return { a: read("vaultA"), b: read("vaultB") };
	}
}

/** One factory per shape the rows lift. Every object-like shape has `token`, and where it can, `call`, `who`, `ctx` and `reads`. */
export const SHAPES = {
	plain: () => ({
		token: "S",
		n: 1,
		call() {
			return "S";
		},
		who() {
			try {
				const me = self.slothlet.metadata.self();
				return (me.path ?? []).join(".");
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		ctx() {
			try {
				return context?.user ?? null;
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		reads() {
			const read = (name) => {
				try {
					return self[name].secret;
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			};
			return { a: read("vaultA"), b: read("vaultB") };
		}
	}),
	nested: () => ({
		token: "S",
		nest: {
			deep: {
				leaf: "L",
				call: () => "deep",
				who() {
					try {
						const me = self.slothlet.metadata.self();
						return (me.path ?? []).join(".");
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				},
				ctx() {
					try {
						return context?.user ?? null;
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				},
				reads() {
					const read = (name) => {
						try {
							return self[name].secret;
						} catch (error) {
							return `ERR ${error?.code ?? error?.name}`;
						}
					};
					return { a: read("vaultA"), b: read("vaultB") };
				}
			}
		},
		call() {
			return "S";
		},
		who() {
			try {
				const me = self.slothlet.metadata.self();
				return (me.path ?? []).join(".");
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		ctx() {
			try {
				return context?.user ?? null;
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		reads() {
			const read = (name) => {
				try {
					return self[name].secret;
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			};
			return { a: read("vaultA"), b: read("vaultB") };
		}
	}),
	arr: () => Object.assign(["a", "b"], { token: "S" }),
	inst: () => new Plain(),
	instPrivate: () => new Box(),
	getterObj: () => ({
		x: 1,
		token: "S",
		get g() {
			return this.x + 1;
		},
		set g(value) {
			this.x = value;
		},
		call() {
			return "S";
		},
		who() {
			try {
				const me = self.slothlet.metadata.self();
				return (me.path ?? []).join(".");
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		ctx() {
			try {
				return context?.user ?? null;
			} catch (error) {
				return `ERR ${error?.code ?? error?.name}`;
			}
		},
		reads() {
			const read = (name) => {
				try {
					return self[name].secret;
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			};
			return { a: read("vaultA"), b: read("vaultB") };
		}
	}),
	frozen: () =>
		Object.freeze({
			token: "S",
			call: () => "frozen",
			who() {
				try {
					const me = self.slothlet.metadata.self();
					return (me.path ?? []).join(".");
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			},
			ctx() {
				try {
					return context?.user ?? null;
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			},
			reads() {
				const read = (name) => {
					try {
						return self[name].secret;
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				};
				return { a: read("vaultA"), b: read("vaultB") };
			}
		}),
	nullProto: () =>
		Object.assign(Object.create(null), {
			token: "S",
			call: () => "np",
			who() {
				try {
					const me = self.slothlet.metadata.self();
					return (me.path ?? []).join(".");
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			},
			ctx() {
				try {
					return context?.user ?? null;
				} catch (error) {
					return `ERR ${error?.code ?? error?.name}`;
				}
			},
			reads() {
				const read = (name) => {
					try {
						return self[name].secret;
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				};
				return { a: read("vaultA"), b: read("vaultB") };
			}
		}),
	ownProxy: () =>
		new Proxy(
			{
				token: "S",
				call: () => "proxy",
				who() {
					try {
						const me = self.slothlet.metadata.self();
						return (me.path ?? []).join(".");
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				},
				ctx() {
					try {
						return context?.user ?? null;
					} catch (error) {
						return `ERR ${error?.code ?? error?.name}`;
					}
				},
				reads() {
					const read = (name) => {
						try {
							return self[name].secret;
						} catch (error) {
							return `ERR ${error?.code ?? error?.name}`;
						}
					};
					return { a: read("vaultA"), b: read("vaultB") };
				}
			},
			{}
		),
	promise: () => Promise.resolve({ token: "S" })
};

/** Shapes that stay values as they are today (nothing of the build wraps them). */
export const DATA = {
	map: () => new Map([["k", "v"]]),
	set: () => new Set(["a"]),
	date: () => new Date(0),
	str: () => "text",
	num: () => 42,
	nul: () => null,
	undef: () => undefined,
	fn: () =>
		function lifted() {
			return "fn";
		}
};

/** A function of the helper file the calling module uses too, so the module imports this file as the shapes do. */
export const touch = () => "touched";
