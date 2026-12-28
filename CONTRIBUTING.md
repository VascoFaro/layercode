# Contributing

1. Use Node.js 22 (22.13 or newer), 24, or 26 and newer, as `engines` in `package.json` requires; CI uses 22 on Linux and Windows. `.npmrc` sets `engine-strict`, so `npm ci` refuses other versions. Install with `npm ci`, and `npm ci` inside `compat/angular` and `compat/angular-current` for the generated-code checks.
2. Run `npm run validate` before opening a change. It runs typecheck, lint, format check, tests with coverage, the generated-code checks on both Angular environments, the build, dist verification and an audit.
3. Add tests with every behaviour change. Generator changes update the snapshots in `tests/__snapshots__`; review those diffs deliberately.
4. Keep `src/core` free of Penpot and DOM dependencies.
5. Treat all design data as untrusted input. See [docs/security-model.md](docs/security-model.md).
6. Write English only, use neutral examples, and do not mention Angular version numbers in README.md.
7. New dependencies need justification under [docs/dependency-policy.md](docs/dependency-policy.md): pinned exactly, open-source, no network use at runtime.
8. Commit messages: short imperative summary, explanation in the body.
9. Contributions are accepted under the project's licence, the MIT License ([LICENSE](LICENSE)). Any third-party material needs an entry in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and keeps its own licence.
