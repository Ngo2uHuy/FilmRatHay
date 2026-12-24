#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
export RUSTUP_TOOLCHAIN=stable

# Pin the official Trunk release and verify it before execution.
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    trunk_target=x86_64-unknown-linux-musl
    trunk_sha=8c2ace46d7aac385096fee7e6905047a6b449b7917031f2b91e9a1caf437b827
    ;;
  Linux-aarch64)
    trunk_target=aarch64-unknown-linux-musl
    trunk_sha=019e6cf750622bdf6c3e56da1d0913ac63cf0a303a532aa46ad9d61c1b9252a0
    ;;
  *)
    echo 'Vercel build requires Linux x86_64 or aarch64. Use npm run build locally.' >&2
    exit 1
    ;;
esac

build_tmp="$(mktemp -d)"
trap 'rm -f -- "$build_tmp/rustup.sh" "$build_tmp/trunk.tar.gz"; rmdir -- "$build_tmp"' EXIT

if ! command -v rustup >/dev/null 2>&1; then
  curl --fail --silent --show-error --location --retry 3 \
    --proto '=https' --tlsv1.2 https://sh.rustup.rs -o "$build_tmp/rustup.sh"
  sh "$build_tmp/rustup.sh" -y --profile minimal --default-toolchain stable --no-modify-path
fi
rustup toolchain install stable --profile minimal --no-self-update
rustup target add wasm32-unknown-unknown --toolchain stable

curl --fail --silent --show-error --location --retry 3 --proto '=https' --tlsv1.2 \
  "https://github.com/trunk-rs/trunk/releases/download/v0.22.3/trunk-$trunk_target.tar.gz" \
  -o "$build_tmp/trunk.tar.gz"
printf '%s  %s\n' "$trunk_sha" "$build_tmp/trunk.tar.gz" | sha256sum --check --status
mkdir -p .tools
tar -xzf "$build_tmp/trunk.tar.gz" -C .tools trunk

npm run build
