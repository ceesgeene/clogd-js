# Changelog

All notable changes to `@clogd/core` and `@clogd/extended` are listed here. The packages follow
[Semantic Versioning](https://semver.org/); before 1.0.0 a minor version may break the API.

## [Unreleased]

### Changed

- **Breaking:** `Config.load(options)` replaces `Config.builder()`. The settings are one options
    object (`ConfigOptions`), as is usual in JavaScript, with the environment as `env`:
    `Config.builder().separator('.').build(env)` becomes `Config.load({ separator: '.', env })`.

## [0.1.0] - 2026-12-31

First release, implementing [CLOGD 0.2](https://clogd.github.io/spec/0.2/).

### Added

- `@clogd/core`: the Core profile. Sinks from `LOG_SINKS`, `LOG` and contexts; levels per
    channel with globs, level ranges, groups and the channel hierarchy; vetoes; sink options,
    secret options and sink families; configuration exports; Throw, Block and Drop on errors.
    Passes the Core conformance vectors. No dependencies.
- `@clogd/extended`: the Fields, Patterns and Spans profiles (`Profiles`), with the
    RE2-compatible regex subset by default and JavaScript's `RegExp` as an opt-in dialect.
    Passes every conformance vector.

[Unreleased]: https://github.com/clogd/clogd-js/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/clogd/clogd-js/releases/tag/v0.1.0
