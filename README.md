# Untorra

Static web edition of Untorra 1.0.0. Serve this directory over HTTP to play locally.

After changing assets, run `node tools/asset-sizes.mjs` with Node.js 20+ and commit
the regenerated `asset-sizes.js`. Bump its query version in `index.html` to refresh cached copies.

The loader counts unique startup assets in decimal MB (1 MB = 1,000,000 bytes),
including assets read from cache. Ending videos load separately during play.
