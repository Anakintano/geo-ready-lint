# geo-ready-lint

Zero-dependency CLI and library that checks whether a webpage or local static build is technically legible to AI search engines and citation crawlers.

## Quickstart

```bash
npx geo-ready-lint https://example.com
npx geo-ready-lint ./dist --json
```

Audit a live URL or a local directory that contains `index.html`.

## CLI Options

- `<url-or-dir>`: `http://` / `https://` URL, or a local directory
- `--json`: Machine-readable JSON on stdout
- `--timeout <ms>`: Live URL request timeout (default: `8000`)
- `--help`, `-h`: Print usage
- `--version`, `-v`: Print package version

## Exit Codes

- `0`: Pass (zero `error` findings; `warn` and `info` do not fail)
- `1`: One or more `error` findings
- `2`: Runtime, network, or invalid-argument error

## Development

```bash
npm install
npm run check
```

`npm run check` runs `lint -> typecheck -> test -> build`.

---

*Built by Wael Zohny — crafting simple, deterministic AI tools at [Yosr AI](https://yosr.ai).*
