// Requirement tracing: the one public entry. Everything behind it is pure.
// trace-model (register) · trace-scan (file structure) · trace-decide (decision, baseline)
// trace-impact (impact, worker context) · trace-view (export contract, text form)
export { registerName, digest, register, nextId } from './trace-model.mjs'
export { cases, pyCases, casesFor, imports, edgesOf, closure } from './trace-scan.mjs'
export { items, inForce, guardsOf, decide, introduced, fold, evidenceFrom } from './trace-decide.mjs'
export { impact, brief } from './trace-impact.mjs'
export { contract, exportView, readView, render, adaptQuality } from './trace-view.mjs'
export { proposalFormat, amend, findProposal, readProposal, reviewProposal, applyProposal, proposalToken, proposalLines } from './trace-propose.mjs'
export { trustFormat, sealBundle, readBundle, mergeTrust, mergeRows } from './trace-trust.mjs'
