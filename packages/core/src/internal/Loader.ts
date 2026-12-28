import { Config } from '../Config.js';
import { ConfigError } from '../ConfigError.js';
import { DiagnosticCode } from '../DiagnosticCode.js';
import { EnvExport } from '../EnvExport.js';
import type { Extensions } from '../Extensions.js';
import type { Condition } from '../extension/Condition.js';
import { Diagnostics } from '../extension/Diagnostics.js';
import { Glob } from '../extension/Glob.js';
import { Scanner } from '../extension/Scanner.js';
import { Filter } from '../Filter.js';
import type { Levels } from '../Levels.js';
import { OnError } from '../OnError.js';
import type { SinkOption } from '../SinkOption.js';
import { Name } from './Name.js';
import { type Directive, Parser, type Veto } from './Parser.js';
import { PatternVariables } from './PatternVariables.js';
import { trim } from './trim.js';
import type { Variables } from './Variables.js';

const RESERVED_SINKS = ['sinks', 'context', 'level', 'group', 'include', 'exclude', 'clogd'];

interface Section {
  keys: string[];
  group: boolean;
  directive: string;
}

/**
 * One load of a configuration.
 *
 * The steps of ConfigBuilder.build(), in the order the spec gives them. Used once.
 *
 * @internal
 */
export class Loader {
  private readonly d = new Diagnostics();

  /**
   * @param available sink key => its options; undefined = any sink
   */
  constructor(
    private readonly vars: Variables,
    private readonly available: ReadonlyMap<string, readonly SinkOption[]> | undefined,
    private readonly contextName: string | undefined,
    private readonly levels: Levels,
    private readonly extensions: Extensions,
    private readonly onError: OnError,
    private readonly separator: string | undefined,
  ) {}

  /** @throws ConfigError with OnError.Throw, when there is an E_ diagnostic */
  load(): Config {
    const context = this.context();
    const [sections, named, sectionGroups] = this.sections();
    const [active, namedSinks] = this.activeSinks(context, named);
    const [sinkVariables, options, patterns, secretOptions, secrets] = this.sinkVariables(active);
    const globalPatterns = this.patternVariables('');
    const base = this.levelVariable();

    const parser = new Parser(
      this.groups(sectionGroups),
      this.levels,
      this.d,
      this.extensions,
      this.onError,
    );
    const [sinks, directives, filters] = this.compile(
      parser,
      active,
      sections,
      base,
      sinkVariables,
      patterns,
      globalPatterns,
    );

    if (this.onError === OnError.Throw && this.d.all().some((x) => x.isError())) {
      throw new ConfigError(this.d.all());
    }

    const groupDirectives = parser.groups();
    return new Config(
      context,
      sinks,
      directives,
      filters,
      options,
      this.vars.unread(),
      this.d,
      groupDirectives,
      new EnvExport(
        this.vars.prefix,
        sinks,
        directives,
        groupDirectives,
        this.vars.effective(),
        this.vars.defaulted(),
        namedSinks,
        secrets,
      ),
      secretOptions,
    );
  }

  /** Reads the context: LOG_CONTEXT, else the one set by the integration, else none. It is never inferred here. */
  private context(): string | undefined {
    const value = this.vars.get('CONTEXT') ?? this.contextName;
    const context = value === undefined || trim(value) === '' ? undefined : Name.key(value);
    if (context !== undefined && !Name.isValid(context)) {
      this.d.add(
        DiagnosticCode.InvalidName,
        this.vars.display('CONTEXT'),
        context,
        'A context is ASCII: a letter, then letters, digits, "_" or "-".',
      );
      return undefined;
    }
    return context;
  }

