/**
 * Apply one change — a definition (`{ op: "define", descriptor }`), an assignment (`{ op: "set", value }`) or a
 * deletion (`{ op: "delete" }`) — to the member that stands, the way plain JavaScript applies it to an ordinary
 * object.
 *
 * A definition names the attributes it decides and leaves the rest to the member that stands; one naming neither a
 * value, a writability nor an accessor half keeps the member as it stands (a new one is then data with the defaults).
 * A change of kind — data to accessor or the other way — is refused over a member that stands fixed, and so is any
 * attribute or value it would move there. An assignment over an accessor whose setter is a function runs that setter
 * (the caller runs it — nothing runs here) and leaves the member as it is; over data it takes the value and keeps the
 * attributes; on a member that stands absent it makes one anew, as an assignment makes it. A deletion over a member
 * that stands fixed is refused, and over one that stands absent is none.
 *
 * Extensibility is not answered here: a caller that decides a new member on a closed container refuses it before it
 * asks (see the run's closed-node paths).
 *
 * @param {function(): object|null} stand - Answers the member as it stands now: a full descriptor, or null when none
 *   stands. Asked once, so the answer is what stood when the change is applied.
 * @param {object} change - The change: `op` with `value` for an assignment or `descriptor` for a definition.
 * @returns {object|null|symbol} The member as the change leaves it — a full descriptor, or null when the change
 *   deletes it or it stands absent — or {@link REFUSED} when plain JavaScript refuses it.
 */
export function resolveDescriptor(stand: () => object | null, change: object): object | null | symbol;
/**
 * The answer {@link resolveDescriptor} returns when plain JavaScript refuses the change: the member that stands takes
 * none of it, and nothing is recorded for it.
 * @type {symbol}
 */
export const REFUSED: symbol;
//# sourceMappingURL=descriptor-resolve.d.mts.map