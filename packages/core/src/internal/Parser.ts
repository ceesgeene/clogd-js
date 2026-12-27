import { DiagnosticCode } from '../DiagnosticCode.js';
import { Extensions } from '../Extensions.js';
import type { Condition } from '../extension/Condition.js';
import type { Diagnostics } from '../extension/Diagnostics.js';
import type { FieldsExtension } from '../extension/FieldsExtension.js';
import { Scanner } from '../extension/Scanner.js';
import type { SpansExtension } from '../extension/SpansExtension.js';
import { Level } from '../Level.js';
import type { Levels } from '../Levels.js';
import { OnError } from '../OnError.js';
import { Profile } from '../Profile.js';
import { ChannelMatch } from './ChannelMatch.js';
import { Name } from './Name.js';
import { type DirectivePattern, PatternParser } from './PatternParser.js';
import { trim } from './trim.js';

/** A directive, with the variable it came from. */
export interface Directive {
  variable: string;
  directive: string;
}

/** A level range: threshold and ceiling (Infinity = none). */
export type Range = readonly [number, number];

/** A resolved rule: channel (undefined = any), the conditions that must all match, the level range, whether the channel was quoted. */
export type Resolved = readonly [string | undefined, Condition[], Range, boolean];

/** One veto: blocks of conditions; a block matches when all its conditions match. */
export type Veto = Condition[][];

/** What one directive gives: lead range, resolved rules, vetoes, includes, blocked (the sink must not be built). */
export type Parsed = [Range | undefined, Resolved[], Veto[], Condition[], boolean];

/** A target with its directive patterns and level (undefined = none). */
type Entry = [string, DirectivePattern[], Range | undefined];

/** A group member: target, directive patterns, level, variable. */
type Member = [string, DirectivePattern[], Range | undefined, string];

/** A parsed group: default range, members, pattern-item vetoes, includes, blocked. */
type Group = [Range | undefined, Member[], Veto[], Condition[], boolean];

const NONE = Number.POSITIVE_INFINITY;

/**
 * Turns directives into resolved rules, vetoes and includes.
 *
 * A veto is a list of blocks; several vetoes are OR. Includes are "template does not match P"
 * conditions from "~P" items; the caller joins them, with the sink's include variables, into one
 * veto.
 *
 * A target is "names[span]{fields}": a span block (Spans profile), then a field block (Fields
 * profile), both optional and ANDed. Core parses the full grammar; the extensions turn filters,
 * patterns and span blocks into conditions. Syntax of a profile without its extension is reported
 * as E_UNSUPPORTED and dropped. When what is dropped keeps records out (a veto, a pattern item, the
 * /regex suffix), the directive is blocked: its sink must not be built.
 *
 * @internal
 */
export class Parser {
  private readonly parsedGroups = new Map<string, Group | undefined>();

  /** Directives of every group looked up. */
  private readonly groupDirectives = new Map<string, Directive[]>();

  private readonly patterns: PatternParser | undefined;

  /** Set when something that keeps records out was dropped; read and reset by directive(). */
  private blocked = false;

  /**
   * @param groups lowercase name => directives, looked up on first reference
   */
  constructor(
    private readonly groupLookup: (name: string) => Directive[] | undefined,
    private readonly levels: Levels,
    private readonly d: Diagnostics,
    private readonly extensions: Extensions = new Extensions(),
    private readonly onError: OnError = OnError.Block,
  ) {
    this.patterns =
      extensions.patterns !== undefined ? new PatternParser(d, extensions.patterns) : undefined;
  }

  /** Returns the referenced groups and their directives. */
  groups(): Map<string, Directive[]> {
    return this.groupDirectives;
  }

  directive(directive: string, variable: string): Parsed {
    this.blocked = false;
    const [lead, entries, vetoes, includes] = this.items(directive, variable, false);

    const rules: Resolved[] = [];
    for (const [target, patterns, level] of entries) {
      rules.push(
        ...this.resolve(
          target,
          patterns,
          level,
          [Level.Trace, NONE],
          variable,
          new Set(),
          vetoes,
          includes,
        ),
      );
    }

    return [lead, rules, vetoes, includes, this.blocked];
  }

  private fields(): FieldsExtension {
    if (this.extensions.fields === undefined) {
      throw new Error('Checked with has(Profile.Fields).');
    }
    return this.extensions.fields;
  }

  private spans(): SpansExtension {
    if (this.extensions.spans === undefined) {
      throw new Error('Checked with has(Profile.Spans).');
    }
    return this.extensions.spans;
  }

