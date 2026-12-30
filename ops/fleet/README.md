# Dumlab telemetry

The Proxmox 9 host samples local QEMU guests every minute. One cluster inventory query and local RRD reads supply CPU, RAM and storage. Templates are skipped. Missing history, storage or package temperature remains unavailable. VM 100 is the K3s guest and VM 101 is Mininet. New guests automatically have Proxmox data. Guest filesystem and in-guest RAM require their own measurements.

## Installation

- VM 100 needs its existing guest agent and the dashboard's existing read-only bridge mount. Install receive.py as /usr/local/libexec/dumq-receive owned by root, mode 0755. Create /var/log/qemu-ga/dumq owned by root with group dumq-pc and mode 2750, then restore its default SELinux context. Install dumq-publish.path and dumq-publish.service into /etc/systemd/system. Reload systemd and enable and start the path unit. The confined agent replaces latest.json and an unprivileged unit atomically copies it into the bridge directory. No changes to the PC service are needed.
- On Proxmox install collect.py as /usr/local/libexec/dumq-fleet owned by root, mode 0755. Install dumq-fleet.timer and dumq-fleet.service in /etc/systemd/system. Reload systemd and enable and start the timer. Only a fixed local guest-agent command receives the JSON over stdin. No host credentials are passed into Kubernetes.
- Optional Mininet telemetry uses a dedicated Ed25519 key under /etc/dumq-fleet on Proxmox. Keep the directory root-only. In its config set Host mininet-metrics with the guest address, user mininet, IdentityFile, IdentitiesOnly yes, UserKnownHostsFile with the independently verified guest key, StrictHostKeyChecking yes, ConnectTimeout 3, RequestTTY no, BatchMode yes and ClearAllForwardings yes. Install mininet.py as ~/.ssh/dumq-metrics mode 0700. Prefix this key's authorized_keys line with `from="<host LAN address>",restrict,command="/home/mininet/.ssh/dumq-metrics"`. The command takes no arguments. Remove only that key to revoke access. Missing guest data falls back to host memory and provisioned storage where available.
- The dashboard requests only a VM count and timestamp for the closed view. The open view refreshes at one-minute intervals, marks samples older than 150 seconds as delayed and keeps the last successful data in memory. Pod charts query the existing gateway while the inventory is open.

## Verification and rollback

Check both units' journals, the sample age on VM 100 and the visible guest counts. Stop and disable dumq-fleet.timer on Proxmox and dumq-publish.path on VM 100 to suspend publishing. Revoke the dedicated Mininet key when decommissioning. The previous images ignore fleet.json. Leave bridge.sock, the PC service and PC history intact.
