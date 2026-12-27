import { Name } from './internal/Name.js';
import { Level } from './Level.js';

/**
 * Level names: the canonical ones (Level) plus names an implementation declares.
 *
 * Severities are numbers on the OpenTelemetry SeverityNumber scale (1-24). A record passes when its
 * severity is at least the threshold and, with a range min..max, below the ceiling of max;
 * Level.Off is above every level.
 */
export class Levels {
  /** Declared names => severity. */
  private readonly custom = new Map<string, number>();

  /** @param custom implementation-declared names => severity 1-24 */
  constructor(custom: Readonly<Record<string, number>> = {}) {
    for (const [name, severity] of Object.entries(custom)) {
      const key = Name.key(name);
      if (!Name.isValid(key)) {
        throw new RangeError(`Level "${name}" is not an ASCII name.`);
      }
      if (Level.fromName(key) !== undefined) {
        throw new RangeError(`Level "${name}" is canonical and cannot be redefined.`);
      }
      if (!Number.isInteger(severity) || severity < 1 || severity > 24) {
        throw new RangeError(`Level "${name}" needs a severity from 1 to 24.`);
      }
      this.custom.set(key, severity);
    }
  }

  /** Returns the severity of a canonical or declared name; undefined when unknown. */
  severity(name: string): number | undefined {
    const key = Name.key(name);
    return this.custom.get(key) ?? Level.fromName(key);
  }

  /**
   * Returns the exclusive upper bound of a range that ends at a severity.
   *
   * That is the next canonical level above it, so "..warning" passes the whole warning band (13-16)
   * and "..emergency" everything up to 24.
   */
  ceiling(severity: number): number {
    return Level.cases().find((level) => level > severity) ?? Level.Off;
  }

  /** Returns the canonical name of the band a severity falls in. */
  name(severity: number): string {
    return Level.label(Level.band(severity));
  }
}
