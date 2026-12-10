# Classupload releases

The production Compose service uses a versioned, locally prebuilt image. This separates Docker BuildKit work from the production activation transaction: a failed build leaves the running service and Manager deployment state unchanged. The normal site-deploy health checks and rollback remain enabled.

Current image: `jsaiclass-classupload:release-4461539`
Source commit: `446153934dacaa9a4ad604de45d75496ba0c11e1`

## Build and verify before activation

From an isolated staging checkout of the source commit (not the live checkout), with a fresh test data directory and without production credentials:

```sh
cd classupload
node --check server/server.mjs
CLASSUPLOAD_TEST_UNZIP=1 node --test server/server.test.mjs # requires FFmpeg and Poppler utilities
sudo docker build --progress=plain -t jsaiclass-classupload:release-4461539 .
sudo docker run --rm --network none --entrypoint node jsaiclass-classupload:release-4461539 --check /app/server/server.mjs
sudo docker run --rm --network none --entrypoint ffprobe jsaiclass-classupload:release-4461539 -version
sudo docker run --rm --network none --entrypoint pdfinfo jsaiclass-classupload:release-4461539 -v
```

Verify the image's packaged source and frontend assets against the staged checkout. Use a new immutable release tag for each future application revision; never overwrite an existing release tag. Commit the corresponding image reference and source SHA to `compose.yml` through GitHub after tests. Deploy the resulting full Git commit with the official `site-deploy jsaiclass <full-sha>` runner. Confirm the Manager current commit, local and public application health, and the expected JS/CSS asset URLs. Preserve the previous release image for rollback. The named production data volume is unchanged. A new host needs the verified image built or transferred before deployment.
