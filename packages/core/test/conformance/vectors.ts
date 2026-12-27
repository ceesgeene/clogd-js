import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { vectors as specVectors } from '@clogd/spec';
import { describe, expect, it } from 'vitest';
import { Config } from '../../src/Config.js';
import { ConfigError } from '../../src/ConfigError.js';
import type { Diagnostic } from '../../src/Diagnostic.js';
import type { Extensions } from '../../src/Extensions.js';
import { Levels } from '../../src/Levels.js';
import type { LogRecord } from '../../src/LogRecord.js';
import type { OnError } from '../../src/OnError.js';
import { Profile } from '../../src/Profile.js';
import { VectorRecord } from './VectorRecord.js';

/** One record case of a vector. */
export interface Case {
  channel: string;
  level: string;
  message?: string;
  template?: string;
  fields?: Record<string, unknown>;
  expect: boolean;
}

/** One shared vector, as the spec's conformance/schema.json describes it. */
export interface Vector {
  name: string;
  profile?: string;
  implements?: string[];
  env: Record<string, string>;
  context?: string;
  separator?: string;
  on_error?: OnError;
  diagnostics?: string[];
  sinks?: string[];
  sink?: string;
  effective?: string;
  cases?: Case[];
  [setting: string]: unknown;
}

/**
 * Loads the shared conformance vectors: file name and vector, in order.
 *
 * They are the JSON files that @clogd/spec builds from its YAML. CLOGD_VECTORS points at another
 * file or directory instead, such as the conformance/vectors directory of a spec checkout.
 */
export function loadVectors(): [string, Vector][] {
  const out: [string, Vector][] = [];
  for (const [file, json] of files()) {
    for (const vector of JSON.parse(json) as Vector[]) {
      out.push([file, vector]);
    }
  }
  return out;
}

function files(): Map<string, string> {
  const path = process.env.CLOGD_VECTORS;
  if (path === undefined || path === '') {
    return specVectors();
  }
  const found = statSync(path).isFile()
    ? [path]
    : readdirSync(path)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => join(path, name));
  if (found.length === 0) {
    throw new Error(`No conformance vectors at ${path}.`);
  }
  return new Map(found.map((file) => [basename(file), readFileSync(file, 'utf8')]));
}

/**
 * Returns the profiles to load a vector with, or undefined when implemented cannot run it.
 *
 * A vector with "implements" gets exactly those; any other gets all of implemented.
 */
export function profilesFor(
  vector: Vector,
  implemented: readonly Profile[],
): Profile[] | undefined {
  const known = Object.values(Profile) as string[];
  const needed = [vector.profile ?? 'core', ...(vector.implements ?? [])];
  if (!needed.every((p) => known.includes(p) && implemented.includes(p as Profile))) {
    return undefined;
  }
  return vector.implements !== undefined ? (vector.implements as Profile[]) : [...implemented];
}

/** What a package's vector suite needs to know. */
export interface VectorSuite {
  /** The profiles the package implements. */
  implemented: readonly Profile[];
  /** Builds the extensions for the profiles a vector runs with. */
  extensions(profiles: Profile[], vector: Vector): Extensions;
  /** Builds a record for a case; the default is a VectorRecord. */
  record?(vector: Vector, c: Case, severity: number): LogRecord;
}

/**
 * Runs every shared vector a package can run.
 *
 * It checks diagnostics, active sinks, effective directives and record cases, then the same after
 * loading each form of Config.exportEnv(): effective, expanded and compact. A vector runs with its
 * on_error mode, "throw" when absent: then a vector with an error expects the configuration to be
 * refused, with exactly its diagnostics.
 */