  /** Reads the single variable: sections separated by ";", each "keys: directive". Returns the sections, the sinks they name, and the groups they define. */
  private sections(): [Section[], string[], Map<string, Directive[]>] {
    const compact = this.vars.compact;
    const sections: Section[] = [];
    for (const section of Scanner.split(Scanner.stripComments(this.vars.get('') ?? ''), ';')) {
      if (section === '') {
        continue;
      }
      const colon = Scanner.first(section, ':');
      if (colon === undefined) {
        this.d.add(DiagnosticCode.SectionNoKey, compact, section, 'A section starts with "keys:".');
        continue;
      }
      const keys = Scanner.split(section.slice(0, colon), '|').map((k) =>
        k === '*' || k === '' ? k : k.startsWith('@') ? `@${Name.key(k.slice(1))}` : Name.key(k),
      );
      if (keys.includes('')) {
        this.d.add(DiagnosticCode.SectionEmptyKey, compact, section, 'Empty key.');
        continue;
      }
      const invalid = keys.find((k) => k !== '*' && !Name.isValid(k.replace(/^@+/, '')));
      if (invalid !== undefined) {
        this.d.add(
          DiagnosticCode.InvalidName,
          compact,
          invalid,
          'Sink and group names are ASCII: a letter, then letters, digits, "_" or "-".',
        );
        continue;
      }
      const groupKeys = keys.filter((k) => k.startsWith('@'));
      if (groupKeys.length > 0 && groupKeys.length !== keys.length) {
        this.d.add(
          DiagnosticCode.SectionMixedKeys,
          compact,
          section,
          'A section names sinks or groups, not both.',
        );
        continue;
      }
      sections.push({ keys, group: groupKeys.length > 0, directive: section.slice(colon + 1) });
    }

    const named: string[] = [];
    const sectionGroups = new Map<string, Directive[]>();
    for (const s of sections) {
      for (const key of s.keys) {
        if (s.group) {
          const name = key.slice(1);
          sectionGroups.set(name, [
            ...(sectionGroups.get(name) ?? []),
            { variable: compact, directive: s.directive },
          ]);
        } else if (key !== '*' && !named.includes(key)) {
          named.push(key);
        }
      }
    }
    return [sections, named, sectionGroups];
  }

  /**
   * Reads the active sinks.
   *
   * LOG_SINKS_<CONTEXT> (with a context), else LOG_SINKS, else the sinks named in LOG, else stderr.
   *
   * @param named sinks named in the single variable
   *
   * @returns the active sinks, and the named ones when they decided
   */
  private activeSinks(
    context: string | undefined,
    named: readonly string[],
  ): [string[], string[] | undefined] {
    const list =
      (context !== undefined ? this.vars.get(`SINKS_${Config.envName(context)}`) : undefined) ??
      this.vars.get('SINKS');
    const sinks =
      list !== undefined
        ? Scanner.list(list).map((s) => Name.key(s))
        : named.length > 0
          ? [...named]
          : ['stderr'];
    const namedSinks = list === undefined && named.length > 0 ? [...named] : undefined;
    const variable = this.vars.display('SINKS');
    const active = [...new Set(sinks)].filter((sink) => {
      if (!Name.isValid(sink)) {
        this.d.add(
          DiagnosticCode.InvalidName,
          variable,
          sink,
          'A sink name is ASCII: a letter, then letters, digits, "_" or "-".',
        );
        return false;
      }
      if (RESERVED_SINKS.includes(sink) || /^(include|exclude)_/.test(sink)) {
        this.d.add(
          DiagnosticCode.ReservedSink,
          variable,
          sink,
          'A reserved word cannot be a sink name.',
        );
        return false;
      }
      if (this.available !== undefined && this.declared(sink) === undefined) {
        this.d.add(
          DiagnosticCode.UnknownSink,
          variable,
          sink,
          'The implementation does not provide this sink.',
        );
        return false;
      }
      return true;
    });
    return [active, namedSinks];
  }

  /**
   * Reads the variables of each active sink.
   *
   * By sink name: its directive variable, declared options and pattern variables; and which options
   * are secret, by sink and by full variable name.
   */
  private sinkVariables(
    sinks: readonly string[],
  ): [
    Map<string, Directive>,
    Map<string, Record<string, string>>,
    Map<string, PatternVariables>,
    Map<string, Set<string>>,
    string[],
  ] {
    const sinkVariables = new Map<string, Directive>();
    const options = new Map<string, Record<string, string>>();
    const patterns = new Map<string, PatternVariables>();
    const secretOptions = new Map<string, Set<string>>();
    const secrets: string[] = [];
    for (const sink of sinks) {
      const env = Config.envName(sink);
      const value = this.vars.get(env);
      if (value !== undefined) {
        sinkVariables.set(sink, { variable: this.vars.display(env), directive: value });
      }
      for (const option of this.declared(sink) ?? []) {
        const variable = `${env}_${option.name.toUpperCase()}`;
        const set = this.vars.get(variable);
        if (set !== undefined) {
          const values = options.get(sink) ?? {};
          values[option.name.toLowerCase()] = set;
          options.set(sink, values);
        }
        if (option.secret) {
          secretOptions.set(
            sink,
            (secretOptions.get(sink) ?? new Set()).add(option.name.toLowerCase()),
          );
          secrets.push(this.vars.display(variable));
        }
      }
      patterns.set(sink, this.patternVariables(`${env}_`));
    }
    return [sinkVariables, options, patterns, secretOptions, secrets];
  }

  /**
   * Returns the options a sink declares, or undefined when the implementation does not provide it.
   *
   * A sink's own entry wins, then the first family (a name with * or ?) that matches it, in the
   * order given.
   */
  private declared(sink: string): readonly SinkOption[] | undefined {
    const own = this.available?.get(sink);
    if (own !== undefined) {
      return own;
    }
    for (const [name, options] of this.available ?? []) {
      if (Glob.isGlob(name) && Glob.matches(name, sink)) {
        return options;
      }
    }
    return undefined;
  }

