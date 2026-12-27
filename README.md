# clogd-js

[CLOGD (Compact Log Directives)](https://github.com/clogd/clogd-spec) for JavaScript and
TypeScript: configure which log records reach which sink through `LOG_*` environment variables.

This is the development mono repo, an npm workspace. Install the packages, not this repository:

| Package | What it holds |
| --- | --- |
| [`@clogd/core`](packages/core) | The Core profile: sinks, levels per channel, globs, groups, contexts, level ranges, vetoes, the channel hierarchy and configuration exports. No dependencies. |

Adapters for logging libraries live in their own repositories.

## Development

Node 22 or later.

```bash
npm install
npm test        # Vitest
npm run lint    # Biome and the TypeScript type check; npm run format applies Biome's fixes
npm run check   # lint, then test
npm run build   # dist/ of each package
```

The conformance tests read the vectors of the spec through `@clogd/spec`. To test against a spec
checkout instead, point `CLOGD_VECTORS` at its `conformance/vectors` directory:

```bash
CLOGD_VECTORS=../clogd-spec/conformance/vectors npm test
```

Benchmarks that compare the implementations are in [clogd-bench](https://github.com/clogd/clogd-bench).

## License

MIT
