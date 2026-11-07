#!/usr/bin/env bash
# Start the web viewer frontend at http://localhost:3000.
# Needs the asc result viewer backend on http://localhost:8000:
# run scripts/run_result_viewer.sh in the asc checkout first.
set -e
cd "$(dirname "${BASH_SOURCE[0]}")"
npm run dev
