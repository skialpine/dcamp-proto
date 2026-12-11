#!/usr/bin/env bash
set -euo pipefail

fixture_dir="$(mktemp -d)"
namespace="dcamp-member-$$"
trusted_ca="/usr/local/share/ca-certificates/$namespace.crt"
namespace_hosts="/etc/netns/$namespace/hosts"

cleanup() {
  local status=$? cleanup_failed=0
  if [[ -e "/run/netns/$namespace" ]]; then
    sudo ip netns delete "$namespace" || cleanup_failed=1
  fi
  if [[ -e "$namespace_hosts" ]]; then
    sudo unlink "$namespace_hosts" || cleanup_failed=1
    sudo rmdir "/etc/netns/$namespace" || cleanup_failed=1
  fi
  if [[ -e "$trusted_ca" ]]; then
    sudo unlink "$trusted_ca" || cleanup_failed=1
    sudo update-ca-certificates >/dev/null || cleanup_failed=1
  fi
  # The inner trap prints fixture.log before the namespace command returns.
  rm -rf -- "${fixture_dir:?}" || cleanup_failed=1
  if (( status != 0 )); then return "$status"; fi
  return "$cleanup_failed"
}
trap cleanup EXIT

openssl req -x509 -newkey rsa:2048 -nodes -days 1 -sha256 \
  -subj "/CN=dcamp smoke fixture CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -keyout "$fixture_dir/ca.key" -out "$fixture_dir/ca.crt"
openssl req -new -newkey rsa:2048 -nodes \
  -subj "/CN=decentespresso.com" \
  -keyout "$fixture_dir/server.key" -out "$fixture_dir/server.csr"
printf '%s\n' \
  'subjectAltName=DNS:decentespresso.com,DNS:fast.decentespresso.com' \
  'extendedKeyUsage=serverAuth' > "$fixture_dir/server.ext"
openssl x509 -req -days 1 -sha256 -CA "$fixture_dir/ca.crt" -CAkey "$fixture_dir/ca.key" \
  -CAcreateserial -extfile "$fixture_dir/server.ext" \
  -in "$fixture_dir/server.csr" -out "$fixture_dir/server.crt"

# These names resolve to fixtures only inside the namespace. Both ends of
# the virtual link stay inside it. A default route lets WebKit detect an
# active connection at startup, but the peer cannot forward packets.
printf '127.0.0.1 localhost decentespresso.com fast.decentespresso.com\n' > "$fixture_dir/hosts"
sudo install -D "$fixture_dir/hosts" "$namespace_hosts"
sudo install -m 644 "$fixture_dir/ca.crt" "$trusted_ca"
sudo update-ca-certificates >/dev/null
sudo ip netns add "$namespace"
sudo ip -n "$namespace" link set lo up
sudo ip -n "$namespace" link add dcamp0 type veth peer name dcamp1
sudo ip -n "$namespace" address add 192.0.2.2/30 dev dcamp0
sudo ip -n "$namespace" link set dcamp0 up
sudo ip -n "$namespace" link set dcamp1 up
sudo ip -n "$namespace" route add default via 192.0.2.1 dev dcamp0
sudo ip netns exec "$namespace" sysctl -qw net.ipv4.ip_unprivileged_port_start=443

sudo ip netns exec "$namespace" runuser -u "$(id -un)" -- env \
  DCAMP_LINUX_TLS_KEY="$fixture_dir/server.key" DCAMP_LINUX_TLS_CERT="$fixture_dir/server.crt" \
  XDG_DATA_HOME="$fixture_dir/data" XDG_CONFIG_HOME="$fixture_dir/config" \
  XDG_CACHE_HOME="$fixture_dir/cache" LC_ALL=C.UTF-8 NO_AT_BRIDGE=0 GTK_A11Y=1 GIO_USE_NETWORK_MONITOR=netlink \
  bash -eu -c '
    log="$2/fixture.log"
    "$1" scripts/smoke-linux-member-fixture.mjs > "$log" 2>&1 &
    fixture_pid=$!
    cleanup_fixture() {
      kill "$fixture_pid" 2>/dev/null || true
      cat "$log"
    }
    trap cleanup_fixture EXIT
    for attempt in {1..15}; do
      kill -0 "$fixture_pid"
      if curl --noproxy "*" -fsS --max-time 1 https://decentespresso.com/health >/dev/null; then
        DCAMP_LINUX_FIXTURE_LOG="$log" \
          xvfb-run -a dbus-run-session -- /usr/bin/python3 scripts/smoke-linux-member.py
        test "$(grep -c "^message id=10 c=21$" "$log")" -ge 3
        exit
      fi
      sleep 0.5
    done
    echo "The isolated HTTPS fixture did not become ready" >&2
    exit 1
  ' dcamp-smoke "$(command -v node)" "$fixture_dir"
