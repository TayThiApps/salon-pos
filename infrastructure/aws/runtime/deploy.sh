#!/usr/bin/env bash
# deploy.sh - Salon POS runtime on the EC2 instance. Run ON THE INSTANCE, as root, from /data/deploy.
#
#   sudo ./deploy.sh preflight                 read-only checks
#   sudo ./deploy.sh init <hostname>           fetch pinned Supabase, generate keys, install config (staging TLS)
#   sudo ./deploy.sh show-public               print the public hostname and PUBLISHABLE key (needed to build the image)
#   sudo ./deploy.sh receive-image [--sha256 HEX]   receive the image streamed from the Mac, load it
#   sudo ./deploy.sh render-env                write /data/secrets/salon-pos.env
#   sudo ./deploy.sh up                        start the stack (project "supabase")
#   sudo ./deploy.sh migrate                   apply supabase/migrations once, in order
#   sudo ./deploy.sh demo-user [email]         create ONE confirmed demo account (password stays on the instance)
#   sudo ./deploy.sh verify                    read-only verification checklist
#   sudo ./deploy.sh tls status|staging|production [--yes]
#   sudo ./deploy.sh status
#
# Rules this script follows:
#   * Every secret is generated here, on the instance, by the official Supabase scripts. Nothing is passed in.
#   * Secrets exist only under /data/secrets (dir 700, files 600). /data/supabase/.env is a symlink into it.
#   * No secret is printed, logged, or put on a command line by this script. (The official add-new-auth-keys.sh
#     passes JWT_SECRET to `node` as an argument for about a second; see "Known limits" below.)
#   * Nothing is deleted. Files that would be replaced are first copied to *.prev-<timestamp>.
#   * ADMIN_PASSWORD is never written. Public sign-up, phone sign-up and anonymous users are off. No SMTP.
#
# Delivery (from the Mac, no secrets in the payload; see the project README for the full command):
#   tar czf - runtime files + supabase/migrations  ->  base64  ->  aws ssm send-command  ->  /data/deploy
#
# Differences from the validated local rehearsal (rehearsal/docker-compose.salon.yml, rehearsal/Caddyfile):
#   1. Caddy image pinned to 2.11.9 (rehearsal used caddy:2).
#   2. Port 443/udp is not published and HTTP/3 is switched off (the security group allows TCP only).
#   3. Caddy data/config are bind mounts under /data/caddy (rehearsal: named volumes), so certificates persist.
#   4. Caddyfile global block with `acme_ca {$ACME_CA}`; staging by default, production by `tls production --yes`.
#   5. Supabase .env lives in /data/secrets/supabase.env (rehearsal: inside the stack directory).
#   6. COMPOSE_FILE layers only docker-compose.salon.yml (no rehearsal-only override).
#
# Known limits:
#   * Official add-new-auth-keys.sh runs `node -e ... "$jwt_secret"` (inside a node:26-alpine container, because
#     the host has no node). The secret is visible in the process list of this single-tenant host for ~1 s.
#   * Caddy with an explicit acme_ca does not fall back to ZeroSSL.
set -euo pipefail
umask 022

SUPABASE_REF="self-hosted/v0.8.6"
SUPABASE_REPO="https://github.com/supabase/supabase"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="/data/deploy"
SRC_DIR="/data/src/supabase"
PROJ="/data/supabase"
SECRETS="/data/secrets"
SB_ENV="$SECRETS/supabase.env"
APP_ENV="$SECRETS/salon-pos.env"
KEYGEN="$SECRETS/keygen"
DEMO_CRED="$SECRETS/demo-credentials.txt"
IMAGE="salon-pos:prod"
GW="http://127.0.0.1:8000"
STAGING_CA="https://acme-staging-v02.api.letsencrypt.org/directory"
PROD_CA="https://acme-v02.api.letsencrypt.org/directory"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

