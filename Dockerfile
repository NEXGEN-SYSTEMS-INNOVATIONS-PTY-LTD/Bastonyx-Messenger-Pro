# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Build isolated Bastonyx Messenger Web PWA bundle (dist/)
# ==============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Optional public runtime build arguments (pass via --build-arg or CI vars)
ARG VITE_TURN_URLS=""
ARG VITE_TURN_USERNAME=""
ARG VITE_TURN_CREDENTIAL=""
ARG VITE_APP_ORIGIN=""
ARG VITE_PRIVACY_POLICY_URL="/privacy-policy.html"
ARG VITE_ACCOUNT_DELETION_URL="/delete-account.html"
ARG VITE_TERMS_URL="/terms.html"
ARG VITE_ANDROID_APK_URL=""
ARG VITE_ANDROID_APK_SHA256=""

ENV VITE_TURN_URLS=${VITE_TURN_URLS} \
    VITE_TURN_USERNAME=${VITE_TURN_USERNAME} \
    VITE_TURN_CREDENTIAL=${VITE_TURN_CREDENTIAL} \
    VITE_APP_ORIGIN=${VITE_APP_ORIGIN} \
    VITE_PRIVACY_POLICY_URL=${VITE_PRIVACY_POLICY_URL} \
    VITE_ACCOUNT_DELETION_URL=${VITE_ACCOUNT_DELETION_URL} \
    VITE_TERMS_URL=${VITE_TERMS_URL} \
    VITE_ANDROID_APK_URL=${VITE_ANDROID_APK_URL} \
    VITE_ANDROID_APK_SHA256=${VITE_ANDROID_APK_SHA256}

# Copy package manifests first for better Docker layer caching
COPY package.json package-lock.json* ./

# Install dependencies cleanly (supports repos with or without package-lock.json)
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

# Copy web source files (android/, .env*, secrets excluded via .dockerignore)
COPY . .

# Compile & verify the isolated Web PWA production bundle into /app/dist
RUN npm run build:web

# ==============================================================================
# Stage 2: Minimal hardened Nginx server for static SPA + PWA assets
# ==============================================================================
FROM nginx:1.27-alpine AS runtime

# Default container port (automatically overridden by Cloud Run / PaaS $PORT)
ENV PORT=8080 \
    NGINX_ENVSUBST_FILTER=^PORT$

# Remove default Nginx site config and install Bastonyx template
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

# Copy only the verified static web build output (no source maps or Android kits)
COPY --from=builder /app/dist /usr/share/nginx/html

# Ensure readable permissions for static assets
RUN chmod -R a+rX /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/" > /dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
