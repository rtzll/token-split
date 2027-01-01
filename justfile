default:
    @just --list

# Install the locked tools without running dependency scripts.
setup:
    bun install --frozen-lockfile --ignore-scripts

# Serve only the verified fictional site on localhost.
run port="5173": site
    python3 -m http.server {{quote(port)}} --bind 127.0.0.1 --directory dist

# Build verified sample outputs. An explicit CSV still builds a private chart.
build csv="":
    {{if csv == "" { "bun run build" } else { "bun run build.ts personal " + quote(csv) }}}

# Build a private chart from .local/usage.csv or another local file.
personal csv="":
    bun run build.ts personal {{quote(csv)}}

# The shareable viewer contains only the invented example.
share:
    bun run build.ts share

fmt:
    bun run fmt

lint:
    bun run lint

# Unit, property and interaction tests with a fixed seed.
test:
    bun run test

# Check the sources, run the tests and verify both public outputs as in CI.
check:
    bun run check
    bun run build

# Stress the CSV, dot layout, chart and importer using deterministic generated inputs.
stress seed="20261227":
    PBT_SEED={{quote(seed)}} PBT_MAX_RUNS=10000 bun test test/properties.test.ts --timeout 30000
    bun run --bun tear test test/*.tear.ts --seed {{quote(seed)}} --runs 1000 --max-steps 50

# Try the chart with invented totals.
demo:
    bun run build.ts demo

# Draw the GitHub preview from the fictional month view with Inter Display and librsvg.
social:
    bun run social.ts | rsvg-convert -o docs/social.png

# Generate the standalone share file and the public site, then verify both.
site: build

# Inspect the static assets and target without deploying.
dry-run: site
    bun run deploy --dry-run

# Package the viewer, instructions and complete source for offline use.
source: site
    zip -Xq - .gitignore .oxfmtrc.json .oxlintrc.json LICENSE README.md CONTRIBUTING.md docs/collect.md docs/demo.gif docs/social.png package.json bun.lock tsconfig.json justfile build.ts verify.ts cloudflare.config.ts social.ts src/favicon.svg src/page.html src/site.html src/style.css src/app.ts src/audio.ts src/sounds.ts src/chart.ts src/dots.ts src/main.ts src/model.ts src/report.ts src/usage.ts src/view.ts test/chart.tear.ts test/chart.test.ts test/focus.test.ts test/import.tear.ts test/properties.test.ts test/report.test.ts test/usage.test.ts test/sample.csv > share/token-split-source.zip
    zip -Xqj share/token-split-source.zip share/token-split.html