die()  { echo "ERROR: $*" >&2; exit 1; }
info() { echo "  $*"; }
need_root() { [ "$(id -u)" -eq 0 ] || die "run with sudo"; }
dc()   { (cd "$PROJ" && docker compose "$@"); }
psql_q() { docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -Atq "$@"; }

PASS=0; FAIL=0
pass() { echo "  PASS  $1"; PASS=$((PASS+1)); }
fail() { echo "  FAIL  $1${2:+ ($2)}"; FAIL=$((FAIL+1)); }
check() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1" "expected '$2', got '$3'"; fi; }
summary() { echo; echo "Result: $PASS passed, $FAIL failed."; [ "$FAIL" -eq 0 ]; }

# ---- env file helpers (non-secret values only for env_set) -------------------------------------------------------
env_get() { grep -m1 "^$1=" "$SB_ENV" 2>/dev/null | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true; }
env_set() { # env_set KEY VALUE   -- VALUE must not be a secret
  local k="$1" v="$2" tmp
  tmp="$(umask 077; mktemp "$SECRETS/.env.XXXXXX")"
  if grep -q "^${k}=" "$SB_ENV"; then
    awk -v k="$k" -v v="$v" 'BEGIN{FS=OFS="="} $1==k{print k"="v; next} {print}' "$SB_ENV" > "$tmp"
  else
    cat "$SB_ENV" > "$tmp"; printf '%s=%s\n' "$k" "$v" >> "$tmp"
  fi
  chmod 600 "$tmp"; mv "$tmp" "$SB_ENV"
}
install_file() { # install_file SRC DEST MODE : keeps the old file as DEST.prev-<stamp> when it differs
  local src="$1" dest="$2" mode="$3"
  [ -f "$src" ] || die "missing $src"
  mkdir -p "$(dirname "$dest")"
  if [ -f "$dest" ] && ! cmp -s "$src" "$dest"; then cp -p "$dest" "$dest.prev-$STAMP"; fi
  install -m "$mode" "$src" "$dest"
}
listeners_outside_policy() { # stdin: local addresses from `ss`; prints those that are neither loopback nor port 80/443
  local a p ip
  while read -r a; do
    p="${a##*:}"; ip="${a%:*}"
    if [[ "$ip" == 127.* || "$ip" == "[::1]" ]]; then continue; fi
    if [ "$p" = 80 ] || [ "$p" = 443 ]; then continue; fi
    echo "$a"
  done
}
valid_host() { [[ "$1" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] && [ "${#1}" -le 100 ]; }
host() { env_get PROXY_DOMAIN; }

# ---- preflight ---------------------------------------------------------------------------------------------------
cmd_preflight() {
  need_root
  echo "== preflight (read-only)"
  for t in docker git curl jq nc openssl awk sha256sum ss; do command -v "$t" >/dev/null && pass "tool: $t" || fail "tool: $t missing"; done
  docker info >/dev/null 2>&1 && pass "docker daemon reachable" || fail "docker daemon not reachable"
  docker compose version >/dev/null 2>&1 && pass "docker compose plugin" || fail "docker compose plugin missing"
  mountpoint -q /data && pass "/data is a mount point" || fail "/data is not mounted"
  [ -f /var/lib/salon-pos-bootstrap.done ] && pass "host bootstrap marker present" || fail "bootstrap marker missing"
  check "/data/secrets mode" 700 "$(stat -c %a "$SECRETS" 2>/dev/null || echo none)"
  for f in docker-compose.salon.yml Caddyfile deploy.sh; do [ -f "$HERE/$f" ] && pass "bundle: $f" || fail "bundle: $f missing in $HERE"; done
  local n; n="$(ls "$DEPLOY_DIR"/migrations/*.sql 2>/dev/null | wc -l | tr -d ' ')"
  check "migration files in $DEPLOY_DIR/migrations" 2 "$n"
  local free; free="$(df -BG --output=avail /data | tail -1 | tr -dc '0-9')"
  [ "${free:-0}" -ge 5 ] && pass "free space on /data: ${free} GiB" || fail "free space on /data" "${free:-?} GiB"
  for u in https://github.com https://registry-1.docker.io/v2/ https://acme-staging-v02.api.letsencrypt.org/directory; do
    c="$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$u" || true)"
    [ "$c" != "000" ] && pass "outbound HTTPS: $u ($c)" || fail "outbound HTTPS: $u unreachable"
  done
  local busy; busy="$(ss -H -ltn 2>/dev/null | awk '{print $4}' | grep -E ':(80|443)$' || true)"
  if [ -z "$busy" ] || docker ps --format '{{.Names}}' 2>/dev/null | grep -qx supabase-caddy; then pass "ports 80/443 free or held by our Caddy"; else fail "ports 80/443 already in use"; fi
  summary
}

