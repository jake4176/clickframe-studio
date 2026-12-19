# ClickFrame AI Studio 3.0

Photorealistic AI YouTube (16:9) & Shorts (9:16) thumbnail generator with face reference consistency, localized brush refinement, Vision AI visual readability checks, live YouTube feed simulation, and 12-language global UI (`KO`, `EN`, `JA`, `ZH`, `ZH-TW`, `ES`, `PT`, `FR`, `DE`, `HI`, `ID`, `VI`).

## Live Production
- **Web App:** https://clickframe-studio.onrender.com
- **Terms of Service:** https://clickframe-studio.onrender.com/terms
- **Privacy Policy:** https://clickframe-studio.onrender.com/privacy

## Local Development & Verification
Requires **Node.js 22.13+**.

```bash
# Start local server (defaults to DB=json, mock test mode)
node server.mjs

# Run full hermetic smoke test suite (36 scenarios)
node tests/smoke.mjs

# Run post-deploy SEO & health launch checker
node scripts/verify-launch.mjs https://clickframe-studio.onrender.com
```
