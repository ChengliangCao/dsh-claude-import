# Packages

Planned workspace packages:

| Package | Purpose | Phase |
|---|---|---|
| `claude-parser` | Pure TS parser: validate, normalize, branch selection, skip empty shells | P0 |
| `claude-import` | DSH bundle: Host import service + Client upload UI | P0 |
| `memory` | DSH bundle: memory storage/injection/tools/UI | P1 |
| `projects` | DSH bundle: project entities/instructions/files/session binding | P2 |

Each bundle needs `package.json`, `cordis.patch.yml`, `locale/`, `README.md`, `icon.svg`.
See `docs/DSH-Claude-Plugin-Brief.md` for details.
