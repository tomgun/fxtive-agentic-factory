# Fxtive Agentic Factory · maintainer instructions

Reply in Finnish unless asked otherwise. Start with NEXT.md and `./dev handoff`. This repo is the local operator's control plane. An interactive maintainer session explicitly opened here can work on Fxtive itself. Never share this repo with a production worker, open it as a target of Fxtive chat/serve, or put credentials or real conversations into fixtures. Use only starter/ to begin a production project. No hosted agent, runner or workflow is installed.

## Direction and decision context

NEXT.md is the active handoff. ROADMAP.md retains longer-term work, alternatives and acceptance examples. DECISIONS.md records the reasons and tradeoffs behind the architecture. For the task at hand, read its roadmap item and referenced decisions before choosing an approach. Use ARCHITECTURE.md to locate the implementation. Keep proposed options distinct from agreed constraints. When changing a decision or completing a roadmap item, update the relevant entry alongside NEXT.md. Do not copy all of these documents into model prompts.

## Work in small steps

- Inspect the working tree and preserve other edits. Read only the current task's modules, named requirements and tests. Use `./dev impact factory/commands.mjs` to locate direct links. Old versioned guides describe historical behavior.
- Keep orchestration, context limits, verification and write decisions deterministic. Keep the Go checker independent of model, UI, history and sync. No cloud dependency, automatic paid fallback, nested agents or automatic retries.
- For a behavior change, reproduce the failure, add or update a named test and quality/requirements.json, implement, then verify the affected mutation. Do not weaken existing acceptance criteria to make a run green. Explain any intentional boundary change. Use existing code style and gofmt.
- Run `./dev quick` for focused changes, `python3 -m unittest discover -s checks` and `python3 checks/integration.py` after changes. Docker is needed for integration. Report a missed check explicitly. Before release use `./dev full` after setup. Never use live model accounts for automated tests.
- Commit locally when a roadmap step or other coherent change is finished and its checks pass. Skip commits for trivial edits and never commit unrelated files you did not change. Do not push, publish, switch branches or spend credits on other agents without the operator's instruction. A dirty local tree can be intentional.
- Update NEXT.md with what changed, precise tests run, a failing reproduction if relevant, risks and the next small task. Keep it short. Never paste entire transcripts. Keep this file and CLAUDE.md stable unless working practices change.
