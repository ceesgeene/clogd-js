import { VectorRecord } from '../../../core/test/conformance/VectorRecord.js';
import { ArraySpans } from '../../src/spans/ArraySpans.js';
import type { HasSpans } from '../../src/spans/HasSpans.js';
import type { Spans } from '../../src/spans/Spans.js';

/** A vector record with the case's spans, innermost first, as {name, fields} objects. */
export class SpanVectorRecord extends VectorRecord implements HasSpans {
  constructor(
    channel: string,
    level: number,
    fields: Readonly<Record<string, unknown>> = {},
    private readonly spanList: unknown = [],
    message = '',
    template: string | undefined = undefined,
  ) {
    super(channel, level, fields, message, template);
  }

  spans(): Spans {
    return ArraySpans.fromValue(this.spanList);
  }
}
