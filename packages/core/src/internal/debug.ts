/**
 * The symbol Node's util.inspect (and so console.log) calls for custom output.
 *
 * Symbol.for() gives the same symbol on every runtime without importing node:util; runtimes that
 * do not use it ignore it.
 *
 * @internal
 */
export const INSPECT: unique symbol = Symbol.for('nodejs.util.inspect.custom') as never;

/**
 * Returns what debug output shows of an object: its masked fields, named after its class.
 *
 * A plain object, so inspecting it does not call the class's own INSPECT again.
 *
 * @internal
 */
export function debugView(name: string, fields: object): object {
  return Object.defineProperty({ ...fields }, Symbol.toStringTag, { value: name });
}
