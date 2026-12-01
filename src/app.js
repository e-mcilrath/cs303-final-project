// Campus Routes - draws the campus from data/map.txt on a canvas and finds
// walking and driving routes with the team's C++ route code, compiled to
// WebAssembly (route_engine.js, built with `make web`). No libraries.

(function () {
    "use strict";

    // ---------------------------------------------------------------
    // Small helpers
    // ---------------------------------------------------------------

    const $ = id => document.getElementById(id);

    // Create an element with attributes and children (strings become text).
    function el(tag, attrs, ...children) {
        const node = document.createElement(tag);
        for (const key in attrs || {}) {
            if (key === "class") node.className = attrs[key];
            else if (key === "html") node.innerHTML = attrs[key]; // only used with the fixed icon strings below
            else if (key.startsWith("on")) node.addEventListener(key.slice(2), attrs[key]);
            else node.setAttribute(key, attrs[key]);
        }
        for (const child of children) {
            if (child === null || child === undefined) continue;
            node.append(child);
        }
        return node;
    }

    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const phoneLayout = window.matchMedia("(max-width: 720px)");

    // Pixel-art icons. Each one is drawn on a 12 x 12 grid: "#" is a filled
    // pixel. They become SVG made of squares (crisp at any whole multiple).
    function pixelIcon(rows) {
        let d = "";
        rows.forEach((row, y) => {
            let x = 0;
            while (x < row.length) {
                if (row[x] !== "#") { x++; continue; }
                let run = 1;
                while (row[x + run] === "#") run++;
                d += `M${x} ${y}h${run}v1h-${run}z`;
                x += run;
            }
        });
        return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}"/></svg>`;
    }

    const ICONS = {
        straight: pixelIcon([
            "............", ".....##.....", "....####....", "...######...", "..########..", ".....##.....",
            ".....##.....", ".....##.....", ".....##.....", ".....##.....", ".....##.....", "............"]),
        turn: pixelIcon([
            "............", "........#...", "........##..", "..#########.", "..#########.", "..##....##..",
            "..##....#...", "..##........", "..##........", "..##........", "..##........", "............"]),
        slight: pixelIcon([
            "............", ".....#####..", "......####..", "......####..", ".....###.#..", "....###.....",
            "...###......", "...##.......", "...##.......", "...##.......", "...##.......", "............"]),
        sharp: pixelIcon([
            "............", "..##........", "..###.......", "..####......", "..##.##.....", "..##..##..#.",
            "..##...##.#.", "..##....###.", "..##..#####.", "..##........", "..##........", "............"]),
        uturn: pixelIcon([
            "............", "...######...", "..########..", "..##....##..", "..##....##..", "..##....##..",
            "..##..######", "..##...####.", "..##....##..", "..##........", "..##........", "............"]),
        origin: pixelIcon([
            "............", "..########..", "..########..", "..##....##..", "..##....##..", "..##.##.##..",
            "..##.##.##..", "..##....##..", "..##....##..", "..########..", "..########..", "............"]),
        arrive: pixelIcon([
            "............", "..##........", "..#########.", "..#########.", "..#########.", "..#########.",
            "..#########.", "..##........", "..##........", "..##........", ".####.......", "............"]),
        walk: pixelIcon([
            ".....##.....", ".....##.....", "............", "...######...", "..#.####.#..", "..#.####.#..",
            "....####....", "....####....", "....#..#....", "....#..#....", "...##..##...", "............"]),
        drive: pixelIcon([
            "............", "............", "...######...", "..##....##..", "..##....##..", ".##########.",
            ".#.######.#.", ".##########.", ".##########.", ".##......##.", ".##......##.", "............"]),
        both: pixelIcon([
            "............", ".......#....", ".......##...", ".#########..", ".......##...", ".......#....",
            "....#.......", "...##.......", "..#########.", "...##.......", "....#.......", "............"]),
        swap: pixelIcon([
            "............", "...#........", "..###...#...", ".#####..#...", "...#....#...", "...#....#...",
            "...#....#...", "...#....#...", "...#..#####.", "...#...###..", "........#...", "............"]),
        plus: pixelIcon([
            "............", "............", ".....##.....", ".....##.....", ".....##.....", "..########..",
            "..########..", ".....##.....", ".....##.....", ".....##.....", "............", "............"]),
        minus: pixelIcon([
            "............", "............", "............", "............", "............", "..########..",
            "..########..", "............", "............", "............", "............", "............"]),
        fit: pixelIcon([
            "............", ".####..####.", ".####..####.", ".##......##.", ".##......##.", "............",
            "............", ".##......##.", ".##......##.", ".####..####.", ".####..####.", "............"]),
        close: pixelIcon([
            "............", "............", "..##....##..", "...##..##...", "....####....", ".....##.....",
            "....####....", "...##..##...", "..##....##..", "............", "............", "............"]),
        alert: pixelIcon([
            "############", "#..........#", "#....##....#", "#....##....#", "#....##....#", "#....##....#",
            "#....##....#", "#..........#", "#....##....#", "#....##....#", "#..........#", "############"]),
        reset: pixelIcon([
            "............", "....####....", ".#.##..##...", ".###....##..", ".###.....##.", ".####....##.",
            ".........##.", ".##......##.", "..##....##..", "...######...", "....####....", "............"]),
        sign: pixelIcon([
            "............", ".....##.....", ".########...", ".#########..", ".########...", ".....##.....",
            "...########.", "..#########.", "...########.", ".....##.....", ".....##.....", "....####...."])
    };

    // Icons in index.html are placeholders filled in from the table above.
    document.querySelectorAll("[data-icon]").forEach(node => {
        node.innerHTML = ICONS[node.dataset.icon] || "";
    });

    // ---------------------------------------------------------------
    // Colors used on the canvas
    // ---------------------------------------------------------------

    const COLORS = {
        land: "#6fae52",
        landLight: "#7dba5e",
        landDark: "#63a148",
        path: "#dcc48a",
        paving: "#d9d1b9",
        pavingJoint: "#c9c0a5",
        pavingEdge: "#a39778",
        outside: "rgba(28, 40, 18, 0.32)",
        fence: "#2b2118",
        fenceLight: "#f0deae",
        ink: "#2b2118",
        walk: "#ffd23f",
        walkEdge: "#3a2a0c",
        drive: "#3d7bff",
        driveWalk: "#a9c8ff",
        driveEdge: "#10214f",
        focus: "rgba(255,255,255,0.85)",
        plate: "#f6ecd0",
        plateStrong: "#ffd23f",
        roadLabel: "#fff6d8",
        start: "#34363c",
        dest: "#d4380d"
    };

    // Road fill and casing for each traffic level. Until the real traffic
    // simulation exists, the level applies to every drivable road equally.
    // Only streets are tinted; unnamed service roads and parking aisles
    // stay white so the map does not turn into one block of color.
    const TRAFFIC = {
        none: { label: "None", fill: "#b4b8be", casing: "#4d5157" },
        light: { label: "Light", fill: "#d9cb72", casing: "#6e5f14" },
        moderate: { label: "Moderate", fill: "#d9a061", casing: "#754310" },
        heavy: { label: "Heavy", fill: "#cc7060", casing: "#6e1c12" }
    };

    // ---------------------------------------------------------------
    // State
    // ---------------------------------------------------------------

    const canvas = $("map");
    const ctx = canvas.getContext("2d");

    const map = {
        ready: false,
        nodes: new Map(),   // id -> {x, y} in meters
        buildings: [],      // {name, x, y, rank, short}
        layers: [],         // road classes, each with a Path2D
        walkPath: null,
        plazaPath: null,    // every plaza, filled even-odd so holes stay open
        campusPath: null,   // the campus outline
        outsidePath: null,  // everything outside the campus outline
        roadLabels: [],     // named road polylines for labels
        bounds: null,       // of the whole graph
        campus: null        // bounds of the buildings
    };

    // View: world point (cx, cy) is at the center of the canvas,
    // k is CSS pixels per meter.
    const view = { cx: 0, cy: 0, k: 1, kMin: 0.05, kMax: 9, width: 1, height: 1, b: 2 };

    const state = {
        start: null,
        dest: null,
        mode: "walk",        // walk, drive or both
        traffic: "none",
        status: "idle",      // idle, loading, error, ready
        error: null,
        routes: {},          // walk and/or drive
        active: "walk",      // which route's steps are listed
        reveal: 1,           // 0..1 progress of the route drawing animation
        hover: null,         // building under the pointer
        popup: null,         // building whose popup is open
        stepFocus: null,     // {route, from, to} step highlighted on the map
        sheetOpen: false
    };

    let drawQueued = false;
    function requestDraw() {
        if (drawQueued) return;
        drawQueued = true;
        requestAnimationFrame(() => {
            drawQueued = false;
            draw();
        });
    }

    // ---------------------------------------------------------------
    // Loading and preparing the map
    // ---------------------------------------------------------------

    function parseMap(text) {
        const rawNodes = [];
        const rawEdges = [];
        const rawBuildings = [];
        const rawPlazas = [];   // {plaza, ring: [[lat, lon], ...]}
        const rawCampus = [];   // rings
        const ring = fields => {
            const points = [];
            for (let i = 0; i + 1 < fields.length; i += 2) points.push([Number(fields[i]), Number(fields[i + 1])]);
            return points;
        };
        let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;

        for (const line of text.split(/\r?\n/)) {
            if (line.startsWith("NODE ")) {
                const f = line.split(" ");
                const lat = Number(f[2]), lon = Number(f[3]);
                rawNodes.push({ id: f[1], lat, lon });
                minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
                minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
            } else if (line.startsWith("EDGE ")) {
                const f = line.trimEnd().split(" ");
                rawEdges.push({
                    from: f[1], to: f[2],
                    capacity: Number(f[4]),
                    car: f[6] !== "W",
                    name: f.slice(7).join(" ")
                });
            } else if (line.startsWith("BUILDING ")) {
                const f = line.trimEnd().split(" ");
                rawBuildings.push({ lat: Number(f[1]), lon: Number(f[2]), name: f.slice(3).join(" ") });
            } else if (line.startsWith("PLAZA ")) {
                // Only used for drawing: one ring (outline or hole) of a plaza.
                const f = line.trimEnd().split(" ");
                rawPlazas.push({ plaza: f[1], ring: ring(f.slice(2)) });
            } else if (line.startsWith("CAMPUS ")) {
                rawCampus.push(ring(line.trimEnd().split(" ").slice(1)));
            }
        }

        if (!rawNodes.length) throw new Error("map.txt has no nodes.");

        // Project latitude and longitude to meters around the middle of the
        // map. The campus is small enough for a flat projection.
        const lat0 = (minLat + maxLat) / 2;
        const lon0 = (minLon + maxLon) / 2;
        const metersPerLat = 110950;
        const metersPerLon = 111320 * Math.cos(lat0 * Math.PI / 180);
        const project = (lat, lon) => ({
            x: (lon - lon0) * metersPerLon,
            y: (lat0 - lat) * metersPerLat
        });

        const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        const grow = (b, p) => {
            b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x);
            b.minY = Math.min(b.minY, p.y); b.maxY = Math.max(b.maxY, p.y);
        };

        for (const n of rawNodes) {
            const p = project(n.lat, n.lon);
            map.nodes.set(n.id, p);
            grow(bounds, p);
        }
        map.bounds = bounds;

        // Road classes, widest last. The file has no road type, so the
        // capacity (and whether the road has a name) stands in for it.
        const classes = [
            { key: "service", meters: 4.5, minPx: 1, path: new Path2D() },
            { key: "local", meters: 7, minPx: 1.6, path: new Path2D() },
            { key: "main", meters: 9, minPx: 2.2, path: new Path2D() },
            { key: "major", meters: 12, minPx: 3, path: new Path2D() }
        ];
        const classOf = edge => {
            if (edge.capacity >= 3000) return 3;
            if (edge.capacity >= 1900) return 2;
            return edge.name ? 1 : 0;
        };

        // Every edge is listed once per direction. Draw each pair once.
        // A road that is drivable one way still gets drawn as a road.
        const seen = new Map();
        for (const edge of rawEdges) {
            const key = edge.from < edge.to ? edge.from + "|" + edge.to : edge.to + "|" + edge.from;
            const known = seen.get(key);
            if (!known) seen.set(key, edge);
            else if (edge.car && !known.car) seen.set(key, edge);
        }

        // Plazas are paved areas. The graph crosses each one with a straight
        // walkway between every pair of entrances, which is right for
        // routing but draws as a tangle, so the map paints the plaza as one
        // paved shape and leaves out the walkways inside it.
        const plazas = new Map(); // plaza number -> rings of {x, y}
        for (const raw of rawPlazas) {
            if (!plazas.has(raw.plaza)) plazas.set(raw.plaza, []);
            plazas.get(raw.plaza).push(raw.ring.map(([lat, lon]) => project(lat, lon)));
        }
        const ringPath = (path, points) => {
            points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
            path.closePath();
        };
        map.plazaPath = new Path2D();
        const plazaShapes = [];
        for (const rings of plazas.values()) {
            const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
            for (const points of rings) {
                ringPath(map.plazaPath, points);
                points.forEach(p => grow(box, p));
            }
            plazaShapes.push({ rings, box });
        }
        const onPlaza = p => plazaShapes.some(shape => {
            const { box } = shape;
            const near = 1.5; // meters: walkways along a plaza's edge count too
            if (p.x < box.minX - near || p.x > box.maxX + near || p.y < box.minY - near || p.y > box.maxY + near) return false;
            return insideRings(shape.rings, p) || distanceToRings(shape.rings, p) < near;
        });

        // The campus outline, and the area outside it for shading.
        map.campusPath = new Path2D();
        map.outsidePath = new Path2D();
        const far = 1e5; // meters, well past anything the view can show
        map.outsidePath.rect(-far, -far, 2 * far, 2 * far);
        for (const raw of rawCampus) {
            const points = raw.map(([lat, lon]) => project(lat, lon));
            ringPath(map.campusPath, points);
            ringPath(map.outsidePath, points);
        }

        map.walkPath = new Path2D();
        const named = new Map(); // road name -> list of [fromId, toId]
        for (const edge of seen.values()) {
            const a = map.nodes.get(edge.from), b = map.nodes.get(edge.to);
            if (!a || !b) continue;
            if (!edge.car && onPlaza({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) continue;
            const path = edge.car ? classes[classOf(edge)].path : map.walkPath;
            path.moveTo(a.x, a.y);
            path.lineTo(b.x, b.y);
            if (edge.car && edge.name) {
                if (!named.has(edge.name)) named.set(edge.name, { major: 0, edges: [] });
                const entry = named.get(edge.name);
                entry.edges.push([edge.from, edge.to]);
                entry.major = Math.max(entry.major, classOf(edge));
            }
        }
        map.layers = classes;
        map.roadLabels = buildRoadLabels(named);

        // Buildings
        const campus = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (const b of rawBuildings) {
            const p = project(b.lat, b.lon);
            grow(campus, p);
            map.buildings.push({
                name: b.name,
                short: b.name.length > 30 ? b.name.slice(0, 28).trimEnd() + "..." : b.name,
                x: p.x, y: p.y, rank: 0,
                // Roof color varies from building to building.
                palette: Object.assign({}, WALLS, ROOFS[map.buildings.length % ROOFS.length])
            });
        }
        map.campus = rawBuildings.length ? campus : bounds;
        rankBuildings();
        map.buildings.sort((a, b) => a.name.localeCompare(b.name));
    }

    // Even-odd test: is the point inside the rings (an outline and its holes)?
    function insideRings(rings, p) {
        let inside = false;
        for (const points of rings) {
            for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
                const a = points[i], b = points[j];
                if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
            }
        }
        return inside;
    }

    // Shortest distance from the point to any edge of the rings, in meters.
    function distanceToRings(rings, p) {
        let best = Infinity;
        for (const points of rings) {
            for (let i = 1; i < points.length; i++) {
                const a = points[i - 1], b = points[i];
                const dx = b.x - a.x, dy = b.y - a.y;
                const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
                best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
            }
        }
        return best;
    }

    // Join the edges of each named road into long polylines so a street
    // name can be written along the road instead of on every short edge.
    function buildRoadLabels(named) {
        const lines = [];

        for (const [name, entry] of named) {
            const links = new Map(); // node id -> edges touching it
            entry.edges.forEach((edge, i) => {
                for (const id of edge) {
                    if (!links.has(id)) links.set(id, []);
                    links.get(id).push(i);
                }
            });

            const used = new Array(entry.edges.length).fill(false);
            const walk = startId => {
                const ids = [startId];
                let current = startId;
                for (;;) {
                    const next = (links.get(current) || []).find(i => !used[i]);
                    if (next === undefined) break;
                    used[next] = true;
                    const [a, b] = entry.edges[next];
                    current = a === current ? b : a;
                    ids.push(current);
                    if (links.get(current).length !== 2) break;
                }
                return ids;
            };

            const chains = [];
            // Start at road ends and junctions first, then pick up loops.
            for (const [id, list] of links) {
                if (list.length === 2) continue;
                while (list.some(i => !used[i])) chains.push(walk(id));
            }
            for (const [id, list] of links) {
                if (list.some(i => !used[i])) chains.push(walk(id));
            }

            for (const ids of chains) {
                const points = ids.map(id => map.nodes.get(id));
                const cum = [0];
                for (let i = 1; i < points.length; i++) {
                    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
                }
                const length = cum[cum.length - 1];
                if (length > 25) lines.push({ name, points, cum, length, major: entry.major });
            }
        }

        // Longer roads get their labels placed first.
        lines.sort((a, b) => b.major - a.major || b.length - a.length);
        return lines;
    }

    // Order the buildings so that labels shown first are spread evenly over
    // the campus: each next building is the one farthest from those before.
    function rankBuildings() {
        const list = map.buildings;
        if (!list.length) return;
        const cx = (map.campus.minX + map.campus.maxX) / 2;
        const cy = (map.campus.minY + map.campus.maxY) / 2;
        const distance = list.map(b => Math.hypot(b.x - cx, b.y - cy));
        const ranked = new Array(list.length).fill(false);

        // First: the building nearest the middle of campus.
        let pick = distance.indexOf(Math.min(...distance));
        distance.fill(Infinity);
        for (let rank = 0; rank < list.length; rank++) {
            ranked[pick] = true;
            list[pick].rank = rank;
            let best = -1;
            for (let i = 0; i < list.length; i++) {
                if (ranked[i]) continue;
                distance[i] = Math.min(distance[i], Math.hypot(list[i].x - list[pick].x, list[i].y - list[pick].y));
                if (best < 0 || distance[i] > distance[best]) best = i;
            }
            pick = best;
        }
    }

    // ---------------------------------------------------------------
    // View transform
    // ---------------------------------------------------------------

    // Where the world origin lands on screen, rounded to a whole block so
    // the map moves in block steps and never shimmers while panning.
    function offset() {
        const b = view.b;
        return {
            x: Math.round((view.width / 2 - view.cx * view.k) / b) * b,
            y: Math.round((view.height / 2 - view.cy * view.k) / b) * b
        };
    }
    const toScreen = p => {
        const o = offset();
        return { x: p.x * view.k + o.x, y: p.y * view.k + o.y };
    };
    const toWorld = (sx, sy) => ({
        x: (sx - view.width / 2) / view.k + view.cx,
        y: (sy - view.height / 2) / view.k + view.cy
    });

    // Parts of the map hidden under the panels, so routes are fitted into
    // the part of the map that can actually be seen.
    function insets() {
        const area = canvas.getBoundingClientRect();
        const search = document.querySelector(".search-card").getBoundingClientRect();
        const pad = 28;

        if (phoneLayout.matches) {
            const sheet = $("results").getBoundingClientRect();
            return {
                left: pad, right: pad + 44,
                top: search.bottom - area.top + pad + 46, // clears the attribution and zoom buttons
                bottom: area.bottom - sheet.top + pad
            };
        }

        const side = document.querySelector(".sidebar").getBoundingClientRect();
        return { left: side.right - area.left + pad, right: pad + 56, top: pad + 44, bottom: pad + 36 };
    }

    // On a narrow window the strip to the right of the panel can be tiny
    // while there is plenty of room below it, so fitting may use either.
    function insetChoices() {
        const beside = insets();
        // With both ends chosen the panel grows to hold the results (and
        // may still be growing when this runs), so only use the side strip.
        if (phoneLayout.matches || (state.start && state.dest)) return [beside];
        const area = canvas.getBoundingClientRect();
        const side = document.querySelector(".sidebar").getBoundingClientRect();
        const below = { left: 28, right: beside.right, top: side.bottom - area.top + 28 + 30, bottom: beside.bottom };
        // On narrow windows the legend is stacked in the bottom right
        // corner, so keep the area below the panel clear of it.
        const legend = $("legend").getBoundingClientRect();
        if (legend.width && legend.left > area.left + area.width / 2) {
            below.right = Math.max(below.right, area.right - legend.left + 16);
        }
        return [beside, below];
    }

    function clampView() {
        view.k = clamp(view.k, view.kMin, view.kMax);
        if (!map.bounds) return;
        view.cx = clamp(view.cx, map.bounds.minX, map.bounds.maxX);
        view.cy = clamp(view.cy, map.bounds.minY, map.bounds.maxY);
    }

    // The view that shows the given bounds inside the visible map area.
    function viewForBounds(bounds, maxK) {
        const spanX = Math.max(30, bounds.maxX - bounds.minX);
        const spanY = Math.max(30, bounds.maxY - bounds.minY);

        // Use whichever visible area shows the bounds at the larger scale.
        let inset = null, scale = -1;
        for (const choice of insetChoices()) {
            const width = Math.max(40, view.width - choice.left - choice.right);
            const height = Math.max(40, view.height - choice.top - choice.bottom);
            const fits = Math.min(width / spanX, height / spanY);
            if (fits > scale) { scale = fits; inset = choice; }
        }

        const k = clamp(scale, view.kMin, maxK || view.kMax);
        return {
            k,
            cx: (bounds.minX + bounds.maxX) / 2 - (inset.left - inset.right) / 2 / k,
            cy: (bounds.minY + bounds.maxY) / 2 - (inset.top - inset.bottom) / 2 / k
        };
    }

    let animation = 0;
    function animateTo(target, duration) {
        cancelAnimationFrame(animation);
        if (reducedMotion.matches || !duration) {
            Object.assign(view, target);
            clampView();
            requestDraw();
            return;
        }

        const from = { cx: view.cx, cy: view.cy, k: view.k };
        const startTime = performance.now();
        const frame = now => {
            const t = clamp((now - startTime) / duration, 0, 1);
            const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            // Zoom is eased on a log scale so it feels even.
            view.k = from.k * Math.pow(target.k / from.k, e);
            view.cx = from.cx + (target.cx - from.cx) * e;
            view.cy = from.cy + (target.cy - from.cy) * e;
            clampView();
            draw();
            if (t < 1) animation = requestAnimationFrame(frame);
        };
        animation = requestAnimationFrame(frame);
    }

    // Zoom by a factor, keeping the world point under (sx, sy) fixed.
    function zoomAt(sx, sy, factor, animate) {
        const k = clamp(view.k * factor, view.kMin, view.kMax);
        const anchor = toWorld(sx, sy);
        const target = {
            k,
            cx: anchor.x - (sx - view.width / 2) / k,
            cy: anchor.y - (sy - view.height / 2) / k
        };
        if (animate) animateTo(target, 220);
        else {
            cancelAnimationFrame(animation);
            Object.assign(view, target);
            clampView();
            requestDraw();
        }
    }

    function routeBounds() {
        const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        const add = p => {
            bounds.minX = Math.min(bounds.minX, p.x); bounds.maxX = Math.max(bounds.maxX, p.x);
            bounds.minY = Math.min(bounds.minY, p.y); bounds.maxY = Math.max(bounds.maxY, p.y);
        };
        let any = false;
        for (const key of ["walk", "drive"]) {
            const route = state.routes[key];
            if (!route) continue;
            route.points.forEach(add);
            any = true;
        }
        if (state.start) { add(state.start); any = true; }
        if (state.dest) { add(state.dest); any = true; }
        return any ? bounds : null;
    }

    // Fit the route if there is one, otherwise show the whole campus.
    function fitView(animate) {
        const hasRoute = state.routes.walk || state.routes.drive || (state.start && state.dest);
        const bounds = hasRoute ? routeBounds() : map.campus;
        animateTo(viewForBounds(bounds, hasRoute ? 3.2 : view.kMax), animate ? 520 : 0);
    }

    function resize() {
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        view.width = Math.max(1, rect.width);
        view.height = Math.max(1, rect.height);
        canvas.width = Math.round(view.width * dpr);
        canvas.height = Math.round(view.height * dpr);

        // One map block is about 2 CSS pixels, and always a whole number of
        // device pixels.
        const blockDevice = Math.max(1, Math.round(2 * dpr));
        view.b = blockDevice / dpr;
        low.width = lowRoute.width = Math.ceil(canvas.width / blockDevice);
        low.height = lowRoute.height = Math.ceil(canvas.height / blockDevice);
        grass = null; // patterns belong to the canvas state, so rebuild it

        if (map.bounds) {
            // Never zoom out much past the whole map.
            const spanX = map.bounds.maxX - map.bounds.minX;
            const spanY = map.bounds.maxY - map.bounds.minY;
            view.kMin = 0.4 * Math.min(view.width / spanX, view.height / spanY);
            clampView();
        }

        // On phones the zoom buttons sit just under the search card.
        const search = document.querySelector(".search-card").getBoundingClientRect();
        document.documentElement.style.setProperty("--controls-top", Math.round(search.bottom + 8) + "px");

        draw();
    }

    // ---------------------------------------------------------------
    // Drawing
    // ---------------------------------------------------------------

    // The land, roads and routes are painted on a small off-screen canvas
    // where one pixel is one "block" (about 2 CSS pixels). That canvas is
    // then copied to the screen without smoothing, which gives the map its
    // chunky look. A block is always a whole number of device pixels, so
    // the blocks stay sharp on any display. Building icons, pins and name
    // plates are drawn on top at full resolution on the same block grid.
    // Routes get a block canvas of their own, copied up after the
    // building icons so a route is never buried under them.
    const low = document.createElement("canvas");
    const lctx = low.getContext("2d");
    const lowRoute = document.createElement("canvas");
    const rctx = lowRoute.getContext("2d");
    const GRASS_TILE = 64;
    let grass = null;
    let paving = null;

    // A repeating grass tile with a few lighter and darker blocks.
    function makeGrass() {
        const tile = document.createElement("canvas");
        tile.width = tile.height = GRASS_TILE;
        const t = tile.getContext("2d");
        t.fillStyle = COLORS.land;
        t.fillRect(0, 0, GRASS_TILE, GRASS_TILE);

        // A tiny fixed random number generator so the tile is the same on
        // every load.
        let seed = 11;
        const random = () => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed / 0x7fffffff;
        };
        for (let y = 0; y < GRASS_TILE; y += 2) {
            for (let x = 0; x < GRASS_TILE; x += 2) {
                const r = random();
                if (r < 0.13) t.fillStyle = COLORS.landLight;
                else if (r < 0.24) t.fillStyle = COLORS.landDark;
                else continue;
                t.fillRect(x, y, r < 0.05 ? 4 : 2, 2);
            }
        }
        grass = lctx.createPattern(tile, "repeat");

        // Paving stones for plazas: rows of 4 x 2 block slabs, every other
        // row shifted by half a slab.
        const stones = document.createElement("canvas");
        stones.width = 8;
        stones.height = 6;
        const p = stones.getContext("2d");
        p.fillStyle = COLORS.paving;
        p.fillRect(0, 0, 8, 6);
        p.fillStyle = COLORS.pavingJoint;
        p.fillRect(0, 0, 8, 1);
        p.fillRect(0, 3, 8, 1);
        p.fillRect(0, 1, 1, 2);
        p.fillRect(4, 4, 1, 2);
        paving = lctx.createPattern(stones, "repeat");
    }

    function draw() {
        const dpr = window.devicePixelRatio || 1;
        const b = view.b;
        const blockDevice = Math.round(b * dpr); // device pixels per block
        const k = view.k;
        const s = k / b;                          // blocks per meter
        const o = offset();
        const tx = Math.round(o.x / b), ty = Math.round(o.y / b);

        if (!grass) makeGrass();

        // Grass. The tile moves with the map in whole blocks.
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.save();
        lctx.translate(((tx % GRASS_TILE) + GRASS_TILE) % GRASS_TILE - GRASS_TILE, ((ty % GRASS_TILE) + GRASS_TILE) % GRASS_TILE - GRASS_TILE);
        lctx.fillStyle = grass;
        lctx.fillRect(0, 0, low.width + GRASS_TILE, low.height + GRASS_TILE);
        lctx.restore();

        if (map.ready) {
            // World layers: the transform maps meters to blocks, so the
            // prebuilt paths are simply re-stroked at the current zoom.
            // Line widths are given in meters (blocks / s).
            const world = () => lctx.setTransform(s, 0, 0, s, tx, ty);
            world();
            lctx.lineCap = "round";
            lctx.lineJoin = "round";

            // Plazas. The stone pattern is laid on the block grid (not in
            // meters) so the slabs stay crisp and move with the map.
            paving.setTransform(new DOMMatrix([1 / s, 0, 0, 1 / s, 0, 0]));
            lctx.fillStyle = paving;
            lctx.fill(map.plazaPath, "evenodd");
            lctx.strokeStyle = COLORS.pavingEdge;
            lctx.lineWidth = 1 / s;
            lctx.stroke(map.plazaPath);

            // Walkways: dirt paths
            lctx.strokeStyle = COLORS.path;
            lctx.lineWidth = clamp(1.7 * s, 1, 2.5) / s;
            lctx.stroke(map.walkPath);

            // Roads: all the casings first, then the fills, so that roads
            // of different classes join cleanly at intersections.
            const traffic = TRAFFIC[state.traffic];
            const tone = i => (i === 0 ? TRAFFIC.none : traffic);
            const widths = map.layers.map(layer => clamp(layer.meters * s, layer.minPx, 12));
            map.layers.forEach((layer, i) => {
                lctx.strokeStyle = tone(i).casing;
                lctx.lineWidth = (widths[i] + (widths[i] < 1.5 ? 1.2 : 2)) / s;
                lctx.stroke(layer.path);
            });
            map.layers.forEach((layer, i) => {
                lctx.strokeStyle = tone(i).fill;
                lctx.lineWidth = widths[i] / s;
                lctx.stroke(layer.path);
            });

            // The campus edge: the land outside is shaded, and the outline
            // is drawn as a dark fence with light posts.
            lctx.fillStyle = COLORS.outside;
            lctx.fill(map.outsidePath, "evenodd");
            lctx.lineCap = "butt";
            lctx.strokeStyle = COLORS.fence;
            lctx.lineWidth = 3 / s;
            lctx.stroke(map.campusPath);
            lctx.setLineDash([2 / s, 4 / s]);
            lctx.strokeStyle = COLORS.fenceLight;
            lctx.lineWidth = 1 / s;
            lctx.stroke(map.campusPath);
            lctx.setLineDash([]);
            lctx.lineCap = "round";

            // Routes, on their own layer. The walking blocks go on top so
            // the solid driving line still shows between them where the
            // two share a road.
            const routeWorld = () => rctx.setTransform(s, 0, 0, s, tx, ty);
            rctx.setTransform(1, 0, 0, 1, 0, 0);
            rctx.clearRect(0, 0, lowRoute.width, lowRoute.height);
            routeWorld();
            rctx.lineCap = "round";
            rctx.lineJoin = "round";
            if (state.stepFocus) drawStepFocus(state.stepFocus, s);
            for (const key of ["drive", "walk"]) {
                if (state.routes[key]) drawRoute(state.routes[key], s, tx, ty, routeWorld);
            }
        }

        // Copy the block canvas up to the screen with hard pixel edges.
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(low, 0, 0, low.width * blockDevice, low.height * blockDevice);
        if (!map.ready) return;

        // Screen layers: icons and text keep the same size at any zoom.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const taken = overlayRects(); // rectangles already used by labels, icons and controls
        const pins = drawBuildings(taken, () => {
            // Between the icons and the name plates: the route layer.
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(lowRoute, 0, 0, lowRoute.width * blockDevice, lowRoute.height * blockDevice);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        });
        drawRoadLabels(taken);
        pins();
        positionPopup();
    }

    // Trace the part of a route between two points, up to a distance limit.
    function tracePart(route, fromIndex, toIndex, limit) {
        const pts = route.points, cum = route.cum;
        rctx.beginPath();
        rctx.moveTo(pts[fromIndex].x, pts[fromIndex].y);
        for (let i = fromIndex + 1; i <= toIndex; i++) {
            if (cum[i] <= limit) {
                rctx.lineTo(pts[i].x, pts[i].y);
            } else {
                // Stop partway along this edge (route reveal animation).
                const t = (limit - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
                rctx.lineTo(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t);
                break;
            }
        }
    }

    function drawRoute(route, s, tx, ty, world) {
        const limit = route.length * state.reveal;
        const driving = route.mode === "drive";

        // A building is joined to the graph at its nearest node, which can
        // be a little way from the building's own point. A thin dashed
        // line closes that gap so the route visibly reaches both pins.
        const first = route.points[0], last = route.points[route.points.length - 1];
        rctx.beginPath();
        if (state.start && first) { rctx.moveTo(state.start.x, state.start.y); rctx.lineTo(first.x, first.y); }
        if (state.dest && last && state.reveal >= 1) { rctx.moveTo(last.x, last.y); rctx.lineTo(state.dest.x, state.dest.y); }
        rctx.setLineDash([2 / s, 2 / s]);
        rctx.lineCap = "butt";
        rctx.strokeStyle = COLORS.ink;
        rctx.lineWidth = 1 / s;
        rctx.stroke();
        rctx.setLineDash([]);

        for (const part of route.parts) {
            if (route.cum[part.from] >= limit) break;

            if (part.mode === "drive") {
                // Driving: a solid strip with square ends and a dark edge.
                tracePart(route, part.from, part.to, limit);
                rctx.lineCap = "square";
                rctx.lineJoin = "miter";
                rctx.miterLimit = 2;
                // Grows a little with zoom so it stays bolder than the road under it.
                const width = Math.round(clamp(0.5 * 9 * s, 3, 6));
                rctx.strokeStyle = COLORS.driveEdge;
                rctx.lineWidth = (width + 2) / s;
                rctx.stroke();
                rctx.strokeStyle = COLORS.drive;
                rctx.lineWidth = width / s;
                rctx.stroke();
                rctx.lineCap = "round";
                rctx.lineJoin = "round";
                continue;
            }

            // Walking: a trail of square blocks, each placed on a whole
            // block so every one is the same crisp shape.
            const fill = driving ? COLORS.driveWalk : COLORS.walk;
            const edge = driving ? COLORS.driveEdge : COLORS.walkEdge;
            const spacing = 5 / s; // meters between blocks
            const end = Math.min(route.cum[part.to], limit);
            rctx.setTransform(1, 0, 0, 1, 0, 0);
            for (let d = route.cum[part.from]; d <= end; d += spacing) {
                const p = pointAlong(route, d);
                const x = Math.round(p.x * s + tx), y = Math.round(p.y * s + ty);
                if (x < -4 || y < -4 || x > low.width + 4 || y > low.height + 4) continue;
                rctx.fillStyle = edge;
                rctx.fillRect(x - 2, y - 2, 4, 4);
                rctx.fillStyle = fill;
                rctx.fillRect(x - 1, y - 1, 2, 2);
            }
            world();
        }
    }

    // A wide light strip under the step that is hovered in the list.
    function drawStepFocus(focus, s) {
        tracePart(focus.route, focus.from, focus.to, Infinity);
        rctx.lineCap = "square";
        rctx.lineJoin = "miter";
        rctx.miterLimit = 2;
        rctx.strokeStyle = COLORS.focus;
        rctx.lineWidth = 9 / s;
        rctx.stroke();
        rctx.lineCap = "round";
        rctx.lineJoin = "round";
    }

    // The legend, zoom buttons and attribution sit on top of the map, so
    // name plates treat them as already taken.
    function overlayRects() {
        const area = canvas.getBoundingClientRect();
        const rects = [];
        for (const el of document.querySelectorAll(".legend, .map-controls, .attribution")) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height) rects.push({ x: r.left - area.left - 4, y: r.top - area.top - 4, w: r.width + 8, h: r.height + 8 });
        }
        return rects;
    }

    const overlaps = (a, list) => list.some(b => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);

    // ----- Pixel art for the map -----
    // Each sprite is a list of rows. A letter picks a color from a palette
    // and a dot is see-through. One letter is one block on the screen.

    const HOUSE = [
        "....ooo....",
        "...orRro...",
        "..orRRrro..",
        ".orrrrrrro.",
        "ooooooooooo",
        ".owwwwwwso.",
        ".owgwwgwso.",
        ".owwwwwwso.",
        ".owwddwwso.",
        ".ooooooooo."
    ];
    const HUT = [
        "..ooo..",
        ".orRro.",
        "orrrrro",
        "ooooooo",
        "owwwwso",
        "owdwwso",
        "ooooooo"
    ];
    const BLOCK = [
        "ooooo",
        "oRrro",
        "orrro",
        "owwso",
        "ooooo"
    ];
    const BANNER = [
        "ooooooooooo",
        "offfffffffo",
        "offfffffffo",
        "offfffffffo",
        "offfffffffo",
        "offfffffffo",
        "offfffffffo",
        "offfffffffo",
        "ooooooooooo",
        "....opo....",
        "....opo....",
        "....opo....",
        "...ooooo..."
    ];
    const LETTERS = {
        A: [".###.", "#...#", "#####", "#...#", "#...#"],
        B: ["####.", "#...#", "####.", "#...#", "####."]
    };
    const WALLS = { o: "#2b2118", w: "#f0deae", s: "#bf9f6a", g: "#8fd8f0", d: "#6b4426" };
    const ROOFS = [
        { r: "#b4502f", R: "#dd8358" },  // clay tiles
        { r: "#4b6a8c", R: "#7ea3c6" },  // slate
        { r: "#a9792a", R: "#dcb25a" }   // thatch
    ];

    // Paint a sprite with its top left corner at (x, y). unit is the size
    // of one sprite pixel in CSS pixels.
    function drawSprite(rows, palette, x, y, unit) {
        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            let c = 0;
            while (c < row.length) {
                const ch = row[c];
                let run = 1;
                while (c + run < row.length && row[c + run] === ch) run++;
                if (ch !== ".") {
                    ctx.fillStyle = palette[ch];
                    ctx.fillRect(x + c * unit, y + r * unit, run * unit, unit);
                }
                c += run;
            }
        }
    }

    // Round a screen position to the block grid.
    const snap = value => Math.round(value / view.b) * view.b;

    // A name plate: a flat sign with a dark edge and a hard shadow.
    function drawPlate(text, x, y, width, height, strong) {
        const edge = strong ? 2 : 1;
        ctx.fillStyle = "rgba(24,18,10,0.38)";
        ctx.fillRect(x + 2, y + 2, width, height);
        ctx.fillStyle = COLORS.ink;
        ctx.fillRect(x, y, width, height);
        ctx.fillStyle = strong ? COLORS.plateStrong : COLORS.plate;
        ctx.fillRect(x + edge, y + edge, width - edge * 2, height - edge * 2);
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(text, x + 6, y + height / 2 + 1);
    }

    // Draws building icons and name plates now and returns a function that
    // draws the start and destination banners (they go on top of the rest).
    function drawBuildings(taken, afterIcons) {
        const k = view.k;
        const unit = view.b;
        const sprite = k >= 0.9 ? HOUSE : k >= 0.32 ? HUT : BLOCK;
        const iconW = sprite[0].length * unit, iconH = sprite.length * unit;
        const bannerW = BANNER[0].length * unit, bannerH = BANNER.length * unit;
        const visible = [];
        const side = phoneLayout.matches ? null : document.querySelector(".sidebar").getBoundingClientRect();
        const clear = { left: side ? side.right + 12 : 6, right: view.width - 6 };
        const edges = { left: 6, right: view.width - 6 };

        for (const b of map.buildings) {
            const p = toScreen(b);
            if (p.x < -40 || p.y < -40 || p.x > view.width + 40 || p.y > view.height + 40) continue;
            const pinned = b === state.start || b === state.dest;
            // The space the icon (or banner) covers on screen.
            const box = pinned
                ? { x: snap(p.x - bannerW / 2), y: snap(p.y - bannerH), w: bannerW, h: bannerH }
                : { x: snap(p.x - iconW / 2), y: snap(p.y - iconH / 2), w: iconW, h: iconH };
            visible.push({ b, p, box, pinned });
        }

        // Ordinary name plates stay out from under the panel.
        if (side) {
            const area = canvas.getBoundingClientRect();
            taken.push({ x: side.left - area.left - 8, y: side.top - area.top - 8, w: side.width + 24, h: side.height + 24 });
        }

        // Icons
        for (const { b, box, pinned } of visible) {
            if (pinned) continue;
            if (b === state.hover || b === state.popup) {
                // A bright frame around the building under the pointer.
                ctx.fillStyle = COLORS.ink;
                ctx.fillRect(box.x - unit * 2, box.y - unit * 2, box.w + unit * 4, box.h + unit * 4);
                ctx.fillStyle = COLORS.plateStrong;
                ctx.fillRect(box.x - unit, box.y - unit, box.w + unit * 2, box.h + unit * 2);
            }
            drawSprite(sprite, b.palette, box.x, box.y, unit);
            taken.push(box);
        }
        for (const item of visible) {
            if (item.pinned) taken.push(item.box);
        }

        afterIcons();

        // Keep ordinary name plates off the routes: mark a small box every
        // few pixels along each route as taken.
        for (const key of ["walk", "drive"]) {
            const route = state.routes[key];
            if (!route) continue;
            const stride = 14 / k;
            for (let d = 0; d <= route.length; d += stride) {
                const p = toScreen(pointAlong(route, d));
                if (p.x < 0 || p.y < 0 || p.x > view.width || p.y > view.height) continue;
                taken.push({ x: p.x - 7, y: p.y - 7, w: 14, h: 14 });
            }
        }

        // Name plates: selected and hovered buildings first, then by rank.
        const special = b => (b === state.start || b === state.dest ? 0 : b === state.hover || b === state.popup ? 1 : 2);
        visible.sort((m, n) => special(m.b) - special(n.b) || m.b.rank - n.b.rank);

        ctx.font = "700 11px " + FONT;
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        const plateH = 18;
        for (const { b, box, pinned } of visible) {
            const level = special(b);
            const text = level < 2 && !phoneLayout.matches ? b.name : b.short;
            const plateW = Math.ceil(ctx.measureText(text).width) + 12;
            const limit = level === 0 ? clear : edges;
            const middle = box.y + Math.round((box.h - plateH) / 2);
            // Plates above or below slide sideways to stay on screen.
            const centered = clamp(box.x + Math.round((box.w - plateW) / 2), limit.left, Math.max(limit.left, limit.right - plateW));
            const gap = level < 2 ? 6 : 4;
            // Try right, left, below, above.
            const spots = [
                { x: box.x + box.w + gap, y: middle },
                { x: box.x - gap - plateW, y: middle },
                { x: centered, y: box.y + box.h + gap },
                { x: centered, y: box.y - gap - plateH }
            ];
            // Ordinary names need a clear spot or are skipped. Chosen and
            // hovered names always show: they take a clear spot if there
            // is one (so they do not cover the route), otherwise any spot.
            let placed = null;
            for (const needClear of level === 2 ? [true] : [true, false]) {
                for (const spot of spots) {
                    const plate = { x: spot.x - 2, y: spot.y - 2, w: plateW + 6, h: plateH + 6 };
                    // Keep names on screen (and the chosen buildings' names
                    // out from under the panel): try another side instead.
                    if (spot.x < limit.left || spot.x + plateW > limit.right) continue;
                    if (needClear && overlaps(plate, taken)) continue;
                    placed = plate;
                    break;
                }
                if (placed) break;
            }
            if (!placed && level < 2) placed = { x: centered - 2, y: box.y - gap - plateH - 2, w: plateW + 6, h: plateH + 6 };
            if (!placed) continue; // crowded: the name still shows on hover
            drawPlate(text, placed.x + 2, placed.y + 2, plateW, plateH, level < 2);
            taken.push(placed);
        }

        return () => {
            for (const { b, box, pinned } of visible) {
                if (!pinned) continue;
                const start = b === state.start;
                drawSprite(BANNER, { o: COLORS.ink, p: "#8a5a2b", f: start ? COLORS.start : COLORS.dest }, box.x, box.y, unit);
                drawSprite(LETTERS[start ? "A" : "B"], { "#": "#ffffff" }, box.x + unit * 3, box.y + unit * 2, unit);
            }
        };
    }

    const FONT = 'ui-monospace, "SF Mono", "Cascadia Mono", "Segoe UI Mono", Menlo, Consolas, "Liberation Mono", monospace';
    const textWidths = new Map();

    function drawRoadLabels(taken) {
        const k = view.k;
        if (k < 0.45) return;
        ctx.font = "700 11px " + FONT;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.lineJoin = "miter";
        ctx.miterLimit = 2;

        for (const line of map.roadLabels) {
            // Small streets only get names once zoomed in.
            if (line.major < 2 && k < 0.8) continue;
            if (line.major < 1 && k < 1.5) continue;

            let width = textWidths.get(line.name);
            if (width === undefined) {
                width = ctx.measureText(line.name).width;
                textWidths.set(line.name, width);
            }
            const screenLength = line.length * k;
            if (screenLength < width * 1.25) continue;

            // Repeat the name along long roads, about every 460 pixels.
            const count = Math.max(1, Math.round(screenLength / 460));
            for (let n = 0; n < count; n++) {
                const at = line.length * (n + 0.5) / count;
                const a = pointAlong(line, at - width / 2 / k);
                const b = pointAlong(line, at + width / 2 / k);
                const mid = toScreen(pointAlong(line, at));
                if (mid.x < -60 || mid.y < -20 || mid.x > view.width + 60 || mid.y > view.height + 20) continue;

                let angle = Math.atan2(b.y - a.y, b.x - a.x);
                if (angle > Math.PI / 2) angle -= Math.PI;
                if (angle < -Math.PI / 2) angle += Math.PI;

                // Box around the rotated text, for the overlap check.
                const w = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * 14;
                const h = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * 14;
                const box = { x: mid.x - w / 2 - 4, y: mid.y - h / 2 - 4, w: w + 8, h: h + 8 };
                if (overlaps(box, taken)) continue;
                taken.push(box);

                ctx.save();
                ctx.translate(Math.round(mid.x), Math.round(mid.y));
                ctx.rotate(angle);
                ctx.strokeStyle = COLORS.ink;
                ctx.lineWidth = 3;
                ctx.strokeText(line.name, 0, 0.5);
                ctx.fillStyle = COLORS.roadLabel;
                ctx.fillText(line.name, 0, 0.5);
                ctx.restore();
            }
        }
        ctx.textAlign = "left";
    }

    // Point at a distance along a polyline that has points and cum.
    function pointAlong(line, distance) {
        const pts = line.points, cum = line.cum;
        const d = clamp(distance, 0, cum[cum.length - 1]);
        let lo = 0, hi = cum.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] <= d) lo = mid; else hi = mid;
        }
        const t = (d - cum[lo]) / (cum[hi] - cum[lo] || 1);
        return {
            x: pts[lo].x + (pts[hi].x - pts[lo].x) * t,
            y: pts[lo].y + (pts[hi].y - pts[lo].y) * t
        };
    }

    // ---------------------------------------------------------------
    // Pointer, wheel and keyboard input on the map
    // ---------------------------------------------------------------

    function buildingAt(sx, sy, reach) {
        let best = null, bestDistance = reach;
        const check = (b, bx, by) => {
            const d = Math.hypot(bx - sx, by - sy);
            if (d < bestDistance) { bestDistance = d; best = b; }
        };
        for (const b of map.buildings) {
            const p = toScreen(b);
            check(b, p.x, p.y);
            // The head of a start or destination pin is above its point.
            if (b === state.start || b === state.dest) check(b, p.x, p.y - 16);
        }
        return best;
    }

    const pointers = new Map();
    let gesture = null;

    function localPoint(event) {
        const rect = canvas.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    canvas.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        cancelAnimationFrame(animation);
        pointers.set(event.pointerId, localPoint(event));

        if (pointers.size === 1) {
            const p = localPoint(event);
            gesture = { type: "pan", startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false };
        } else if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            gesture = {
                type: "pinch", moved: true,
                distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
                midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2
            };
        }
    });

    canvas.addEventListener("pointermove", event => {
        const p = localPoint(event);

        if (!pointers.has(event.pointerId)) {
            // Plain hover with a mouse.
            if (event.pointerType !== "mouse" || !map.ready) return;
            const hit = buildingAt(p.x, p.y, 14);
            if (hit !== state.hover) {
                state.hover = hit;
                canvas.classList.toggle("is-pointing", !!hit);
                requestDraw();
            }
            return;
        }

        pointers.set(event.pointerId, p);
        if (!gesture) return;

        if (gesture.type === "pan" && pointers.size === 1) {
            if (!gesture.moved && Math.hypot(p.x - gesture.startX, p.y - gesture.startY) < 5) return;
            if (!gesture.moved) {
                gesture.moved = true;
                canvas.classList.add("is-dragging");
            }
            view.cx -= (p.x - gesture.lastX) / view.k;
            view.cy -= (p.y - gesture.lastY) / view.k;
            gesture.lastX = p.x;
            gesture.lastY = p.y;
            clampView();
            requestDraw();
        } else if (gesture.type === "pinch" && pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
            // Follow the fingers: pan by the midpoint, zoom about it.
            view.cx -= (midX - gesture.midX) / view.k;
            view.cy -= (midY - gesture.midY) / view.k;
            zoomAt(midX, midY, distance / gesture.distance, false);
            gesture.distance = distance;
            gesture.midX = midX;
            gesture.midY = midY;
        }
    });

    function endPointer(event) {
        if (!pointers.has(event.pointerId)) return;
        const p = pointers.get(event.pointerId);
        pointers.delete(event.pointerId);
        canvas.classList.remove("is-dragging");

        if (gesture && gesture.type === "pan" && !gesture.moved && event.type === "pointerup") {
            const reach = event.pointerType === "mouse" ? 14 : 24;
            const hit = map.ready ? buildingAt(p.x, p.y, reach) : null;
            openPopup(hit);
        }

        if (pointers.size === 1) {
            // One finger left after a pinch: carry on as a pan.
            const rest = [...pointers.values()][0];
            gesture = { type: "pan", startX: rest.x, startY: rest.y, lastX: rest.x, lastY: rest.y, moved: true };
        } else if (pointers.size === 0) {
            gesture = null;
        }
    }
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("pointerleave", () => {
        if (state.hover) {
            state.hover = null;
            canvas.classList.remove("is-pointing");
            requestDraw();
        }
    });

    canvas.addEventListener("wheel", event => {
        event.preventDefault();
        if (!map.ready) return;
        // Lines and pages are turned into rough pixel amounts.
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
        const delta = clamp(event.deltaY * unit, -240, 240);
        // A trackpad pinch arrives as a wheel event with ctrlKey set and
        // small deltas, so it gets a stronger factor.
        const strength = event.ctrlKey ? 0.012 : 0.0022;
        const p = localPoint(event);
        zoomAt(p.x, p.y, Math.exp(-delta * strength), false);
    }, { passive: false });

    canvas.addEventListener("dblclick", event => {
        const p = localPoint(event);
        if (map.ready && !buildingAt(p.x, p.y, 14)) zoomAt(p.x, p.y, event.shiftKey ? 0.5 : 2, true);
    });

    canvas.addEventListener("keydown", event => {
        const step = 80 / view.k;
        const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (moves[event.key]) {
            view.cx += moves[event.key][0];
            view.cy += moves[event.key][1];
            clampView();
            requestDraw();
        } else if (event.key === "+" || event.key === "=") {
            zoomAt(view.width / 2, view.height / 2, 1.6, true);
        } else if (event.key === "-" || event.key === "_") {
            zoomAt(view.width / 2, view.height / 2, 1 / 1.6, true);
        } else if (event.key === "0") {
            fitView(true);
        } else if (event.key === "Escape") {
            openPopup(null);
        } else {
            return;
        }
        event.preventDefault();
    });

    // Zoom buttons zoom about the middle of the visible part of the map.
    function visibleCenter() {
        const inset = insets();
        return {
            x: (inset.left + view.width - inset.right) / 2,
            y: (inset.top + view.height - inset.bottom) / 2
        };
    }
    $("zoom-in").addEventListener("click", () => { const c = visibleCenter(); zoomAt(c.x, c.y, 1.7, true); });
    $("zoom-out").addEventListener("click", () => { const c = visibleCenter(); zoomAt(c.x, c.y, 1 / 1.7, true); });
    $("zoom-fit").addEventListener("click", () => fitView(true));

    // ---------------------------------------------------------------
    // Building popup
    // ---------------------------------------------------------------

    const popup = $("popup");

    function openPopup(building) {
        state.popup = building;
        if (building) {
            $("popup-name").textContent = building.name;
            popup.hidden = false;
            // Restart the little pop animation.
            popup.style.animation = "none";
            void popup.offsetWidth;
            popup.style.animation = "";
        } else {
            popup.hidden = true;
        }
        requestDraw();
    }

    function positionPopup() {
        if (!state.popup) return;
        const p = toScreen(state.popup);
        const width = popup.offsetWidth, height = popup.offsetHeight;
        const pinned = state.popup === state.start || state.popup === state.dest;
        const gapAbove = pinned ? 40 : 26;

        const inset = phoneLayout.matches ? insets() : { top: 8, bottom: 8 };
        const below = p.y - gapAbove - height < inset.top - 20;
        const left = clamp(p.x - width / 2, 8, view.width - width - 8);
        const top = below ? p.y + 26 : p.y - gapAbove - height;

        popup.classList.toggle("is-below", below);
        popup.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        popup.style.setProperty("--arrow-x", clamp(p.x - left, 16, width - 16) + "px");
    }

    $("popup-close").addEventListener("click", () => { openPopup(null); canvas.focus(); });
    $("popup-from").addEventListener("click", () => { const b = state.popup; openPopup(null); setEndpoint("start", b); });
    $("popup-to").addEventListener("click", () => { const b = state.popup; openPopup(null); setEndpoint("dest", b); });
    popup.addEventListener("keydown", event => {
        if (event.key === "Escape") { openPopup(null); canvas.focus(); }
    });

    // ---------------------------------------------------------------
    // Search boxes (accessible comboboxes)
    // ---------------------------------------------------------------

    const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    // Buildings whose name contains every typed word. Names that start
    // with the text come first, then names with a word that starts with it.
    function searchBuildings(query) {
        const q = normalize(query);
        if (!q) return map.buildings.slice();
        const words = q.split(" ");
        const results = [];

        for (const b of map.buildings) {
            const name = normalize(b.name);
            if (!words.every(word => name.includes(word))) continue;
            let score = 2;
            if (name.startsWith(q)) score = 0;
            else if ((" " + name).includes(" " + words[0])) score = 1;
            results.push({ b, score });
        }
        results.sort((m, n) => m.score - n.score || m.b.name.localeCompare(n.b.name));
        return results.map(r => r.b);
    }

    // The name with the typed text wrapped in <mark>.
    function highlight(name, query) {
        const fragment = document.createDocumentFragment();
        const word = query.trim().split(/\s+/)[0] || "";
        const at = word ? name.toLowerCase().indexOf(word.toLowerCase()) : -1;
        if (at < 0) {
            fragment.append(name);
        } else {
            fragment.append(name.slice(0, at), el("mark", null, name.slice(at, at + word.length)), name.slice(at + word.length));
        }
        return fragment;
    }

    function createCombo(which, root) {
        const input = root.querySelector("input");
        const list = root.querySelector("ul");
        const clear = root.querySelector(".combo-clear");
        let options = [];
        let active = -1;

        const isOpen = () => !list.hidden;

        function close() {
            list.hidden = true;
            input.setAttribute("aria-expanded", "false");
            input.removeAttribute("aria-activedescendant");
            active = -1;
        }

        function setActive(index, scroll) {
            active = index;
            [...list.children].forEach((item, i) => {
                item.classList.toggle("is-active", i === index);
                item.setAttribute("aria-selected", i === index ? "true" : "false");
            });
            if (index >= 0 && list.children[index]) {
                input.setAttribute("aria-activedescendant", list.children[index].id);
                if (scroll) list.children[index].scrollIntoView({ block: "nearest" });
            } else {
                input.removeAttribute("aria-activedescendant");
            }
        }

        function open() {
            const query = state[which] && input.value === state[which].name ? "" : input.value;
            options = searchBuildings(query);
            list.replaceChildren();

            const other = which === "start" ? state.dest : state.start;
            options.forEach((b, i) => {
                const item = el("li", { role: "option", id: `${which}-option-${i}`, "aria-selected": "false" }, highlight(b.name, query));
                if (b === other) item.append(el("small", null, which === "start" ? "destination" : "start"));
                list.append(item);
            });
            if (!options.length) {
                list.append(el("li", { class: "combo-empty", role: "option", "aria-disabled": "true", "aria-selected": "false" }, `No building matches "${input.value.trim()}"`));
            }

            list.hidden = false;
            list.scrollTop = 0;
            input.setAttribute("aria-expanded", "true");
            setActive(query && options.length ? 0 : -1, false);
        }

        function choose(building) {
            close();
            setEndpoint(which, building);
        }

        function sync() {
            input.value = state[which] ? state[which].name : "";
            clear.hidden = !input.value;
        }

        input.addEventListener("focus", () => {
            input.select();
            if (map.ready) open();
        });
        input.addEventListener("input", () => {
            clear.hidden = !input.value;
            if (map.ready) open();
        });
        input.addEventListener("blur", () => {
            close();
            sync(); // put back the chosen name if the text was left half typed
        });

        input.addEventListener("keydown", event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (!isOpen()) { open(); return; }
                if (!options.length) return;
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next = active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length;
                setActive(next, true);
            } else if (event.key === "Home" && isOpen() && options.length) {
                event.preventDefault();
                setActive(0, true);
            } else if (event.key === "End" && isOpen() && options.length) {
                event.preventDefault();
                setActive(options.length - 1, true);
            } else if (event.key === "Enter") {
                event.preventDefault();
                if (isOpen() && options.length) {
                    choose(options[active >= 0 ? active : 0]);
                    // Move on to the destination after picking a start.
                    if (which === "start" && !state.dest) $("dest-input").focus();
                    else input.blur();
                }
            } else if (event.key === "Escape") {
                if (isOpen()) {
                    event.preventDefault();
                    close();
                    sync();
                    input.select();
                }
            }
        });

        // pointerdown would move focus out of the input, so stop that and
        // choose on click instead.
        list.addEventListener("pointerdown", event => event.preventDefault());
        list.addEventListener("click", event => {
            const item = event.target.closest("li");
            if (!item || item.getAttribute("aria-disabled")) return;
            const index = [...list.children].indexOf(item);
            if (options[index]) {
                choose(options[index]);
                if (which === "start" && !state.dest) $("dest-input").focus();
                else input.blur();
            }
        });
        list.addEventListener("pointermove", event => {
            const item = event.target.closest("li");
            if (!item) return;
            const index = [...list.children].indexOf(item);
            if (index !== active && options[index]) setActive(index, false);
        });

        clear.addEventListener("click", () => {
            setEndpoint(which, null);
            input.focus();
        });

        return { sync };
    }

    const combos = {
        start: createCombo("start", $("combo-start")),
        dest: createCombo("dest", $("combo-dest"))
    };

    $("route-form").addEventListener("submit", event => event.preventDefault());

    $("swap").addEventListener("click", () => {
        const { start, dest } = state;
        state.start = dest;
        state.dest = start;
        combos.start.sync();
        combos.dest.sync();
        updateRoute(true);
    });

    // Clear both ends and go back to the whole campus.
    $("clear-route").addEventListener("click", event => {
        openPopup(null);
        state.start = null;
        state.dest = null;
        combos.start.sync();
        combos.dest.sync();
        updateRoute(false);
        fitView(true);
        // The button is now disabled, so a keyboard user's focus moves to the
        // start field. A mouse click (detail > 0) leaves the suggestion list
        // closed instead of popping it open over the panel.
        if (event.detail === 0) $("start-input").focus();
    });

    function setEndpoint(which, building) {
        const other = which === "start" ? "dest" : "start";
        // Picking the building that is already at the other end swaps them.
        if (building && state[other] === building) state[other] = state[which];
        state[which] = building;
        combos.start.sync();
        combos.dest.sync();
        updateRoute(true);

        // With only one end chosen, make sure it can be seen.
        if (building && !(state.start && state.dest)) {
            const p = toScreen(building);
            const inset = insets();
            const hidden = p.x < inset.left || p.x > view.width - inset.right || p.y < inset.top || p.y > view.height - inset.bottom;
            if (hidden) {
                const pad = 150;
                animateTo(viewForBounds({ minX: building.x - pad, maxX: building.x + pad, minY: building.y - pad, maxY: building.y + pad }, Math.max(view.k, 1.2)), 450);
            }
        }
    }

    // ---------------------------------------------------------------
    // Mode and traffic controls
    // ---------------------------------------------------------------

    document.querySelectorAll('input[name="mode"]').forEach(input => {
        input.addEventListener("change", () => {
            state.mode = input.value;
            updateTrafficHint();
            updateRoute(true);
        });
    });

    document.querySelectorAll('input[name="traffic"]').forEach(input => {
        input.addEventListener("change", () => {
            state.traffic = input.value;
            updateLegend();
            requestDraw();
            updateRoute(false);
        });
    });

    function updateTrafficHint() {
        $("traffic-hint").textContent = state.mode === "walk" ? "- only changes driving time" : "";
    }

    function updateLegend() {
        const traffic = TRAFFIC[state.traffic];
        $("legend-road-swatch").style.background = traffic.fill;
        $("legend-road-swatch").style.borderColor = traffic.casing;
        $("legend-road-text").textContent = state.traffic === "none" ? "Road" : `Road (${traffic.label.toLowerCase()} traffic)`;
    }

    // ---------------------------------------------------------------
    // Asking the server for routes
    // ---------------------------------------------------------------

    const routeCache = new Map();
    let requestNumber = 0;

    // Routes come from the project's C++ route code (route_json.cpp,
    // Dijkstra in shortest_path.cpp, weights in calc_weight.cpp), compiled
    // to WebAssembly by `make web` into route_engine.js / route_engine.wasm,
    // so the site needs no server to find routes. The engine reads the same
    // map.txt the page draws.
    let engineReady = Promise.reject(new Error("The map is not loaded yet."));
    engineReady.catch(() => {});

    function startEngine(mapText) {
        engineReady = (async () => {
            if (typeof createRouteEngine !== "function") throw new Error("route_engine.js did not load.");

            // Download the .wasm file here and hand it over, instead of
            // letting the loader stream it: streaming needs the server to
            // label the file application/wasm, and some hosts (volweb) do not.
            const response = await fetch("route_engine.wasm");
            if (!response.ok) throw new Error(`Could not load route_engine.wasm (HTTP ${response.status}).`);
            const bytes = await response.arrayBuffer();

            const engine = await new Promise((resolve, reject) => {
                createRouteEngine({
                    instantiateWasm(imports, done) {
                        WebAssembly.instantiate(bytes, imports).then(result => done(result.instance), reject);
                        return {};
                    }
                }).then(resolve, reject);
            });

            engine.FS.writeFile("/map.txt", mapText);
            if (!engine.ccall("campus_load", "number", ["string"], ["/map.txt"])) {
                throw new Error("The route engine could not read map.txt.");
            }
            return engine;
        })();
        engineReady.catch(error => console.error(error));
    }

    async function fetchRoute(mode, traffic) {
        // Traffic never changes a walking route, so walking always asks
        // with no traffic and the answer is reused.
        const level = mode === "walk" ? "none" : traffic;
        const key = [state.start.name, state.dest.name, mode, level].join("|");
        if (routeCache.has(key)) return routeCache.get(key);

        // The C++ route code answers with one JSON object: the route, or an
        // error such as an unknown building.
        let data;
        try {
            const engine = await engineReady;
            data = JSON.parse(engine.ccall("campus_route", "string",
                ["string", "string", "string", "string"],
                [state.start.name, state.dest.name, mode, level]));
        } catch (error) {
            console.error(error);
            throw new Error("The route finder could not run. Try reloading the page.");
        }
        if (data.error) throw new Error(data.error);

        const route = prepareRoute(data);
        routeCache.set(key, route);
        return route;
    }

    // A refit asked for by a request that a newer one replaced (say, the
    // traffic level changed before the route came back) is still owed.
    let refitPending = false;

    async function updateRoute(refit) {
        const number = ++requestNumber;
        refitPending = refitPending || refit;
        state.stepFocus = null;

        if (!state.start || !state.dest) {
            state.routes = {};
            state.status = "idle";
            renderResults();
            requestDraw();
            return;
        }

        const modes = state.mode === "both" ? ["walk", "drive"] : [state.mode];

        // Only show the loading state if the answer is slow, so quick
        // answers do not make the panel flicker.
        const slow = setTimeout(() => {
            if (number !== requestNumber) return;
            state.status = "loading";
            renderResults();
        }, 140);

        try {
            const results = await Promise.all(modes.map(mode => fetchRoute(mode, state.traffic)));
            if (number !== requestNumber) return;

            const before = Object.values(state.routes);
            state.routes = {};
            modes.forEach((mode, i) => { state.routes[mode] = results[i]; });
            if (!state.routes[state.active]) state.active = modes[0];
            state.status = "ready";
            state.error = null;
            renderResults();

            // Draw the line in only when a route is new on the map.
            const changed = results.some(route => !before.includes(route));
            if (changed && before.every(route => !results.includes(route))) revealRoutes();
            else { state.reveal = 1; requestDraw(); }
            if (refitPending) fitView(true);
            refitPending = false;
        } catch (error) {
            if (number !== requestNumber) return;
            state.routes = {};
            state.status = "error";
            state.error = error.message;
            renderResults();
            requestDraw();
        } finally {
            clearTimeout(slow);
        }
    }

    let revealFrame = 0;
    function revealRoutes() {
        cancelAnimationFrame(revealFrame);
        if (reducedMotion.matches) {
            state.reveal = 1;
            requestDraw();
            return;
        }
        const startTime = performance.now();
        const frame = now => {
            const t = clamp((now - startTime) / 750, 0, 1);
            state.reveal = 1 - Math.pow(1 - t, 3);
            requestDraw();
            if (t < 1) revealFrame = requestAnimationFrame(frame);
        };
        state.reveal = 0;
        revealFrame = requestAnimationFrame(frame);
    }

    // Turn the server's answer into points for drawing and steps to list.
    function prepareRoute(data) {
        const points = [];
        const edges = [];

        for (const edge of data.edges) {
            const a = map.nodes.get(edge.from), b = map.nodes.get(edge.to);
            if (!a || !b) continue;
            if (!points.length) points.push(a);
            points.push(b);
            edges.push(edge);
        }

        const cum = [0];
        for (let i = 1; i < points.length; i++) {
            cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
        }

        // Runs of edges traveled the same way (a drive has a walk at each end).
        const parts = [];
        edges.forEach((edge, i) => {
            const last = parts[parts.length - 1];
            if (last && last.mode === edge.mode) last.to = i + 1;
            else parts.push({ mode: edge.mode, from: i, to: i + 1 });
        });

        const route = {
            mode: data.mode,
            traffic: data.traffic,
            distance: data.distance_m,
            time: data.time_s,
            freeTime: data.free_flow_time_s,
            destination: data.destination.name,
            points, cum, edges, parts,
            length: cum[cum.length - 1] || 0
        };
        route.driveDistance = edges.reduce((sum, e) => sum + (e.mode === "drive" ? e.length_m : 0), 0);
        route.walkTime = edges.reduce((sum, e) => sum + (e.mode === "walk" ? e.time_s : 0), 0);
        route.steps = buildSteps(route);
        route.via = mainRoad(route);
        return route;
    }

    // The named road that covers the most distance, for "via ..." text.
    function mainRoad(route) {
        const totals = new Map();
        for (const edge of route.edges) {
            if (!edge.name || (route.mode === "drive" && edge.mode !== "drive")) continue;
            totals.set(edge.name, (totals.get(edge.name) || 0) + edge.length_m);
        }
        let best = "", most = 0;
        for (const [name, total] of totals) {
            if (total > most) { most = total; best = name; }
        }
        return most >= Math.max(60, route.distance * 0.15) ? best : "";
    }

    // ---------------------------------------------------------------
    // Turn-by-turn steps
    // ---------------------------------------------------------------

    // Signed angle from heading a to heading b in degrees (-180..180).
    // Screen y points down, so a positive angle is a right turn.
    function turnBetween(a, b) {
        let angle = (b - a) * 180 / Math.PI;
        while (angle > 180) angle -= 360;
        while (angle < -180) angle += 360;
        return angle;
    }

    const heading = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);

    function compass(angle) {
        // atan2 with y down: 0 is east, 90 degrees is south.
        const names = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"];
        const index = Math.round(((angle * 180 / Math.PI) + 360) % 360 / 45) % 8;
        return names[index];
    }

    function buildSteps(route) {
        const { points, cum, edges } = route;
        const n = edges.length;
        if (!n) return [];

        // The turn at each node between two edges. Headings are measured
        // over about 12 meters on each side so tiny kinks in a walkway do
        // not read as turns, but real corners still do.
        const look = 12;
        const turnAt = i => {
            const before = pointAlong(route, cum[i] - look);
            const after = pointAlong(route, cum[i] + look);
            return turnBetween(heading(before, points[i]), heading(points[i], after));
        };

        // Where a new step starts: the road name or travel mode changes,
        // or there is a clear turn.
        const breaks = [];
        for (let i = 1; i < n; i++) {
            const modeChange = edges[i].mode !== edges[i - 1].mode;
            const nameChange = edges[i].name !== edges[i - 1].name;
            const turn = turnAt(i);
            if (modeChange || nameChange || Math.abs(turn) >= 40) {
                breaks.push({ at: i, turn, modeChange, nameChange });
            }
        }

        // One corner can show up as a turn at a few nodes in a row.
        // Keep the sharpest of any turns closer than 14 meters together.
        const kept = [];
        for (const b of breaks) {
            const last = kept[kept.length - 1];
            const close = last && cum[b.at] - cum[last.at] < 14;
            if (close && !b.modeChange && !last.modeChange && !b.nameChange && !last.nameChange) {
                if (Math.abs(b.turn) > Math.abs(last.turn)) kept[kept.length - 1] = b;
            } else {
                kept.push(b);
            }
        }

        let steps = [{ from: 0, turn: 0, first: true }];
        for (const b of kept) steps.push({ from: b.at, turn: b.turn, modeChange: b.modeChange });
        steps.forEach((step, i) => {
            step.to = i + 1 < steps.length ? steps[i + 1].from : n;
            step.mode = edges[step.from].mode;
            step.length = 0;
            // Name the step after the road that covers most of it.
            const names = new Map();
            for (let e = step.from; e < step.to; e++) {
                step.length += edges[e].length_m;
                names.set(edges[e].name, (names.get(edges[e].name) || 0) + edges[e].length_m);
            }
            step.name = edges[step.from].name || [...names].sort((a, b) => b[1] - a[1])[0][0];
        });

        // Fold very short steps into a neighbor: a 4 meter step is noise.
        const merged = [];
        for (const step of steps) {
            const last = merged[merged.length - 1];
            if (last && last.mode === step.mode && !step.modeChange) {
                const straight = Math.abs(step.turn) < 28;
                const sameRoad = step.name === last.name;
                if (last.length < 9 && !last.first) {
                    // The step before was tiny: treat both turns as one.
                    last.turn = clamp(last.turn + step.turn, -179, 179);
                    last.to = step.to;
                    last.length += step.length;
                    last.name = step.name || last.name;
                    continue;
                }
                // A gentle bend that keeps the same road name is just the
                // road curving, not a turn the traveler has to make.
                const bend = sameRoad && step.name && Math.abs(step.turn) < 55;
                if (bend || straight && (sameRoad || !step.name && step.length < 40 || step.length < 9)) {
                    last.to = step.to;
                    last.length += step.length;
                    continue;
                }
            }
            merged.push(step);
        }
        steps = merged;

        // Words and icons
        steps.forEach((step, i) => {
            const previous = steps[i - 1];
            const road = step.name;
            const abs = Math.abs(step.turn);
            const side = step.turn > 0 ? "right" : "left";
            const direction = compass(heading(points[step.from], pointAlong(route, cum[step.from] + 25)));
            step.flip = step.turn < 0;

            if (step.first || step.modeChange) {
                const verb = step.mode === "drive" ? "Drive" : (step.first ? "Walk" : "Park and walk");
                step.icon = step.mode;
                step.flip = false;
                step.text = [verb + " " + direction + (road ? " on " : ""), road];
                if (step.first) step.origin = true;
                return;
            }

            const sameRoad = previous && previous.name === road;
            if (abs < 28) {
                step.icon = "straight";
                step.flip = false;
                step.text = road && !sameRoad ? ["Continue onto ", road] : ["Continue straight", ""];
            } else {
                let phrase;
                if (abs < 55) { step.icon = "slight"; phrase = "Slight " + side; }
                else if (abs < 125) { step.icon = "turn"; phrase = "Turn " + side; }
                else if (abs < 165) { step.icon = "sharp"; phrase = "Sharp " + side; }
                else if (step.mode === "drive") { step.icon = "uturn"; phrase = "Make a U-turn"; }
                else { step.icon = "uturn"; phrase = "Turn around"; }
                if (step.icon === "uturn") step.flip = false;
                if (road && sameRoad) step.text = [phrase + " to stay on ", road];
                else if (road) step.text = [phrase + " onto ", road];
                else step.text = [phrase + (step.mode === "drive" ? " onto an unnamed road" : " onto a walkway"), ""];
            }
        });

        return steps;
    }

    // ---------------------------------------------------------------
    // Results panel
    // ---------------------------------------------------------------

    function formatTime(seconds) {
        const minutes = Math.round(seconds / 60);
        if (seconds < 45) return { value: "<1", unit: "min", plain: "less than a minute" };
        if (minutes < 60) return { value: String(minutes), unit: "min", plain: minutes + " min" };
        const hours = Math.floor(minutes / 60), rest = minutes % 60;
        return { value: `${hours} h ${rest}`, unit: "min", plain: `${hours} h ${rest} min` };
    }

    function formatDistance(meters) {
        const feet = meters * 3.28084;
        if (feet < 500) return Math.max(10, Math.round(feet / 10) * 10) + " ft";
        const miles = meters / 1609.344;
        if (miles < 0.1) return Math.round(feet / 50) * 50 + " ft";
        return (miles < 10 ? miles.toFixed(1) : Math.round(miles)) + " mi";
    }

    const MODE_LABEL = { walk: "Walk", drive: "Drive" };

    function routeCard(route, selectable, fastest) {
        const time = formatTime(route.time);
        const delay = route.time - route.freeTime;
        const card = el(selectable ? "button" : "div", { class: "route-card is-" + route.mode });
        if (selectable) {
            card.type = "button";
            card.setAttribute("aria-pressed", String(state.active === route.mode));
            card.addEventListener("click", () => {
                state.active = route.mode;
                state.stepFocus = null;
                renderResults();
                requestDraw();
            });
        }

        const head = el("div", { class: "route-card-head" }, el("span", { html: ICONS[route.mode] }), MODE_LABEL[route.mode]);
        head.firstChild.style.display = "contents";
        if (fastest) head.append(el("span", { class: "badge" }, "Fastest"));
        card.append(head);

        card.append(el("div", { class: "route-time" }, time.value, el("small", null, time.unit)));

        let meta = formatDistance(route.distance);
        if (route.via) meta += " - via " + route.via;
        card.append(el("div", { class: "route-meta" }, meta));

        if (route.mode === "drive") {
            if (delay >= 1) {
                const text = delay < 45 ? `+${Math.round(delay)} sec in ${route.traffic} traffic` : `+${formatTime(delay).plain} in ${route.traffic} traffic`;
                card.append(el("div", { class: "route-delay" + (route.traffic === "heavy" ? " is-heavy" : "") },
                    el("i", { class: "level level-" + route.traffic }), text));
            }
            if (route.walkTime >= 30) {
                card.append(el("div", { class: "route-meta" }, `Includes ${formatTime(route.walkTime).plain} on foot`));
            }
        }
        return card;
    }

    function renderSteps(route) {
        const wrap = el("div", { class: "steps-wrap" });
        wrap.append(el("div", { class: "steps-title" },
            el("span", null, MODE_LABEL[route.mode] === "Walk" ? "Walking directions" : "Driving directions"),
            el("span", null, `${route.steps.length + 1} steps`)));

        const list = el("ol", { class: "steps" });
        const focus = step => {
            state.stepFocus = step ? { route, from: step.from, to: step.to } : null;
            requestDraw();
        };

        route.steps.forEach(step => {
            const button = el("button", { class: `step is-${step.mode}` + (step.origin ? " is-origin" : ""), type: "button", title: "Show this step on the map" },
                el("span", { class: "step-icon" + (step.flip ? " flip" : ""), html: ICONS[step.icon] }),
                el("span", { class: "step-text" }, step.text[0], step.text[1] ? el("b", null, step.text[1]) : null),
                el("span", { class: "step-dist" }, formatDistance(step.length)));
            button.addEventListener("pointerenter", () => focus(step));
            button.addEventListener("pointerleave", () => focus(null));
            button.addEventListener("focus", () => focus(step));
            button.addEventListener("blur", () => focus(null));
            button.addEventListener("click", () => {
                focus(step);
                const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
                for (let i = step.from; i <= step.to; i++) {
                    const p = route.points[i];
                    bounds.minX = Math.min(bounds.minX, p.x); bounds.maxX = Math.max(bounds.maxX, p.x);
                    bounds.minY = Math.min(bounds.minY, p.y); bounds.maxY = Math.max(bounds.maxY, p.y);
                }
                const pad = 25;
                bounds.minX -= pad; bounds.maxX += pad; bounds.minY -= pad; bounds.maxY += pad;
                animateTo(viewForBounds(bounds, 4), 450);
            });
            list.append(el("li", null, button));
        });

        list.append(el("li", null, el("div", { class: "step is-end" },
            el("span", { class: "step-icon", html: ICONS.arrive }),
            el("span", { class: "step-text" }, "Arrive at ", el("b", null, route.destination)),
            el("span", { class: "step-dist" }, ""))));

        wrap.append(list);
        return wrap;
    }

    function renderResults() {
        $("clear-route").disabled = !state.start && !state.dest;
        const body = $("results-body");
        const results = $("results");
        body.replaceChildren();
        results.classList.remove("is-static");

        if (state.status === "idle") {
            results.classList.add("is-static");
            let text;
            if (!state.start && !state.dest) {
                text = el("p", { class: "hint" }, el("strong", null, "Where to? "), "Search for a building above, or click one on the map.");
            } else {
                text = el("p", { class: "hint" }, state.start ? "Now choose a " : "Now choose a ", el("strong", null, state.start ? "destination" : "start"), " to get directions.");
            }
            body.append(text);
        } else if (state.status === "loading") {
            results.classList.add("is-static");
            body.append(
                el("div", { class: "loading" }, el("span", { class: "spinner" }), "Finding the best route..."),
                el("div", { class: "skeleton" }));
        } else if (state.status === "error") {
            results.classList.add("is-static");
            body.append(el("div", { class: "alert", role: "alert" },
                el("span", { html: ICONS.alert }),
                el("div", null,
                    el("p", null, state.error),
                    el("button", { type: "button", onclick: () => updateRoute(false) }, "Try again"))));
        } else {
            const walk = state.routes.walk, drive = state.routes.drive;
            const pair = !!(walk && drive);
            const summary = el("div", { class: "summary" + (pair ? " is-pair" : "") });

            if (pair) {
                const walkFaster = walk.time <= drive.time;
                summary.append(routeCard(walk, true, walkFaster), routeCard(drive, true, !walkFaster));
                body.append(summary);

                const gap = Math.abs(walk.time - drive.time);
                const faster = walkFaster ? "Walking" : "Driving";
                const extra = drive.distance - walk.distance;
                body.append(el("p", { class: "compare" },
                    el("strong", null, gap < 30 ? "About the same time. " : `${faster} is ${formatTime(gap).plain} faster. `),
                    extra > 15 ? `The drive is ${formatDistance(extra)} longer.` : extra < -15 ? `The walk is ${formatDistance(-extra)} longer.` : ""));
            } else {
                summary.append(routeCard(walk || drive, false, false));
                body.append(summary);
            }

            body.append(renderSteps(state.routes[state.active] || walk || drive));
        }

        updateSheet();
    }

    // Phone layout: the results are a bottom sheet that can be opened to
    // show the steps or closed to show more of the map.
    function updateSheet() {
        const results = $("results");
        results.classList.toggle("is-open", state.sheetOpen);
        $("sheet-toggle").setAttribute("aria-expanded", String(state.sheetOpen));
        $("sheet-label").textContent = state.sheetOpen ? "Hide steps" : "Show steps";
    }

    $("sheet-toggle").addEventListener("click", () => {
        state.sheetOpen = !state.sheetOpen;
        updateSheet();
        if (state.status === "ready") fitView(true);
    });

    // ---------------------------------------------------------------
    // Start
    // ---------------------------------------------------------------

    new ResizeObserver(resize).observe(canvas);
    phoneLayout.addEventListener("change", () => fitView(false));
    updateTrafficHint();
    updateLegend();
    renderResults();

    fetch("../data/map.txt")
        .then(response => {
            if (!response.ok) throw new Error(`Could not load map.txt (HTTP ${response.status}).`);
            return response.text();
        })
        .then(text => {
            startEngine(text);
            parseMap(text);
            map.ready = true;
            $("map-status").hidden = true;
            resize();
            fitView(false);
        })
        .catch(error => {
            console.error(error);
            const status = $("map-status");
            status.textContent = "The campus map could not be loaded. " + error.message;
            status.classList.add("is-error");
        });
})();
