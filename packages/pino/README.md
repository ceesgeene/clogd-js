# @clogd/pino

[CLOGD (Compact Log Directives)](https://github.com/clogd/clogd-spec) for [Pino](https://getpino.io):
choose which records a Pino logger writes, per channel, through `LOG_*` environment variables.

```bash
npm install pino @clogd/core @clogd/pino
```

```ts
import { Config } from '@clogd/core';
import { clogd } from '@clogd/pino';
import { pino } from 'pino';

const config = Config.builder().separator('.').build();   // reads process.env
const log = pino({ name: 'app', ...clogd(config.filter('stderr')) });

log.child({ name: 'db' }).debug('connected');   // written with LOG_STDERR="warning, db=debug"
```

- **Channel:** the `name` binding, as `pino({ name })` and `child({ name })` set it; a logger
  without one is the empty channel. Pass `{ channelKey: 'module' }` to read another binding.
  `setBindings()` is followed.
- **Levels:** `trace`, `debug`, `info`, `warn`, `error` and `fatal` are severities 1, 5, 9, 13, 17
  and 21. A custom level counts as the highest standard level at or below its value.
- **Level threshold:** `clogd()` sets Pino's `level` to the lowest level the sink can pass, so
  calls below it cost what they cost without CLOGD. A sink that is not active, or that passes
  nothing, gives `silent`.
- **Fields** (with `@clogd/extended`): the merging object, then the logger's bindings. An `Error`
  as the first argument is the field `err` (Pino's `errorKey`); with `nestedKey`, the merging
  object sits under that key. Fields that `mixin()` or formatters add are not visible.
- **Patterns** (with `@clogd/extended`): they match the template, the message string before
  `%s`-style interpolation, or the merging object's `msg` when there is no message argument.

`clogd()` returns `{ level, hooks: { logMethod } }`. To combine the hook with one of your own, call
`logMethod(filter)` and invoke it from your hook. Child loggers inherit both.

One logger writes to one sink. For several sinks, create a logger per sink, each with its own
destination and `clogd(config.filter(sink))`.

## License

MIT
