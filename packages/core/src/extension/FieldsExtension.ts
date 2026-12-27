import type { Condition } from './Condition.js';
import type { Diagnostics } from './Diagnostics.js';

/** The Fields profile: what one filter inside {…} means. Core parses the brackets around it. */
export interface FieldsExtension {
  /**
   * Builds one filter, such as f, !f, f=a|b*, f!=a, f=~"re", f>=500 or ?f!=x.
   *
   * Returns undefined after a diagnostic: the item is dropped.
   */
  filter(text: string, variable: string, d: Diagnostics): Condition | undefined;
}
