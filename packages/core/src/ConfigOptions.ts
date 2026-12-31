import type { Config } from './Config.js';
import { Extensions } from './Extensions.js';
import { Loader } from './internal/Loader.js';
import { Name } from './internal/Name.js';
import { type Env, Variables } from './internal/Variables.js';
import { Levels } from './Levels.js';
import { OnError } from './OnError.js';
import { SinkOption } from './SinkOption.js';

export type { Env } from './internal/Variables.js';

/**
 * The settings for Config.load(). Every one is optional, and leaving one out gives its default:
 * the process environment, the LOG_ prefix, any sink, Core only, flat channels and errors that
 * refuse the configuration.
 *
 * An integration and an application both give settings: an integration spreads its own into the
 * application's, `{ ...preset, ...options }`, and one options object can load several
 * environments.
 */
export interface ConfigOptions {
  /** The variables to read; default the process environment, where the runtime has one. */
  readonly env?: Env | undefined;
  /** The prefix of every variable (default "LOG_"); the compact variable is the prefix without "_". */
  readonly prefix?: string | undefined;
  /** The implementation defaults: names without prefix, '' = the compact variable. */
  readonly defaults?: Env | undefined;
  /**
   * The sinks the implementation provides, each with the options it declares; default any sink,
   * no options.
   *
   * An option is a name, or a SinkOption such as SinkOption.secret('dsn'). A sink name with * or ?
   * is a family, such as 'file_*': every active sink it matches gets its options, so the
   * environment can add sinks of one kind. A sink's own entry wins, then the first family that
   * matches it, in the order given.
   */
  readonly available?: Readonly<Record<string, readonly (string | SinkOption)[]>> | undefined;
  /** The context, as the integration knows it; default none. LOG_CONTEXT still wins. */
  readonly context?: string | undefined;
  /** Custom level names; default the canonical ones. */
  readonly levels?: Levels | undefined;
  /**
   * The extended profiles; default none, so Core only.
   *
   * Syntax of a profile without its extension gives E_UNSUPPORTED. @clogd/extended has all three:
   * Profiles.all().
   */
  readonly extensions?: Extensions | undefined;
  /**
   * What errors do: Throw refuses the configuration (the default); Block drops what is invalid but
   * builds no sink that would lose a filter that keeps records out; Drop drops what is invalid and
   * builds every sink.
   */
  readonly onError?: OnError | undefined;
  /**
   * The channel hierarchy separator, such as "." or "::": a rule for a channel then also covers
   * its descendants. Default flat channels; '' is flat too.
   */
  readonly separator?: string | undefined;
}

/**
 * Reads a configuration, by looking up names; Config.load() calls it.
 *
 * @throws RangeError when the separator contains whitespace, '"', '*' or '?'
 * @throws ConfigError with OnError.Throw, when there is an E_ diagnostic
 *
 * @internal
 */
export function load(options: ConfigOptions): Config {
  const separator = options.separator === '' ? undefined : options.separator;
  if (separator !== undefined && /[ \t\n\v\f\r"*?]/.test(separator)) {
    throw new RangeError("A channel separator may not contain whitespace, '\"', '*' or '?'.");
  }
  const variables = new Variables(
    options.prefix ?? 'LOG_',
    { ...options.defaults },
    options.env ?? processEnv(),
  );
  return new Loader(
    variables,
    available(options.available),
    options.context,
    options.levels ?? new Levels(),
    options.extensions ?? new Extensions(),
    options.onError ?? OnError.Throw,
    separator,
  ).load();
}

function available(
  available: ConfigOptions['available'],
): ReadonlyMap<string, readonly SinkOption[]> | undefined {
  if (available === undefined) {
    return undefined;
  }
  const normalized = new Map<string, readonly SinkOption[]>();
  for (const [sink, options] of Object.entries(available)) {
    // "my-sink" and "my_sink" are one sink.
    normalized.set(
      Name.key(sink),
      options.map((o) => (o instanceof SinkOption ? o : new SinkOption(o))),
    );
  }
  return normalized;
}

/** The process environment on Node, Bun and Deno; nothing on a runtime without one. */
function processEnv(): Env {
  const runtime = globalThis as { process?: { env?: Env } };
  return runtime.process?.env ?? {};
}