# ---- init --------------------------------------------------------------------------------------------------------
gen_secrets() {
  echo "== generating keys and passwords on this instance (official Supabase scripts)"
  mkdir -p "$KEYGEN"; chmod 700 "$KEYGEN"
  [ ! -e "$KEYGEN/.env" ] || die "$KEYGEN/.env is left over from an interrupted run. Inspect it, move it aside yourself, then re-run."
  ( umask 077; cp "$PROJ/.env.example" "$KEYGEN/.env"; cp "$PROJ/docker-compose.yml" "$KEYGEN/docker-compose.yml" )
  # stdout carries the generated secrets, so it goes to /dev/null. Only stderr (tool errors) remains visible.
  ( cd "$KEYGEN" && umask 077 \
    && sh "$PROJ/utils/generate-keys.sh" --update-env >/dev/null \
    && sh "$PROJ/utils/add-new-auth-keys.sh" --update-env >/dev/null ) \
    || die "key generation failed. Nothing was moved. Inspect $KEYGEN manually (it contains partial secrets, mode 700)."
  local k v ex
  for k in JWT_SECRET ANON_KEY SERVICE_ROLE_KEY POSTGRES_PASSWORD DASHBOARD_PASSWORD SECRET_KEY_BASE VAULT_ENC_KEY PG_META_CRYPTO_KEY \
           SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY ANON_KEY_ASYMMETRIC SERVICE_ROLE_KEY_ASYMMETRIC JWT_KEYS JWT_JWKS; do
    v="$(grep -m1 "^$k=" "$KEYGEN/.env" | cut -d= -f2- || true)"
    ex="$(grep -m1 "^$k=" "$PROJ/.env.example" | cut -d= -f2- || true)"
    { [ -n "$v" ] && [ "$v" != "$ex" ]; } || die "$k was not generated (empty or still the example value). Nothing was moved."
  done
  for p in GOTRUE_JWT_KEYS API_JWT_JWKS JWT_JWKS SUPABASE_JWKS; do
    grep -q "^[ ]*${p}:" "$KEYGEN/docker-compose.yml" || die "docker-compose.yml was not updated for $p. Nothing was moved."
  done
  [ -f "$PROJ/docker-compose.yml.upstream" ] || cp -p "$PROJ/docker-compose.yml" "$PROJ/docker-compose.yml.upstream"
  cp "$KEYGEN/docker-compose.yml" "$PROJ/docker-compose.yml"
  mv "$KEYGEN/.env" "$SB_ENV"; chmod 600 "$SB_ENV"
  info "keys generated; real env file: $SB_ENV (mode 600). Intermediate .env.old* stay in $KEYGEN (mode 700)."
}

