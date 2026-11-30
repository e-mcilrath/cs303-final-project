#ifndef ROUTE_JSON_HPP
#define ROUTE_JSON_HPP

#include "Map_generator.hpp"
#include <string>

// Find a route between two buildings and describe it as one JSON object:
// the route, or an error such as {"error":"...","code":"unknown_building"}.
//
// mode is "walk" or "drive" (empty means walk). traffic is "none", "light",
// "moderate" or "heavy" (empty means none). campus must already be loaded
// with LoadMap. It can be reused for many routes: each call sets the
// settings and traffic it needs.
//
// The command-line program (main.cpp) and the website's WebAssembly build
// (wasm_api.cpp) both call this, so they always give the same answer.
std::string route_json(data_structure& campus,
                       const std::string& start_name,
                       const std::string& destination_name,
                       std::string mode_name,
                       std::string traffic_name);

#endif
