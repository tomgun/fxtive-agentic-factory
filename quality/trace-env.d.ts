// The only two things the pure requirement modules take from their host. Declared here so that
// their type check needs no package beyond the TypeScript compiler the checks already use.
declare module 'node:crypto' {
  export function createHash(algorithm: string): { update(data: string | Uint8Array): { digest(encoding: 'hex'): string } }
}
declare const Buffer: { byteLength(text: string): number }
