#!/bin/sh
# Customize an isolated copy so concurrent builds never rewrite tracked YAML.
set -eu
fail() { printf '%s\n' "$1" >&2; exit 2; }
check_name() {
  case "$2" in
    ''|*[!a-z0-9.-]*|[-.]*|*[-.]|*..*) fail "Invalid $1" ;;
  esac
}
case "$IMAGE" in
  ''|*[!A-Za-z0-9_./:@-]*|[./:@-]*) fail 'Invalid image reference' ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp k8s/*.yaml "$tmp/"
sed "s|image: slush:7.0.0-beta.1|image: \"$IMAGE\"|" k8s/deployment.yaml > "$tmp/deployment.yaml"
if [ -n "$PULL_SECRET" ]; then
  check_name PULL_SECRET "$PULL_SECRET"
  sed "s|# imagePullSecrets: .*|imagePullSecrets: [{name: \"$PULL_SECRET\"}]|" "$tmp/deployment.yaml" > "$tmp/patched"
  mv "$tmp/patched" "$tmp/deployment.yaml"
fi
if [ -n "$STORAGE_CLASS" ]; then
  check_name STORAGE_CLASS "$STORAGE_CLASS"
  sed "s|# storageClassName: default|storageClassName: \"$STORAGE_CLASS\"|" k8s/storage.yaml > "$tmp/storage.yaml"
fi
if [ -n "$GAME_HOST" ]; then
  check_name GAME_HOST "$GAME_HOST"
  check_name TLS_SECRET "$TLS_SECRET"
  check_name INGRESS_CLASS "$INGRESS_CLASS"
  if [ -n "$CLUSTER_ISSUER" ]; then check_name CLUSTER_ISSUER "$CLUSTER_ISSUER"; fi
  sed -e "s|slush.example.com|\"$GAME_HOST\"|g" \
      -e "s|secretName: slush-tls|secretName: \"$TLS_SECRET\"|" \
      -e "s|ingressClassName: nginx|ingressClassName: \"$INGRESS_CLASS\"|" \
      -e "s|# annotations: .*|annotations: {cert-manager.io/cluster-issuer: \"$CLUSTER_ISSUER\"}|" k8s/ingress.yaml > "$tmp/ingress.yaml"
  if [ -z "$CLUSTER_ISSUER" ]; then
    sed '/^  annotations: /d' "$tmp/ingress.yaml" > "$tmp/patched"
    mv "$tmp/patched" "$tmp/ingress.yaml"
  fi
  printf '  - ingress.yaml\n' >> "$tmp/kustomization.yaml"
fi
if [ -n "$NAMESPACE" ]; then
  check_name NAMESPACE "$NAMESPACE"
  printf 'namespace: "%s"\n' "$NAMESPACE" >> "$tmp/kustomization.yaml"
fi
"$KUBECTL" kustomize "$tmp"
