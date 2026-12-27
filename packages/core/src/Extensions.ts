import type { FieldsExtension } from './extension/FieldsExtension.js';
import type { PatternsExtension } from './extension/PatternsExtension.js';
import type { SpansExtension } from './extension/SpansExtension.js';
import { Profile } from './Profile.js';

/**
 * The extended profiles a configuration implements.
 *
 * None by default: syntax of a missing profile gives E_UNSUPPORTED. @clogd/extended provides all
 * three (Profiles.all()).
 */
export class Extensions {
  readonly fields: FieldsExtension | undefined;
  readonly patterns: PatternsExtension | undefined;
  readonly spans: SpansExtension | undefined;

  /** @throws RangeError when Spans is given without Fields: span blocks hold field filters */
  constructor(
    parts: {
      fields?: FieldsExtension | undefined;
      patterns?: PatternsExtension | undefined;
      spans?: SpansExtension | undefined;
    } = {},
  ) {
    if (parts.fields === undefined && parts.spans !== undefined) {
      throw new RangeError('The Spans profile needs the Fields profile.');
    }
    this.fields = parts.fields;
    this.patterns = parts.patterns;
    this.spans = parts.spans;
  }

  /** Returns no extensions: Core only. */
  static none(): Extensions {
    return new Extensions();
  }

  /** Returns the implemented profiles, Core first. */
  profiles(): Profile[] {
    const out: Profile[] = [Profile.Core];
    if (this.fields !== undefined) out.push(Profile.Fields);
    if (this.patterns !== undefined) out.push(Profile.Patterns);
    if (this.spans !== undefined) out.push(Profile.Spans);
    return out;
  }

  has(profile: Profile): boolean {
    return this.profiles().includes(profile);
  }
}
