# The shareable viewer contains only the invented example.
share:
    bun run build.ts share

# Build the private chart with a local monthly report.
build csv="":
    bun run build.ts personal {{quote(csv)}}

# Verify the viewer, imports, calculations and motion.
check:
    bun run check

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
site:
    bun run build

# Inspect the static assets and target without deploying.
dry-run: site
    bun run deploy --dry-run

# Package the viewer, instructions and complete source for offline use.
source: site
    zip -Xq - .gitignore LICENSE README.md CONTRIBUTING.md docs/collect.md docs/demo.gif docs/social.png package.json bun.lock tsconfig.json justfile build.ts verify.ts cloudflare.config.ts social.ts src/favicon.svg src/page.html src/site.html src/style.css src/app.ts src/audio.ts src/sounds.ts src/chart.ts src/dots.ts src/main.ts src/model.ts src/report.ts src/usage.ts src/view.ts test/chart.tear.ts test/chart.test.ts test/focus.test.ts test/import.tear.ts test/properties.test.ts test/report.test.ts test/usage.test.ts test/sample.csv > share/token-split-source.zip
    zip -Xqj share/token-split-source.zip share/token-split.html