export function describeVectors(name: string, suite: VectorSuite): void {
  const levels = new Levels();

  /** Builds the configuration, or undefined when it is refused, with its diagnostics either way. */
  const build = (
    vector: Vector,
    env: Readonly<Record<string, string>>,
    onError: OnError = vector.on_error ?? 'throw',
  ): [Config | undefined, Diagnostic[]] => {
    const profiles = profilesFor(vector, suite.implemented) as Profile[];
    try {
      const config = Config.builder()
        .context(vector.context)
        .extensions(suite.extensions(profiles, vector))
        .onError(onError)
        .separator(vector.separator)
        .build(env);
      return [config, config.diagnostics()];
    } catch (e) {
      if (!(e instanceof ConfigError)) {
        throw e;
      }
      return [undefined, [...e.diagnostics]];
    }
  };

  const assertCases = (vector: Vector, config: Config, label: string): void => {
    (vector.cases ?? []).forEach((c, i) => {
      const severity = levels.severity(c.level);
      if (severity === undefined) {
        throw new RangeError(`Unknown level ${c.level}`);
      }
      const record =
        suite.record?.(vector, c, severity) ??
        new VectorRecord(c.channel, severity, c.fields ?? {}, c.message ?? '', c.template);
      const filter = vector.sink === undefined ? undefined : config.filter(vector.sink);
      const allowed = filter !== undefined && !filter.isOff() && filter.allows(record);
      expect(allowed, `${label}case ${i}: ${JSON.stringify(c)}`).toBe(c.expect);
    });
  };

  describe(name, () => {
    for (const [file, vector] of loadVectors()) {
      it(`${file}: ${vector.name}`, (ctx) => {
        if (profilesFor(vector, suite.implemented) === undefined) {
          ctx.skip('needs a profile this package does not implement');
        }
        const [config, found] = build(vector, vector.env);

        if (vector.diagnostics !== undefined) {
          expect(codes(found), 'diagnostics').toEqual(vector.diagnostics);
        }
        if (config === undefined) {
          expect(
            vector.sinks !== undefined ||
              vector.effective !== undefined ||
              vector.cases !== undefined,
            'a refused configuration has no sinks or cases',
          ).toBe(false);
          return;
        }
        if (vector.sinks !== undefined) {
          expect(config.sinks(), 'active sinks').toEqual(vector.sinks);
        }
        if (vector.effective !== undefined && vector.sink !== undefined) {
          const directives = config.effective(vector.sink).map((d) => d.directive);
          expect(directives.join(', '), 'effective directives').toBe(vector.effective);
        }
        assertCases(vector, config, '');
      });

      // Expanded and compact are written from what was parsed, so a LOG section without a usable key
      // and an invalid LOG_LEVEL leave no diagnostic behind there.
      it(`${file}: ${vector.name}, loaded again from each export form`, (ctx) => {
        if (profilesFor(vector, suite.implemented) === undefined) {
          ctx.skip('needs a profile this package does not implement');
        }
        const [config, diagnostics] = build(vector, vector.env);
        // A refused configuration is exported from the same variables loaded with Drop.
        const source = config ?? build(vector, vector.env, 'drop')[0];
        expect(source).toBeDefined();
        if (source === undefined) {
          return;
        }

        for (const form of ['effective', 'expanded', 'compact'] as const) {
          const kept =
            form === 'effective'
              ? diagnostics
              : diagnostics.filter(
                  (d) => !d.code.startsWith('E_SECTION_') && !d.variable.endsWith('LEVEL'),
                );
          const [again, againFound] = build(vector, source.exportEnv()[form]());
          expect(codes(againFound), `${form}: diagnostics`).toEqual(codes(kept));
          const refused = (vector.on_error ?? 'throw') === 'throw' && kept.some((d) => d.isError());
          expect(again === undefined, `${form}: refused`).toBe(refused);
          if (config !== undefined && again !== undefined) {
            expect(again.sinks(), `${form}: active sinks`).toEqual(config.sinks());
            assertCases(vector, again, `${form}: `);
          }
        }
      });
    }
  });
}

function codes(diagnostics: readonly Diagnostic[]): string[] {
  return diagnostics.map((d) => d.code);
}