  private patternVariables(start: string): PatternVariables {
    return PatternVariables.read(
      start,
      (name) => this.vars.get(name),
      (prefix) => this.vars.withPrefix(prefix),
      (name) => this.vars.display(name),
    );
  }

  /** Reads LOG_LEVEL: one level name, the base directive of every sink. */
  private levelVariable(): Directive | undefined {
    const level = this.vars.get('LEVEL');
    if (level === undefined) {
      return undefined;
    }
    if (!/[,|@[{!=~/"]/.test(level) && this.levels.severity(level) !== undefined) {
      return { variable: this.vars.display('LEVEL'), directive: trim(level) };
    }
    this.d.add(
      DiagnosticCode.UnknownLevel,
      this.vars.display('LEVEL'),
      level,
      'LOG_LEVEL takes one level name.',
    );
    return undefined;
  }

  /** Returns the group lookup, used when a directive references a group. LOG_GROUP_<NAME> replaces "@name:" sections. */
  private groups(
    sectionGroups: ReadonlyMap<string, Directive[]>,
  ): (name: string) => Directive[] | undefined {
    return (name) => {
      const variable = `GROUP_${Config.envName(name)}`;
      const value = this.vars.get(variable);
      if (value !== undefined) {
        return [{ variable: this.vars.display(variable), directive: value }];
      }
      return sectionGroups.get(name);
    };
  }

  /**
   * Builds the directives and a compiled filter for each active sink.
   *
   * A sink that would lose a filter that keeps records out is not built, unless errors are dropped.
   */
  private compile(
    parser: Parser,
    active: readonly string[],
    sections: readonly Section[],
    base: Directive | undefined,
    sinkVariables: ReadonlyMap<string, Directive>,
    patterns: ReadonlyMap<string, PatternVariables>,
    globalPatterns: PatternVariables,
  ): [string[], Map<string, Directive[]>, Map<string, Filter>] {
    const d = this.d;
    const patternsExtension = this.extensions.patterns;
    // Include and exclude variables keep records out: unless errors are dropped, losing one stops the sink.
    const stops = this.onError !== OnError.Drop;
    const unsupported = (scope: PatternVariables, what: string): boolean => {
      for (const variable of scope.variables()) {
        d.add(
          DiagnosticCode.Unsupported,
          variable,
          '',
          `Needs the Patterns profile, which this configuration does not implement${stops ? `; ${what} not built.` : '.'}`,
        );
      }
      return stops && scope.variables().length > 0;
    };

    let sinks = [...active];
    // Without Patterns, a global include or exclude variable stops every sink.
    if (patternsExtension === undefined && unsupported(globalPatterns, 'no sink is')) {
      sinks = [];
    }
    let before = d.count();
    const globalVetoes =
      patternsExtension !== undefined ? globalPatterns.vetoes(patternsExtension, d) : [];
    if (stops && d.count() > before) {
      sinks = []; // a global include or exclude variable is invalid
    }

    const built: string[] = [];
    const directives = new Map<string, Directive[]>();
    const filters = new Map<string, Filter>();
    for (const sink of sinks) {
      const list: Directive[] = base !== undefined ? [base] : [];
      const own = sinkVariables.get(sink);
      if (own !== undefined) {
        list.push(own);
      } else {
        for (const s of sections) {
          if (!s.group && (s.keys.includes(sink) || s.keys.includes('*'))) {
            list.push({ variable: this.vars.compact, directive: s.directive });
          }
        }
      }
      const scope = patterns.get(sink) as PatternVariables;
      if (patternsExtension === undefined && unsupported(scope, 'the sink is')) {
        continue;
      }
      // Sink includes stay separate: Filter ORs them with the sink's "~P" items.
      const vetoes: Veto[] = [...globalVetoes];
      let includes: Condition[] = [];
      if (patternsExtension !== undefined) {
        before = d.count();
        vetoes.push(...scope.excludeVetoes(patternsExtension, d));
        includes = scope.includeConditions(patternsExtension, d);
        if (stops && d.count() > before) {
          continue; // an include or exclude variable of this sink is invalid
        }
      }
      const filter = Filter.compile(
        list,
        parser,
        vetoes,
        includes,
        this.extensions.spans,
        this.separator,
      );
      if (filter === undefined) {
        continue; // blocked: it would lose a veto, pattern item or include
      }
      built.push(sink);
      directives.set(sink, list);
      filters.set(sink, filter);
    }
    return [built, directives, filters];
  }
}
