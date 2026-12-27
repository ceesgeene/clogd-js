/** The spec's diagnostic codes, by name; each value is the normative code. */
export const DiagnosticCode = {
  Unbalanced: 'E_UNBALANCED',
  MissingSeparator: 'E_MISSING_SEPARATOR',
  UnknownLevel: 'E_UNKNOWN_LEVEL',
  InvalidLevelRange: 'E_INVALID_LEVEL_RANGE',
  InvalidItem: 'E_INVALID_ITEM',
  EmptyName: 'E_EMPTY_NAME',
  UnknownGroup: 'E_UNKNOWN_GROUP',
  RecursiveGroup: 'E_RECURSIVE_GROUP',
  VetoInGroup: 'E_VETO_IN_GROUP',
  InvalidFieldBlock: 'E_INVALID_FIELD_BLOCK',
  InvalidFieldFilter: 'E_INVALID_FIELD_FILTER',
  InvalidRegex: 'E_INVALID_REGEX',
  SectionNoKey: 'E_SECTION_NO_KEY',
  SectionEmptyKey: 'E_SECTION_EMPTY_KEY',
  SectionMixedKeys: 'E_SECTION_MIXED_KEYS',
  ReservedSink: 'E_RESERVED_SINK',
  InvalidName: 'E_INVALID_NAME',
  Unsupported: 'E_UNSUPPORTED',
  UnknownSink: 'W_UNKNOWN_SINK',
  UnknownVariable: 'W_UNKNOWN_VARIABLE',
  NonportableRegex: 'W_NONPORTABLE_REGEX',
} as const;

/** A normative diagnostic code: E_ for errors, W_ for warnings. */
export type DiagnosticCode = (typeof DiagnosticCode)[keyof typeof DiagnosticCode];
