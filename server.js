const express = require("express");
const { execFile } = require("child_process");
const path = require("path");

const app = express();
app.use(express.json());

const executable = path.join(__dirname, "campus_route");
const mapFile = path.join(__dirname, "data", "map.txt");

const modes = ["walk", "drive"];
const trafficLevels = ["none", "light", "moderate", "heavy"];

// HTTP status for each error code the route program can report.
const errorStatus = {
    unknown_building: 404,
    same_building: 400,
    bad_mode: 400,
    bad_traffic: 400,
    no_route: 422
};

// A building name is one line of text. A line break would be read by the
// route program as the start of the next input line.
function isName(value) {
    return typeof value === "string" &&
        value.trim() !== "" &&
        value.length <= 200 &&
        !/[\r\n]/.test(value);
}

app.get("/", (req, res) => {
    res.redirect("/src/index.html");
});

// The website finds routes in the browser (the C++ compiled to WebAssembly,
// see src/route_engine.js), so it does not use this endpoint. It runs the
// command-line campus_route program for the older pages and for testing.
app.post("/route", (req, res) => {
    const body = req.body || {};
    const { start, destination } = body;

    // Mode and traffic are optional so the older pages keep working.
    const mode = body.mode === undefined ? "walk" : body.mode;
    const traffic = body.traffic === undefined ? "none" : body.traffic;

    if (!isName(start) || !isName(destination)) {
        res.status(400).json({ error: "Choose a start and a destination building." });
        return;
    }

    if (!modes.includes(mode)) {
        res.status(400).json({ error: "Mode must be walk or drive." });
        return;
    }

    if (!trafficLevels.includes(traffic)) {
        res.status(400).json({ error: "Traffic must be none, light, moderate or heavy." });
        return;
    }

    const routeProgram = execFile(executable, [mapFile], (error, stdout) => {
        if (error) {
            console.error(error);
            res.status(500).json({ error: "Could not run the route program." });
            return;
        }

        // The route program prints one JSON object: a route, or an error
        // with a code such as unknown_building or no_route.
        let result;
        try {
            result = JSON.parse(stdout);
        } catch (parseError) {
            console.error(parseError);
            res.status(500).json({ error: "The route program returned an unreadable answer." });
            return;
        }

        if (result.error) {
            res.status(errorStatus[result.code] || 500).json(result);
            return;
        }

        res.json(result);
    });

    routeProgram.stdin.on("error", error => {
        console.error(error);
    });

    // One value per line: start, destination, mode, traffic level.
    routeProgram.stdin.end(`${start}\n${destination}\n${mode}\n${traffic}\n`);
});

app.use("/src", express.static(path.join(__dirname, "src")));
app.use("/data", express.static(path.join(__dirname, "data")));

app.listen(3000, "127.0.0.1", () => {
    console.log("Campus Pathfinder is running at http://127.0.0.1:3000");
});
