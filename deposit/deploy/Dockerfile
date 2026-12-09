# The release image: the binary deploy.sh builds, on distroless static, as
# the nonroot user. Built on the machine itself, so no registry holds it.
FROM gcr.io/distroless/static-debian12:nonroot
COPY deposit /deposit
USER nonroot
ENTRYPOINT ["/deposit"]
CMD ["serve"]
