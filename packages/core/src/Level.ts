import { Name } from './internal/Name.js';

const LEVELS = {
  Trace: 1,
  Debug: 5,
  Info: 9,
  Notice: 10,
  Warning: 13,
  Error: 17,
  Critical: 18,
  Alert: 19,
  Emergency: 21, // FATAL; 22-24 are in its band too
  Off: 25, // above every level: passes nothing
} as const;

/** A canonical level: the lowest severity of its band. */
export type Level = (typeof LEVELS)[keyof typeof LEVELS];

const CASES = Object.entries(LEVELS) as [keyof typeof LEVELS, Level][];

const ALIASES: Readonly<Record<string, Level>> = {
  trace: LEVELS.Trace,
  all: LEVELS.Trace,
  debug: LEVELS.Debug,
  info: LEVELS.Info,
  notice: LEVELS.Notice,
  warning: LEVELS.Warning,
  warn: LEVELS.Warning,
  error: LEVELS.Error,
  err: LEVELS.Error,
  critical: LEVELS.Critical,
  crit: LEVELS.Critical,
  alert: LEVELS.Alert,
  emergency: LEVELS.Emergency,
  emerg: LEVELS.Emergency,
  fatal: LEVELS.Emergency,
  off: LEVELS.Off,
  none: LEVELS.Off,
};

/**
 * The canonical levels: the lowest severity of each band on the OpenTelemetry scale.
 *
 * Severities themselves stay numbers, because records and declared levels use the whole scale
 * (1-24), including the steps between these bands. The numbers follow the syslog column of
 * OpenTelemetry's example mappings (Logs Data Model, Appendix B).
 */
export const Level = {
  ...LEVELS,

  /** Returns every canonical level, lowest first. */
  cases(): Level[] {
    return CASES.map(([, severity]) => severity);
  },

  /**
   * Returns the level of a canonical name or alias, in any case, with "-" or "_".
   *
   * The aliases are all, warn, err, crit, fatal, emerg and none.
   */
  fromName(name: string): Level | undefined {
    return Object.hasOwn(ALIASES, Name.key(name)) ? ALIASES[Name.key(name)] : undefined;
  },

  /** Returns the band a severity falls in: 14 is Warning, 25 and above is Off, below 1 is Trace. */
  band(severity: number): Level {
    let band: Level = LEVELS.Trace;
    for (const [, level] of CASES) {
      if (severity >= level) {
        band = level;
      }
    }
    return band;
  },

  /** Returns the canonical name, e.g. "warning". */
  label(level: Level): string {
    const found = CASES.find(([, severity]) => severity === level);
    return (found?.[0] ?? 'Off').toLowerCase();
  },
} as const;
