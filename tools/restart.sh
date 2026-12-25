#!/bin/sh
# Dev: restart the local server on PORT (default 4646).
for i in $(netstat -ano | grep ":${PORT:-4646} .*LISTEN" | awk '{print $5}' | sort -u); do taskkill //F //T //PID $i >/dev/null 2>&1; done
(PORCELAIN_DEBUG=1 node server/index.mjs > captures/server.log 2>&1 &)
sleep ${1:-9}
