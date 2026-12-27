// A small validator for the part of JSON Schema 2020-12 that the contract files in this folder use:
// type, const, enum, pattern, required, properties, additionalProperties, items, maxItems,
// maxLength and local $ref. Returns '' when the value is valid, else the first problem with its path.
// A complete validator gives the same answer for these schemas. This one has no dependencies.
export function valid(schema, value, root = schema, at = '') {
  if (schema.$ref) return valid(root.$defs[schema.$ref.split('/').pop()], value, root, at)
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)
  const types = [].concat(schema.type || [])
  if (types.length && !types.includes(kind(value)) && !(types.includes('number') && kind(value) === 'integer')) return at + ': type ' + kind(value)
  if (schema.const !== undefined && value !== schema.const) return at + ': const'
  if (schema.enum && !schema.enum.includes(value)) return at + ': enum ' + value
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) return at + ': pattern'
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) return at + ': maxLength'
  }
  if (kind(value) === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) return at + ': missing ' + k
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k] ?? (typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined)
      if (!sub && schema.additionalProperties === false) return at + ': unknown ' + k
      const bad = sub ? valid(sub, v, root, at + '/' + k) : ''
      if (bad) return bad
    }
  }
  if (kind(value) === 'array') {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return at + ': maxItems'
    for (const [i, v] of value.entries()) {
      const bad = schema.items ? valid(schema.items, v, root, at + '/' + i) : ''
      if (bad) return bad
    }
  }
  return ''
}
