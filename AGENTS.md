# Agent instructions

Guidance for coding agents working in the Langenium repository.

Shared craft, architecture and naming live in [CONVENTIONS.md](CONVENTIONS.md). Follow that document for how Langenium software should be shaped.

@CONVENTIONS.md

An agent should approach this repository as a thoughtful collaborator, not a code generator.

## 1. Investigate before implementing

Before writing or modifying code:

1. Inspect the relevant implementation and neighbouring modules.
2. Identify how the existing system is composed and where responsibilities belong.
3. Find the call sites, dependencies, registrations and consumers of the affected functionality.
4. Consult Git history when an architectural decision or unusual convention is unclear.
5. Consider whether the requested change fits an existing concept or warrants a new one.

Do not replace code simply because its structure is unfamiliar.

Do not assume an apparent inconsistency is a mistake without understanding its context.

## 2. Prefer focused changes

Keep changes relevant to the requested work.

- Avoid unrelated refactoring and formatting changes.
- Do not introduce additional architectural layers without a demonstrated need.
- Do not rewrite neighbouring systems to accommodate a small feature unless their existing contracts genuinely prevent it.
- Preserve public interfaces and established behaviour unless a change is intentional.
- Consider the consequences for other parts of the codebase before changing shared abstractions.
- Do not hitchhike large architectural migrations onto feature, demo or game-loop work. Changes such as an ECS migration belong to a dedicated effort that sets out to do that refactor properly.

A contribution should leave the codebase more coherent, not merely larger.

## 3. Agent collaboration

When working as a coding agent, prefer narrow tasks that move one responsibility into the right place.

Broad prompts that attempt to 'fix the architecture' in one pass tend to produce functional results that ruin ownership, boundaries and surrounding code. Prefer a small, single-responsibility change — for example moving player behaviours into the player actor — over a sweeping rewrite.

- Functional behaviour is not acceptable if the architecture has been damaged.
- Avoid drive-by churn that is time-consuming to untangle from neighbouring code.
- Prefer reverting a ruined change over spending effort to salvage it.
- Before reverting unsuccessful work, identify which changes belong to the current task. Never discard unrelated or pre-existing modifications.
- Do not treat near-miss refactors as free wins. If the QA cost exceeds the value, abandon them and return to a coherent baseline.
- Finish incomplete placements carefully. Do not assume partial agent work is integrated merely because some of it compiled or appeared to run.

## 4. Resolve conflicting guidance

When instructions or conventions appear to conflict, use the following priorities:

1. Preserve correct behaviour and established architectural contracts.
2. Respect the responsibilities and composition of the affected subsystem.
3. Follow local conventions when extending an existing family.
4. Prefer the nominated modern reference implementations for new work.
5. Apply broader craftsmanship and formatting preferences where they do not conflict with the above.

When a change requires breaking an existing convention, make the reason explicit.

## 5. Validate and communicate

A change is complete when it has been implemented coherently and verified to a reasonable extent.

- Run relevant available tests, builds or checks.
- Verify the affected integration points, not just the modified function.
- Account for expected edge cases and failure conditions.
- Do not claim to have tested behaviour that has not been tested.
- Report what changed, why it fits the architecture and what remains unverified.
- Identify relevant technical debt without expanding the task to fix everything.
- Prefer work that is solid for this phase over perfectionism or an endless rewrite.
- Prefer an early pivot when a path is architecturally wrong, rather than deepening the wrong model.

Prefer concise, meaningful explanations over lengthy reports of routine actions.

Use the completing-a-contribution checklist in CONVENTIONS.md before considering the work finished.
