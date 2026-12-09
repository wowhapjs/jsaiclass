# Classupload releases

The production Compose service uses a versioned, locally prebuilt image. This separates Docker BuildKit work from the production activation transaction: a failed build leaves the running service and Manager deployment state unchanged. The normal site-deploy health checks and rollback remain enabled.

Current image: `jsaiclass-classupload:release-39a02bd`
Source commit: `39a02bdc3d71cd6b7f01e13f752ef957ea84ae56`

## Build and verify before activation

From an isolated staging checkout of the source commit (not the live checkout), with a fresh test data directory and without production credentials:

```sh
cd classupload
node --check server/server.mjs
CLASSUPLOAD_TEST_UNZIP=1 node --test server/server.test.mjs
sudo docker build --progress=plain -t jsaiclass-classupload:release-39a02bd .
sudo docker run --rm --network none --entrypoint node jsaiclass-classupload:release-39a02bd --check /app/server/server.mjs
sudo docker run --rm --network none --entrypoint ffprobe jsaiclass-classupload:release-39a02bd -version
```

Verify the image's packaged source and frontend assets against the staged checkout. Use a new immutable release tag for each future application revision; never overwrite an existing release tag. Commit the corresponding image reference and source SHA to `compose.yml` through GitHub after tests. Deploy the resulting full Git commit with the official `site-deploy jsaiclass <full-sha>` runner. Confirm the Manager current commit, local and public application health, and the expected JS/CSS asset URLs. Preserve the previous release image for rollback. The named production data volume is unchanged. A new host needs the verified image built or transferred before deployment.
