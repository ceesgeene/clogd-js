import { Extensions, Profile } from '@clogd/core';
import { FieldsProfile } from './fields/FieldsProfile.js';
import { PatternsProfile } from './patterns/PatternsProfile.js';
import { Dialect } from './regex/Dialect.js';
import { SpansProfile } from './spans/SpansProfile.js';

/**
 * The extended profiles in this package (Fields, Patterns, Spans) as Extensions for
 * ConfigBuilder.extensions():
 *
 *     Config.builder().extensions(Profiles.all()).build();
 *     Config.builder().extensions(Profiles.of([Profile.Fields])).build();
 *     Config.builder().extensions(Profiles.all(Dialect.Native)).build();
 *
 * The dialect is that of field regexes and patterns: the portable subset by default.
 */
export const Profiles = {
  /**
   * Returns all extended profiles in this package.
   *
   * A profile shipped in a package of its own is not included: combine it through that package.
   */
  all(regex: Dialect = Dialect.Portable): Extensions {
    return Profiles.of([Profile.Fields, Profile.Patterns, Profile.Spans], regex);
  },

  /**
   * Returns the given profiles; Core is always there and needs no entry.
   *
   * @throws RangeError when Spans is given without Fields
   */
  of(profiles: readonly Profile[], regex: Dialect = Dialect.Portable): Extensions {
    return new Extensions({
      fields: profiles.includes(Profile.Fields) ? new FieldsProfile(regex) : undefined,
      patterns: profiles.includes(Profile.Patterns) ? new PatternsProfile(regex) : undefined,
      spans: profiles.includes(Profile.Spans) ? new SpansProfile() : undefined,
    });
  },
} as const;
