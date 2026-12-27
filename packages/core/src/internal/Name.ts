import { trim } from './trim.js';

/**
 * Sink, group, context and level names: ASCII, compared case-insensitively, "-" and "_" alike.
 *
 * @internal
 */
export const Name = {
  /**
   * Returns the canonical form of a name: trimmed, lowercase, "-" as "_".
   *
   * "My-Sink" and "my_sink" both give "my_sink".
   */
  key(name: string): string {
    return trim(name).replaceAll('-', '_').toLowerCase();
  },

  /**
   * Tells whether a canonical key is a valid name.
   *
   * A valid name is a letter, then letters and digits, with single "_" between them.
   */
  isValid(key: string): boolean {
    return /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(key);
  },
} as const;
