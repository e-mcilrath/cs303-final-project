const express = require("express");
const { execFile } = require("child_process");
const path = require("path");

const app = express();
app.use(express.json());

const executable = path.join(__dirname, "campus_route");
const mapFile = path.join(__dirname, "data", "map.txt");

app.get("/", (req, res) => {
    res.redirect("/src/website_themed.html");
});

app.post("/route", (req, res) => {
    const { start, destination } = req.body;

    const routeProgram = execFile(executable, [mapFile], (error, stdout) => {
        if (error) {
            console.error(error);
            res.status(500).send("Could not run the route program.");
            return;
        }

        res.type("json").send(stdout);
    });

    routeProgram.stdin.on("error", error => {
        console.error(error);
    });

    routeProgram.stdin.end(`${start}\n${destination}\n`);
});

app.use("/src", express.static(path.join(__dirname, "src")));
app.use("/data", express.static(path.join(__dirname, "data")));

app.listen(3000, "127.0.0.1", () => {
    console.log("Campus Pathfinder is running at http://127.0.0.1:3000");
});