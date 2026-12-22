# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the repository maintainers (use the repository's private security advisory feature when it is enabled) rather than opening a public issue. Include the plugin version, the steps to reproduce and, if possible, a minimal design or configuration that triggers the problem. There is no bug bounty.

## Scope

The plugin code in this repository: IR validation, generator escaping, configuration parsing, message handling, ZIP export, and the built `dist/` package.

## Supported versions

Only the latest release candidate or release is supported.

## Design summary

Read-only access (`content:read`), no network, strict CSP, validated messages, escaped output. Details: [docs/security-model.md](docs/security-model.md) and [docs/threat-model.md](docs/threat-model.md).
