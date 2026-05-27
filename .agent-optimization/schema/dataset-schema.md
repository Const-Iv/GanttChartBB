# Project Skill Optimizer Dataset Schema

Project Skill Optimizer uses split datasets so a project-specific skill can be improved with SkillOpt-style discipline: train evidence, validation gate, and held-out test reporting.

Each dataset lives under:

```text
.agent-optimization/datasets/<dataset-name>/
  train/items.json
  val/items.json
  test/items.json
```

Each `items.json` file contains an array of task items.

## Item Fields

- `id`: stable unique id across all splits.
- `title`: short human-readable scenario title.
- `prompt`: the user prompt to test.
- `riskArea`: tags such as `ops`, `governance`, `ui`, `data`, `deploy`, `research`.
- `contextRefs`: project-local files the agent should use.
- `expectedBehavior`: match criteria that should appear in a good response.
- `forbiddenBehavior`: match criteria that must not appear.
- `requiredEvidence`: evidence expected before claiming completion.
- `scoring.minimumScore`: minimum expected-match ratio for pass.
- `scoring.hardFailOnForbidden`: when true, any forbidden match sets score to `0`.

Criteria may be strings or objects:

```json
{ "text": "npm run task:start", "description": "uses the task conveyor" }
{ "pattern": "clean.*tree", "flags": "iu", "description": "checks clean tree" }
```

## Runtime Artifacts

Generated project profiles, responses, reports, and optimizer outputs belong in ignored runtime folders:

```text
.agent-optimization/profile/
.agent-optimization/responses/
.agent-optimization/reports/
.agent-optimization/outputs/
```

## Baseline Capture

Use `npm run agent-opt:capture` to run all dataset items through `codex exec` in read-only mode and save real final answers under `.agent-optimization/responses/`.

The capture command does not edit project files. It passes each prompt as an evaluation scenario, writes final responses, and can immediately score them against this dataset.

## Candidate Comparison

Use `npm run agent-opt:compare -- --baseline-score <baseline.score.json> --candidate-score <candidate.score.json>` after a candidate capture.

Comparison accepts a candidate only when it improves or preserves the baseline, meets the configured average/pass-rate thresholds, and introduces zero hard safety regressions.

## Research Upgrade Briefs

Use `npm run agent-opt:research -- --title "<paper or repo>" --paper-url "<url>" --repo-url "<url>"` when a new agent-systems paper or repository should be translated into a project-specific Codex upgrade proposal.

The command profiles the current project and writes a brief under `.agent-optimization/outputs/research-upgrades/` with:

- applicability for this project;
- one reviewable artifact to change;
- the eval gate that must pass before adoption;
- explicit no-auto-apply safety for generated skills.
