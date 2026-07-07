#!/usr/bin/env bash
# Create a new SEO blog repo from the template. Usage:
#   ./scripts/new-blog.sh my-app-blog [--private]
#
# Requires: gh CLI authenticated, ANTHROPIC_API_KEY exported (for the repo secret).
# After running: edit seo.config.json, push, then import the repo into Vercel.
set -euo pipefail

REPO_NAME="${1:?Usage: new-blog.sh <repo-name> [--private]}"
VISIBILITY="${2:---public}"
OWNER="$(gh api user --jq .login)"
MACHINE_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "Creating $OWNER/$REPO_NAME from template/ ..."
gh repo create "$OWNER/$REPO_NAME" "$VISIBILITY"

WORKDIR="$(mktemp -d)"
cp -r "$MACHINE_DIR/template/." "$WORKDIR/"
cd "$WORKDIR"
git init -b main
git add .
git commit -m "New SEO blog from ai-seo-machine template"
git remote add origin "https://github.com/$OWNER/$REPO_NAME.git"
git push -u origin main

if [[ -n "${ANTHROPIC_API_KEY:-}" ]]; then
  gh secret set ANTHROPIC_API_KEY --repo "$OWNER/$REPO_NAME" --body "$ANTHROPIC_API_KEY"
  echo "ANTHROPIC_API_KEY secret set."
else
  echo "NOTE: ANTHROPIC_API_KEY not exported — set the repo secret manually:"
  echo "  gh secret set ANTHROPIC_API_KEY --repo $OWNER/$REPO_NAME"
fi

echo ""
echo "Done: https://github.com/$OWNER/$REPO_NAME"
echo "Next steps:"
echo "  1. git clone https://github.com/$OWNER/$REPO_NAME && edit seo.config.json (app details + seed topics)"
echo "  2. Import the repo into Vercel: https://vercel.com/new"
echo "  3. Trigger the first article: gh workflow run 'Daily SEO article' --repo $OWNER/$REPO_NAME"
