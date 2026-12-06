# Build and deployment

Build in an isolated development environment: `npm ci`, `npm test`, `npm run lint`, `npm run build`. Commit the verified `dist/` with the source and lockfile. Production uses only the committed build, via the repository's Docker Compose configuration and explicit `site-deploy` SHA. No GitHub Actions production deployment.

Initial verified build: GitHub Actions run 47693644931, source commit d46fa07ac4e1c73ddb1aec630a95ab23e57a456c; artifact SHA-256 eb11d5b4dd1584381d86afee184247a804aa2afa6516bb062454faabe9ed470e. The temporary build-only workflow is intentionally absent from the release tree.
