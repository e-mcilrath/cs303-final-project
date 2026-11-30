// Entry points for the website's WebAssembly build (make web).
//
// The browser cannot start the campus_route program, so the same C++ is
// compiled to WebAssembly and called from app.js: campus_load once with the
// map, then campus_route for each route. Both give the same JSON as the
// command-line program because they share route_json (route_json.cpp).

#include "route_json.hpp"
#include <emscripten/emscripten.h>

using namespace std;

namespace {
    data_structure campus;  // loaded once, reused for every route
    string last_answer;     // keeps the returned text alive for JavaScript
}

extern "C" {

// Load the map from a file in Emscripten's in-memory file system (app.js
// writes map.txt there first). Returns the number of nodes, 0 on failure.
EMSCRIPTEN_KEEPALIVE
int campus_load(const char* path)
{
    campus = data_structure();
    string filename = path;
    campus.LoadMap(filename);
    return static_cast<int>(campus.nodes.size());
}

// Find a route. Returns the route or an error as a JSON string.
EMSCRIPTEN_KEEPALIVE
const char* campus_route(const char* start, const char* destination,
                         const char* mode, const char* traffic)
{
    if (campus.nodes.empty()) {
        last_answer = "{\"error\":\"The map is not loaded.\",\"code\":\"bad_map\"}";
    }
    else {
        last_answer = route_json(campus, start, destination, mode, traffic);
    }
    return last_answer.c_str();
}

}
