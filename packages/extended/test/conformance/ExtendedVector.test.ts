import { Profile } from '@clogd/core';
import { describeVectors } from '../../../core/test/conformance/vectors.js';
import { Profiles } from '../../src/Profiles.js';
import { Dialect } from '../../src/regex/Dialect.js';
import { SpanVectorRecord } from './SpanVectorRecord.js';

/** Every vector, with @clogd/core and @clogd/extended: all four profiles, or exactly "implements". */
describeVectors('conformance vectors, every profile', {
  implemented: Object.values(Profile),
  extensions: (profiles, vector) =>
    Profiles.of(profiles, vector.regex === 'native' ? Dialect.Native : Dialect.Portable),
  record: (_, c, severity) =>
    new SpanVectorRecord(
      c.channel,
      severity,
      c.fields ?? {},
      (c as { spans?: unknown }).spans ?? [],
      c.message ?? '',
      c.template,
    ),
});
