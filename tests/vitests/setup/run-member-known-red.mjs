/**
 * The rows of the run-member suites that are red on this base, by the issue that owns each (the same on all four configs). A row listed here is
 * expected to fail: it turns red as a plain row the moment its owner's fix lands, and the entry is dropped then.
 */
export const KNOWN_RED = {
	"an accessor the run defined": {
		"#1354": [
			"runs its setter when it is assigned to|list.1 through the held, treeAfter run",
			"runs its setter when it is assigned to|list.1 through the host, treeAfter run"
		]
	},
	"an accessor the run defined on an array": {
		"#1404": [
			"is described as defined, with a getter and a setter|list.1 through the held, treeAfter run",
			"is described as defined, with a getter and a setter|list.1 through the held, treeBefore run",
			"is described as defined, with a getter and a setter|list.1 through the kept, treeAfter run",
			"is described as defined, with a getter and a setter|list.1 through the kept, treeBefore run",
			"is described as defined, with a getter and a setter|list.5 through the held, treeAfter run",
			"is described as defined, with a getter and a setter|list.5 through the held, treeBefore run",
			"is described as defined, with a getter and a setter|list.5 through the kept, treeAfter run",
			"is described as defined, with a getter and a setter|list.5 through the kept, treeBefore run",
			"is described as defined, with a getter and a setter|list.last through the held, treeAfter run",
			"is described as defined, with a getter and a setter|list.last through the held, treeBefore run",
			"is described as defined, with a getter and a setter|list.last through the kept, treeAfter run",
			"is described as defined, with a getter and a setter|list.last through the kept, treeBefore run"
		]
	},
	"a partial definition keeps the rest of the member": {
		"#1459": [
			"a data member given a getter takes only its enumerable and configurable|inst.x through the self, outside run",
			"a data member given a getter takes only its enumerable and configurable|inst.x through the view, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, partial run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, treeAfter run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the held, treeBefore run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, partial run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, treeAfter run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the host, treeBefore run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the kept, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the kept, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the kept, partial run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the kept, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the self, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the self, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the self, partial run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the self, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the self, treeBefore run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the view, outside run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the view, partial run",
			"a member that is itself a node reads the same and keeps what was written below it|inst.inner through the view, treeBefore run",
			"an accessor given a value takes only its enumerable and configurable|inst.ax through the self, outside run",
			"an accessor given a value takes only its enumerable and configurable|inst.ax through the view, outside run",
			"{ configurable: false } on a data member|inst.x through the self, outside run",
			"{ configurable: false } on a data member|inst.x through the self, partial run",
			"{ configurable: false } on a data member|inst.x through the self, treeAfter run",
			"{ configurable: false } on a data member|inst.x through the self, treeBefore run",
			"{ configurable: false } on a data member|inst.x through the view, nested run",
			"{ configurable: false } on a data member|inst.x through the view, outside run",
			"{ configurable: false } on a data member|inst.x through the view, partial run",
			"{ configurable: false } on a data member|inst.x through the view, treeAfter run",
			"{ configurable: false } on a data member|inst.x through the view, treeBefore run",
			"{ configurable: false } on an accessor|inst.ax through the self, outside run",
			"{ configurable: false } on an accessor|inst.ax through the self, partial run",
			"{ configurable: false } on an accessor|inst.ax through the self, treeAfter run",
			"{ configurable: false } on an accessor|inst.ax through the self, treeBefore run",
			"{ configurable: false } on an accessor|inst.ax through the view, nested run",
			"{ configurable: false } on an accessor|inst.ax through the view, outside run",
			"{ configurable: false } on an accessor|inst.ax through the view, partial run",
			"{ configurable: false } on an accessor|inst.ax through the view, treeAfter run",
			"{ configurable: false } on an accessor|inst.ax through the view, treeBefore run",
			"{ enumerable: false } on a data member|inst.x through the self, outside run",
			"{ enumerable: false } on a data member|inst.x through the self, partial run",
			"{ enumerable: false } on a data member|inst.x through the self, treeAfter run",
			"{ enumerable: false } on a data member|inst.x through the self, treeBefore run",
			"{ enumerable: false } on a data member|inst.x through the view, outside run",
			"{ enumerable: false } on a data member|inst.x through the view, partial run",
			"{ enumerable: false } on a data member|inst.x through the view, treeAfter run",
			"{ enumerable: false } on a data member|inst.x through the view, treeBefore run",
			"{ enumerable: false } on an accessor|inst.ax through the self, outside run",
			"{ enumerable: false } on an accessor|inst.ax through the self, partial run",
			"{ enumerable: false } on an accessor|inst.ax through the self, treeAfter run",
			"{ enumerable: false } on an accessor|inst.ax through the self, treeBefore run",
			"{ enumerable: false } on an accessor|inst.ax through the view, outside run",
			"{ enumerable: false } on an accessor|inst.ax through the view, partial run",
			"{ enumerable: false } on an accessor|inst.ax through the view, treeAfter run",
			"{ enumerable: false } on an accessor|inst.ax through the view, treeBefore run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the self, outside run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the self, partial run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the self, treeAfter run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the self, treeBefore run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the view, outside run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the view, partial run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the view, treeAfter run",
			"{ enumerable: false } on a symbol-keyed member|inst.sym through the view, treeBefore run",
			"{} on a data member|inst.x through the self, outside run",
			"{} on a data member|inst.x through the self, partial run",
			"{} on a data member|inst.x through the self, treeAfter run",
			"{} on a data member|inst.x through the self, treeBefore run",
			"{} on a data member|inst.x through the view, outside run",
			"{} on a data member|inst.x through the view, partial run",
			"{} on a data member|inst.x through the view, treeAfter run",
			"{} on a data member|inst.x through the view, treeBefore run",
			"{} on an accessor|inst.ax through the self, outside run",
			"{} on an accessor|inst.ax through the self, partial run",
			"{} on an accessor|inst.ax through the self, treeAfter run",
			"{} on an accessor|inst.ax through the self, treeBefore run",
			"{} on an accessor|inst.ax through the view, outside run",
			"{} on an accessor|inst.ax through the view, partial run",
			"{} on an accessor|inst.ax through the view, treeAfter run",
			"{} on an accessor|inst.ax through the view, treeBefore run",
			"{ value: 2 } on a data member|inst.x through the self, outside run",
			"{ value: 2 } on a data member|inst.x through the self, partial run",
			"{ value: 2 } on a data member|inst.x through the view, outside run",
			"{ value: 2 } on a data member|inst.x through the view, partial run",
			"{ writable: false } on a data member|inst.x through the self, outside run",
			"{ writable: false } on a data member|inst.x through the self, partial run",
			"{ writable: false } on a data member|inst.x through the self, treeAfter run",
			"{ writable: false } on a data member|inst.x through the self, treeBefore run",
			"{ writable: false } on a data member|inst.x through the view, outside run",
			"{ writable: false } on a data member|inst.x through the view, partial run",
			"{ writable: false } on a data member|inst.x through the view, treeAfter run",
			"{ writable: false } on a data member|inst.x through the view, treeBefore run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the self, outside run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the self, partial run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the self, treeAfter run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the self, treeBefore run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the view, outside run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the view, partial run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the view, treeAfter run",
			"{ writable: false } on a symbol-keyed member|inst.sym through the view, treeBefore run"
		],
		"#1378": [
			"a member that is itself a node reads the same and keeps what was written below it|fn.inner through the kept, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|fn.inner through the kept, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|fn.inner through the self, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|fn.inner through the self, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|obj.inner through the kept, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|obj.inner through the kept, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|obj.inner through the self, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|obj.inner through the self, plain run",
			"{ configurable: false } on a data member|fn.x through the self, treeBefore run",
			"{ configurable: false } on a data member|fn.x through the view, nested run",
			"{ configurable: false } on a data member|list.x through the self, treeBefore run",
			"{ configurable: false } on a data member|list.x through the view, nested run",
			"{ configurable: false } on a data member|obj.x through the self, treeBefore run",
			"{ configurable: false } on a data member|obj.x through the view, nested run"
		],
		"#1550": [
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the kept, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the kept, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the kept, treeAfter run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the kept, treeBefore run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the self, nested run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the self, plain run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the self, treeAfter run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the self, treeBefore run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the view, treeAfter run",
			"a member that is itself a node reads the same and keeps what was written below it|list.inner through the view, treeBefore run"
		],
		"#1534": [
			"{ configurable: false } on a data member, through the other writers|obj.x through the held, treeAfter run",
			"{ configurable: false } on a data member, through the other writers|obj.x through the kept, plain run",
			"{ configurable: false } on a data member, through the other writers|obj.x through the kept, treeAfter run"
		],
		"#1551": [
			"{ configurable: false } on an accessor|fn.ax through the self, treeBefore run",
			"{ configurable: false } on an accessor|fn.ax through the view, nested run",
			"{ configurable: false } on an accessor|list.ax through the self, nested run",
			"{ configurable: false } on an accessor|list.ax through the self, treeBefore run",
			"{ configurable: false } on an accessor|list.ax through the view, nested run",
			"{ configurable: false } on an accessor|list.ax through the view, plain run",
			"{ configurable: false } on an accessor|obj.ax through the self, treeBefore run",
			"{ configurable: false } on an accessor|obj.ax through the view, nested run",
			"{ configurable: false } on an accessor, through the other writers|obj.ax through the kept, plain run",
			"{ configurable: false } on an accessor, through the other writers|obj.ax through the kept, treeAfter run",
			"{ enumerable: false } on an accessor|list.ax through the self, nested run",
			"{ enumerable: false } on an accessor|list.ax through the view, nested run",
			"{} on an accessor|list.ax through the self, nested run",
			"{} on an accessor|list.ax through the view, nested run"
		]
	},
	"a member the run defined read-only": {
		"#1549": [
			"refuses an assignment|list.length through the kept, nested run",
			"refuses an assignment|list.length through the kept, plain run",
			"refuses an assignment|list.length through the kept, treeAfter run",
			"refuses an assignment|list.length through the kept, treeBefore run",
			"refuses an assignment|list.length through the self, treeBefore run",
			"refuses an assignment|list.length through the view, nested run"
		]
	}
};

/**
 * The issue that owns a row known to be red, or null.
 * @param {string} suite - The title the scenarios are described under.
 * @param {string} scenario - The scenario's name.
 * @param {string} row - `<name>.<key> through the <writer>, <run> run`.
 * @returns {string|null} The issue, such as `#1404`.
 */
export function redOwner(suite, scenario, row) {
	const owners = KNOWN_RED[suite];
	if (owners === undefined) return null;
	const key = `${scenario}|${row}`;
	for (const owner of Object.keys(owners)) if (owners[owner].includes(key)) return owner;
	return null;
}