cmd_init() {
  need_root
  local hostname="${1:-}"
  [ -n "$hostname" ] || die "usage: deploy.sh init <hostname>   e.g. 203-0-113-10.sslip.io"
  valid_host "$hostname" || die "invalid hostname '$hostname'"
  command -v docker >/dev/null && mountpoint -q /data || die "run preflight first (docker or /data missing)"
  [ -f "$HERE/docker-compose.salon.yml" ] && [ -f "$HERE/Caddyfile" ] || die "bundle files missing in $HERE"
  mkdir -p /data/src "$PROJ" /data/caddy/data /data/caddy/config
  mkdir -p "$SECRETS"; chmod 700 "$SECRETS"

  echo "== Supabase $SUPABASE_REF (pinned)"
  if [ ! -f "$PROJ/docker-compose.yml" ]; then
    [ -z "$(ls -A "$PROJ")" ] || die "$PROJ is not empty but has no docker-compose.yml. Refusing to overwrite."
    if [ ! -d "$SRC_DIR/.git" ]; then
      git clone --filter=blob:none --no-checkout --depth=1 --quiet --branch "$SUPABASE_REF" "$SUPABASE_REPO" "$SRC_DIR"
      (cd "$SRC_DIR" && git sparse-checkout init --cone && git sparse-checkout set docker && git checkout --quiet "$SUPABASE_REF")
    fi
    [ -f "$SRC_DIR/docker/docker-compose.yml" ] || die "unexpected Supabase checkout in $SRC_DIR"
    cp -a "$SRC_DIR/docker/." "$PROJ/"
    { echo "ref=$SUPABASE_REF"; echo "commit=$(git -C "$SRC_DIR" rev-parse HEAD)"; } > "$PROJ/.supabase-ref"
    info "installed official docker/ files; $(cat "$PROJ/.supabase-ref" | tr '\n' ' ')"
  else
    info "project directory already present: $(tr '\n' ' ' < "$PROJ/.supabase-ref" 2>/dev/null || echo unknown)"
  fi

  echo "== installing runtime configuration"
  install_file "$HERE/docker-compose.salon.yml" "$PROJ/docker-compose.salon.yml" 644
  install_file "$HERE/Caddyfile" "$PROJ/salon-aws/caddy/Caddyfile" 644

  if [ -f "$SB_ENV" ]; then info "secrets already generated: keeping $SB_ENV"; else gen_secrets; fi

  if [ -L "$PROJ/.env" ]; then
    [ "$(readlink "$PROJ/.env")" = "$SB_ENV" ] || die "$PROJ/.env links elsewhere"
  elif [ -e "$PROJ/.env" ]; then
    die "$PROJ/.env is a regular file; secrets must stay under $SECRETS. Move it aside yourself."
  else
    ln -s "$SB_ENV" "$PROJ/.env"
  fi

  echo "== public configuration for $hostname"
  # The hostname is baked into the browser bundle, so it is locked on first use.
  local lock="$PROJ/.deploy-hostname"
  if [ -f "$lock" ]; then
    [ "$(cat "$lock")" = "$hostname" ] || die "hostname is locked to '$(cat "$lock")'. Changing it requires rebuilding the image; refusing."
  else
    printf '%s\n' "$hostname" > "$lock"
  fi
  env_set PROXY_DOMAIN "$hostname"
  env_set SUPABASE_PUBLIC_URL "https://$hostname"
  env_set API_EXTERNAL_URL "https://$hostname/auth/v1"
  env_set SITE_URL "https://$hostname"
  env_set DISABLE_SIGNUP true
  env_set ENABLE_PHONE_SIGNUP false
  env_set ENABLE_ANONYMOUS_USERS false
  env_set COMPOSE_FILE "docker-compose.yml:docker-compose.salon.yml"
  env_set SALON_IMAGE "$IMAGE"
  env_set SALON_ENV_FILE "$APP_ENV"
  [ -n "$(env_get ACME_CA)" ] || env_set ACME_CA "$STAGING_CA"
  echo
  echo "init done. TLS mode: $( [ "$(env_get ACME_CA)" = "$PROD_CA" ] && echo production || echo staging )."
  echo "Next: sudo $0 show-public   (build the image on the Mac), then receive-image, render-env, up, migrate."
}

cmd_show_public() {
  need_root; [ -f "$SB_ENV" ] || die "run init first"
  echo "HOSTNAME=$(host)"
  echo "VITE_SUPABASE_URL=https://$(host)"
  echo "VITE_SUPABASE_PUBLISHABLE_KEY=$(env_get SUPABASE_PUBLISHABLE_KEY)"   # public by design: it ships in the browser bundle
}

