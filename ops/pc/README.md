# DumQ desktop bridge

DumQ runs a single dashboard replica on dumachine. Only its server gets the read-only directory containing the local Unix socket. The homelab gateway does not run commands. Anyone with access to the private dashboard can use its PC controls. Keep the dashboard on the private network.

The bridge serializes commands and samples only on request. A short-lived ticket binds a power action to the last observed state. It rechecks connectivity, permission and GPU activity before power-off. The ticket is never written to browser storage. A disconnected tailnet, missing peer or failed SSH session cannot trigger shutdown. A failed command is never automatically retried.

## Host configuration

- Install bridge.py and sample.py under /opt/dumq-pc on dumachine. The systemd service uses a system user and group named dumq-pc, with primary group 1000 for the dashboard socket. Create /var/lib/dumq-pc/shared with owner dumq-pc, group 1000 and mode 0750. Keep this directory across restarts.
- Store PC and PI as bare Tailscale IPs in /etc/dumq-pc/hosts. Pin both host keys in /etc/dumq-pc/known_hosts using the authenticated Tailscale peer record for the desktop and the Pi's trusted SSH host key. The desktop uses existing Tailscale SSH as isolumi.
- Use a dedicated Ed25519 identity at /etc/dumq-pc/wake readable only by dumq-pc. On the Pi replace @MAC@ in relay.sh with the desktop NIC address and install as ~/.ssh/dumq-relay with mode 0700. Authorize the public key with the dumachine source address, restrict and a forced absolute path to that script. Only check and wake are accepted.
- On Fedora the only password-free sudo command needed is /usr/bin/systemctl poweroff. Removing /etc/sudoers.d/dumq-power revokes that grant. The GPU sample uses nvidia-smi. Missing readings are unavailable.
- Install dumq-pc.service in /etc/systemd/system and reload systemd after changes. Enable and start dumq-pc. Stop and disable it to disconnect the integration. The rest of the dashboard works independently.

## Verification

Run `python3 -B ops/pc/test_bridge.py` with Python 3.11 or newer. All external calls are mocked. For production smoke tests, use only status and the Pi's check command. Opening and dismissing the confirmation dialog never sends a power request. Host files are deployed separately from the application image.
