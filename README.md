# animus-subject-jsr-packages

Animus subject backend for JSR package metadata.

The plugin queries the public JSR API, maps package search results into `jsr.package` subjects, and supports detail lookups by `@scope/name`. Package subjects include latest version, version count, score, dependency counts, runtime compatibility, repository metadata, and archived status.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `JSR_API_URL` | JSR API base URL. Defaults to `https://api.jsr.io`. |
| `JSR_WEB_URL` | JSR web base URL. Defaults to `https://jsr.io`. |
| `JSR_QUERY` | Package search query for list requests. Defaults to `std`. |
| `JSR_OFFSET` | Local package list offset. Defaults to `0`. |
| `JSR_LIMIT` | Maximum packages to return, 1-100. Defaults to `50`. |
| `JSR_SCOPE` | Local scope filter applied after search, such as `std`. |
| `JSR_RUNTIME` | Runtime compatibility filter applied after search, such as `deno`, `node`, `bun`, `browser`, or `workerd`. |
| `JSR_LOCAL_QUERY` | Local text query applied to package, repository, runtime, and version fields. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-jsr-packages
```
