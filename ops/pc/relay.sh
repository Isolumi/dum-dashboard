#!/bin/sh
set -eu
case "${SSH_ORIGINAL_COMMAND-}" in
  check) exec /usr/bin/sudo -n -l /usr/sbin/etherwake -i eth0 @MAC@ >/dev/null ;;
  wake) exec /usr/bin/sudo -n /usr/sbin/etherwake -i eth0 @MAC@ ;;
  *) exit 1 ;;
esac
