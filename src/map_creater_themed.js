const canvas = document.getElementById("campus-map");
const ctx = canvas.getContext("2d");
const hoverName = document.getElementById("hover-name");
const routeStatus = document.getElementById("route-status");

// Geographic boundaries of the campus map.
const west = -83.9474800;
const east = -83.9198400;
const south = 35.9423700;
const north = 35.9614000;

// Convert latitude and longitude into canvas coordinates.
// Canvas y increases downward, so north maps to the top.
function mapPosition(lat, lon) {
    return {
        x: (lon - west) / (east - west) * canvas.width,
        y: (north - lat) / (north - south) * canvas.height
    };
}

// Treat rectangles within 3 pixels of each other as overlapping.
// This leaves a little space between labels and nearby markers.
function overlaps(a, b) {
    const gap = 3;
    return a.x < b.x + b.w + gap &&
        a.x + a.w + gap > b.x &&
        a.y < b.y + b.h + gap &&
        a.y + a.h + gap > b.y;
}

// Load the map data from the data folder next to src.
fetch("../data/map.txt")
    .then(response => {
        if (!response.ok) {
            throw new Error(`Could not load map.txt (HTTP ${response.status}).`);
        }

        return response.text();
    })
    .then(text => {
        const lines = text.split(/\r?\n/);
        const nodesById = {};
        const buildings = [];

        // Store road nodes by ID and keep each building's name and position.
        for (const line of lines) {
            if (line.startsWith("NODE ")) {
                const fields = line.trim().split(/\s+/);
                nodesById[fields[1]] = mapPosition(
                    Number(fields[2]),
                    Number(fields[3])
                );
            }

            if (line.startsWith("BUILDING ")) {
                const fields = line.trimEnd().split(" ");
                const position = mapPosition(
                    Number(fields[1]),
                    Number(fields[2])
                );

                buildings.push({
                    name: fields.slice(3).join(" "),
                    x: position.x,
                    y: position.y
                });
            }
        }

        // Paint the background before drawing anything on top of it.
        ctx.fillStyle = "#e2e8be";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Start each edge at its own source node so unrelated edges
        // don't get connected by an extra line.
        function addEdge(from, to) {
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
        }

        // Collect the campus paths, then draw them with one stroke.
        ctx.beginPath();
        ctx.strokeStyle = "#728354";
        ctx.lineWidth = 1;

        for (const line of lines) {
            if (!line.startsWith("EDGE ")) {
                continue;
            }

            const fields = line.trim().split(/\s+/);
            const from = nodesById[fields[1]];
            const to = nodesById[fields[2]];

            if (from && to) {
                addEdge(from, to);
            }
        }

        ctx.stroke();

        // Draw every building first so labels can avoid all the markers.
        const buildingBoxes = [];

        for (const building of buildings) {
            // Whole-pixel coordinates keep the blocky edges crisp.
            const x = Math.round(building.x);
            const y = Math.round(building.y);

            // Dark outline behind the entire building.
            ctx.fillStyle = "#483122";
            ctx.fillRect(x - 7, y - 7, 15, 14);

            // Light front wall and darker side wall.
            ctx.fillStyle = "#dfbb82";
            ctx.fillRect(x - 6, y - 1, 10, 7);

            ctx.fillStyle = "#a7764d";
            ctx.fillRect(x + 4, y - 1, 3, 7);

            // Terracotta roof with a lighter strip along the top.
            ctx.fillStyle = "#ad5639";
            ctx.fillRect(x - 6, y - 6, 13, 5);

            ctx.fillStyle = "#d98257";
            ctx.fillRect(x - 5, y - 6, 10, 2);

            // Two windows and a front door.
            ctx.fillStyle = "#ffe5a0";
            ctx.fillRect(x - 4, y + 1, 2, 2);
            ctx.fillRect(x + 1, y + 1, 2, 2);

            ctx.fillStyle = "#634437";
            ctx.fillRect(x - 2, y + 4, 3, 2);

            // Save the marker's bounds for label placement.
            buildingBoxes.push({ x: x - 7, y: y - 7, w: 15, h: 14 });
        }

        // Save the drawing settings before changing the label font and alignment.
        ctx.save();
        ctx.font = "bold 11px monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        const labelBoxes = [];

        for (const building of buildings) {
            const x = Math.round(building.x);
            const y = Math.round(building.y);

            // Add four pixels of padding on each side of the text.
            const w = Math.ceil(ctx.measureText(building.name).width) + 8;
            const h = 15;

            // Try the right, left, top, and bottom of the marker in that order.
            const candidates = [
                { x: x + 11, y: y - 7, w, h },
                { x: x - w - 11, y: y - 7, w, h },
                { x: Math.round(x - w / 2), y: y - h - 10, w, h },
                { x: Math.round(x - w / 2), y: y + 10, w, h }
            ];

            // Pick the first spot inside the canvas that clears all markers
            // and all labels drawn so far.
            const label = candidates.find(box =>
                box.x >= 3 &&
                box.y >= 3 &&
                box.x + box.w <= canvas.width - 3 &&
                box.y + box.h <= canvas.height - 3 &&
                !buildingBoxes.some(marker => overlaps(box, marker)) &&
                !labelBoxes.some(other => overlaps(box, other))
            );

            // If all four spots are crowded, the name is still available on hover.
            if (!label) {
                continue;
            }

            ctx.fillStyle = "#35432c";
            ctx.fillRect(label.x, label.y, label.w, label.h);

            ctx.fillStyle = "#fff4d6";
            ctx.fillText(building.name, label.x + 4, label.y + label.h / 2);

            labelBoxes.push(label);
        }

        ctx.restore();

        // Save the map with its markers and labels so each new route can
        // replace the previous route without redrawing the whole map.
        const baseMap = ctx.getImageData(0, 0, canvas.width, canvas.height);

        function findBuildingAt(event) {
            const rect = canvas.getBoundingClientRect();

            // Translate the pointer position into canvas pixels even when
            // CSS scales the canvas to fit a smaller screen.
            const mouseX = (event.clientX - rect.left) * canvas.width / rect.width;
            const mouseY = (event.clientY - rect.top) * canvas.height / rect.height;

            let closestBuilding = null;
            let closestDistance = 10;

            // If two markers are close together, pick the nearer one.
            for (let i = 0; i < buildings.length; i++) {
                const building = buildings[i];
                const distance = Math.hypot(
                    mouseX - building.x,
                    mouseY - building.y
                );

                if (distance < closestDistance) {
                    closestBuilding = building;
                    closestDistance = distance;
                }
            }

            return closestBuilding;
        }

        // Show the full building name under the map on hover.
        canvas.addEventListener("pointermove", event => {
            const building = findBuildingAt(event);

            hoverName.textContent = building
                ? building.name
                : "Hover over a building marker.";

            canvas.style.cursor = building ? "pointer" : "default";
        });

        canvas.addEventListener("pointerleave", () => {
            hoverName.textContent = "Hover over a building marker.";
            canvas.style.cursor = "default";
        });

        let startBuilding = null;
        let routePending = false;
        routeStatus.textContent = "Click a starting building.";

        canvas.addEventListener("click", async event => {
            const building = findBuildingAt(event);

            // Ignore clicks away from buildings or while a route is loading.
            if (!building || routePending) {
                return;
            }

            // The first click saves the starting building.
            if (startBuilding === null) {
                startBuilding = building;
                routeStatus.textContent = `Start: ${building.name}. Click a destination.`;
                return;
            }

            // The second click sends both building names to the route server.
            const start = startBuilding.name;
            const destination = building.name;
            routePending = true;
            routeStatus.textContent = "Finding your route…";

            try {
                const response = await fetch("/route", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ start, destination })
                });

                if (!response.ok) {
                    throw new Error(`Route request failed (${response.status}).`);
                }

                const { edges } = await response.json();

                // Restore the saved map and build the new route from its edges.
                ctx.putImageData(baseMap, 0, 0);
                ctx.beginPath();

                for (let i = 0; i < edges.length; i++) {
                    const edge = edges[i];
                    addEdge(nodesById[edge.from], nodesById[edge.to]);
                }

                // Draw a wide dark stroke under a narrower red stroke.
                ctx.save();
                ctx.lineCap = "square";
                ctx.strokeStyle = "#642019";
                ctx.lineWidth = 8;
                ctx.stroke();

                ctx.strokeStyle = "#db3026";
                ctx.lineWidth = 4;
                ctx.stroke();
                ctx.restore();

                routeStatus.textContent = edges.length
                    ? `${start} → ${destination}. Click a building to start another route.`
                    : "No route edges returned. Click a starting building to try again.";

                startBuilding = null;
            } catch (error) {
                // Keep the starting building so the user can retry the destination.
                console.error(error);
                routeStatus.textContent = `${error.message} Click a destination to retry.`;
            } finally {
                routePending = false;
            }
        });
    })
    .catch(error => {
        console.error(error);
        routeStatus.textContent = error.message;
    });