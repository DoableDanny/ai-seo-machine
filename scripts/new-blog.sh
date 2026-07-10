#!/usr/bin/env bash
# Create a new SEO blog repo from a template. Usage:
#   ./scripts/new-blog.sh my-app-blog [--nextjs|--astro] [--private|--public]
#
# Framework defaults to nextjs; visibility defaults to public. Flags can appear
# in any order, e.g.:
#   ./scripts/new-blog.sh my-app-blog --astro --private
#
# Requires: gh CLI authenticated, ANTHROPIC_API_KEY exported (for the repo secret).
# After running: edit seo.config.json, push, then deploy the repo.
set -euo pipefail

REPO_NAME=""
FRAMEWORK="nextjs"
VISIBILITY="--public"

for arg in "$@"; do
  case "$arg" in
    --astro) FRAMEWORK="astro" ;;
    --nextjs) FRAMEWORK="nextjs" ;;
    --private) VISIBILITY="--private" ;;
    --public) VISIBILITY="--public" ;;
    -*) echo "Unknown flag: $arg" >&2; exit 1 ;;
    *) REPO_NAME="$arg" ;;
  esac
done

if [[ -z "$REPO_NAME" ]]; then
  echo "Usage: new-blog.sh <repo-name> [--nextjs|--astro] [--private|--public]" >&2
  exit 1
fi

case "$FRAMEWORK" in
  nextjs) TEMPLATE_DIR="template" ;;
  astro) TEMPLATE_DIR="template-astro" ;;
esac

OWNER="$(gh api user --jq .login)"
MACHINE_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "Creating $OWNER/$REPO_NAME from $TEMPLATE_DIR/ ($FRAMEWORK) ..."
gh repo create "$OWNER/$REPO_NAME" "$VISIBILITY"

WORKDIR="$(mktemp -d)"
cp -r "$MACHINE_DIR/$TEMPLATE_DIR/." "$WORKDIR/"
cd "$WORKDIR"
git init -b main
git add .
git commit -m "New SEO blog from ai-seo-machine template ($FRAMEWORK)"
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
if [[ "$FRAMEWORK" == "nextjs" ]]; then
  echo "  2. Import the repo into Vercel: https://vercel.com/new"
else
  echo "  2. Deploy the static build (dist/) to Cloudflare Pages, Netlify, Vercel or GitHub Pages"
fi
echo "  3. Trigger the first article: gh workflow run 'Daily SEO article' --repo $OWNER/$REPO_NAME"
