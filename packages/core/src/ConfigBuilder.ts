import type { Config } from './Config.js';
import { Extensions } from './Extensions.js';
import { Loader } from './internal/Loader.js';
import { Name } from './internal/Name.js';
import { type Env, Variables } from './internal/Variables.js';
import { Levels } from './Levels.js';
import { OnError } from './OnError.js';

export type { Env } from './internal/Variables.js';

interface Settings {
  readonly prefix: string;
  readonly defaults: Env;
  readonly available: ReadonlyMap<string, readonly string[]> | undefined;
  readonly context: string | undefined;
  readonly levels: Levels;
  readonly extensions: Extensions;
  readonly onError: OnError;
  readonly separator: string | undefined;
}

/**
 * The settings for a Config, and the one step that reads the environment with them.
 *
 * An integration and an application both give settings. Immutable: every setter returns a new
 * builder, so an integration can hand a preset builder to the application, and one builder can
 * load several environments.
 *
 *     const config = Config.builder()
 *       .available({ stderr: [], file: ['path'] })
 *       .separator('.')
 *       .build();
 */
export class ConfigBuilder {
  private constructor(private readonly settings: Settings) {}

  /** Creates a builder: Core only, errors refuse the configuration, flat channels, the LOG_ prefix. */
  static create(): ConfigBuilder {
    return new ConfigBuilder({
      prefix: 'LOG_',
      defaults: {},
      available: undefined,
      context: undefined,
      levels: new Levels(),
      extensions: new Extensions(),
      onError: OnError.Throw,
      separator: undefined,
    });
  }

  /** Sets the prefix of every variable; the compact variable is the prefix without its "_". */
  prefix(prefix: string): ConfigBuilder {
    return this.with({ prefix });
  }

  /** Sets the implementation defaults: names without prefix, '' = the compact variable. */
  defaults(defaults: Env): ConfigBuilder {
    return this.with({ defaults: { ...defaults } });
  }

  /**
   * Sets the sinks the implementation provides, each with the names of the options it declares.
   *
   * undefined = any sink, no options.
   */
  available(available: Readonly<Record<string, readonly string[]>> | undefined): ConfigBuilder {
    if (available === undefined) {
      return this.with({ available: undefined });
    }
    const normalized = new Map<string, readonly string[]>();
    for (const [sink, options] of Object.entries(available)) {
      // "my-sink" and "my_sink" are one sink.
      normalized.set(Name.key(sink), [...options]);
    }
    return this.with({ available: normalized });
  }

  /** Sets the context, as the integration knows it; undefined = none. LOG_CONTEXT still wins. */
  context(context: string | undefined): ConfigBuilder {
    return this.with({ context });
  }

  levels(levels: Levels): ConfigBuilder {
    return this.with({ levels });
  }

  /**
   * Sets the extended profiles; without them, Core only.
   *
   * Syntax of a profile without its extension gives E_UNSUPPORTED. @clogd/extended has all three:
   * Profiles.all().
   */
  extensions(extensions: Extensions): ConfigBuilder {
    return this.with({ extensions });
  }

  /**
   * Sets what errors do.
   *
   * Throw refuses the configuration (the default); Block drops what is invalid but builds no sink
   * that would lose a filter that keeps records out; Drop drops what is invalid and builds every
   * sink.
   */
  onError(onError: OnError): ConfigBuilder {
    return this.with({ onError });
  }

  /**
   * Sets the channel hierarchy separator, such as "." or "::".
   *
   * A rule for a channel then also covers its descendants. undefined or '' = flat channels (the
   * default).
   *
   * @throws RangeError when the separator contains whitespace, '"', '*' or '?'
   */
  separator(separator: string | undefined): ConfigBuilder {
    const value = separator === '' ? undefined : separator;
    if (value !== undefined && /[ \t\n\v\f\r"*?]/.test(value)) {
      throw new RangeError("A channel separator may not contain whitespace, '\"', '*' or '?'.");
    }
    return this.with({ separator: value });
  }

  /**
   * Reads the configuration, by looking up names.
   *
   * Only pattern variables are found by prefix. To put values above the environment, such as from a
   * command-line flag, merge them in: build({ ...process.env, LOG_STDERR: 'debug' }).
   *
   * @param env the variables; default the process environment, where the runtime has one
   *
   * @throws ConfigError with OnError.Throw, when there is an E_ diagnostic
   */
  build(env?: Env): Config {
    const s = this.settings;
    const variables = new Variables(s.prefix, s.defaults, env ?? processEnv());
    return new Loader(
      variables,
      s.available,
      s.context,
      s.levels,
      s.extensions,
      s.onError,
      s.separator,
    ).load();
  }

  private with(changes: Partial<Settings>): ConfigBuilder {
    return new ConfigBuilder({ ...this.settings, ...changes });
  }
}

/** The process environment on Node, Bun and Deno; nothing on a runtime without one. */
function processEnv(): Env {
  const runtime = globalThis as { process?: { env?: Env } };
  return runtime.process?.env ?? {};
}
