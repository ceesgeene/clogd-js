# Changelog

All notable changes to `@clogd/core`, `@clogd/extended` and `@clogd/pino` are listed here. The packages follow
[Semantic Versioning](https://semver.org/); before 1.0.0 a minor version may break the API.

## [Unreleased]

### Added

- `@clogd/pino`: the adapter for Pino 9 and 10. `clogd(filter)` gives the `level` and a
    `logMethod` hook that filter a logger per channel (the `name` binding by default), with the
    merging object and bindings as fields.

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
