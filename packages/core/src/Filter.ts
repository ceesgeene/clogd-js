import { Condition, type Lookup } from './extension/Condition.js';
import type { SpansExtension } from './extension/SpansExtension.js';
import { ChannelMatch } from './internal/ChannelMatch.js';
import type { Directive, Parser, Range, Veto } from './internal/Parser.js';
import { Rule } from './internal/Rule.js';
import { Level } from './Level.js';
import type { LogRecord } from './LogRecord.js';

/** The top of the scale: the last severity of the FATAL band. */
const HIGHEST = 24;

/** A sink's compiled filter: whether a record reaches the sink. */
export class Filter {
  /** Most specific first. */
  private readonly rules: readonly Rule[];

  /** Channel => [static rule (or the default), rules with conditions]. */
  private readonly cache = new Map<string, [Rule, Rule[]]>();

  private readonly defaultRule: Rule;

  /** The rule that passes nothing: for a channel that a channel veto drops. */
  private readonly offRule: Rule;

  /** Vetoes that test the channel alone. */
  private readonly channelVetoes: ChannelMatch[] = [];

  /** Every other veto. */
  private readonly vetoes: Veto[] = [];

  /** Whether a rule or veto reads more than the level and the channel; decided once. */
  private readonly recordNeeded: boolean;

  private constructor(
    private readonly fallback: Range,
    rules: Rule[],
    vetoes: readonly Veto[],
    private readonly spans: SpansExtension | undefined,
    private readonly separator: string | undefined,
  ) {
    // Most specific first; each rule's specificity is computed once, not per comparison.
    this.rules = rules
      .map((rule) => ({ rule, key: rule.specificity() }))
      .sort((a, b) => Rule.compare(a.key, b.key))
      .map(({ rule }) => rule);
    this.defaultRule = new Rule(undefined, [], fallback[0], -1, fallback[1]);
    this.offRule = new Rule(undefined, [], Level.Off, -1);
    for (const blocks of vetoes) {
      for (const block of blocks) {
        const conditions = block.map((c) =>
          c instanceof ChannelMatch ? c.withSeparator(separator) : c,
        );
        const [only] = conditions;
        if (conditions.length === 1 && only instanceof ChannelMatch) {
          this.channelVetoes.push(only);
        } else {
          this.vetoes.push([conditions]);
        }
      }
    }
    this.recordNeeded =
      this.vetoes.length > 0 || this.rules.some((rule) => rule.conditions.length > 0);
  }

  /**
   * Compiles a sink's directives.
   *
   * @param directives in order: LOG_LEVEL, then the sink's directives
   * @param patternVetoes from the exclude variables and the global includes
   * @param includes "template does not match P" conditions from this sink's include variables
   * @param spans the Spans profile: without it, records are matched without their spans
   * @param separator the channel hierarchy separator; undefined = flat channels
   *
   * @returns undefined when a directive is blocked: the sink must not be built
   *
   * @internal
   */
  static compile(
    directives: readonly Directive[],
    parser: Parser,
    patternVetoes: readonly Veto[],
    includes: readonly Condition[],
    spans?: SpansExtension,
    separator?: string,
  ): Filter | undefined {
    let blocked = false;
    let fallback: Range = [Level.Warning, Number.POSITIVE_INFINITY];
    const rules: Rule[] = [];
    const vetoes = [...patternVetoes];
    const allIncludes = [...includes];
    let order = 0;

    for (const { directive, variable } of directives) {
      const [lead, resolved, directiveVetoes, directiveIncludes, directiveBlocked] =
        parser.directive(directive, variable);
      blocked = blocked || directiveBlocked;
      if (lead !== undefined) {
        fallback = lead; // the last default wins
      }
      for (const [channel, conditions, [level, below], literal] of resolved) {
        rules.push(new Rule(channel, conditions, level, order++, below, literal));
      }
      vetoes.push(...directiveVetoes);
      allIncludes.push(...directiveIncludes);
    }

    // "~P" items and the sink's include variables are OR'd: drop records that match none.
    if (allIncludes.length > 0) {
      vetoes.push([allIncludes]);
    }

    return blocked ? undefined : new Filter(fallback, rules, vetoes, spans, separator);
  }

