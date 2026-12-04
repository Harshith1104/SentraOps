#!/usr/bin/env bash
set -euo pipefail

runtime="${SENTRAOPS_DATA_DIR:-$HOME/sentraops-runtime}"
mongo_version="8.0.23"
redis_version="7.4.9"
mongo_name="mongodb-linux-x86_64-ubuntu2204-$mongo_version"
mongo="$runtime/$mongo_name/bin/mongod"
redis="$runtime/redis/redis-$redis_version/src/redis-server"

if [[ "$(uname -m)" != x86_64 ]]; then
  printf '%s\n' "Use Ubuntu 22.04 x86-64 WSL for this bootstrap."
  exit 1
fi
if [[ ! -x "$mongo" || ! -x "$redis" ]]; then
  for tool in curl tar; do
    command -v "$tool" >/dev/null || { printf 'Install %s in the WSL distribution.\n' "$tool"; exit 1; }
  done
fi
if [[ ! -x "$redis" ]] && ! (command -v make >/dev/null && command -v cc >/dev/null); then
  printf '%s\n' "Install build-essential in the WSL distribution to build Redis."
  exit 1
fi
mkdir -p "$runtime/data" "$runtime/redis"
if [[ ! -x "$mongo" ]]; then
  curl --fail --location "https://fastdl.mongodb.org/linux/$mongo_name.tgz" -o "$runtime/mongo.tgz"
  tar -xzf "$runtime/mongo.tgz" -C "$runtime"
fi
if [[ ! -x "$redis" ]]; then
  curl --fail --location "https://download.redis.io/releases/redis-$redis_version.tar.gz" -o "$runtime/redis/redis.tgz"
  tar -xzf "$runtime/redis/redis.tgz" -C "$runtime/redis"
  make -C "$runtime/redis/redis-$redis_version" -j 4 MALLOC=libc OPT=-O2
fi
if ! (echo > /dev/tcp/127.0.0.1/27017) 2>/dev/null; then
  "$mongo" --bind_ip 127.0.0.1 --dbpath "$runtime/data" --logpath "$runtime/mongo.log" --fork
fi
if ! (echo > /dev/tcp/127.0.0.1/6379) 2>/dev/null; then
  "$redis" --bind 127.0.0.1 --dir "$runtime/redis" --daemonize yes --appendonly yes --maxmemory-policy noeviction
fi
printf '%s\n' "MongoDB and Redis are listening on loopback."
