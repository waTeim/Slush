"""Exercise the installed Slush egress policy using two disposable pods."""
import json
import subprocess
import sys
import time


def kube(*args, body=None, check=True):
    return subprocess.run([*sys.argv[2:], *args], text=True, capture_output=True,
                          input=json.dumps(body) if body else None,
                          timeout=75, check=check)


def get(kind, *args):
    return json.loads(kube("get", kind, *args, "-o", "json").stdout)


def create(created, role, server=None):
    container = {
        "name": role, "image": "busybox:1.37",
        "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True,
                            "capabilities": {"drop": ["ALL"]}},
        "resources": {"requests": {"cpu": "5m", "memory": "8Mi"},
                      "limits": {"cpu": "100m", "memory": "32Mi"}},
    }
    meta = {"generateName": f"slush-check-{role}-"}
    spec = {
        "restartPolicy": "Never", "activeDeadlineSeconds": 240,
        "terminationGracePeriodSeconds": 1, "automountServiceAccountToken": False,
        "securityContext": {"runAsNonRoot": True, "runAsUser": 10001, "runAsGroup": 10001,
                            "fsGroup": 10001, "seccompProfile": {"type": "RuntimeDefault"}},
        "containers": [container],
    }
    if server is None:
        spec["volumes"] = [{"name": "www", "emptyDir": {"sizeLimit": "1Mi"}}]
        container["volumeMounts"] = [{"name": "www", "mountPath": "/www"}]
        container["command"] = ["sh", "-ec", "echo slush-control >/www/index.html && exec httpd -f -p 18080 -h /www"]
        container["readinessProbe"] = {"httpGet": {"path": "/", "port": 18080}, "periodSeconds": 2}
    else:
        # The policy and Service share selectors. Never become a ready backend,
        # expose a named http port, or let a ReplicaSet adopt this client.
        spec["readinessGates"] = [{"conditionType": "slush.local/test-only"}]
        meta["ownerReferences"] = [{"kind": "Pod", "apiVersion": "v1", "controller": True,
                                    "name": server["name"], "uid": server["uid"]}]
        container["command"] = ["sleep", "240"]
    pod = {"kind": "Pod", "apiVersion": "v1", "metadata": meta, "spec": spec}
    result = json.loads(kube("create", "-f", "-", "-o", "json", body=pod).stdout)
    name = result["metadata"]["name"]
    created.append(name)
    print("Created", name, flush=True)
    condition = "Ready" if server is None else "ContainersReady"
    kube("wait", "--timeout=60s", "--for=condition=" + condition, "pod/" + name)
    return get("pod", name)


def probe(client, url, blocked):
    # Permit a short delay for the network plugin to pick up changed labels.
    for attempt in range(5):
        result = kube("exec", client, "--", "wget", "-S", "-T", "4", "-O", "-", url, check=False)
        reached = result.returncode == 0 and result.stdout.strip() == "slush-control"
        timeout = (result.returncode != 0 and "HTTP/" not in result.stderr
                   and any(line.startswith("wget:") and "timed out" in line
                           for line in result.stderr.splitlines()))
        if (timeout if blocked else reached):
            return
        if not (timeout or reached):
            raise RuntimeError("Inconclusive HTTP check: " + (result.stderr or result.stdout))
        if attempt < 4:
            time.sleep(1)
    if blocked:
        raise RuntimeError("Egress allowed: the labelled client received the control page")
    raise RuntimeError("Inconclusive: the unlabelled client could not reach the control page")


def test(created):
    selector = "app.kubernetes.io/instance=" + sys.argv[1] + ",app.kubernetes.io/managed-by=Helm"
    policies = get("networkpolicy", "-l", selector)["items"]
    if len(policies) != 1:
        raise RuntimeError("Expected one Slush NetworkPolicy in the selected namespace")
    policy = policies[0]
    spec = policy["spec"]
    if "Egress" not in spec["policyTypes"] or spec.get("egress"):
        raise RuntimeError("The installed policy does not deny all egress")
    labels = spec["podSelector"].get("matchLabels", {})
    if set(labels) != {"app.kubernetes.io/name", "app.kubernetes.io/instance"} or spec["podSelector"].get("matchExpressions"):
        raise RuntimeError("Unexpected policy selector, refusing to label the test pod")
    name = policy["metadata"]["name"]
    service = get("service", name)["spec"]
    if service.get("publishNotReadyAddresses") or service["selector"] != labels or any(
            p["targetPort"] != "http" for p in service["ports"]):
        raise RuntimeError("Unexpected Service configuration, refusing to label the test pod")
    if get("deployment", name)["spec"]["selector"]["matchLabels"] != labels:
        raise RuntimeError("Policy does not match the Slush Deployment")
    server = create(created, "server")
    client = create(created, "client", server["metadata"])
    if not any(c["type"] == "Ready" and c["status"] == "False" for c in client["status"]["conditions"]):
        raise RuntimeError("Test client must be excluded from ready endpoints")
    ip = server["status"]["podIP"]
    url = "http://" + (f"[{ip}]" if ":" in ip else ip) + ":18080/"
    pod = client["metadata"]["name"]
    probe(pod, url, False)
    print("1/3 Control page reachable by pod IP", flush=True)
    kube("label", "pod", pod, *(f"{key}={value}" for key, value in labels.items()))
    probe(pod, url, True)
    print("2/3 Same request timed out with Slush labels", flush=True)
    kube("label", "pod", pod, *(key + "-" for key in labels))
    probe(pod, url, False)
    print("3/3 Control page reachable again after removing labels", flush=True)


if __name__ == "__main__":
    created = []
    try:
        try:
            test(created)
        finally:
            if created:
                kube("delete", "pod", *reversed(created), "--ignore-not-found", "--wait=false")
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.stderr or str(exc))
    except (RuntimeError, subprocess.TimeoutExpired) as exc:
        sys.exit(str(exc))
    print("PASS: Slush labels blocked outbound HTTP to the test pod.")
