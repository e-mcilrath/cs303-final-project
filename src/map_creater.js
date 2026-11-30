const canvas = document.getElementById("campus-map");
const ctx = canvas.getContext("2d");

const west = -83.9474800;
const east = -83.9198400;
const south = 35.9423700;
const north = 35.9614000;

fetch("../data/map.txt")
    .then(response => {
        if (!response.ok) {
            throw new Error(`Could not load map.txt (HTTP ${response.status})`);
        }

        return response.text();
    })
    .then(text => {
        const lines = text.split(/\r?\n/);
        const nodesById = {};

        // Draw each node and save its canvas coordinates by ID.
        for (const line of lines) {
            if (!line.startsWith("NODE ")) {
                continue;
            }

            const fields = line.split(" ");
            const id = fields[1];
            const lat = Number(fields[2]);
            const lon = Number(fields[3]);

            const x = (lon - west) / (east - west) * canvas.width;
            const y = (north - lat) / (north - south) * canvas.height;

            nodesById[id] = { x, y };

            ctx.beginPath();
            ctx.arc(x, y, 1, 0, 2 * Math.PI);
            ctx.fill();
        }

        // Connect the two nodes listed in each edge record.
        ctx.beginPath();

        for (const line of lines) {
            if (!line.startsWith("EDGE ")) {
                continue;
            }

            const fields = line.split(" ");
            const from = nodesById[fields[1]];
            const to = nodesById[fields[2]];

            if (!from || !to) {
                continue;
            }

            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
        }

        ctx.stroke();

        // Collect the buildings and draw their markers.
        const buildings = [];

        for (const line of lines) {
            if (!line.startsWith("BUILDING ")) {
                continue;
            }

            const fields = line.split(" ");
            const lat = Number(fields[1]);
            const lon = Number(fields[2]);
            const name = fields.slice(3).join(" ");

            const x = (lon - west) / (east - west) * canvas.width;
            const y = (north - lat) / (north - south) * canvas.height;

            buildings.push({ name, x, y });

            ctx.beginPath();
            ctx.arc(x, y, 3, 0, 2 * Math.PI);
            ctx.fill();
        }

        const hoverName = document.createElement("p");
        hoverName.textContent = "Hover over a building marker.";
        canvas.after(hoverName);

        const routeStatus = document.createElement("p");
        routeStatus.textContent = "Click a starting building.";
        routeStatus.setAttribute("aria-live", "polite");
        hoverName.after(routeStatus);

        // Save the original map so we can replace a previous red route.
        const baseMap = ctx.getImageData(0, 0, canvas.width, canvas.height);

        // Hovering and clicking use the same building lookup.
        function findBuildingAt(event) {
            const rect = canvas.getBoundingClientRect();

            const mouseX = (event.clientX - rect.left - canvas.clientLeft)
                * canvas.width / canvas.clientWidth;
            const mouseY = (event.clientY - rect.top - canvas.clientTop)
                * canvas.height / canvas.clientHeight;

            let closestBuilding = null;
            let closestDistance = 8;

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

        canvas.addEventListener("pointermove", event => {
            const building = findBuildingAt(event);
            hoverName.textContent = building
                ? building.name
                : "Hover over a building marker.";
        });

        canvas.addEventListener("pointerleave", () => {
            hoverName.textContent = "Hover over a building marker.";
        });

        let startBuilding = null;
        let routePending = false;

        canvas.addEventListener("click", async event => {
            const building = findBuildingAt(event);

            if (building === null || routePending) {
                return;
            }

            // The first click saves the starting building.
            if (startBuilding === null) {
                startBuilding = building;
                routeStatus.textContent = `Start: ${building.name}. Click a destination.`;
                return;
            }

            // The second click gives us both names to send to C++.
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

                const route = await response.json();

                // Clear the previous highlight and draw this route in red.
                ctx.putImageData(baseMap, 0, 0);
                ctx.beginPath();

                for (let i = 0; i < route.edges.length; i++) {
                    const edge = route.edges[i];
                    const from = nodesById[edge.from];
                    const to = nodesById[edge.to];

                    ctx.moveTo(from.x, from.y);
                    ctx.lineTo(to.x, to.y);
                }

                ctx.save();
                ctx.strokeStyle = "red";
                ctx.lineWidth = 4;
                ctx.lineCap = "round";
                ctx.stroke();
                ctx.restore();

                routeStatus.textContent = route.edges.length > 0
                    ? `${start} → ${destination}. Click to start another route.`
                    : "No route edges returned. Click a starting building to try again.";

                startBuilding = null;
            } catch (error) {
                console.error(error);
                routeStatus.textContent = `${error.message} Click a destination to retry.`;
            } finally {
                routePending = false;
            }
        });
    })
    .catch(error => {
        console.error(error);
    });