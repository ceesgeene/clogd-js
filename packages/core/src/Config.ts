import { ConfigBuilder } from './ConfigBuilder.js';
import type { Diagnostic } from './Diagnostic.js';
import { DiagnosticCode } from './DiagnosticCode.js';
import { EnvExport } from './EnvExport.js';
import { Diagnostics } from './extension/Diagnostics.js';
import { Glob } from './extension/Glob.js';
import type { Filter } from './Filter.js';
import { debugView, INSPECT } from './internal/debug.js';
import { Name } from './internal/Name.js';
import type { Directive } from './internal/Parser.js';

export type { Directive } from './internal/Parser.js';

/** A loaded configuration: the active sinks, a Filter per sink, and what was read. Build one with Config.builder(). */
export class Config {
  /**
   * @param sinks the active sinks, in order
   * @param directives sink => its directives
   * @param options sink => declared option => value
   * @param unread variables under the prefix that nothing read
   * @param groupDirectives referenced group => its directives
   * @param secretOptions sink => its secret options, lowercase
   *
   * @internal built by ConfigBuilder.build()
   */
  constructor(
    private readonly contextName: string | undefined,
    private readonly activeSinks: readonly string[],
    private readonly directives: ReadonlyMap<string, readonly Directive[]>,
    private readonly filters: ReadonlyMap<string, Filter>,
    private readonly sinkOptions: ReadonlyMap<string, Readonly<Record<string, string>>>,
    private readonly unread: readonly string[],
    private readonly found: Diagnostics,
    private readonly groupDirectives: ReadonlyMap<string, readonly Directive[]>,
    private readonly env: EnvExport,
    private readonly secretOptions: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
  ) {}

  static builder(): ConfigBuilder {
    return ConfigBuilder.create();
  }

  /**
   * Loads the configuration from the process environment, with every setting at its default.
   *
   * The same as Config.builder().build(): no defaults, any sink, Core only, and errors throw. For
   * any other setting, use the builder.
   *
   * @throws ConfigError when there is an E_ diagnostic
   */
  static fromEnv(): Config {
    return Config.builder().build();
  }

  context(): string | undefined {
    return this.contextName;
  }

  /** Returns the active sinks, including ones whose filter isOff(). */
  sinks(): string[] {
    return [...this.activeSinks];
  }

  filter(sink: string): Filter | undefined {
    return this.filters.get(Name.key(sink));
  }

  /** Returns the declared options that are set: option => value, lowercase names. */
  options(sink: string): Record<string, string> {
    return { ...this.sinkOptions.get(Name.key(sink)) };
  }

  /**
   * Returns a sink's directives, in order, each with the variable it came from.
   *
   * Each can be parsed on its own; a group reference stays a reference.
   */
  effective(sink: string): Directive[] {
    return [...(this.directives.get(Name.key(sink)) ?? [])];
  }

  /** Returns the groups referenced by active sinks, directly or through other groups. */
  groups(): string[] {
    return [...this.groupDirectives.keys()];
  }

  /** Returns a group's directives, in order. */
  group(name: string): Directive[] {
    return [...(this.groupDirectives.get(Name.key(name)) ?? [])];
  }

  diagnostics(): Diagnostic[] {
    return this.found.all();
  }

  /**
   * Returns the configuration written back out as variables: as given, expanded, or compact.
   *
   * Each form, loaded with the same settings and defaults, builds the same configuration.
   */
  exportEnv(): EnvExport {
    return this.env;
  }

  /**
   * Lints the configuration, on request: the result is never part of diagnostics().
   *
   * It lists what profiles found while parsing (such as W_NONPORTABLE_REGEX), then environment
   * variables under the prefix that nothing read, as W_UNKNOWN_VARIABLE. Globs in ignore skip
   * names that belong to other tools.
   *
   * @param ignore full names, globs allowed, such as ['LOG_CHANNEL', 'LOG_SLACK_*']
   */
  lint(ignore: readonly string[] = []): Diagnostic[] {
    const d = new Diagnostics();
    for (const name of this.unread) {
      if (!ignore.some((glob) => Glob.matches(glob.toUpperCase(), name))) {
        d.add(DiagnosticCode.UnknownVariable, name, '', 'Nothing reads this variable.');
      }
    }
    return [...this.found.linted(), ...d.all()];
  }

  /** Shows the configuration in console.log() and util.inspect(), with the values of secret options masked. */
  [INSPECT](): object {
    return debugView('Config', this.toJSON());
  }

  /** Returns the configuration for JSON.stringify(), with the values of secret options masked. */
  toJSON(): object {
    const options: Record<string, Record<string, string>> = {};
    for (const [sink, values] of this.sinkOptions) {
      const secret = this.secretOptions.get(sink);
      options[sink] = Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          secret?.has(name) ? EnvExport.REDACTED : value,
        ]),
      );
    }
    return { ...this, sinkOptions: options };
  }

  /** Returns the variable name part of a sink or group: "my-sink" => "MY_SINK". */
  static envName(name: string): string {
    return name.replaceAll('-', '_').toUpperCase();
  }
}
