FROM node:22.14.0-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY website-live-wall/ ./

EXPOSE 10000
CMD ["sh", "-c", "HOST=0.0.0.0 exec python3 server.py"]
