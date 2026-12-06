# Dedicated backup service container for Paperless DR & Backup (Workstream 2D)
# Base image: hardened, minimal Alpine Linux
FROM alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc

# Install operational utilities, Node.js runtime, and MongoDB Database Tools
# (provides mongodump and mongorestore; apk verifies package signatures)
ARG MONGODB_TOOLS_VERSION=100.9.4-r5
ARG MINIO_CLIENT_VERSION=0.20240524.090849-r2
RUN apk add --no-cache \
        bash \
        curl \
        ca-certificates \
        tzdata \
        nodejs \
        npm \
        "mongodb-tools=${MONGODB_TOOLS_VERSION}" \
        "minio-client=${MINIO_CLIENT_VERSION}" && \
    test -x /usr/bin/mcli && \
    ln -s /usr/bin/mcli /usr/local/bin/mc && \
    mc --version

# Create dedicated non-root backup user and group (UID 10001, GID 10001)
RUN addgroup -g 10001 -S backup && \
    adduser -u 10001 -S backup -G backup

# Establish strict directory hierarchy required by backup architecture
# /backup/config     - Backup configuration and runtime options
# /backup/spool      - Persistent staging volume for active backup operations
# /backup/manifests  - Backup manifests and inventory metadata
# /backup/logs       - Operational logging output
# /backup/temporary  - Ephemeral intermediate files
RUN mkdir -p /backup/config \
             /backup/spool \
             /backup/manifests \
             /backup/logs \
             /backup/temporary \
             /backup/scripts && \
    chown -R 10001:10001 /backup && \
    chmod -R 750 /backup

COPY --chown=10001:10001 package.json package-lock.json /backup/
COPY --chown=10001:10001 scripts/ /backup/scripts/

USER 10001:10001
WORKDIR /backup

RUN npm ci --omit=dev

# Maintain background container readiness while respecting OS termination signals
ENTRYPOINT ["/bin/sh", "-c"]
CMD ["trap 'exit 0' TERM INT; sleep infinity & wait"]
