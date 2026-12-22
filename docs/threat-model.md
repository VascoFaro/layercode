# Threat model

Assets: the user's design data, the user's project (generated code that they paste in), the Penpot session.

| Threat                                      | Vector                                                            | Mitigation                                                            | Residual                                |
| ------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------- |
| Template/script injection in generated code | layer names or text containing `<script>`, `{{ }}`, `@if`, quotes | escaping and validators; `hostile-input` fixture compiles under `ngc` | generated code should still be reviewed |
| CSS injection                               | colour/font/value fields                                          | typed values, validators                                              | low                                     |
| Malicious message to UI                     | other frames posting messages                                     | source and shape checks, parent-only                                  | host-level behaviour unverified         |
| Malicious configuration file                | imported JSON                                                     | validator, size limit, forbidden keys, import policy                  | low                                     |
| Data exfiltration                           | any network call                                                  | CSP `connect-src 'none'`, no network APIs, offline test               | host CSP unverified                     |
| Resource exhaustion                         | huge selection                                                    | node/depth/time limits, truncation findings                           | low                                     |
| Path traversal in ZIP                       | crafted names                                                     | path validator and sanitised names                                    | low                                     |
| Supply chain                                | dependencies                                                      | no runtime deps, pinned dev deps, lockfiles, audit, SBOM              | dev toolchain trusted                   |
| Untrusted import of generated imports       | mapping `import.from`                                             | allowed prefixes only                                                 | user must trust own mappings            |

Out of scope: a compromised Penpot instance or browser; a malicious maintainer of the repository.
