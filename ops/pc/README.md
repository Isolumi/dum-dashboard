# DumQ desktop bridge

DumQ runs a single dashboard replica on dumachine. Only its server gets the read-only directory containing the local Unix socket. The homelab gateway does not run commands. Anyone with access to the private dashboard can use its PC controls. Keep the dashboard on the private network.

The bridge serializes power commands separately from the metrics receiver. A short-lived ticket binds a power action to the last observed state. It rechecks connectivity, permission and GPU activity before power-off. The ticket is never written to browser storage. A disconnected tailnet, missing peer or failed SSH session cannot trigger shutdown. A failed command is never automatically retried.

## Host configuration

- Install bridge.py, metrics.py and sample.py under /opt/dumq-pc on dumachine, owned by root. The systemd service uses a system user and group named dumq-pc, with primary group 1000 for the dashboard socket. Create /var/lib/dumq-pc/shared with owner dumq-pc, group 1000 and mode 0750. Keep this directory across restarts.
- Store PC and PI as bare Tailscale IPs in /etc/dumq-pc/hosts. Pin both host keys in /etc/dumq-pc/known_hosts using the authenticated Tailscale peer record for the desktop and the Pi's trusted SSH host key. The desktop uses existing Tailscale SSH as isolumi.
- Use a dedicated Ed25519 identity at /etc/dumq-pc/wake readable only by dumq-pc. On the Pi replace @MAC@ in relay.sh with the desktop NIC address and install as ~/.ssh/dumq-relay with mode 0700. Authorize the public key with the dumachine source address, restrict and a forced absolute path to that script. Only check and wake are accepted.
- On Fedora the only password-free sudo command needed is /usr/bin/systemctl poweroff. Removing /etc/sudoers.d/dumq-power revokes that grant. The sampler reads GPU 0 directly from the NVIDIA driver through libnvidia-ml.so.1 using Python ctypes. One worker reuses the handle and times out individual reads after one second. The independent SSH preflight opens its own handle. A compute process or GPU usage of at least 50% triggers a warning. Unknown activity requires acknowledgement too. Missing sensors stay unavailable.
- Install dumq-pc.service in /etc/systemd/system and reload systemd after changes. Enable and start dumq-pc. Stop and disable it to disconnect the integration. The rest of the dashboard works independently.

## Continuous metrics

The lumilumi user service samples every two seconds using the PC clock. CPU usage is measured across the interval. GPU readings are snapshots. The sender keeps up to 450 pending samples in memory and retries delivery independently of sampling. A sender restart loses unsent samples. Keep both clocks synchronized.

- Create /var/lib/dumq-pc/history owned by dumq-pc with mode 0700 on dumachine. Only the existing socket directory is mounted in Kubernetes.
- Set RECEIVER to dumachine’s Tailscale IPv4 address and METRICS_TOKEN to a freshly generated 32-byte random hex value. Install identical environment files with mode 0600 in /etc/dumq-pc/metrics on dumachine and ~/.config/dumq-sampler/settings on lumilumi. Keep these files out of Git and rotate both copies together. The listener binds TCP 9741 only on tailscale0, accepts only PC’s Tailscale address and checks the credential. This port accepts readings only. Never forward it through the ingress.
- Install sample.py under ~/.local/share/dumq-sampler on lumilumi. Install dumq-sampler.service in ~/.config/systemd/user, then run `systemctl --user daemon-reload` and `systemctl --user enable --now dumq-sampler`. User lingering starts the user manager at boot and keeps user services running after logout.
- Deploy the host bridge before the web app. It continues to serve the existing 30-sample status contract. Reload systemd and restart dumq-pc after replacing the host files. Keep the previous service and scripts for rollback. Stop the user sampler when reverting the host. Preserve the history directory.

SQLite stores raw samples on dumachine for seven days with hourly pruning on writes. Use SQLite’s backup API for a live backup. Overview receives five minutes of readings on connect, then increments via /api/pc-stream. Hidden tabs stop streaming. A failed stream falls back to a status read and a delayed reconnect. A missing feed with a connected peer makes controls unavailable until a fresh reading arrives.

Under Details, the 5m chart follows the latest recorded sample. Longer ranges are snapshots with a refresh control. 1h, 24h and 7d group observations into 10-second, 4-minute and 28-minute means respectively. These views can smooth brief peaks. The labels use actual first and last timestamps and the observed sample count. No samples are inserted for missing periods.

## Verification

Run `python3 -B ops/pc/test_bridge.py` with Python 3.11 or newer. All external calls are mocked. For production smoke tests, use only read-only status, history, watch and the Pi's check command. Opening and dismissing the confirmation dialog never sends a power request. Host files are deployed separately from the application image.