# ---- image from the Mac ------------------------------------------------------------------------------------------
cmd_receive_image() {
  need_root
  local want=""
  if [ "${1:-}" = "--sha256" ]; then want="${2:-}"; [[ "$want" =~ ^[0-9a-f]{64}$ ]] || die "--sha256 needs 64 hex characters"; fi
  local dir="$DEPLOY_DIR/incoming" f; f="$dir/salon-pos-prod.tar.gz"
  mkdir -p "$dir"
  [ ! -e "$f" ] || die "$f exists. Move it aside yourself (nothing is deleted automatically)."
  echo "Listening on 127.0.0.1:9000. Start the SSM port forward and send the image from the Mac now (Ctrl-C to abort)."
  # Waits indefinitely for the connection; once connected, 30 s of silence ends the transfer. The sha256 and
  # gzip checks below catch a truncated stream.
  nc -l -w 30 127.0.0.1 9000 > "$f"
  [ -s "$f" ] || die "nothing received"
  info "received $(stat -c %s "$f") bytes; sha256 $(sha256sum "$f" | cut -d' ' -f1)"
  if [ -n "$want" ]; then [ "$(sha256sum "$f" | cut -d' ' -f1)" = "$want" ] || die "sha256 mismatch. Image NOT loaded."; info "sha256 matches"; fi
  gzip -t "$f" || die "corrupt gzip stream. Image NOT loaded."
  local out; out="$(gunzip -c "$f" | docker load)"
  echo "$out" | grep -q "Loaded image: $IMAGE" || die "archive did not contain $IMAGE (got: $out)"
  check "image architecture is amd64" amd64 "$(docker image inspect "$IMAGE" --format '{{.Architecture}}')"
  check "image OS is linux" linux "$(docker image inspect "$IMAGE" --format '{{.Os}}')"
  local leak
  leak="$( { docker image inspect "$IMAGE" --format '{{json .Config.Env}}'; docker history --no-trunc "$IMAGE"; } | grep -ciE 'SERVICE_ROLE|sb_secret_|ADMIN_PASSWORD|SUPABASE_SECRET' || true)"
  check "no secret names in image env/history" 0 "$leak"
  info "archive kept at $f (remove it yourself when no longer needed)"
  summary
}

# ---- app env ----------------------------------------------------------------------------------------------------
cmd_render_env() {
  need_root; [ -f "$SB_ENV" ] || die "run init first"
  local pub sec tmp
  pub="$(env_get SUPABASE_PUBLISHABLE_KEY)"; sec="$(env_get SUPABASE_SECRET_KEY)"
  { [ -n "$pub" ] && [ -n "$sec" ]; } || die "publishable/secret key missing in $SB_ENV"
  tmp="$(umask 077; mktemp "$SECRETS/.salon-pos.env.XXXXXX")"
  { printf 'SUPABASE_URL=http://api-gw:8000\n'
    printf 'SUPABASE_PUBLISHABLE_KEY=%s\n' "$pub"
    printf 'SUPABASE_SERVICE_ROLE_KEY=%s\n' "$sec"
    printf 'HOST=0.0.0.0\nPORT=3000\n'; } > "$tmp"
  chmod 600 "$tmp"
  if [ -f "$APP_ENV" ] && cmp -s "$tmp" "$APP_ENV"; then rm -f "$tmp"; info "$APP_ENV unchanged"
  else
    [ ! -f "$APP_ENV" ] || { cp -p "$APP_ENV" "$APP_ENV.prev-$STAMP"; }
    mv "$tmp" "$APP_ENV"; info "wrote $APP_ENV (mode 600)"
  fi
  ! grep -q '^ADMIN_PASSWORD=' "$APP_ENV" || die "ADMIN_PASSWORD must never be set"
}

