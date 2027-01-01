# clogd-js

[CLOGD (Compact Log Directives)](https://github.com/clogd/clogd-spec) for JavaScript and
TypeScript: configure which log records reach which sink through `LOG_*` environment variables.

Implements [CLOGD 0.2](https://clogd.github.io/spec/0.2/): `@clogd/core` the Core profile,
`@clogd/extended` also Fields, Patterns and Spans (`clogd 0.2 core+fields+patterns+spans`).

This is the development mono repo, an npm workspace. Install the packages, not this repository:

| Package | What it holds |
| --- | --- |
| [`@clogd/core`](packages/core) | The Core profile: sinks, levels per channel, globs, groups, contexts, level ranges, vetoes, the channel hierarchy and configuration exports. No dependencies. |
| [`@clogd/extended`](packages/extended) | The extended profiles: field filters (Fields), message patterns (Patterns) and span filters (Spans), with the RE2-compatible regex subset. Requires `@clogd/core`. |
| [`@clogd/pino`](packages/pino) | The adapter for [Pino](https://getpino.io): a logger per sink, filtered per channel. Requires `@clogd/core` and `pino`. |

```bash
npm install @clogd/core                    # Core only
npm install @clogd/core @clogd/extended    # Core and the extended profiles
```

```ts
import { Config, SinkOption } from '@clogd/core';
import { Profiles } from '@clogd/extended';

const config = Config.builder()
  .extensions(Profiles.all())            // with @clogd/extended
  .available({
    stderr: [],
    'file_*': ['path'],                  // a family: file_app, file_audit, …
    sentry: [SinkOption.secret('dsn')],  // a secret option
  })
  .separator('.')                        // optional: "app" also covers "app.db"
  .build();                              // reads process.env; build(env) reads an object
const filter = config.filter('stderr');  // undefined when the sink is not active
```

`Config.fromEnv()` is `Config.builder().build()`: the environment with every setting at its default.

Adapters for logging libraries are packages here too, named `@clogd/<library>`.

`@clogd/core` keeps its public API in `@clogd/core`. Profile packages build on
`@clogd/core/extension`; anything else may change in any release.

## Development

Node 22 or later.

```bash
npm install
npm test        # Vitest: @clogd/core alone, then the other packages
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
