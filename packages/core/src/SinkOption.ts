/**
 * An option a sink declares, read from LOG_<SINK>_<OPTION>.
 *
 * A plain string declares the same as new SinkOption(name). A secret option, such as a DSN or a
 * token, never shows its value in debug output, JSON or a redacted export.
 *
 *     Config.load({ available: { file: ['path'], sentry: [SinkOption.secret('dsn')] } });
 */
export class SinkOption {
  constructor(
    readonly name: string,
    readonly secret = false,
  ) {}

  static secret(name: string): SinkOption {
    return new SinkOption(name, true);
  }
}
