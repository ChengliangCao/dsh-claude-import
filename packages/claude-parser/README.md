# Claude export parser

Pure TypeScript, MIT. Pass decoded JSON to `parseExport` or one array element to
`parseConversation`. Each row is ready, empty, empty-path or failed. A ready row
contains ordered messages, a UTF-8 bounded title and the branch report.
Siblings are ranked by descending creation time and ascending source ID.
Branch excerpts contain up to 60 code points of visible leaf text.
No filesystem access, provider requests or DSH dependencies. Run `pnpm test` from this directory.
