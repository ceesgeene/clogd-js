import { Condition, type Lookup } from '../extension/Condition.js';
import { Glob } from '../extension/Glob.js';

/**
 * The channel test of a channel veto "!name".
 *
 * It holds one or more names, each a name, a glob or a quoted literal name. Core builds it; a veto
 * that holds nothing else is decided by the channel alone, without a LogRecord.
 *
 * @internal
 */
export class ChannelMatch implements Condition {
  /**
   * @param names name or glob, and whether it was quoted
   * @param separator the channel hierarchy separator; undefined = flat channels
   */
  constructor(
    private readonly names: readonly (readonly [string, boolean])[],
    private readonly separator?: string,
  ) {}

  /** Returns the same test with the filter's hierarchy separator. */
  withSeparator(separator: string | undefined): ChannelMatch {
    return new ChannelMatch(this.names, separator);
  }

  weight(): number {
    return 1;
  }

  matches(lookup: Lookup): boolean {
    return this.matchesChannel(String(lookup(Condition.CHANNEL)));
  }

  matchesChannel(channel: string): boolean {
    return this.names.some(([name, literal]) =>
      Glob.nameMatches(name, literal, channel, this.separator),
    );
  }
}
