/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only_shapes/lib/shapes.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:00:00-08:00 (1797926400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reader gets from the host's objects as the namespace hands them on (`slothlet.diag.reference`),
 * read the same way from a test, from a module and from the plain objects themselves: constructing, prototypes,
 * descriptions, extending, a setter taken from a description, and an inheritor's assignment.
 * @module api_tests/api_test_namespace_read_only_shapes/lib/shapes
 */

/**
 * Run `act`, answering what it returned or `{ threw: <the error's code or name> }`.
 * @param {function(): *} act - The step.
 * @returns {*} What it returned, or what it threw.
 */
function attempt(act) {
	try {
		return act();
	} catch (error) {
		return { threw: error?.code ?? error?.name };
	}
}

/**
 * What constructing through `C` gives, as plain JS answers it of a class or a constructor function.
 * @param {Function} C - The class or function, as the reader holds it.
 * @returns {object} The answers.
 */
export function constructs(C) {
	return {
		instanceOf: attempt(() => new C() instanceof C),
		prototypeIdentity: attempt(() => Object.getPrototypeOf(new C()) === C.prototype),
		method: attempt(() => new C().m()),
		ownWrites: attempt(() => {
			const instance = new C();
			instance.own = 5;
			instance.extra = 6;
			return { own: instance.own, extra: instance.extra, hasExtra: Object.hasOwn(instance, "extra") };
		}),
		shadowedMethod: attempt(() => {
			const instance = new C();
			instance.m = () => 3;
			return { own: Object.hasOwn(instance, "m"), shadowed: instance.m(), others: new C().m() };
		}),
		subclass: attempt(() => {
			class Sub extends C {}
			return new Sub() instanceof C && new Sub() instanceof Sub;
		}),
		prototypeWritable: attempt(() => Object.getOwnPropertyDescriptor(C, "prototype").writable)
	};
}

/**
 * What extending a generator function and describing a frozen array's length give.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} The answers.
 */
export function forms(reference) {
	return {
		extendsGenerator: attempt(() => {
			class X extends reference.gen {}
			return typeof X;
		}),
		extendsAsyncGenerator: attempt(() => {
			class X extends reference.agen {}
			return typeof X;
		}),
		frozenLength: attempt(() => {
			const { value, writable, configurable } = Object.getOwnPropertyDescriptor(reference.frozenList, "length");
			return { value, writable, configurable };
		})
	};
}

/**
 * Every way of calling the `level` accessor's setter from what a description hands out, and the plain assignment.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} What each gave.
 */
export function setterCalls(reference) {
	return {
		description: attempt(() => Object.getOwnPropertyDescriptor(reference, "level").set(42)),
		otherReceiver: attempt(() => Object.getOwnPropertyDescriptor(reference, "level").set.call({}, 43)),
		lookupSetter: attempt(() => reference.__lookupSetter__("level")(44)),
		descriptions: attempt(() => Object.getOwnPropertyDescriptors(reference).level.set(45)),
		reflectApply: attempt(() => Reflect.apply(Object.getOwnPropertyDescriptor(reference, "level").set, reference, [46])),
		assignment: attempt(() => {
			reference.level = 47;
		}),
		getter: attempt(() => reference.level)
	};
}

/**
 * An inheritor's assignment of a variable `env` holds (read-only) and of a name it doesn't hold.
 * @param {object} env - `slothlet.env`, as the reader holds it.
 * @param {string} held - A variable it holds.
 * @returns {object} The answers.
 */
export function inheritsEnv(env, held) {
	return {
		held: attempt(() => {
			const inheritor = Object.create(env);
			inheritor[held] = "x";
			return Object.hasOwn(inheritor, held);
		}),
		absent: attempt(() => {
			const inheritor = Object.create(env);
			inheritor.SLOTHLET_ABSENT_VARIABLE = "x";
			return Object.hasOwn(inheritor, "SLOTHLET_ABSENT_VARIABLE");
		})
	};
}

/**
 * A write through what each way of calling the `inner` getter hands out: a read, the getter from a description (called
 * on the object, on another receiver, off a listing with descriptors) and `__lookupGetter__`.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} What each write gave.
 */
export function getterWrites(reference) {
	return {
		read: attempt(() => {
			reference.inner.a = 1;
		}),
		description: attempt(() => {
			Object.getOwnPropertyDescriptor(reference, "inner").get.call(reference).b = 1;
		}),
		otherReceiver: attempt(() => {
			Object.getOwnPropertyDescriptor(reference, "inner").get.call({}).c = 1;
		}),
		lookupGetter: attempt(() => {
			reference.__lookupGetter__("inner").call(reference).d = 1;
		}),
		descriptions: attempt(() => {
			Object.getOwnPropertyDescriptors(reference).inner.get().e = 1;
		}),
		inheritor: attempt(() => {
			Object.create(reference).inner.f = 1;
		})
	};
}

/**
 * A change through every prototype the host's instances and classes hand out: `Object.getPrototypeOf` of an instance,
 * of a class, of a class's `prototype` and of an object with a custom prototype, `__proto__`, two levels up from an
 * instance constructed with another new target, a definition, and a method replaced.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} What each change gave.
 */
export function prototypeWrites(reference) {
	return {
		instance: attempt(() => {
			Object.getPrototypeOf(reference.inst).x1 = 1;
		}),
		dunderProto: attempt(() => {
			reference.inst.__proto__.x2 = 1;
		}),
		parentClass: attempt(() => {
			Object.getPrototypeOf(reference.Sub).x3 = 1;
		}),
		parentPrototype: attempt(() => {
			Object.getPrototypeOf(reference.Sub.prototype).x4 = 1;
		}),
		customPrototype: attempt(() => {
			Object.getPrototypeOf(reference.objWithProto).x5 = 1;
		}),
		twoUp: attempt(() => {
			Object.getPrototypeOf(Object.getPrototypeOf(Reflect.construct(reference.Base, [], reference.Sub))).x6 = 1;
		}),
		definition: attempt(() => {
			Object.defineProperty(Object.getPrototypeOf(reference.inst), "x7", { value: 1, configurable: true });
		}),
		method: attempt(() => {
			Object.getPrototypeOf(reference.inst).sm = () => "replaced";
		})
	};
}

/**
 * `instanceof` and prototype identity for instances the host made and for its class hierarchy.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} The answers.
 */
export function hierarchy(reference) {
	return {
		instanceOfClass: attempt(() => reference.inst instanceof reference.Sub),
		instanceOfParent: attempt(() => reference.inst instanceof reference.Base),
		prototypeIdentity: attempt(() => Object.getPrototypeOf(reference.inst) === reference.Sub.prototype),
		newInstanceOfParent: attempt(() => new reference.Sub() instanceof reference.Base),
		parentPrototypeIdentity: attempt(() => Object.getPrototypeOf(reference.Sub.prototype) === reference.Base.prototype),
		methods: attempt(() => reference.inst.sm() + reference.inst.bm()),
		languagePrototypes: attempt(
			() => reference.inst instanceof Object && reference.list instanceof Array && Object.getPrototypeOf(reference.list) === Array.prototype
		),
		subclassOfSubclass: attempt(() => {
			class Deeper extends reference.Sub {}
			return new Deeper() instanceof reference.Base && new Deeper().bm();
		})
	};
}

/**
 * An accessor of a host class's prototype, run for the reader's own objects: an instance, a subclass's instance, an
 * instance of the host's subclass, an `Object.create` of the prototype, and the getter and setter taken from a
 * description and called on such an object.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} The answers.
 */
export function ownObjects(reference) {
	return {
		instanceSetter: attempt(() => {
			const instance = new reference.Acc();
			instance.level = 3;
			return [instance.level, instance._level];
		}),
		subclassSetter: attempt(() => {
			class Mine extends reference.Acc {}
			const instance = new Mine();
			instance.level = 4;
			return [instance.level, instance._level];
		}),
		hostSubclassSetter: attempt(() => {
			const instance = new reference.Acc2();
			instance.level = 5;
			return [instance.level, instance._level];
		}),
		inheritorSetter: attempt(() => {
			const inheritor = Object.create(reference.Acc.prototype);
			inheritor.level = 6;
			return inheritor._level;
		}),
		getterArray: attempt(() => {
			const store = new reference.Store();
			store.list.push(1);
			return store.getList().length;
		}),
		getterObject: attempt(() => {
			const store = new reference.Store();
			store.box.k = 1;
			return store.getBox().k;
		}),
		describedSetter: attempt(() => {
			const instance = new reference.Acc();
			Object.getOwnPropertyDescriptor(reference.Acc.prototype, "level").set.call(instance, 7);
			return instance._level;
		}),
		describedGetter: attempt(() => {
			const store = new reference.Store();
			Object.getOwnPropertyDescriptor(reference.Store.prototype, "list").get.call(store).push(1);
			return store.getList().length;
		})
	};
}

/**
 * What a function and a constructor of the host's return, written into, and a method that changes its own object.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} The answers.
 */
export function returnsAndMethods(reference) {
	return {
		returned: attempt(() => {
			reference.getInner().z1 = 1;
			return "landed";
		}),
		constructed: attempt(() => {
			new reference.Sing().z2 = 1;
			return "landed";
		}),
		ownChange: attempt(() => reference.counter.inc())
	};
}

/**
 * How a function's `prototype` and an array's `length` are described, read and listed, after the host froze them.
 * @param {object} reference - The host's reference, as the reader holds it.
 * @returns {object} The answers.
 */
export function frozenLater(reference) {
	const describe = (value, key) => {
		const { writable, configurable } = Object.getOwnPropertyDescriptor(value, key);
		return { writable, configurable };
	};
	return {
		prototype: attempt(() => describe(reference.ff, "prototype")),
		length: attempt(() => describe(reference.fl, "length")),
		lengthRead: attempt(() => reference.fl.length),
		keys: attempt(() => Object.keys(reference.fl)),
		instanceOf: attempt(() => new reference.ff() instanceof reference.ff)
	};
}
