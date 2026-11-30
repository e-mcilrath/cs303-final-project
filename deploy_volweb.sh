#!/bin/sh
# Copy the website to a UTK volweb account and build the route program there.
#
# Usage (from the repo root, signed in to the UT VPN):
#   ./deploy_volweb.sh <netid>
#
# The site ends up at https://volweb.utk.edu/~<netid>/campus-routes/
# ssh asks for your NetID password once.

set -e

if [ -z "$1" ]; then
    echo "Usage: ./deploy_volweb.sh <netid>" >&2
    exit 1
fi

NETID="$1"
cd "$(dirname "$0")"

# The page, the PHP route endpoint, the map, and the C++ sources to build
# campus_route on the Linux server (a binary built on a Mac will not run there).
FILES="index.html route.php src/index.html src/app.js src/styles.css data/map.txt
src/main.cpp src/LoadMap.cpp src/shortest_path.cpp src/calc_weight.cpp src/Map_generator.hpp"

# COPYFILE_DISABLE stops macOS tar from adding ._ metadata files.
COPYFILE_DISABLE=1 tar czf - $FILES | ssh "$NETID@linux.oit.utk.edu" '
    set -e
    SITE="$HOME/public_html/campus-routes"
    mkdir -p "$SITE"
    tar xzf - -C "$SITE"
    cd "$SITE"
    g++ -std=c++11 -O2 -o campus_route src/main.cpp src/LoadMap.cpp src/shortest_path.cpp src/calc_weight.cpp
    rm src/*.cpp src/*.hpp

    # volweb needs folders and files set to 755 to serve them.
    chmod 755 "$HOME/public_html"
    chmod -R 755 "$SITE"

    # Check that the route program works on the server.
    printf "Ayres Hall\nNeyland Stadium\nwalk\nnone\n" | ./campus_route data/map.txt | head -c 80
    echo
'

echo "Deployed: https://volweb.utk.edu/~$NETID/campus-routes/"
