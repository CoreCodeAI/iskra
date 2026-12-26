# The Creation Studio at canvas.<SITE_DOMAIN>. CoreCodeAI/corecode-canvas builds it with
# STUDIO_SITE=iskra and publishes the static files as a scratch image holding /canvas
# (derouter/canvas-iskra); the image is copied unchanged to this registry. This pins one
# release by digest and serves it with the Caddyfile beside this file. To release a new
# studio, copy the image its main run published and replace the tag and digest here.
FROM europe-north1-docker.pkg.dev/alphafox-506201/iskra/canvas:v1.1.0-9ed3cc92@sha256:db6c7b3cfc0d7451af831ffa4a8c5e00dd2a1b4e4d074344259ca89c0433651b AS files

# 2.10 answers a precompressed file with 206 Partial Content even without a Range
# request; 2.11 answers 200.
FROM caddy:2.11-alpine
COPY --from=files /canvas /srv/canvas
COPY Caddyfile /etc/caddy/Caddyfile
