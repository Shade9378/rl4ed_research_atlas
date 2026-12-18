#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if systemctl --user is-active --quiet astra-review.service; then
    echo 'An Interactive Research Atlas for RL4ED is already running at http://127.0.0.1:8023/'
else
    systemd-run --user --unit=astra-review --collect --working-directory="$PWD" \
        --property=Restart=on-failure --property=RestartSec=4 \
        "$PWD/.venv/bin/python" -m uvicorn server:app --host 127.0.0.1 --port 8023
    echo 'Starting An Interactive Research Atlas for RL4ED at http://127.0.0.1:8023/'
fi
