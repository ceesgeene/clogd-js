import type { Condition } from '../extension/Condition.js';
import { Glob } from '../extension/Glob.js';

/**
 * One rule of a sink's filter: a channel (or any), conditions, and a level range.
 *
 * @internal
 */
export class Rule {
  /**
   * @param channel name (with a separator: also its descendants) or glob; undefined = any channel
   * @param conditions all must match
   * @param level threshold severity: the lowest that passes
   * @param order the position of definition: later is more specific
   * @param below ceiling: the lowest severity above a range "min..max"; Infinity = none
   * @param literal a quoted channel name: matched exactly, never as a glob
   */
  constructor(
    readonly channel: string | undefined,
    readonly conditions: readonly Condition[],
    readonly level: number,
    readonly order: number,
    readonly below = Number.POSITIVE_INFINITY,
    readonly literal = false,
  ) {}

  passes(severity: number): boolean {
    return severity >= this.level && severity < this.below;
  }

  /** @param separator the channel hierarchy separator; undefined = flat channels */
  matchesChannel(channel: string, separator?: string): boolean {
    return (
      this.channel === undefined || Glob.nameMatches(this.channel, this.literal, channel, separator)
    );
  }

  /**
   * Returns the rule's rank: the higher, the more specific.
   *
   * Conditions first, then any channel name over none, the longest literal prefix (a glob's
   * characters before the first * or ?, or a whole name), the most literal characters, a name over
   * a glob, more filters, later definition. For the channel a rule is chosen for, a matching name is
   * the channel itself or one of its ancestors, so the exact match always has the longest prefix.
   */
  specificity(): number[] {
    const channel = this.channel;
    const glob = channel !== undefined && !this.literal && Glob.isGlob(channel);
    const length = channel === undefined ? 0 : Glob.length(channel);
    return [
      this.conditions.length === 0 ? 0 : 1,
      channel === undefined ? 0 : 1,
      glob ? Glob.prefixLength(channel) : length,
      glob ? Glob.literalCount(channel) : length,
      channel !== undefined && !glob ? 1 : 0,
      this.conditions.reduce((sum, c) => sum + c.weight(), 0),
      this.order,
    ];
  }

  /** Orders specificities, as specificity() returns them, most specific first. */
  static compare(x: number[], y: number[]): number {
    for (let i = 0; i < x.length; i++) {
      const diff = (y[i] ?? 0) - (x[i] ?? 0);
      if (diff !== 0) {
        return diff;
      }
    }
    return 0;
  }
}
