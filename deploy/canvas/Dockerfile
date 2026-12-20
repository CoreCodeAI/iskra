# The Creation Studio at canvas.<SITE_DOMAIN>. CoreCodeAI/iskra-canvas publishes its
# built static files as a scratch image holding /canvas; this pins one release by
# digest and serves it with the Caddyfile beside this file. To release a new studio,
# replace the tag and digest with the ones its main run published.
FROM europe-north1-docker.pkg.dev/alphafox-506201/iskra/canvas:v1.0.0-642ff880@sha256:728c8728bd42523a4ae0fb410c4bbadbc55444e1df4f041051a76b45912edc70 AS files

# 2.10 answers a precompressed file with 206 Partial Content even without a Range
# request; 2.11 answers 200.
FROM caddy:2.11-alpine
COPY --from=files /canvas /srv/canvas
COPY Caddyfile /etc/caddy/Caddyfile
