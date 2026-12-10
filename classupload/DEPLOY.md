# Classupload releases

The production Compose service uses a versioned, locally prebuilt image. This separates Docker BuildKit work from the production activation transaction: a failed build leaves the running service and Manager deployment state unchanged. The normal site-deploy health checks and rollback remain enabled.

Current image: `jsaiclass-classupload:release-f4c0ae0`
Source commit: `f4c0ae075f5dfc67b13ab886d3bd560acd0e7ecd`

## Build and verify before activation

From an isolated staging checkout of the source commit (not the live checkout), with a fresh test data directory and without production credentials:

```sh
cd classupload
node --check server/server.mjs
CLASSUPLOAD_TEST_UNZIP=1 node --test server/server.test.mjs # requires FFmpeg and Poppler utilities
sudo docker build --progress=plain -t jsaiclass-classupload:release-f4c0ae0 .
sudo docker run --rm --network none --entrypoint node jsaiclass-classupload:release-f4c0ae0 --check /app/server/server.mjs
sudo docker run --rm --network none --entrypoint ffprobe jsaiclass-classupload:release-f4c0ae0 -version
sudo docker run --rm --network none --entrypoint pdfinfo jsaiclass-classupload:release-f4c0ae0 -v
```

Verify the image's packaged source and frontend assets against the staged checkout. Use a new immutable release tag for each future application revision; never overwrite an existing release tag. Commit the corresponding image reference and source SHA to `compose.yml` through GitHub after tests. Deploy the resulting full Git commit with the official `site-deploy jsaiclass <full-sha>` runner. Confirm the Manager current commit, local and public application health, and the expected JS/CSS asset URLs. Preserve the previous release image for rollback. The named production data volume is unchanged. A new host needs the verified image built or transferred before deployment.

## Prompt and recommendation release

Source verification: GitHub Actions run 48670342620 (API regression tests, TypeScript check, frontend build). Text-only submissions store exact UTF-8 bodies (maximum 20,000 UTF-16 code units / 80 KiB) and are included in ZIP downloads as .txt. Recommendations are stored per project and verified Google UID, with one active selection, no self-votes, and atomic writes in the existing data volume. The user can replace or cancel their own recommendation. No production data is migrated or removed. The build-only feature-branch workflow is not included in the production tree.

## Lecturer recommendation ranking

Verification: GitHub Actions run 48674358040. The existing persistent recommendation files are indexed at startup, with atomic updates and immediate notification. Authenticated lecturer responses include valid per-work totals, including zero; student responses retain private selected-star status only. Most Stars is the default lecturer project sort; ties use newest submission first. Works with the highest positive vote total receive Top. No storage migration or data deletion is required.
