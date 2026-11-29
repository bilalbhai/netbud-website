// Diagnostic classification only. Never use normalization to enable a feature.
export function describeFlag(value) {
 const string = typeof value === 'string';
 return {
  valueType: typeof value,
  length: string ? value.length : null,
  equalsTrue: value === 'true',
  equalsFalse: value === 'false',
  trimEqualsTrue: string && value.trim() === 'true',
  trimLowercaseEqualsTrue: string && value.trim().toLowerCase() === 'true',
  quotedTrue: string && (value === '"true"' || value === "'true'"),
  hasWhitespace: string && /\s/u.test(value),
  hasControlOrFormat: string && /[\p{Cc}\p{Cf}]/u.test(value),
  hasNonAscii: string && /[^\x00-\x7F]/u.test(value),
  stripFormatTrimEqualsTrue: string && value.replace(/[\p{Cf}]/gu, '').trim() === 'true'
 };
}
