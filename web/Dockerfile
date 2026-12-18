# DreamSuite web edition image (docs/WEB-EDITION.md). Built from the repository root:
#   docker build -f web/Dockerfile -t dreamsuite-web .
# Stage 1 builds the shared Rust core as a Node.js add-on; stage 2 is Debian slim with Node.js 26 LTS (downloaded from
# nodejs.org and checked against its published SHA-256), Git, the app's pages, the Harness Kit and the server, run as
# an unprivileged user. Data (vaults, Missions) lives in the /var/lib/dreamsuite volume.

# Base images from Docker Hub; a mirror can be given with --build-arg (for example public.ecr.aws/docker/library/...).
ARG RUST_IMAGE=rust:1.97-bookworm
ARG RUNTIME_IMAGE=debian:bookworm-slim

FROM ${RUST_IMAGE} AS core
WORKDIR /src
COPY src-tauri/ src-tauri/
COPY ui/ ui/
COPY tools/ tools/
COPY docs/RELEASE-CORE.md docs/RELEASE-CORE.md
COPY kit/ kit/
RUN cargo build --release -p dreamsuite-napi --manifest-path src-tauri/Cargo.toml

FROM ${RUNTIME_IMAGE}
ARG NODE_VERSION=26.15.1
ARG NODE_SHA256_AMD64=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae
ARG NODE_SHA256_ARM64=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl xz-utils git libatomic1; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in amd64) n=x64; sum="$NODE_SHA256_AMD64";; arm64) n=arm64; sum="$NODE_SHA256_ARM64";; *) echo "unsupported: $arch"; exit 1;; esac; \
    f="node-v${NODE_VERSION}-linux-${n}.tar.xz"; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/${f}"; \
    echo "${sum}  ${f}" | sha256sum -c -; \
    tar -xJf "$f" -C /usr/local --strip-components=1 --no-same-owner; \
    rm "$f"; \
    apt-get purge -y curl xz-utils; apt-get autoremove -y; rm -rf /var/lib/apt/lists/*; \
    useradd --system --uid 10001 --create-home --home-dir /home/dreamsuite dreamsuite; \
    mkdir -p /var/lib/dreamsuite && chown dreamsuite:dreamsuite /var/lib/dreamsuite && chmod 700 /var/lib/dreamsuite
WORKDIR /app
COPY ui/ ui/
COPY kit/ kit/
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci --omit=dev --no-audit --no-fund
COPY web/server/ web/server/
COPY web/public/ web/public/
COPY --from=core /src/src-tauri/target/release/libdreamsuite_napi.so web/server/native/dreamsuite.node
ENV NODE_ENV=production DREAMSUITE_DATA=/var/lib/dreamsuite PORT=8080
USER dreamsuite
VOLUME /var/lib/dreamsuite
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "web/server/server.mjs"]
