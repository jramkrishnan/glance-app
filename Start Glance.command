#!/bin/bash
# Double-click to start Glance. The first run installs Electron (about 100 MB), later runs start in seconds.
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js is not installed. Install it with:  brew install node   then double-click this file again."
  read -r -p "Press Return to close." _; exit 1
fi
if [ ! -d node_modules/electron/dist ]; then
  echo "First run: installing Electron. This takes a minute or two…"
  npm install --no-audit --no-fund || { read -r -p "Install failed. Press Return to close." _; exit 1; }
fi
echo "Starting Glance. Look for the floating buddy on the right side of your screen."
echo "Quit by right-clicking the buddy and choosing Quit Glance."
npm start >/dev/null 2>&1 &
sleep 2
