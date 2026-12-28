# syntax=docker/dockerfile:1
# 本番用のイメージ。SPA をビルドし、API と同じ配信元から提供する

FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @diary/web

FROM node:26-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts --workspace @diary/server --include-workspace-root=false

# 音声入力(051、ADR-0028): whisper.cpp の whisper-cli とモデルをビルドの段階で取得する。
# タグ(注釈付きタグのオブジェクト 00c1630…)と、その指すコミット(96ec4d9…)、モデルの SHA-256 を確かめ、一致しなければビルドを止める。実行の段階には whisper-cli とモデルだけを写す
FROM node:26-slim AS whisper
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake git curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 --branch v1.9.6 https://github.com/ggml-org/whisper.cpp.git . \
 && test "$(git rev-parse v1.9.6)" = "00c1630c14fc8fc187aa4c5ae3975d81ac2e6517" \
 && test "$(git rev-parse HEAD)" = "96ec4d9823e9d0211944172da35f9f29134af990"
# イメージは本番の Mac の上でビルドし、同じ Mac で動かすため GGML_NATIVE=ON(ADR-0012)。OpenMP を使わないので libgomp は要らない
RUN cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_OPENMP=OFF \
      -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF -DGGML_NATIVE=ON \
 && cmake --build build --config Release -j --target whisper-cli
RUN curl -fsSL -o /ggml-large-v3-turbo-q5_0.bin \
      https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin \
 && echo "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2  /ggml-large-v3-turbo-q5_0.bin" | sha256sum -c -

FROM node:26-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json ./
COPY packages/shared packages/shared
COPY apps/server/package.json apps/server/
COPY apps/server/src apps/server/src
COPY apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=whisper /src/build/bin/whisper-cli /opt/whisper/whisper-cli
COPY --from=whisper /ggml-large-v3-turbo-q5_0.bin /opt/whisper/ggml-large-v3-turbo-q5_0.bin
ENV WHISPER_CLI_PATH=/opt/whisper/whisper-cli WHISPER_MODEL_PATH=/opt/whisper/ggml-large-v3-turbo-q5_0.bin
USER node
EXPOSE 3000
# マイグレーションはデプロイ時に `node apps/server/src/platform/db/migrate.ts` で別途実行する
CMD ["node", "apps/server/src/server.ts"]
