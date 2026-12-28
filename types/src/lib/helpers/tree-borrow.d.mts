/**
 * Turn the internal switch on or off. Test seam: nothing in slothlet turns it on.
 * @param {boolean} on - The new value.
 * @returns {boolean} The previous value.
 * @internal
 *
 * @example
 * const before = setTreeBorrow(true);
 * try { await run(); } finally { setTreeBorrow(before); }
 */
export function setTreeBorrow(on: boolean): boolean;
/**
 * Make a run's tree hold the tree it started on's own nodes at the given top-level keys, as a borrowing copy will.
 * Test seam for stage 1a: nothing in slothlet borrows by itself yet. The run must already have a tree of its own, and
 * the switch must be on.
 * @param {object} view - The run's `self` view (what `context.run.self` hands to its callback).
 * @param {string[]} keys - The top-level keys to borrow.
 * @returns {{borrowed: Array<[string, number]>}} The keys borrowed with the epoch of the node held at each.
 * @throws {SlothletError} INTERNAL_TREE_BORROW_OFF when the switch is off; INTERNAL_RUN_TREE_NOT_OWN when the run has no
 *   tree of its own; INVALID_ARGUMENT when a key holds no api node.
 * @internal
 *
 * @example
 * await api.slothlet.context.run.self({}, async (view) => {
 *   await api.slothlet.api.add("extra", dir);
 *   borrowKeys(view, ["data"]);
 * });
 */
export function borrowKeys(view: object, keys: string[]): {
    borrowed: Array<[string, number]>;
};
/**
 * The state: the switch and the hooks `unified-wrapper/run` installs when it loads.
 * @type {{on: boolean, answers: (Function|null), start: (Function|null), startHost: (Function|null), borrowedByReader: (Function|null), barrier: (Function|null), borrow: (Function|null), outside: (Function|null), keepingPass: (Function|null), mirrorAround: (Function|null)}}
 * @private
 */
export const treeBorrow: {
    on: boolean;
    answers: (Function | null);
    start: (Function | null);
    startHost: (Function | null);
    borrowedByReader: (Function | null);
    barrier: (Function | null);
    borrow: (Function | null);
    outside: (Function | null);
    keepingPass: (Function | null);
    mirrorAround: (Function | null);
};
//# sourceMappingURL=tree-borrow.d.mts.map