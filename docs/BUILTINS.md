# Built-ins on API Values

An api node, a view of another module's value, and the values a run reads through `self` are Proxies. Many of the language's own members check the object they are called on for an internal slot, and a Proxy has none of its target's slots: `Map.prototype.get.call(proxy, key)` throws, and `ArrayBuffer.isView(proxy)` answers `false`, whatever the Proxy stands for. While an instance is up, slothlet wraps those members so they answer on an api value as they do on the value itself, under the permission rules of the path the value was reached at.

## Table of Contents

- [What works](#what-works)
- [Who may do what](#who-may-do-what)
- [Lazy nodes](#lazy-nodes)
- [Constructors over api values](#constructors-over-api-values)
- [`Object.prototype.toString`](#objectprototypetostring)
- [How the wrappers are installed](#how-the-wrappers-are-installed)
- [What other code sees](#what-other-code-sees)
- [Mocks and fake timers](#mocks-and-fake-timers)
- [Frozen built-ins](#frozen-built-ins)
- [Other realms](#other-realms)
- [Other copies of slothlet](#other-copies-of-slothlet)
- [Runs](#runs)
- [What is not covered](#what-is-not-covered)
- [Cost](#cost)

---

## What works

A file whose default export is a built-in data object is an api node of its own, and a node is a Proxy:

```javascript
// api/cache/entries.mjs
export default new Map([["k", 1]]);

// api/cache/stamp.mjs
export default new Date(0);

// api/cache/failure.mjs
export default new Error("boom");
```

Each call answers on the node as it does on the value:

| Call                                                                        | On the value | On the api node (`api.cache.…`)  |
| --------------------------------------------------------------------------- | ------------ | -------------------------------- |
| `Map.prototype.get.call(entries, "k")`                                      | `1`          | `1`                              |
| `Reflect.getOwnPropertyDescriptor(Map.prototype, "size").get.call(entries)` | `1`          | `1`                              |
| `Date.prototype.getTime.call(stamp)`                                        | `0`          | `0`                              |
| `Error.isError(failure)`                                                    | `true`       | `true`                           |
| `new Date(stamp).getTime()`                                                 | `0`          | `0`                              |
| `util.types.isMap(entries)`                                                 | `true`       | `false` (not covered, see below) |
| `util.types.isProxy(entries)`                                               | `false`      | `true`                           |

In 3.x the brand calls above threw a `TypeError` and the classifiers answered `false`, as they do for any Proxy.

The members covered, by kind of object:

| Kind                               | Members                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Map`, `Set`                       | every method and `size`, the `Set` comparisons (`union`, `isSubsetOf`, …) and `getOrInsert` / `getOrInsertComputed` where the engine has them                                                                                                                                                                                                                                                        |
| `WeakMap`, `WeakSet`, `WeakRef`    | `get`, `set`, `has`, `delete`, `add`, `deref`, `getOrInsert`, `getOrInsertComputed`                                                                                                                                                                                                                                                                                                                  |
| `Date`                             | every method except `toJSON` and `[Symbol.toPrimitive]` (both read the object through its own members and need no wrapper)                                                                                                                                                                                                                                                                           |
| Boxed primitives                   | `toString` and `valueOf` of `Boolean`, `Number`, `String`, `Symbol` and `BigInt`, `Number`'s `toFixed` / `toExponential` / `toPrecision` / `toLocaleString`, `BigInt`'s `toLocaleString`, `Symbol`'s `description` and `[Symbol.toPrimitive]`                                                                                                                                                        |
| `RegExp`                           | `exec`, `test`, `compile`, `Symbol.match` and `Symbol.replace` (the uses that move a global or sticky expression's `lastIndex`), `Symbol.split`, `Symbol.search` and `Symbol.matchAll` (wrapped as reads: they never change the expression, whatever flags it has), and the flag getters (`source`, `global`, `ignoreCase`, `multiline`, `dotAll`, `hasIndices`, `sticky`, `unicode`, `unicodeSets`) |
| `ArrayBuffer`, `SharedArrayBuffer` | `slice`, `resize`, `transfer`, `transferToFixedLength`, `grow` and the getters (`byteLength`, `maxByteLength`, `resizable`, `growable`, `detached`)                                                                                                                                                                                                                                                  |
| Typed arrays                       | every method of `%TypedArray%.prototype` and its getters (`buffer`, `byteLength`, `byteOffset`, `length`), `Uint8Array`'s base64 and hex methods                                                                                                                                                                                                                                                     |
| `DataView`                         | every `get…` / `set…` method and its getters                                                                                                                                                                                                                                                                                                                                                         |
| `Atomics`                          | every function that takes a typed array, decided by that argument                                                                                                                                                                                                                                                                                                                                    |
| Classifiers                        | `ArrayBuffer.isView`, `Error.isError`, the typed-array `[Symbol.toStringTag]` getter (`Object.prototype.toString` is not wrapped, see [below](#objectprototypetostring))                                                                                                                                                                                                                             |
| Constructors                       | `Date`, `DataView` and the twelve typed-array constructors (see [Constructors over api values](#constructors-over-api-values))                                                                                                                                                                                                                                                                       |

Members that read the object through its own members already work on a Proxy and are left as they are: the `String.prototype` methods other than `toString` and `valueOf`, `RegExp.prototype.flags` and `toString`, `Date.prototype.toJSON` and `[Symbol.toPrimitive]`, the typed arrays' `toString`. (`Symbol.split`, `Symbol.search` and `Symbol.matchAll` are wrapped as reads, above: they never change the expression, whatever flags it has, but they run through the view so a member a module replaced on a shared prototype never runs on the object behind it.) `Array.isArray` sees through a Proxy by itself. `Map`, `Set`, `WeakMap`, `WeakSet` and `RegExp` are not wrapped as constructors: `new Map(node)` and `new Set(node)` read the node through its iterator, which now answers.

The same holds for every place slothlet hands out a Proxy over a built-in value: an api node, a view another module is handed ([PERMISSIONS.md](./PERMISSIONS.md#values-that-cross-between-modules)), a member read through `self`, a value inside a run, a class instance's wrapper, a member of `api.slothlet`. On a browser it works as in Node.

## Who may do what

A brand call on an api value is that value's own member call, decided the same way and refused with the same error: `Map.prototype.set.call(view, "k", 1)` is checked exactly as `view.set("k", 1)` is, `Atomics.store(view, 0, 5)` exactly as `view[0] = 5`. With the permission system off nothing is refused, as nothing is for the member call. A classifier answers only what kind of object the value is, with no read check, and runs no code. The rules are in [PERMISSIONS.md](./PERMISSIONS.md#built-in-methods-called-on-api-values).

## Lazy nodes

A lazy node that has not loaded yet has no value to answer from. A brand call on it throws, as it does on any Proxy, and starts the load, as reading a member of it does; once the node has loaded, the same call answers. `await` the node first:

```javascript
const api = await slothlet({ base: "./api", mode: "lazy" });

Map.prototype.get.call(api.cache.entries, "k"); // TypeError, and the load starts
await api.cache.entries;
Map.prototype.get.call(api.cache.entries, "k"); // 1
```

Plain JavaScript has no unloaded state, so a brand call on an unloaded lazy node answers differently from an eager one — one of the places a lazy node does, while it or its folder is still loading (see [LIFECYCLE.md](./LIFECYCLE.md#changes-before-a-node-loads)). A classifier never loads anything: on an unloaded node `ArrayBuffer.isView(node)` is `false`, and once the node has loaded it answers as for the value.

## Constructors over api values

`Date`, `DataView` and the twelve typed-array constructors are wrapped too, as their global binding and as their `prototype.constructor`, so the constructor read off a value (`view.constructor`) is the same function as the global one.

| Code                                        | Plain JavaScript                   | Over an api value                                                                                                                                                                                                                    |
| ------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `new Uint8Array(bytes)` (a typed array)     | a copy of the elements             | a copy of the elements, a real `Uint8Array` the caller owns                                                                                                                                                                          |
| `new Uint8Array(buffer)` (an `ArrayBuffer`) | a typed array over the same memory | the same, for the host, for a module that may write the buffer, and with the permission system off; a read-only view over the memory for any other module ([PERMISSIONS.md](./PERMISSIONS.md#built-in-methods-called-on-api-values)) |
| `new DataView(buffer)`                      | a view of the same memory          | as for `new Uint8Array(buffer)`                                                                                                                                                                                                      |
| `new Date(stamp)`                           | a new `Date` with the same time    | a new, real `Date` with the same time                                                                                                                                                                                                |

A `SharedArrayBuffer` behaves as an `ArrayBuffer` here. A subclass (`class Bytes extends Uint8Array`) and `Reflect.construct` with another `new.target` work as in plain JavaScript, except for a module that gets the read-only view, which is refused them.

## `Object.prototype.toString`

`Object.prototype.toString` is not wrapped. A `Map`, a `Set`, a typed array and the other kinds whose prototype carries a `Symbol.toStringTag` read their tag through the node, so a node of a `Map` reads `[object Map]` and of a typed array `[object Uint8Array]`, as on the values. A date, an error and a boxed primitive take their tag from an internal slot, which a Proxy does not have, so a node of one reads `[object Object]`, as in 3.x. Use `Error.isError(node)`, `node instanceof Date` or a brand call to tell them apart. V8's error messages are unchanged.

A wrapper for `Object.prototype.toString` exists but is off, because it changes V8's error text for the whole process (`#<Map>` becomes `[object Map]` in every message that names an object).

## How the wrappers are installed

There is one set of wrappers in the process, shared by every instance of every copy of slothlet:

- **Made once.** The first copy of slothlet to load records the built-ins as it finds them, and the wrappers are made from that record the first time an instance comes up. They are kept for the life of the process, so every later cycle installs the same functions.
- **Installed while any instance is up.** The wrappers go on when the first instance loads and come off when the last instance of any copy shuts down, or is garbage collected without a shutdown ([LIFECYCLE.md](./LIFECYCLE.md#instance-events)). A reload or a restart never takes them off in between. There is no option to turn them off: they are installed in every permission mode.
- **Only what changed is put back.** At the end of a cycle each member gets back exactly what it held before, and only where it still holds the wrapper. A member some other code replaced while an instance was up keeps that replacement. A member that holds something else when an instance comes up is left alone for that cycle.
- **Everything else runs untouched.** A wrapper first looks its receiver up in a private table of the Proxies slothlet made. For any other object it calls the language's member with the same receiver and arguments: the same answer, the same error. It reads nothing off the receiver and runs none of its code.

`await api.slothlet.shutdown()` on the last instance therefore leaves every built-in as it was before the first instance loaded, apart from what other code changed meanwhile.

## What other code sees

While an instance is up:

- **The functions are different objects.** `Map.prototype.get` is not the function a library captured before slothlet loaded. Its `name`, `length` and constructibility are the original's, and `String(Map.prototype.get)` reads `function get() { [native code] }`, as `String(Date)` reads `function Date() { [native code] }`. `util.types.isProxy(Date)` stays `false`.
- **A constructor's statics are copies.** `Date.now`, `Date.UTC` and the other statics of slothlet's constructor are copies of the language's, taken afresh each time the wrappers go on (as the first instance comes up, and again as the first instance after the last shutdown comes up): `Object.getOwnPropertyDescriptor(Date, "now")` reports the same `value`, `writable`, `enumerable` and `configurable` as on the language's `Date`, so stubbing libraries (sinon's `stub`, `spy` and `replace`, `node:test`'s `mock.method`) work as usual. The one exception is a static that is mocked on the language's constructor as the wrappers go on, before or after slothlet was imported (a spy, stub or assignment: a writable, configurable static whose value is not the language's own function, `function now() { [native code] }`, under its own name). slothlet's constructor reads that one from the language's, and writes an assignment to it there, so the mock's restore shows at once, whether it is made on the language's `Date` or through the global `Date`. Its descriptor reports `get` and `set` until the restore: a restore assigned through the global `Date` makes it a plain copy at once, and a restore made on the language's `Date` makes it one from the next cycle. A saved descriptor defined back through the global `Date` answers at once, and reaches the language's `Date` at the last shutdown, whatever value it holds (the language's own or another mock), as long as the language's `Date` still holds what slothlet last saw there (as the instance came up, or at the last read or assignment through `Date.now`). If code holding a reference to the language's `Date` changed it since (a later stub), that change stays and the definition does not reach it. A read-only static keeps the language's attributes: `Uint8Array.BYTES_PER_ELEMENT` is a non-writable, non-configurable data property, a strict assignment to it throws and `delete` is refused.
- **A static assigned, defined over, added or deleted while an instance is up stays on slothlet's constructor, until the last shutdown.** `Date.now = fn`, `Date.tz = fn`, `Object.defineProperty(Date, "now", { value: stub })` and `delete Date.parse` answer as usual while `Date` is slothlet's constructor, but they change that constructor, not the language's. After the last instance shuts down `Date` is the language's again, without the change, and the next cycle's `Date` is a fresh copy of the language's, without it too. Slothlet never copies such a change to the language's constructor: the library that made it may undo it on the constructor it read once the instance is gone (a stub restored in an `afterEach` that runs after the shutdown), or on the global `Date` it reads again then, and a copied change would outlive that undo. A static mocked as the wrappers went on is the exception (above): an assignment to it reaches the language's constructor, and so does a data definition made over it, at the last shutdown. While fake timers have put slothlet's `Date` back after the last shutdown, it is the global `Date`, changes included, and the next cycle takes it as it is. A polyfill that adds or replaces a static while an instance is up should therefore be loaded before the first instance.
- **A change to the language's constructor while an instance is up** (a static assigned, added, deleted or made read-only through a reference taken before the instance came up) shows through `Date` from the next cycle (the first instance after the last shutdown), except on a static that was mocked as the wrappers went on, which shows it at once. Until the last instance shuts down, `Date` keeps the copies it took as the wrappers went on.
- **Closing the constructor carries over.** `Object.preventExtensions`, `Object.seal` and `Object.freeze` on the constructor can't be undone, and the language's constructor is closed the same way at the last shutdown: frozen after a freeze, sealed after a seal. A static made non-configurable or read-only on a closed constructor is made so on the language's too. Values are not carried: a static assigned on slothlet's constructor stays on it, as above. On a frozen constructor, a static that was mocked as the wrappers went on differs in three ways while an instance is up: an assignment to it throws a `TypeError` even in sloppy code, `Reflect.set` throws rather than returning `false`, and `Object.defineProperty` with a value — even the value it already answers — throws, where plain JS allows redefining a data property with the same value. A strict assignment throws as in plain JS.
- **Stack traces carry one more frame** in slothlet's `builtins-registry.mjs` for a call through a wrapped member.
- **`Object.prototype.toString`** answers as described [above](#objectprototypetostring).

The wrappers belong to a frozen object at `globalThis[Symbol.for("cldmv.slothlet.builtins")]`, which every copy of slothlet in the realm shares. Code outside slothlet can ask it:

```javascript
const builtins = globalThis[Symbol.for("cldmv.slothlet.builtins")];

builtins.status(); // { installed: true, unavailable: [], cycle: 1, … }
builtins.isWrapper(Map.prototype.get); // true while an instance is up
builtins.engineOf(Map.prototype.get); // the language's Map.prototype.get
builtins.original(Map.prototype, "get"); // its property descriptor, as the first copy found it
builtins.isOriginal(globalThis, "setTimeout", fn); // whether fn is the setTimeout the first copy found
```

`original()` answers only for the members this page covers. The entry points slothlet wraps for its own reasons (the function constructors, `eval`, `vm`, the timers, `queueMicrotask`, `structuredClone`, `Promise.prototype.then`, `Function.prototype.toString`, the emitter and observer members) are answered only by `isOriginal()`, which says whether a function is the one the first copy found and never hands that function out. The registry's other members are how copies of slothlet share it, and are not meant for other code.

## Mocks and fake timers

`vi.spyOn(Date, "now")`, `vi.useFakeTimers()`, sinon's `stub`, `spy`, `replace` and fake timers, and `node:test`'s `mock.method` keep working:

| What the test does                                                                                                  | While an instance is up                                                                                                                                                                          | After the last instance shuts down                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| spies on `Date.now` before the first instance loads                                                                 | `Date.now()` reaches the spy; `mockRestore()` puts the language's back at once                                                                                                                   | `Date.now()` reaches the spy; `mockRestore()` puts the language's back                                                                                                                                                                                                                   |
| spies on `Date.now` while an instance is up                                                                         | `Date.now()` reaches the spy                                                                                                                                                                     | `Date.now()` is the language's again, and stays so in the next cycle; `mockRestore()` puts back on slothlet's constructor what the spy replaced                                                                                                                                          |
| spies on `Date.now` while an instance is up, on a static mocked before the first instance loaded                    | `Date.now()` reaches the spy                                                                                                                                                                     | the pre-load mock answers again, and stays so in the next cycle; the spy's accessor stays on slothlet's constructor until the next cycle's sync replaces it, and a `mockRestore()` made after the shutdown puts what the spy replaced back there and never reaches the language's `Date` |
| `vi.useFakeTimers()` before the first instance loads                                                                | the fake `Date` stays the global `Date`: slothlet leaves the binding and `Date.prototype.constructor` alone and `status().unavailable` names them (`Date.prototype`'s methods are still wrapped) | as before                                                                                                                                                                                                                                                                                |
| `vi.useFakeTimers()` while an instance is up                                                                        | the fake `Date` answers; `vi.useRealTimers()` puts the wrapper back                                                                                                                              | the fake stays until `vi.useRealTimers()`, which puts the wrapper back; the next cycle takes it back down at its end                                                                                                                                                                     |
| stubs, spies on or replaces `Date.now` while an instance is up (sinon, `node:test`'s `mock.method`, an assignment)  | `Date.now()` reaches the stub; its restore puts back what it replaced                                                                                                                            | `Date.now()` is the language's, and stays so in the next cycle; the restore puts back what the stub replaced, whether it runs before or after the shutdown and whether it reads `Date` again, and the language's `Date.now` is never changed                                             |
| a mock `Date` set while an instance is up, the `Date` taken at import put back (`mockdate`'s `set()` and `reset()`) | the mock answers until `reset()`                                                                                                                                                                 | after a `reset()` before the shutdown, as before; after a `reset()` that runs after the shutdown, `Date.prototype.constructor` stays slothlet's constructor until the next instance's shutdown, so `new Date().constructor === Date` is `false` meanwhile                                |

The differences from a process without slothlet are in the last column: a spy or stub put on `Date.now` while an instance is up is not reached after the last shutdown, before or after its restore and in later cycles too (on a static mocked before the first instance loaded, the pre-load mock answers again then, not the language's own), and a mock `Date` that `mockdate` takes back after the last shutdown leaves `Date.prototype.constructor` behind until the next cycle ends. Slothlet's own clock is separate: a test with fake timers moves it with the `clock` option ([CONFIGURATION.md](./CONFIGURATION.md#clock)).

One limit remains while an instance is up, on a static that was already mocked on the language's constructor when the wrappers went on (see [What other code sees](#what-other-code-sees)). A static added to the language's constructor before then, by a polyfill or a test, is not the language's own either, and is taken the same way: it reads and writes through to the language's constructor. Its descriptor is an accessor until the first mock is restored, and, after a restore made on the language's `Date`, until the next cycle (for an added static, for as long as the language's constructor has it). Mocking that static again meets that accessor: sinon's `stub`, `spy` and `replace` and `node:test`'s `mock.method` refuse it or leave it unchanged, as they would any accessor. `vi.spyOn` works too, but it defines an accessor over the forwarder — a getter of its own, the forwarder's setter kept — and an accessor that holds a half of the forwarder's pair is never carried (a `defineProperty` that leaves the `set` out takes it from the property it replaces, so a spy's accessor holds the forwarder's setter, and so does any accessor defined over it without a `set` of its own): the new mock answers on slothlet's constructor while an instance is up, and after the last shutdown the pre-load mock answers again on the language's `Date`, while the accessor stays on slothlet's constructor until the next cycle's sync replaces it. An accessor that holds neither half is carried like a data definition, and answers on the language's `Date` after the last shutdown. A `mockRestore()` made after the shutdown puts what the spy replaced back on slothlet's constructor and never reaches the language's `Date` — the same outlives-its-undo limit as a change made on slothlet's constructor (see [What other code sees](#what-other-code-sees)). `Object.defineProperty` with a `value` works and is carried: the new mock answers on slothlet's constructor while an instance is up, and, if it is still there at the last shutdown, reaches the language's `Date` then, as a definition made over that static does. A plain assignment (`Date.now = fn`) writes through to the language's `Date`, as the restore of a mock made by assignment needs to. So code that saves that static's descriptor, assigns it and defines the saved descriptor back leaves the assigned value on the language's `Date` until the first mock is restored. A descriptor of that static read while an instance is up is the accessor. Defined onto the language's `Date`, it answers the value the language's `Date` held for it when it was last seen (as an instance came up, at a read or assignment through it, or as the last instance shut down, before a definition made over it on slothlet's constructor reached the language's), and turns the language's property back into a plain data property with that value at its first read or assignment. A copy left there meets the next cycle the same way: the copies the next cycle takes put the recorded value back in its place first, so an assignment made through `Date` while that cycle is up shows there, as in plain JS. A `defineProperty` made on the language's `Date` before that first read or assignment acts on the copy, not on the data property it stands for: `{ writable: false }` turns it into a data property whose value is `undefined`, where plain JS keeps the mock and only makes it read-only. A copy that holds only the forwarder's setter — a spy's accessor, whose getter is its own — answers through the getter until the first assignment, which puts the recorded data property back in its place and drops the getter. If the language's `Date` was sealed or frozen over it first, it stays an accessor and answers as that data property would: a read gives the value, an assignment changes it, and on a frozen `Date` an assignment throws a `TypeError` in strict code and in sloppy code alike, and `Reflect.set` throws rather than returning `false`, as on a frozen constructor (see [What other code sees](#what-other-code-sees)). A `defineProperty` with a value on such a copy throws a `TypeError` even for the value it already answers, where plain JS allows it (the same value on a data property, or any value under a seal that keeps `writable`): the copy is an accessor, and a frozen or sealed accessor can't be replaced.

Further limits, none of which a process without slothlet has:

- **A read-only or non-configurable mock made before the wrappers went on is copied, not forwarded.** Its restore through the global `Date` while an instance is up changes only slothlet's constructor, and the mock stays on the language's `Date`. Restore such a mock on the language's `Date` itself (it shows through from the next cycle), or after the last shutdown.
- **What counts as the language's own is read from the function's source text.** Another realm's `Date.now` (`vm.runInNewContext("Date.now")`) reads `function now() { [native code] }`, so a mock made with it before the wrappers went on is copied rather than forwarded, and a restore made through the global `Date` while an instance is up changes only slothlet's constructor; its restore on the language's `Date` itself shows through from the next cycle. The `Function.prototype.toString` in place when slothlet was first imported is the one asked; a replacement installed before then (core-js makes its polyfills report native code) is trusted.
- **A stub made through a reference to the language's `Date` after a definition over a forwarded static.** The definition reaches the language's `Date` only at the last shutdown, so the stub saves the earlier mock, and the stub's restore puts that mock back, where plain JS ends with the definition's value.
- **A cycle that adopts slothlet's `Date` where fake timers put it back** does not copy the statics afresh, and a definition made over a forwarded static in that cycle is not carried to the language's `Date` at its end.

## Frozen built-ins

Before it writes anything, slothlet checks each group of members (one prototype's members, or one constructor's global binding with its `prototype.constructor`). A group with a member it cannot replace (a frozen prototype, a member made read-only and non-configurable, a binding a test framework holds) is left entirely as it is for that cycle, and `status().unavailable` names it:

```javascript
Object.freeze(Date.prototype);
const api = await slothlet({ base: "./api" });

globalThis[Symbol.for("cldmv.slothlet.builtins")].status().unavailable; // ["Date.prototype", "globalThis.Date"]
Date.prototype.getTime.call(api.cache.stamp); // TypeError, as on any Proxy
Map.prototype.get.call(api.cache.entries, "k"); // 1: the other groups are installed
```

A host that freezes every built-in before slothlet loads (a `lockdown()` in the SES style) gets no wrappers at all: nothing is changed, and brand calls on api values refuse as in 3.x. Everything else slothlet does works the same.

## Other realms

- **Worker threads** have their own global object, so a copy of slothlet loaded in a worker has its own wrappers, installed and counted for that worker's instances only. `Atomics` through a node in one worker acts on the `SharedArrayBuffer` itself, which other workers see as usual.
- **A `vm` context, an `iframe` or a `ShadowRealm`** has built-ins of its own, which slothlet never changes. A node passed into one fails that realm's brand checks, as any Proxy does. A copy of slothlet loaded inside such a realm wraps that realm's built-ins for its own instances. A frozen data member read through `self` is one fixed view for every reader, the owner and a writer among them, so a native of that realm called with it as the receiver throws a `TypeError` as on any Proxy; the view's own engine methods through slothlet's wrappers still answer, and the owning module's direct reference to the object is unaffected.
- `vm.runInThisContext` and a `vm.SourceTextModule` linked in the main context run in the main realm and see its wrappers.

## Other copies of slothlet

- **Two 4.x copies** (a package and a dependency each with its own `@cldmv/slothlet`) share the one set of wrappers. Whichever loads first records the built-ins; the second takes that record. A brand call made in one copy's file on the other copy's node answers under the other copy's rules. The wrappers stay until the last instance of either copy is gone, whatever the load and shutdown order.
- **The first copy fixes the wrappers for the process.** A later, newer copy gets brand answers only for the kinds the first copy wraps; a member an engine adds later to a covered prototype is wrapped by every copy and answered once a copy knows it.
- **A 3.x copy** knows nothing of the wrappers. Its instances do not keep them installed, its nodes refuse brand calls as they always did, and it keeps working while the wrappers are up and after they come off, in either load order.

## Runs

Inside a `run()` or `scope()`, a `Map`, `Set`, `Date`, typed array and the like is the run's own real copy, made on its first read ([CONTEXT-PROPAGATION.md](./CONTEXT-PROPAGATION.md)), so brand calls on it answer as on any object. The host's `api` in a run that has a tree of its own hands out a Proxy over the run's copy of a built-in rather than the copy itself, so a brand call made through it answers under the front's rules instead (see [CONTEXT-PROPAGATION.md](./CONTEXT-PROPAGATION.md#isolation-modes)). A copy of a resizable `ArrayBuffer` is resizable to the same `maxByteLength`. A typed array or `DataView` over a `SharedArrayBuffer` is copied into new shared memory, so `Atomics.wait` works on the copy as it does on the original. A `WeakMap`, `WeakSet` or `WeakRef` cannot be copied, so a run reads the object itself, as a view for a module that may not write it; brand calls on that view follow the view's rules, as outside a run.

## What is not covered

- **Functions of the host platform that check a slot themselves**: `TextDecoder.prototype.decode`, `fs.write`, `crypto` functions, `Blob`, `Response`, `WebAssembly.compile`, transfer lists of `postMessage`. They refuse an api value as they refuse any Proxy. Copy what they need first: `new TextDecoder().decode(api.cache.bytes.slice())`. `Buffer.from(node)` reads the node as an array-like and works.
- **`util.types.isMap(node)` and the other `util.types` checks** answer for the Proxy (`false`).
- **A built-in member captured before the first instance loaded** (`const get = Map.prototype.get` at a library's top level) is the language's own and refuses a Proxy.
- **`Promise.prototype.then.call(promiseView)`** throws, as for any Proxy; `await`, `promiseView.then()` and `Promise.all` work.
- **An iterator prototype's `next` called directly on an iterator view** (`MapIteratorPrototype.next.call(it)`). `it.next()` and `for…of` work.
- **`FinalizationRegistry` and `Intl` objects.**
- **A member another library replaced** while an instance was up, until it puts the wrapper back.
- **The text of a wrapper outside `Function.prototype.toString`.** V8 quotes a function's source in some of its own error messages (a strict assignment to `Date.prototype`), and those show the wrapper's source while an instance is up. Once the last instance has shut down, `String()` of a wrapper still in use (a member a library captured while an instance was up, or `Date` put back by fake timers) also reads the wrapper's source.
- **A lazy node that has not loaded** ([above](#lazy-nodes)).
- **Another realm's built-ins** ([above](#other-realms)).

## Cost

While an instance is up, every call of a wrapped member pays one table lookup, on every object in the process, api value or not. Measured per call in ns through a shared loop (median of four runs, each a fresh process), before the first instance → while one is up:

| Operation                | Node 26    | Node 24    |
| ------------------------ | ---------- | ---------- |
| `map.get(k)`             | 2.2 → 4.1  | 3.9 → 6.8  |
| `set.has(v)`             | 1.6 → 4.2  | 1.8 → 4.7  |
| `dataView.getUint8(0)`   | 0.2 → 11.3 | 0.2 → 9.8  |
| `date.getTime()`         | 0.2 → 10.5 | 0.2 → 9.8  |
| `new Uint8Array(buffer)` | 8.7 → 20.1 | 7.4 → 18.1 |

Some operations stay slower for the life of the process once any instance has been up, even after every instance has shut down, because V8 does not take back the fast paths it gives up when a built-in is replaced. Importing slothlet without starting an instance changes none of them. Same loop in ns per call, before the first instance → after the last shutdown (the factor is the median of the four per-run ratios):

| Operation                   | Node 26                 | Node 24                 |
| --------------------------- | ----------------------- | ----------------------- |
| `str.replace(/-/g, "+")`    | 116 → 1,421 (about 12×) | 129 → 1,455 (about 11×) |
| `str.replaceAll(/-/g, "+")` | 133 → 1,535 (about 12×) | 141 → 1,591 (about 11×) |
| `str.split(/-/)`            | 142 → 1,401 (about 10×) | 162 → 1,485 (about 9×)  |
| `str.match(regexp)`         | 24 → 114 (about 4.7×)   | 26 → 119 (about 4.7×)   |
| `[...str.matchAll(regexp)]` | 345 → 585 (about 1.7×)  | 344 → 598 (about 1.7×)  |
| `regexp.flags`              | 5.4 → 71 (about 13×)    | 5.5 → 73 (about 13×)    |
| `[...set]`                  | 9.6 → 77 (about 8×)     | 8.9 → 80 (about 9×)     |
| `Array.from(set)`           | 10.6 → 101 (about 10×)  | 9.9 → 106 (about 11×)   |
| `new Set(set)`              | 23 → 96 (about 4×)      | 21 → 108 (about 5×)     |
| `new Set(array)` of 5       | 36 → 103 (about 2.9×)   | 34 → 113 (about 3.3×)   |
| `new Set(array)` of 32      | 281 → 463 (about 1.7×)  | 298 → 508 (about 1.7×)  |
| `set.union(other)`          | 42 → 60 (about 1.4×)    | 40 → 62 (about 1.5×)    |
| `typedArray.subarray()`     | 15 → 29 (about 2×)      | 14 → 28 (about 2×)      |
| `typedArray.slice()`        | 23 → 33 (about 1.4×)    | 20 → 33 (about 1.6×)    |
| `new Map(entries)` of 5     | 75 → 112 (about 1.5×)   | 90 → 134 (about 1.5×)   |

A string pattern (`str.replace("-", "+")`, about 17 ns) is unaffected.

Every other operation is back at its speed after the last instance shuts down at a call site that first runs after that. A call site that was hot while an instance was up stays slower for the life of the process, because V8 keeps the feedback it gathered there (the wrapper as well as the language's member) and no longer inlines the member. Same loop, timed before the first instance and after the last shutdown, in ns per call:

| Operation (call site hot while up) | Node 26    | Node 24    | A new call site after the shutdown |
| ---------------------------------- | ---------- | ---------- | ---------------------------------- |
| `map.get(k)`                       | 2.2 → 4.0  | 3.9 → 6.0  | 2.2 (26), 3.9 (24)                 |
| `set.has(v)`                       | 1.6 → 4.0  | 1.8 → 3.9  | 1.6 (both)                         |
| `date.getTime()`                   | 0.2 → 3.2  | 0.2 → 3.6  | 0.2 (both)                         |
| `new Uint8Array(buffer)`           | 8.7 → 10.1 | 7.4 → 10.1 | 6.9 (26), 6.6 (24)                 |

`dataView.getUint8(0)` recovers at the same call site (0.2 ns before and after).

Measured on origin/next at `4caa67bb3`, which keeps the String, Number, Boolean and Date prototypes in V8's fast property mode while an instance is up and after it shuts down. Node v26.14.0 and v24.23.0, AMD Ryzen Threadripper 9970X 32-Core (the host reports 64 threads, the pod was limited to 4 CPUs and 8 GiB), 251 GiB host RAM, linux x64. Each operation ran in its own compiled loop, warmed up, with the iteration count grown until one timed pass took at least 8 ms, then nine timed passes taken per state with the median kept. Four fresh processes per Node version, one after the other in one pod, reporting the median of the four.

Calls through the api pay a little too, measured with `npm run test:performance` against the 4.0 line before the wrappers were added:

| Workload                                                        | Change                      |
| --------------------------------------------------------------- | --------------------------- |
| A plain function call (`math.add`), eager or a loaded lazy node | +0.1–0.3 µs per call (3–8%) |
| Complex, nested, string and callable modules                    | within ±6%                  |
| The first call on a lazy node (materialization)                 | unchanged                   |
| Startup (create plus shutdown)                                  | +2–5 ms                     |

The startup cost is structural: more files load, loading makes about 9% more promises, each create and shutdown installs and removes the wrappers, and an instance keeps weak references to what it loaded so it can be collected without a shutdown.

Measured on Node v26.13.1 and v24.23.0 in a Kubernetes pod limited to 8 CPUs and 16 GiB, Ubuntu 24.04.5 LTS (linux 7.0.0-43-generic, x64), AMD Ryzen Threadripper 9970X 32-Cores, host shared with other work. Iterations per run: startup 50, function calls 200, complex 200, per-module 100, realistic 500.

The per-call and call-site tables were measured in the same pod setup on the same two Node versions: two pods, each running every script twice per version. Per-call figures are the median of 7 rounds of 200,000 calls per operation; call-site figures are the best of 5 timed rounds of 3 million calls (300,000 for `toFixed`), with each loop run once first to warm up.
