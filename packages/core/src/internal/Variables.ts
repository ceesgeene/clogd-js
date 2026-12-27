/** An environment: names with prefix. Values that are undefined count as unset. */
export type Env = Readonly<Record<string, string | undefined>>;

/**
 * The variables of one load, by name without prefix and uppercase.
 *
 * '' is the single variable (LOG). Sources per name: environment > implementation defaults. An
 * empty value unsets a variable, except for an include or exclude variable, where it disables a
 * pattern. Every read is recorded, so the lint can list the variables that nothing read.
 *
 * @internal
 */
export class Variables {
  readonly prefix: string;

  /** The single variable: the prefix without its "_". */
  readonly compact: string;

  /** Name => winning value. */
  private readonly values: Map<string, string>;

  /** Names that came from the environment. */
  private readonly fromEnv: string[];

  private readonly read = new Set<string>();

  /** Full names that have an implementation default. */
  private readonly withDefault = new Set<string>();

  /**
   * @param defaults names without prefix, '' = the single variable
   * @param env the environment, names with prefix
   */
  constructor(prefix: string, defaults: Env, env: Env) {
    this.prefix = prefix.toUpperCase();
    this.compact = this.prefix.replace(/_+$/, '');

    const fromEnv = new Map<string, string>();
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) {
        continue;
      }
      const key = name.toUpperCase();
      if (key === this.compact) {
        fromEnv.set('', value);
      } else if (key.startsWith(this.prefix)) {
        fromEnv.set(key.slice(this.prefix.length), value);
      }
    }
    this.fromEnv = [...fromEnv.keys()];
    const fromDefaults = Variables.set(Object.entries(defaults));
    this.values = new Map([...fromDefaults, ...Variables.set(fromEnv)]);
    for (const name of fromDefaults.keys()) {
      this.withDefault.add(this.display(name));
    }
  }

  /** Returns the values that count, by uppercase name: an empty value is unset, except for an include or exclude variable. */
  private static set(source: Iterable<[string, string | undefined]>): Map<string, string> {
    const set = new Map<string, string>();
    for (const [name, value] of source) {
      const key = name.toUpperCase();
      if (value !== undefined && (value !== '' || /(^|_)(INCLUDE|EXCLUDE)(_|$)/.test(key))) {
        set.set(key, value);
      }
    }
    return set;
  }

  /** Returns the full name: "STDERR" => "LOG_STDERR", '' => "LOG". */
  display(name: string): string {
    return name === '' ? this.compact : this.prefix + name;
  }

  get(name: string): string | undefined {
    this.read.add(name);
    return this.values.get(name);
  }

  /** Returns the variables whose name starts with start, by name, sorted. */
  withPrefix(start: string): Map<string, string> {
    const found: [string, string][] = [];
    for (const [name, value] of this.values) {
      if (name.startsWith(start)) {
        this.read.add(name);
        found.push([name, value]);
      }
    }
    return new Map(found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }

  /**
   * Returns the variables that took effect, by full name, sorted.
   *
   * Those are the names that were read and are set, with their winning value. Empty pattern
   * variables stay; unset names are left out.
   */
  effective(): Record<string, string> {
    const read = [...this.values].filter(([name]) => this.read.has(name));
    const named = read.map(([name, value]): [string, string] => [this.display(name), value]);
    return Object.fromEntries(named.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }

  /** Returns the full names that have an implementation default. */
  defaulted(): Set<string> {
    return new Set(this.withDefault);
  }

  /** Returns the full names from the environment that nothing read, sorted. */
  unread(): string[] {
    return this.fromEnv
      .filter((name) => !this.read.has(name))
      .map((name) => this.display(name))
      .sort();
  }
}