  private has(profile: Profile): boolean {
    return this.extensions.has(profile);
  }

  /** Reports syntax of a missing profile; blocks when dropping it would let records through. */
  private unsupported(profile: Profile, variable: string, text: string, blocks: boolean): void {
    this.d.add(
      DiagnosticCode.Unsupported,
      variable,
      text,
      `Needs the ${profile[0]?.toUpperCase()}${profile.slice(1)} profile, which this configuration does not implement${blocks ? '; the sink is not built' : ''}.`,
    );
    this.blocked = this.blocked || (blocks && this.onError !== OnError.Drop);
  }

  /** Records that a filter that keeps records out was dropped: under Block, the sink is not built. */
  private keptOutDropped(): void {
    this.blocked = this.blocked || this.onError === OnError.Block;
  }

  /** Returns the lead level range, targets with their directive patterns and level, vetoes, includes. */
  private items(
    text: string,
    variable: string,
    inGroup: boolean,
  ): [Range | undefined, Entry[], Veto[], Condition[]] {
    let directive = Scanner.stripComments(text);

    // Rust's "/regex" suffix: everything after the first top-level "/", taken literally.
    let suffix: string | undefined;
    [directive, suffix] = PatternParser.splitSuffix(directive);
    if (suffix?.includes('#')) {
      this.d.add(
        DiagnosticCode.InvalidItem,
        variable,
        `/${suffix}`,
        'Use a quoted pattern for a regex with "#": ~"#\\d+".',
      );
      this.keptOutDropped();
      suffix = undefined;
    }

    if (!Scanner.balanced(directive)) {
      this.d.add(
        DiagnosticCode.Unbalanced,
        variable,
        directive,
        'Brackets or quotes do not balance.',
      );
    }

    let lead: Range | undefined;
    const entries: Entry[] = [];
    const vetoes: Veto[] = [];
    const includes: Condition[] = [];

    Scanner.split(directive, ',').forEach((item, position) => {
      if (item === '') {
        return;
      }

      // A line break in a name, or a top-level ":" before whitespace, means a missing "," or ";".
      // Other colons belong to a name: hyper::proto, app:db.
      if (/[\r\n]|:([ \t\n\v\f\r]|$)/.test(Scanner.outside(item))) {
        this.d.add(DiagnosticCode.MissingSeparator, variable, item, 'Missing "," or ";".');
        return;
      }

      // "#" is reserved outside quotes: it only starts a comment line.
      if (item.replace(/"(?:\\.|[^"\\])*"/g, '').includes('#')) {
        this.d.add(
          DiagnosticCode.InvalidItem,
          variable,
          item,
          'Quote a name or value with "#": "app#1", {color="#fff"}.',
        );
        if (item.startsWith('!') || PatternParser.isItem(item)) {
          this.keptOutDropped();
        }
        return;
      }

      // Pattern items, also allowed in groups: "~P" is an include, "!~P" a veto.
      if (PatternParser.isItem(item)) {
        if (!this.has(Profile.Patterns)) {
          this.unsupported(Profile.Patterns, variable, item, true);
          return;
        }
        if (this.patterns?.item(item, variable, vetoes, includes) === false) {
          this.keptOutDropped();
        }
        return;
      }

      if (item.startsWith('!')) {
        const veto = this.veto(item.slice(1), item, variable, inGroup);
        if (veto !== undefined) {
          vetoes.push(veto);
        } else {
          this.keptOutDropped();
        }
        return;
      }

      const eq = Scanner.last(item, '=');

      // The lead: a single bare word in first position is always a level.
      if (position === 0 && eq === undefined && !/[|@[{!~"]/.test(item)) {
        lead = this.range(item, item, variable, 'The first word of a directive must be a level.');
        return;
      }

      let target = eq === undefined ? item : trim(item.slice(0, eq));
      let level: Range | undefined;
      if (eq !== undefined) {
        level = this.range(item.slice(eq + 1), item, variable, 'Unknown level after "=".');
        if (level === undefined) {
          return;
        }
      }

      // Directive patterns: "T~P" or "T!~P" after the names and field blocks.
      let patterns: DirectivePattern[] = [];
      let patternText: string | undefined;
      [target, patternText] = PatternParser.splitTarget(target);
      if (patternText !== undefined && !this.has(Profile.Patterns)) {
        this.unsupported(Profile.Patterns, variable, item, false);
        return;
      }
      if (patternText !== undefined) {
        const parsed = this.patterns?.parse(patternText, variable);
        if (parsed === undefined) {
          return;
        }
        patterns = parsed;
      }

      if (target === '') {
        this.d.add(DiagnosticCode.InvalidItem, variable, item, 'Empty target.');
        return;
      }

      entries.push([target, patterns, level]);
    });

    if (suffix !== undefined && !this.has(Profile.Patterns)) {
      this.unsupported(Profile.Patterns, variable, `/${suffix}`, true);
    } else if (suffix !== undefined) {
      if (this.patterns?.suffix(suffix, variable, vetoes, includes) === false) {
        this.keptOutDropped();
      }
    }

    return [lead, entries, vetoes, includes];
  }

  /**
   * Parses a level or a level range into a minimum and a ceiling.
   *
   * "info" gives [9, Infinity]; "info..warning" gives [9, 17], the ceiling of warning's band. An
   * unknown name gives E_UNKNOWN_LEVEL; "off" in a range, or a maximum below the minimum, gives
   * E_INVALID_LEVEL_RANGE.
   */
  private range(text: string, item: string, variable: string, unknown: string): Range | undefined {
    const parts = trim(text).split('..');
    if (parts.length === 1) {
      const min = this.levels.severity(parts[0] as string);
      if (min === undefined) {
        this.d.add(DiagnosticCode.UnknownLevel, variable, item, unknown);
        return undefined;
      }
      return [min, NONE];
    }
    const [low, high] = parts;
    if (
      parts.length !== 2 ||
      low === undefined ||
      high === undefined ||
      trim(low) === '' ||
      trim(high) === ''
    ) {
      this.d.add(DiagnosticCode.InvalidLevelRange, variable, item, 'A level range is min..max.');
      return undefined;
    }
    const min = this.levels.severity(low);
    const max = this.levels.severity(high);
    if (min === undefined || max === undefined) {
      this.d.add(DiagnosticCode.UnknownLevel, variable, item, unknown);
      return undefined;
    }
    if (min >= Level.Off || max >= Level.Off || max < min) {
      this.d.add(
        DiagnosticCode.InvalidLevelRange,
        variable,
        item,
        'A level range is min..max with min at most max, and without "off".',
      );
      return undefined;
    }
    return [min, this.levels.ceiling(max)];
  }

  private veto(target: string, item: string, variable: string, inGroup: boolean): Veto | undefined {
    if (inGroup) {
      this.d.add(
        DiagnosticCode.VetoInGroup,
        variable,
        item,
        'Group definitions cannot contain full vetoes; pattern items are allowed.',
      );
      return undefined;
    }
    if (Scanner.last(target, '=') !== undefined) {
      this.d.add(DiagnosticCode.InvalidItem, variable, item, 'A veto has no level.');
      return undefined;
    }

    if (Scanner.first(target, '~') !== undefined) {
      this.d.add(
        DiagnosticCode.InvalidItem,
        variable,
        item,
        'A veto takes no directive pattern: !~P drops matching records from the whole sink.',
      );
      return undefined;
    }

    const [names, blocks] = this.splitFields(trim(target), variable, true);
    if (blocks === undefined) {
      return undefined;
    }
    if (names === '' && isEmptyBlocks(blocks)) {
      this.d.add(
        DiagnosticCode.InvalidItem,
        variable,
        item,
        'A veto is "!" followed by channels, a span block, a field block or a combination: !php, !app{uid=1}, ![span].',
      );
      return undefined;
    }
    if (names === '') {
      return blocks;
    }

    // "!a|b" drops those channels; with blocks, only their records that match the blocks.
    const channels: [string, boolean][] = [];
    for (let alt of Scanner.split(names, '|')) {
      if (alt === '') {
        this.d.add(DiagnosticCode.EmptyName, variable, item, 'Empty name between "|".');
        return undefined;
      }
      if (alt.startsWith('@')) {
        this.d.add(
          DiagnosticCode.InvalidItem,
          variable,
          item,
          'A veto names channels, not groups.',
        );
        return undefined;
      }
      const literal = alt.includes('"');
      if (literal) {
        if (!isQuotedName(alt)) {
          this.d.add(
            DiagnosticCode.InvalidItem,
            variable,
            item,
            'Quote a whole channel name: "app:db".',
          );
          return undefined;
        }
        alt = Scanner.unquote(alt);
      }
      channels.push([alt, literal]);
    }
    const channel = new ChannelMatch(channels);

    return blocks.map((conditions) => [channel, ...conditions]);
  }

  /**
   * @param patterns directive patterns, added to every block
   * @param forced level range from "=level", overrides group member levels
   * @param fallback level range when nothing more specific is given
   * @param vetoes receives pattern items of referenced groups
   * @param includes receives pattern items of referenced groups
   */
  private resolve(
    target: string,
    patterns: readonly DirectivePattern[],
    forced: Range | undefined,
    fallback: Range,
    variable: string,
    seen: ReadonlySet<string>,
    vetoes: Veto[],
    includes: Condition[],
  ): Resolved[] {
    const [names, split] = this.splitFields(target, variable);
    if (split === undefined) {
      return [];
    }
    let blocks = split;
    if (names === '' && isEmptyBlocks(blocks)) {
      this.d.add(DiagnosticCode.InvalidItem, variable, target, 'Empty target.');
      return [];
    }

    // T{f=v}~P adds a pattern condition to every block; a target without blocks gets one.
    if (patterns.length > 0) {
      const extra = this.patterns?.conditions(patterns, variable);
      if (extra === undefined) {
        return []; // never widen a rule
      }
      blocks = blocks.map((fields) => [...fields, ...extra]);
    }

    const level = forced ?? fallback;

    if (names === '') {
      return blocks.map((fields) => [undefined, fields, level, false]);
    }

    const out: Resolved[] = [];
    for (let alt of Scanner.split(names, '|')) {
      if (alt === '') {
        this.d.add(DiagnosticCode.EmptyName, variable, target, 'Empty name between "|".');
        continue;
      }
      if (!alt.startsWith('@')) {
        const literal = alt.includes('"');
        if (literal) {
          if (!isQuotedName(alt)) {
            this.d.add(
              DiagnosticCode.InvalidItem,
              variable,
              target,
              'Quote a whole channel name: "app:db".',
            );
            continue;
          }
          alt = Scanner.unquote(alt);
        }
        for (const fields of blocks) {
          out.push([alt, fields, level, literal]);
        }
        continue;
      }

      const name = Name.key(alt.slice(1));
      if (seen.has(name)) {
        this.d.add(DiagnosticCode.RecursiveGroup, variable, alt, 'The group contains itself.');
        continue;
      }
      const group = this.group(name);
      if (group === undefined) {
        this.d.add(DiagnosticCode.UnknownGroup, variable, alt, 'No such group.');
        continue;
      }

      const [groupDefault, members, groupVetoes, groupIncludes, groupBlocked] = group;
      this.blocked = this.blocked || groupBlocked;
      // Pattern items in a group apply to the sink that references it.
      vetoes.push(...groupVetoes);
      includes.push(...groupIncludes);

      for (const [member, memberPatterns, explicit, memberVariable] of members) {
        const resolved = this.resolve(
          member,
          memberPatterns,
          forced ?? explicit,
          groupDefault ?? fallback,
          memberVariable,
          new Set([...seen, name]),
          vetoes,
          includes,
        );
        // Every outer block combines with every member block.
        for (const [channel, memberFields, memberLevel, literal] of resolved) {
          for (const fields of blocks) {
            out.push([channel, [...fields, ...memberFields], memberLevel, literal]);
          }
        }
      }
    }

    return out;
  }

  /**
   * Splits the left side of a rule into its names and its blocks.
   *
   * "a|b[request{user=5}]{g, h=~\"re\"}" gives ["a|b", [[span, g, h]]]: one list of conditions,
   * ANDed. No blocks give [[]]; an error gives undefined blocks.
   *
   * @param inVeto blocks of a veto: dropping one for a missing profile blocks the sink
   */
  private splitFields(
    text: string,
    variable: string,
    inVeto = false,
  ): [string, Condition[][] | undefined] {
    let target = text;
    let fieldText: string | undefined;
    let spanText: string | undefined;
    let open = Scanner.blockStart(target);
    if (open !== undefined && target[open] === '{') {
      fieldText = target.slice(open + 1, -1);
      target = trimEnd(target.slice(0, open));
      open = Scanner.blockStart(target);
    }
    if (open !== undefined && target[open] === '[') {
      spanText = target.slice(open + 1, -1);
      target = trimEnd(target.slice(0, open));
    }
    if (/[[\]{}]/.test(target)) {
      this.d.add(
        DiagnosticCode.InvalidFieldBlock,
        variable,
        target,
        'Blocks follow the name, once each: name[span]{field=value}.',
      );
      return ['', undefined];
    }

    const conditions: Condition[] = [];
    if (spanText !== undefined) {
      if (!this.has(Profile.Spans)) {
        this.unsupported(Profile.Spans, variable, `[${spanText}]`, inVeto);
        return ['', undefined]; // never widen a rule
      }
      const span = this.span(spanText, variable);
      if (span === undefined) {
        return ['', undefined];
      }
      conditions.push(span);
    }
    if (fieldText !== undefined) {
      if (!this.has(Profile.Fields)) {
        this.unsupported(Profile.Fields, variable, `{${fieldText}}`, inVeto);
        return ['', undefined];
      }
      const filters = this.filters(fieldText, `{${fieldText}}`, variable);
      if (filters === undefined) {
        return ['', undefined];
      }
      conditions.push(...filters);
    }

    return [target, [conditions]];
  }

  /** Parses a span block: [name], [name{…}] or [{…}] (any span). The name may be a glob or quoted. */
  private span(text: string, variable: string): Condition | undefined {
    const block = `[${text}]`;
    const open = Scanner.blockStart(text);
    const withBody = open !== undefined && text[open] === '{';
    const head = trim(withBody ? text.slice(0, open) : text);
    let body: Condition[] = [];
    if (withBody) {
      const filters = this.filters(text.slice(open + 1, -1), block, variable);
      if (filters === undefined) {
        return undefined;
      }
      body = filters;
    } else if (head === '') {
      this.d.add(DiagnosticCode.InvalidFieldBlock, variable, block, 'Empty span block.');
      return undefined;
    }

    const name = head === '' ? '*' : head;
    const quoted = name.startsWith('"');
    if (!quoted && /[=~|[\]{}"]/.test(name)) {
      this.d.add(
        DiagnosticCode.InvalidFieldBlock,
        variable,
        block,
        name.includes('|')
          ? 'One span per block; repeat the rule for alternatives.'
          : 'A span block holds a span name, then optional {field=value}; record fields follow the block: name[span]{field=value}.',
      );
      return undefined;
    }
    if (!quoted && name !== '*' && !/^[A-Za-z0-9_*?][A-Za-z0-9_.:/*?-]*$/.test(name)) {
      this.d.add(DiagnosticCode.InvalidFieldBlock, variable, block, 'Not a span name.');
      return undefined;
    }

    return this.spans().span(quoted ? Scanner.unquote(name) : name, body);
  }

  /** Returns the filters of one {…}; undefined after a reported error. */
  private filters(text: string, target: string, variable: string): Condition[] | undefined {
    const filters: Condition[] = [];
    for (const part of Scanner.split(text, ',')) {
      if (part === '') {
        continue;
      }
      const filter = this.fields().filter(part, variable, this.d);
      if (filter === undefined) {
        return undefined;
      }
      filters.push(filter);
    }
    if (filters.length === 0) {
      this.d.add(DiagnosticCode.InvalidFieldBlock, variable, target, 'Empty field block.');
      return undefined;
    }
    return filters;
  }

  private group(name: string): Group | undefined {
    if (this.parsedGroups.has(name)) {
      return this.parsedGroups.get(name);
    }
    const directives = this.groupLookup(name);
    if (directives === undefined) {
      this.parsedGroups.set(name, undefined);
      return undefined;
    }
    this.groupDirectives.set(name, directives);

    let fallback: Range | undefined;
    const members: Member[] = [];
    const vetoes: Veto[] = [];
    const includes: Condition[] = [];
    const outer = this.blocked;
    this.blocked = false;
    for (const directive of directives) {
      const [lead, entries, directiveVetoes, directiveIncludes] = this.items(
        directive.directive,
        directive.variable,
        true,
      );
      if (lead !== undefined) {
        fallback = lead;
      }
      for (const [target, patterns, level] of entries) {
        members.push([target, patterns, level, directive.variable]);
      }
      vetoes.push(...directiveVetoes);
      includes.push(...directiveIncludes);
    }

    const blocked = this.blocked;
    this.blocked = outer;

    const group: Group = [fallback, members, vetoes, includes, blocked];
    this.parsedGroups.set(name, group);
    return group;
  }
}

/** Tells whether a "|" alternative is one whole quoted name, such as "app:db". */
function isQuotedName(alt: string): boolean {
  return alt.startsWith('"') && Scanner.closingQuote(alt, 0) === alt.length - 1 && alt.length >= 3;
}

/** Tells whether blocks are the "no blocks" value: one block without conditions. */
function isEmptyBlocks(blocks: Condition[][]): boolean {
  return blocks.length === 1 && blocks[0]?.length === 0;
}

function trimEnd(s: string): string {
  return s.replace(/[ \t\n\r\0\v]+$/, '');
}
