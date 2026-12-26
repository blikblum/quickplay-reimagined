# Quickplay Reimagined

Simple and efficient library management for emulated game systems.

It is a pnpm / viteplus managed monorepo

## Guidelines

- Use `date-fns` for all date and time manipulation, including parsing, formatting, comparison, and arithmetic. Avoid manual timestamp calculations and native `Date` setters.
- After finishing a task, run `pnpm run check` in respective workspace. It does linting, formatting and type correctness.
- Tests are run with `pnpm run test` in the respective workspace. It uses vitest under the hood. While developing a feature, execute only the related tests. After finalized the task, run all tests

## Tooling

Read and follow [VITE-PLUS.md](./VITE-PLUS.md) for dependency installation, running scripts, testing, and validation. 
