# =============================================================================
# Oche — Darts scorer PWA
# Static SPA served by nginx. No build step: the /public folder is shipped as is.
# HTTP  on 8080 (localhost: PWA/offline works because localhost is a secure context)
# HTTPS on 8443 with a self-signed cert generated at first start (needed for the
#        service worker / "Install app" when you open the app from a phone on your LAN)
# =============================================================================
FROM nginx:1.27-alpine

# openssl is used by the entrypoint script to create the self-signed certificate
RUN apk add --no-cache openssl

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/10-selfsigned-cert.sh /docker-entrypoint.d/10-selfsigned-cert.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/10-selfsigned-cert.sh \
 && chmod +x /docker-entrypoint.d/10-selfsigned-cert.sh

COPY public/ /usr/share/nginx/html/

EXPOSE 8080 8443

HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
