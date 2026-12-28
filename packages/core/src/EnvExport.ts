import { Config } from './Config.js';
import { Scanner } from './extension/Scanner.js';
import { debugView, INSPECT } from './internal/debug.js';
import { Name } from './internal/Name.js';
import type { Directive } from './internal/Parser.js';
import { trim } from './internal/trim.js';

/**
 * A loaded configuration written back out as variables, from Config.exportEnv().
 *
 * Every form holds the variables' values as given, secrets included: do not log them. redacted()
 * gives the same forms with the values of secret options masked, for showing a configuration to
 * people.
 */
export class EnvExport {
  /** What a secret value is replaced with. */
  static readonly REDACTED = '[redacted]';

  /**
   * @param sinks active sinks
   * @param directives sink => its directives
   * @param groupDirectives referenced group => its directives
   * @param effectiveVariables variables that took effect, with prefix
   * @param defaulted names, with prefix, that have an implementation default
   * @param namedSinks sinks named by LOG sections, when they set the list
   * @param secrets names, with prefix, of secret options
   *
   * @internal built by ConfigBuilder.build()
   */
  constructor(
    private readonly prefix: string,
    private readonly sinks: readonly string[],
    private readonly directives: ReadonlyMap<string, readonly Directive[]>,
    private readonly groupDirectives: ReadonlyMap<string, readonly Directive[]>,
    private readonly effectiveVariables: Readonly<Record<string, string>>,
    private readonly defaulted: ReadonlySet<string>,
    private readonly namedSinks: readonly string[] | undefined,
    private readonly secrets: readonly string[] = [],
  ) {}

  /**
   * Returns the same export with the values of secret options masked.
   *
   * It does not load back to the same configuration: use it for display only.
   */
  redacted(): EnvExport {
    const effective = { ...this.effectiveVariables };
    for (const name of this.secrets) {
      if (effective[name] !== undefined) {
        effective[name] = EnvExport.REDACTED;
      }
    }
    return new EnvExport(
      this.prefix,
      this.sinks,
      this.directives,
      this.groupDirectives,
      effective,
      this.defaulted,
      this.namedSinks,
      this.secrets,
    );
  }

  /** Shows the redacted export in console.log() and util.inspect(). */
  [INSPECT](): object {
    return debugView('EnvExport', this.toJSON());
  }

  /** Returns the redacted export for JSON.stringify(). */
  toJSON(): object {
    return { ...this.redacted() };
  }

  /**
   * Returns the variables that took effect, with prefix.
   *
   * A builder with the same settings and defaults builds the same configuration from them.
   */
  effective(): Record<string, string> {
    return { ...this.effectiveVariables };
  }

  /**
   * Returns one variable per sink and per group, with no LOG and no LOG_LEVEL.
   *
   * LOG_<SINK> per active sink and LOG_GROUP_<NAME> per referenced group, each the last lead
   * followed by every item in order. Options, patterns and context stay as they are. Loaded again
   * with the same settings and defaults, it builds the same configuration.
   */
  expanded(): Record<string, string> {
    const env = new Map(Object.entries(this.effectiveVariables));
    env.delete(this.compactName());
    env.delete(`${this.prefix}LEVEL`);
    if (this.namedSinks !== undefined) {
      env.set(`${this.prefix}SINKS`, this.namedSinks.join(',')); // LOG sections named them
    }
    for (const sink of this.sinks) {
      const directive = merge(this.directives.get(sink) ?? []);
      if (directive !== '') {
        env.set(this.prefix + Config.envName(sink), directive);
      }
    }
    for (const [group, directives] of this.groupDirectives) {
      env.set(`${this.prefix}GROUP_${Config.envName(group)}`, merge(directives));
    }
    return sorted(env);
  }

  /**
   * Returns expanded() with sink and group directives folded into LOG sections.
   *
   * A variable that has a default stays as it is: the default would replace the section again on
   * loading.
   */
  compact(): Record<string, string> {
    const env = new Map(Object.entries(this.expanded()));
    const sections: string[] = [];
    const folded: string[] = [];
    for (const sink of this.sinks) {
      const name = this.prefix + Config.envName(sink);
      const value = env.get(name);
      if (value !== undefined && !this.defaulted.has(name)) {
        sections.push(`${sink}: ${value}`);
        folded.push(sink);
        env.delete(name);
      }
    }
    for (const group of this.groupDirectives.keys()) {
      const name = `${this.prefix}GROUP_${Config.envName(group)}`;
      const value = env.get(name);
      if (value !== undefined && !this.defaulted.has(name)) {
        sections.push(`@${group}: ${value}`);
        env.delete(name);
      }
    }

    // LOG_SINKS can go when the sections name exactly the active sinks and nothing else sets the list.
    const list = `${this.prefix}SINKS`;
    const listValue = env.get(list);
    const byContext = [...env.keys()].some((n) => n.startsWith(`${list}_`));
    if (
      listValue !== undefined &&
      !this.defaulted.has(list) &&
      !byContext &&
      same(folded, this.sinks) &&
      same(
        Scanner.list(listValue).map((s) => Name.key(s)),
        this.sinks,
      )
    ) {
      env.delete(list);
    }

    if (sections.length > 0) {
      env.set(this.compactName(), sections.join('; '));
    }
    return sorted(env);
  }

  private compactName(): string {
    return this.prefix.replace(/_+$/, '');
  }
}

/**
 * Joins directives into one: the last lead, then every item in order.
 *
 * A "/regex" suffix becomes a ~"regex" item, because the suffix may only end a directive.
 */
function merge(directives: readonly Directive[]): string {
  let lead: string | undefined;
  const items: string[] = [];
  for (const { directive } of directives) {
    let text = Scanner.stripComments(directive);
    let suffix: string | undefined;
    const slash = Scanner.first(text, '/');
    if (slash !== undefined) {
      suffix = trim(text.slice(slash + 1));
      text = text.slice(0, slash);
    }
    Scanner.split(text, ',').forEach((item, position) => {
      if (item === '') {
        return;
      }
      if (position === 0 && Scanner.last(item, '=') === undefined && !/[|@[{!~"]/.test(item)) {
        lead = item; // only the last lead counts
      } else {
        items.push(item);
      }
    });
    if (suffix?.includes('#')) {
      items.push(`~${suffix}`); // invalid as a suffix, so kept unquoted: it stays invalid
    } else if (suffix !== undefined && suffix !== '') {
      items.push(`~"${suffix.replace(/["\\]/g, '\\$&')}"`); // escaped, so the quoted pattern reads back the same
    }
  }
  return (lead === undefined ? items : [lead, ...items]).join(', ');
}

/** Returns the variables as an object, sorted by name. */
function sorted(env: Map<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of [...env.keys()].sort()) {
    out[name] = env.get(name) as string;
  }
  return out;
}

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