# ---- stack -------------------------------------------------------------------------------------------------------
cmd_up() {
  need_root
  [ -f "$SB_ENV" ] && [ -L "$PROJ/.env" ] || die "run init first"
  [ -f "$APP_ENV" ] || die "run render-env first"
  docker image inspect "$IMAGE" >/dev/null 2>&1 || die "image $IMAGE not loaded: run receive-image first"
  [ -n "$(host)" ] && [ "$(host)" != localhost ] || die "hostname not set"
  dc config --quiet || die "compose configuration is invalid"
  local ports expected
  ports="$(dc config --format json | jq -r '.services | to_entries[] | .key as $n | (.value.ports // [])[] | "\($n) \(.host_ip // "")|\(.published)|\(.target)|\(.protocol)"' | sort)"
  expected="$(printf '%s\n' 'api-gw 127.0.0.1|8000|8000|tcp' 'caddy |443|443|tcp' 'caddy |80|80|tcp' | sort)"
  [ "$ports" = "$expected" ] || { echo "$ports" >&2; die "published ports differ from the approved set (only Caddy 80/443, Envoy on 127.0.0.1:8000)"; }
  info "published ports match the approved set"
  dc up -d --wait --wait-timeout 600
  dc ps --format 'table {{.Service}}\t{{.Status}}'
}

# ---- migrations --------------------------------------------------------------------------------------------------
cmd_migrate() {
  need_root
  local dir="$DEPLOY_DIR/migrations" f name sha have
  ls "$dir"/*.sql >/dev/null 2>&1 || die "no migrations in $dir"
  echo "== waiting for Auth to create auth.users"
  for i in $(seq 1 60); do [ "$(psql_q -c "select to_regclass('auth.users') is not null" 2>/dev/null || true)" = "t" ] && break; sleep 5; done
  [ "$(psql_q -c "select to_regclass('auth.users') is not null")" = "t" ] || die "auth.users not ready; is the stack up?"
  psql_q -c "create schema if not exists deploy_meta; revoke all on schema deploy_meta from public;
             create table if not exists deploy_meta.applied_migrations(filename text primary key, sha256 text not null, applied_at timestamptz not null default now());" >/dev/null
  for f in "$dir"/*.sql; do
    name="$(basename "$f")"
    [[ "$name" =~ ^[0-9]{14}_[A-Za-z0-9_.-]+\.sql$ ]] || die "unexpected migration file name: $name"
    sha="$(sha256sum "$f" | cut -d' ' -f1)"
    have="$(psql_q -c "select sha256 from deploy_meta.applied_migrations where filename='$name'")"
    if [ -n "$have" ]; then
      [ "$have" = "$sha" ] || die "$name was applied with a different checksum. Refusing to continue."
      info "already applied: $name"; continue
    fi
    info "applying $name (sha256 ${sha:0:12}...)"
    psql_q -1 -f - -c "insert into deploy_meta.applied_migrations(filename, sha256) values ('$name', '$sha')" < "$f" >/dev/null
  done
  echo "migrations up to date"
}

# ---- demo account ------------------------------------------------------------------------------------------------
cmd_demo_user() {
  need_root
  local email="${1:-demo@example.com}"
  [[ "$email" =~ ^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$ ]] || die "invalid email"
  [ "$(psql_q -c "select count(*) from auth.users where email='$email'")" = "0" ] || { info "$email already exists; nothing changed"; return 0; }
  [ ! -e "$DEMO_CRED" ] || die "$DEMO_CRED exists. Move it aside yourself."
  local sec pw code
  sec="$(env_get SUPABASE_SECRET_KEY)"; [ -n "$sec" ] || die "secret key missing"
  pw="$(openssl rand -hex 12)Aa1"
  # Secret key and password go to curl through stdin (--config -), never through argv.
  code="$( { printf 'url = "%s/auth/v1/admin/users"\n' "$GW"
             printf 'header = "apikey: %s"\n' "$sec"
             printf 'header = "Authorization: Bearer %s"\n' "$sec"
             printf 'header = "content-type: application/json"\n'
             printf 'data = "{\\"email\\":\\"%s\\",\\"password\\":\\"%s\\",\\"email_confirm\\":true,\\"user_metadata\\":{\\"display_name\\":\\"Demo\\",\\"business_name\\":\\"Demo Salon\\"}}"\n' "$email" "$pw"
           } | curl -sS -m 30 --config - -o /dev/null -w '%{http_code}' )"
  [ "$code" = "200" ] || die "admin API answered HTTP $code; no credentials file was written"
  ( umask 077; { printf 'Salon POS demo account (synthetic data only)\nURL: https://%s\nemail: %s\npassword: %s\n' "$(host)" "$email" "$pw"; } > "$DEMO_CRED" )
  chmod 600 "$DEMO_CRED"; unset pw sec
  check "demo user has no admin role" 0 "$(psql_q -c "select count(*) from public.user_roles r join auth.users u on u.id=r.user_id where u.email='$email'")"
  info "created $email. Credentials (not printed): $DEMO_CRED   read once with: sudo cat $DEMO_CRED"
}

# ---- TLS ---------------------------------------------------------------------------------------------------------
tls_issuer() { openssl s_client -connect 127.0.0.1:443 -servername "$(host)" </dev/null 2>/dev/null | openssl x509 -noout -issuer 2>/dev/null || true; }
cmd_tls() {
  need_root
  local mode="${1:-status}" yes="${2:-}"
  case "$mode" in
    status)
      echo "  configured CA: $( [ "$(env_get ACME_CA)" = "$PROD_CA" ] && echo production || echo staging )"
      echo "  served certificate: $(openssl s_client -connect 127.0.0.1:443 -servername "$(host)" </dev/null 2>/dev/null | openssl x509 -noout -issuer -enddate 2>/dev/null | tr '\n' ' ' || true)" ;;
    staging)
      env_set ACME_CA "$STAGING_CA"; dc up -d --no-deps --force-recreate caddy; info "Caddy recreated with Let's Encrypt STAGING" ;;
    production)
      [ "$yes" = "--yes" ] || die "production uses the shared Let's Encrypt limits. Re-run with --yes after 'tls status' shows a STAGING certificate."
      tls_issuer | grep -qi staging || die "no staging certificate is being served yet. Check: docker logs supabase-caddy"
      env_set ACME_CA "$PROD_CA"; dc up -d --no-deps --force-recreate caddy
      info "Caddy recreated with Let's Encrypt PRODUCTION. Watch: docker logs -f supabase-caddy" ;;
    *) die "usage: deploy.sh tls status|staging|production [--yes]" ;;
  esac
}

# ---- verify (read-only) ------------------------------------------------------------------------------------------
cmd_verify() {
  need_root
  local h pub c n; h="$(host)"; pub="$(env_get SUPABASE_PUBLISHABLE_KEY)"
  [ -n "$h" ] || die "run init first"
  local base="https://$h"
  cu() { curl -sk -m 20 --resolve "$h:443:127.0.0.1" "$@"; }                 # no secrets in argv
  keyed() { printf 'header = "apikey: %s"\n' "$pub" | cu --config - "$@"; }    # public key through stdin as well
  echo "== containers"
  for n in supabase-db supabase-auth supabase-rest supabase-envoy supabase-caddy salon-pos; do
    check "running: $n" true "$(docker inspect -f '{{.State.Running}}' "$n" 2>/dev/null || echo missing)"
  done
  for n in supabase-pooler realtime-dev.supabase-realtime supabase-storage supabase-imgproxy supabase-edge-functions supabase-studio supabase-meta; do
    check "not running: $n" "" "$(docker ps -q -f "name=^${n}$")"
  done
  echo "== network exposure"
  local bad; bad="$(ss -H -ltn | awk '{print $4}' | listeners_outside_policy)"
  check "no listener outside loopback except 80/443" "" "$bad"
  check "Envoy bound to loopback only" "127.0.0.1:8000" "$(docker port supabase-envoy 8000/tcp | head -1)"
  echo "== HTTPS and routes"
  check "https / answers 200" 200 "$(cu -o /dev/null -w '%{http_code}' "$base/")"
  c="$(curl -s -o /dev/null -m 20 --resolve "$h:80:127.0.0.1" -w '%{http_code}' "http://$h/")"
  case "$c" in 301|302|307|308) pass "http redirects to https ($c)";; *) fail "http redirect" "got $c";; esac
  check "/auth/v1/admin/users blocked" 404 "$(cu -o /dev/null -w '%{http_code}' "$base/auth/v1/admin/users")"
  for p in /project/default /pg/tables /api/platform/profile; do check "$p not served" 404 "$(cu -o /dev/null -w '%{http_code}' "$base$p")"; done
  check "/auth/v1/health answers 200 with the publishable key" 200 "$(keyed -o /dev/null -w '%{http_code}' "$base/auth/v1/health")"
  c="$(printf 'header = "apikey: %s"\nheader = "content-type: application/json"\ndata = "{\\"email\\":\\"intruder@example.com\\",\\"password\\":\\"Sup3rSecret!pw\\"}"\n' "$pub" | cu --config - -o /dev/null -w '%{http_code}' "$base/auth/v1/signup")"
  check "public sign-up rejected (4xx)" 4 "${c:0:1}"
  check "sign-up attempt created no user" 0 "$(psql_q -c "select count(*) from auth.users where email='intruder@example.com'")"
  check "anonymous key sees no rows" 0 "$(keyed "$base/rest/v1/clients?select=id" | jq 'if type=="array" then length else 0 end')"
  echo "== accounts"
  check "no admin@pos.local user" 0 "$(psql_q -c "select count(*) from auth.users where email='admin@pos.local'")"
  check "no user holds an admin role" 0 "$(psql_q -c "select count(*) from public.user_roles where role='admin'")"
  check "ADMIN_PASSWORD absent in app container" "" "$(docker exec salon-pos printenv ADMIN_PASSWORD 2>/dev/null || true)"
  check "salon-pos runs non-root" 1000 "$(docker exec salon-pos id -u)"
  check "salon-pos root filesystem read-only" true "$(docker inspect salon-pos --format '{{.HostConfig.ReadonlyRootfs}}')"
  echo "== configuration and secret hygiene"
  check "DISABLE_SIGNUP" true "$(env_get DISABLE_SIGNUP)"
  check "ENABLE_PHONE_SIGNUP" false "$(env_get ENABLE_PHONE_SIGNUP)"
  check "ENABLE_ANONYMOUS_USERS" false "$(env_get ENABLE_ANONYMOUS_USERS)"
  check "$SECRETS mode" 700 "$(stat -c %a "$SECRETS")"
  for f in "$SB_ENV" "$APP_ENV"; do check "$f mode" 600 "$(stat -c %a "$f")"; done
  check "$PROJ/.env is a symlink to $SB_ENV" "$SB_ENV" "$(readlink "$PROJ/.env")"
  check "no .env.old* copies left in $PROJ" 0 "$(find "$PROJ" -maxdepth 1 -name '.env.old*' | wc -l | tr -d ' ')"
  info "certificate: $(tls_issuer)"
  summary
}

cmd_status() { need_root; dc ps --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'; cmd_tls status; }

usage() { sed -n '2,15p' "$0"; }
case "${1:-help}" in
  preflight)      cmd_preflight ;;
  init)           shift; cmd_init "$@" ;;
  show-public)    cmd_show_public ;;
  receive-image)  shift; cmd_receive_image "$@" ;;
  render-env)     cmd_render_env ;;
  up)             cmd_up ;;
  migrate)        cmd_migrate ;;
  demo-user)      shift; cmd_demo_user "$@" ;;
  verify)         cmd_verify ;;
  tls)            shift; cmd_tls "$@" ;;
  status)         cmd_status ;;
  *)              usage ;;
esac