  /** Decides whether a record passes: rules, then vetoes. Call it after the adapter's processors have run. */
  allows(record: LogRecord): boolean {
    const level = clamp(record.level());
    const [fixed, conditionRules] = this.forChannel(record.channel());

    // Fast path: nothing for this channel reads a field, so the level decides alone.
    if (conditionRules.length === 0) {
      if (!fixed.passes(level)) {
        return false;
      }
      if (this.vetoes.length === 0) {
        return true;
      }
    }

    const lookup = this.lookup(record);
    const chosen = conditionRules.find((rule) => all(rule.conditions, lookup)) ?? fixed;
    if (!chosen.passes(level)) {
      return false;
    }

    return !this.vetoes.some((blocks) => blocks.some((conditions) => all(conditions, lookup)));
  }

  /** Tells whether any rule could let this level through: a cheap upper bound that reads no fields, so it needs no LogRecord. */
  mayAllow(severity: number, channel: string): boolean {
    const level = clamp(severity);
    const [fixed, conditionRules] = this.forChannel(channel);
    return fixed.passes(level) || conditionRules.some((rule) => rule.passes(level));
  }

  /**
   * Tells whether the filter needs a LogRecord to decide.
   *
   * False when no rule has conditions and the only vetoes are channel vetoes: then mayAllow() is the
   * whole decision, and an adapter can skip building a record (and running processors) for it.
   */
  needsRecord(): boolean {
    return this.recordNeeded;
  }

  /** Tells whether no record can pass; then the sink must not be built. */
  isOff(): boolean {
    return this.fallback[0] >= Level.Off && this.rules.every((rule) => rule.level >= Level.Off);
  }

  /** Returns the lowest severity any rule can pass, for adapters as a cheap global threshold. */
  floor(): number {
    return Math.min(this.fallback[0], ...this.rules.map((rule) => rule.level));
  }

  private forChannel(channel: string): [Rule, Rule[]] {
    const cached = this.cache.get(channel);
    if (cached !== undefined) {
      return cached;
    }

    let found: [Rule, Rule[]] | undefined;
    if (this.channelVetoes.some((veto) => veto.matchesChannel(channel))) {
      found = [this.offRule, []]; // the veto carries the separator
    } else {
      const conditionRules: Rule[] = [];
      let fixed = this.defaultRule;
      // Rules with conditions sort before all static rules, so the first static match is the most specific.
      for (const rule of this.rules) {
        if (!rule.matchesChannel(channel, this.separator)) {
          continue;
        }
        if (rule.conditions.length > 0) {
          conditionRules.push(rule);
          continue;
        }
        fixed = rule;
        break;
      }
      found = [fixed, conditionRules];
    }

    this.cache.set(channel, found);
    return found;
  }

  /**
   * Returns the lookup for one record.
   *
   * The core's keys come from the LogRecord methods, then the record's own fields. The Spans profile
   * adds the spans around the record, for span conditions.
   */
  private lookup(record: LogRecord): Lookup {
    const own: Lookup = (field) => {
      switch (field) {
        case Condition.CHANNEL:
          return record.channel();
        case Condition.TEMPLATE:
          return record.template() ?? record.message();
        default:
          return record.field(field);
      }
    };
    return this.spans?.lookup(record, own) ?? own;
  }
}

/** Clamps a severity to 1-24, so off drops a severity above the scale. */
function clamp(severity: number): number {
  return Math.max(Level.Trace, Math.min(HIGHEST, severity));
}

function all(conditions: readonly Condition[], lookup: Lookup): boolean {
  return conditions.every((condition) => condition.matches(lookup));
}
