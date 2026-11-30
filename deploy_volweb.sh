#!/bin/sh
# Copy the website to a UTK volweb account.
#
# Usage (from the repo root, signed in to the UT VPN):
#   ./deploy_volweb.sh <netid>
#
# The site ends up at https://volweb.utk.edu/~<netid>/campus-routes/
# ssh asks for your NetID password (and Duo) once.
#
# The site is plain files: routes are found in the browser by the C++ route
# code compiled to WebAssembly (src/route_engine.js and .wasm, built with
# `make web`). volweb does not let the web server run programs, so nothing
# is built or run on the server.

set -e

if [ -z "$1" ]; then
    echo "Usage: ./deploy_volweb.sh <netid>" >&2
    exit 1
fi

NETID="$1"
cd "$(dirname "$0")"

FILES="index.html src/index.html src/app.js src/styles.css
src/route_engine.js src/route_engine.wasm data/map.txt"

# COPYFILE_DISABLE and --no-xattrs stop macOS tar from adding ._ files and
# extended attributes that Linux tar warns about.
COPYFILE_DISABLE=1 tar --no-xattrs -czf - $FILES | ssh "$NETID@linux.oit.utk.edu" '
    set -e
    SITE="$HOME/public_html/campus-routes"
    mkdir -p "$SITE"
    tar xzf - -C "$SITE"

    # Files from the earlier PHP version of the site, no longer used.
    rm -f "$SITE/route.php" "$SITE/campus_route"

    # volweb needs folders and files set to 755 to serve them.
    chmod 755 "$HOME/public_html"
    chmod -R 755 "$SITE"
    ls -l "$SITE" "$SITE/src"
'

echo "Deployed: https://volweb.utk.edu/~$NETID/campus-routes/"
