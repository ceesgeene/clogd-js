import type { Spans } from './Spans.js';

interface Span {
  name: string;
  fields: Readonly<Record<string, unknown>>;
}

/** Spans held as plain values: what a spans field or a conformance vector provides. */
export class ArraySpans implements Spans {
  /** @param spans innermost first */
  private constructor(private readonly spans: readonly Span[]) {}

  static none(): ArraySpans {
    return new ArraySpans([]);
  }

  /**
   * Reads the spans from a spans field's value.
   *
   * The value is "request", ["db", "request"] or [{name, fields}, …], innermost first. Anything
   * else gives no spans.
   */
  static fromValue(value: unknown): ArraySpans {
    if (typeof value === 'string') {
      return new ArraySpans(value === '' ? [] : [{ name: value, fields: {} }]);
    }
    if (!Array.isArray(value)) {
      return ArraySpans.none();
    }
    const spans: Span[] = [];
    for (const span of value as unknown[]) {
      if (typeof span === 'string' && span !== '') {
        spans.push({ name: span, fields: {} });
      } else if (isObject(span) && span.name !== undefined && span.name !== null) {
        spans.push({ name: String(span.name), fields: isObject(span.fields) ? span.fields : {} });
      }
    }
    return new ArraySpans(spans);
  }

  names(): string[] {
    return this.spans.map((span) => span.name);
  }

  field(depth: number, path: string): unknown {
    return ArraySpans.dig(this.spans[depth]?.fields ?? {}, path);
  }

  /**
   * Looks up a field: the whole key first, then a dotted path into nested objects and arrays.
   *
   * Public for adapters that hold fields as plain objects too.
   */
  static dig(fields: Readonly<Record<string, unknown>>, path: string): unknown {
    if (Object.hasOwn(fields, path)) {
      return fields[path];
    }
    let value: unknown = fields;
    for (const segment of path.split('.')) {
      if (!isObject(value) || !Object.hasOwn(value, segment)) {
        return undefined;
      }
      value = value[segment];
    }
    return value;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
