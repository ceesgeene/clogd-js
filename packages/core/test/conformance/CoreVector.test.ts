import { Extensions } from '../../src/Extensions.js';
import { Profile } from '../../src/Profile.js';
import { describeVectors } from './vectors.js';

/** The vectors @clogd/core runs alone: profile core, and "implements: [core]". */
describeVectors('conformance vectors, Core', {
  implemented: [Profile.Core],
  extensions: () => Extensions.none(),
});
