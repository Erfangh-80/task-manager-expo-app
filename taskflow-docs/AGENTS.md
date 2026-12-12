# TaskFlow - Project Instructions

## Project Overview
TaskFlow is a professional task management mobile application.
It consists of an Expo React Native mobile application and an Express API
with PostgreSQL.

## Core Principles

- Follow the documented product requirements.
- Do not invent product behavior when requirements are ambiguous.
- Ask for clarification or document assumptions.
- Keep architecture modular and maintainable.
- Prefer functional programming patterns.
- Avoid unnecessary abstractions and overengineering.
- Keep files focused and reasonably sized.
- Never put business logic inside UI components.
- Never expose secrets or credentials.
- Never trust client-side authorization.

## Skill Workflow (Mandatory)

Installed Skills are authoritative project guidance, not optional suggestions.
Before starting any feature, bug fix, refactor, review, or UI change:

1. **Discover** every installed Skill relevant to the task. Installed Skills live
   under `.agents/skills/`; inspect that directory and the task requirements.
2. **Read** each relevant `SKILL.md` completely, plus every reference file it
   requires for the work at hand.
3. **Apply** the Skill guidance to the implementation and tests. When a Skill
   conflicts with these instructions, resolve the conflict explicitly and
   record the decision; do not silently ignore either source.
4. **Report** which Skills were found, which were read, and how each one changed
   the implementation. If a relevant Skill was intentionally not applied, state
   why.

This applies with particular force to UI/UX work (`ui-ux-pro-max`), React Native
and Expo work (`vercel-react-native-skills`), test-driven development (`tdd`),
and security-sensitive work (`security-best-practices`). "No Skill relevant"
must be a conclusion reached after discovery, never an assumption.

## Development Process

For every feature:

1. Read the relevant product specification.
2. Inspect the existing implementation.
3. Identify dependencies and architectural constraints.
4. Define acceptance criteria if missing.
5. Create an implementation plan.
6. Follow TDD: Red -> Green -> Refactor.
7. Run relevant automated tests.
8. Perform self-review.
9. Request independent review for high-risk changes.
10. Run required validation commands.
11. Update task progress and checkpoint files.

## Testing Rules

- Do not skip tests.
- Do not remove or weaken tests to make implementation pass.
- Do not claim tests passed without executing them.
- Test authorization and data ownership.
- Test error cases and edge cases.
- Run typecheck, lint, tests and build when applicable.

## Architecture Rules

- Keep API business logic outside route handlers.
- Keep database access behind appropriate repository/data-access boundaries.
- Keep mobile UI separate from business logic.
- Validate API input on the server.
- Enforce authentication and authorization on the server.
- Do not allow users to access other users' tasks.
- Document important architectural decisions in docs/adr.

## Git Rules

- Never overwrite unrelated user changes.
- Never use destructive Git commands without approval.
- Do not push or publish without explicit permission.
- Keep changes focused and reviewable.

## Context Management

- Read the active task before continuing work.
- Read its specification, plan and progress files.
- Verify the actual Git state before relying on previous progress.
- Update checkpoints after each completed milestone.
- Record blockers, decisions and next actions.

## Scope Control

- Implement only approved scope.
- Do not add unrequested features.
- Do not silently change API contracts or database schemas.
- Ask before making breaking architectural decisions.
