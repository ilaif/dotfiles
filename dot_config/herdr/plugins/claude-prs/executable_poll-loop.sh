#!/bin/sh
# Linux stand-in for the macOS LaunchAgent (no systemd or cron in Podium): runs poll.sh every 30s.
while :; do
  sh "$(dirname "$0")/poll.sh" || true
  sleep 30
done
