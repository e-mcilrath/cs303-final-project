#include "Map_generator.hpp"
#include <algorithm>
#include <cstdio>
#include <limits>
#include <utility>

using namespace std;

// One edge of the finished route, plus how it is traveled and how long it takes.
struct RouteEdge {
    Edge edge;
    Mode mode;        // walked or driven
    double time;      // seconds, with traffic if traffic is on
    double free_time; // seconds with no traffic
};

// Squared straight-line distance from a node to a building, in degrees.
// It is only used to compare which node is closer.
double squared_distance(const Node& node, const Building& building)
{
    // At Knoxville's latitude, a degree of longitude is about
    // 0.81 times as long as a degree of latitude.
    const double longitude_scale = 0.81;

    double lat_difference = node.latitude - building.latitude;
    double lon_difference =
        (node.longitude - building.longitude) * longitude_scale;

    return lat_difference * lat_difference + lon_difference * lon_difference;
}

// Find the position in campus.nodes of the graph node closest to a building.
int closest_node_index(const data_structure& campus, const Building& building)
{
    int closest_index = 0;
    double closest_distance = numeric_limits<double>::infinity();

    int node_count = static_cast<int>(campus.nodes.size());
    for (int i = 0; i < node_count; i++) {
        double distance = squared_distance(campus.nodes[i], building);

        if (distance < closest_distance) {
            closest_distance = distance;
            closest_index = i;
        }
    }

    return closest_index;
}

// True when a car can use this node. Every drivable road in map.txt can be
// entered and left by car (two-way roads have both directions and one-way
// roads continue), so a drivable edge leaving the node is enough to check.
bool is_road_node(const Node& node)
{
    for (size_t i = 0; i < node.edges.size(); i++) {
        if (node.edges[i].car) return true;
    }
    return false;
}

// Pick where the car starts or stops for a building: the node on a drivable
// road that is the shortest WALK from the building's door. The nearest road
// in a straight line can be a long walk away (behind a building or across
// a creek), so the few nearest road nodes are compared by walking time.
// Returns -1 when the map has no drivable road.
int closest_road_index(data_structure& campus, const Building& building,
                       int door_index)
{
    if (is_road_node(campus.nodes[door_index])) return door_index;

    const size_t candidate_count = 8;

    // Sort the road nodes by straight-line distance to the building.
    vector< pair<double, int> > road_nodes;
    int node_count = static_cast<int>(campus.nodes.size());
    for (int i = 0; i < node_count; i++) {
        if (is_road_node(campus.nodes[i])) {
            road_nodes.push_back(
                make_pair(squared_distance(campus.nodes[i], building), i));
        }
    }
    sort(road_nodes.begin(), road_nodes.end());

    int best_index = road_nodes.empty() ? -1 : road_nodes[0].second;
    double best_time = numeric_limits<double>::infinity();

    campus.s.mode = Mode::WALK;
    for (size_t i = 0; i < road_nodes.size() && i < candidate_count; i++) {
        int candidate = road_nodes[i].second;

        campus.shortest_path(campus.nodes[door_index].id,
                             campus.nodes[candidate].id);
        if (campus.path.empty()) continue; // cannot walk there

        double walk_time = 0;
        for (size_t j = 0; j < campus.path.size(); j++) {
            walk_time += campus.calc_weight(campus.path[j], campus.s);
        }

        if (walk_time < best_time) {
            best_time = walk_time;
            best_index = candidate;
        }
    }

    return best_index;
}

// Escape a string so it can be printed inside JSON double quotes.
string json_escape(const string& text)
{
    string escaped;

    for (size_t i = 0; i < text.size(); i++) {
        unsigned char c = static_cast<unsigned char>(text[i]);

        if (c == '"') escaped += "\\\"";
        else if (c == '\\') escaped += "\\\\";
        else if (c == '\n') escaped += "\\n";
        else if (c == '\r') escaped += "\\r";
        else if (c == '\t') escaped += "\\t";
        else if (c < 0x20) {
            // Other control characters need the \u00XX form.
            char buffer[8];
            snprintf(buffer, sizeof(buffer), "\\u%04x", c);
            escaped += buffer;
        }
        else escaped += text[i];
    }

    return escaped;
}

// Print a JSON error object. The program still exits normally so the
// server can pass the message on to the website.
int print_error(const string& code, const string& message)
{
    cout << "{\"error\":\"" << json_escape(message)
         << "\",\"code\":\"" << code << "\"}\n";
    return 0;
}

// PLACEHOLDER traffic hook. The real time-of-day traffic simulation
// (milestone 3.1) replaces this function. Until then every drivable edge
// gets the same volume/capacity ratio, picked from the traffic level, so
// the BPR formula in calc_weight has something to respond to.
void apply_placeholder_traffic(data_structure& campus, double level_fraction)
{
    for (size_t i = 0; i < campus.nodes.size(); i++) {
        for (size_t j = 0; j < campus.nodes[i].edges.size(); j++) {
            Edge& edge = campus.nodes[i].edges[j];
            if (edge.car) edge.volume = edge.capacity * level_fraction;
        }
    }
}

// Route one leg of the trip in the given mode and add its edges, in travel
// order, to route. Returns false when there is no way to get there.
bool add_leg(data_structure& campus, Mode mode, int from_index, int to_index,
             vector<RouteEdge>& route)
{
    if (from_index == to_index) return true; // nothing to travel

    campus.s.mode = mode;
    campus.shortest_path(campus.nodes[from_index].id, campus.nodes[to_index].id);

    if (campus.path.empty()) return false;

    // Travel time without traffic uses the same settings with traffic off.
    Settings no_traffic = campus.s;
    no_traffic.use_traffic = false;

    // The path was reconstructed from the destination back to the start.
    // Read the edges backward to store them in travel order.
    int edge_count = static_cast<int>(campus.path.size());
    for (int i = edge_count - 1; i >= 0; i--) {
        RouteEdge step;
        step.edge = campus.path[i];
        step.mode = mode;
        step.time = campus.calc_weight(step.edge, campus.s);
        step.free_time = campus.calc_weight(step.edge, no_traffic);
        route.push_back(step);
    }

    return true;
}

// Print a building as a JSON object with its name and position.
void print_building(const Building& building)
{
    cout << "{\"name\":\"" << json_escape(building.name)
         << "\",\"lat\":" << building.latitude
         << ",\"lon\":" << building.longitude << "}";
}

int main(int argc, char* argv[])
{
    if (argc < 2) {
        return print_error("usage", "Usage: campus_route map.txt");
    }

    // The first command-line argument is the path to map.txt.
    string filename = argv[1];

    // Read one value per line so building names can contain spaces.
    // Line 3 (walk or drive) and line 4 (none, light, moderate or heavy)
    // are optional. Leaving them out means walking with no traffic.
    string start_name;
    string destination_name;
    string mode_name;
    string traffic_name;
    getline(cin, start_name);
    getline(cin, destination_name);
    getline(cin, mode_name);
    getline(cin, traffic_name);

    if (mode_name.empty()) mode_name = "walk";
    if (traffic_name.empty()) traffic_name = "none";

    Mode mode;
    if (mode_name == "walk") mode = Mode::WALK;
    else if (mode_name == "drive") mode = Mode::CAR;
    else return print_error("bad_mode", "Unknown mode: " + mode_name);

    // Share of each road's capacity that is in use at each traffic level.
    // BPR turns these into about 1.06x, 1.31x and 1.98x the free-flow time.
    double level_fraction;
    if (traffic_name == "none") level_fraction = 0.0;
    else if (traffic_name == "light") level_fraction = 0.8;
    else if (traffic_name == "moderate") level_fraction = 1.2;
    else if (traffic_name == "heavy") level_fraction = 1.6;
    else return print_error("bad_traffic", "Unknown traffic level: " + traffic_name);

    data_structure campus;
    campus.s = {mode, level_fraction > 0, level_fraction, {}};
    campus.LoadMap(filename);

    if (campus.nodes.empty()) {
        return print_error("bad_map", "Could not load the map file.");
    }

    apply_placeholder_traffic(campus, level_fraction);

    // Map each building name to its position in campus.buildings.
    map<string, int> building_index;

    int building_count = static_cast<int>(campus.buildings.size());
    for (int i = 0; i < building_count; i++) {
        building_index.insert(make_pair(campus.buildings[i].name, i));
    }

    // Each iterator points to a name-index pair. Its second value is the index.
    map<string, int>::const_iterator start_it =
        building_index.find(start_name);
    map<string, int>::const_iterator destination_it =
        building_index.find(destination_name);

    if (start_it == building_index.end()) {
        return print_error("unknown_building", "Unknown building: " + start_name);
    }
    if (destination_it == building_index.end()) {
        return print_error("unknown_building", "Unknown building: " + destination_name);
    }

    if (start_it->second == destination_it->second) {
        return print_error("same_building", "Start and destination are the same building.");
    }

    const Building& start = campus.buildings[start_it->second];
    const Building& destination = campus.buildings[destination_it->second];

    // Connect each selected building to the nearest node in the graph.
    // This is the building's "door".
    int start_door = closest_node_index(campus, start);
    int destination_door = closest_node_index(campus, destination);

    vector<RouteEdge> route;
    bool found = true;

    if (mode == Mode::WALK) {
        found = add_leg(campus, Mode::WALK, start_door, destination_door, route);
    }
    else {
        // A door is often on a walkway that cars cannot use. Snap each end
        // of the drive to a nearby node on a drivable road, and walk
        // between the door and the car at both ends.
        int start_road = closest_road_index(campus, start, start_door);
        int destination_road = closest_road_index(campus, destination, destination_door);

        if (start_road < 0 || destination_road < 0) {
            return print_error("no_route", "This map has no drivable roads.");
        }

        found = add_leg(campus, Mode::WALK, start_door, start_road, route)
             && add_leg(campus, Mode::CAR, start_road, destination_road, route)
             && add_leg(campus, Mode::WALK, destination_road, destination_door, route);
    }

    if (!found) {
        return print_error("no_route", "No " + mode_name + " route from "
            + start_name + " to " + destination_name + ".");
    }

    double total_length = 0;
    double total_time = 0;
    double total_free_time = 0;

    for (size_t i = 0; i < route.size(); i++) {
        total_length += route[i].edge.length;
        total_time += route[i].time;
        total_free_time += route[i].free_time;
    }

    // Print the route in the JSON format expected by the website.
    cout.setf(ios::fixed);
    cout.precision(7); // enough digits for latitude and longitude

    cout << "{\"mode\":\"" << mode_name << "\",\"traffic\":\"" << traffic_name << "\"";
    cout << ",\"start\":";
    print_building(start);
    cout << ",\"destination\":";
    print_building(destination);

    cout.precision(2);
    cout << ",\"distance_m\":" << total_length
         << ",\"time_s\":" << total_time
         << ",\"free_flow_time_s\":" << total_free_time
         << ",\"edges\":[";

    for (size_t i = 0; i < route.size(); i++) {
        const Edge& edge = route[i].edge;

        // Put a comma before each edge after the first.
        if (i > 0) {
            cout << ',';
        }

        // The edge stores vector indices. Print the original node IDs
        // as strings so JavaScript can look them up in nodesById.
        cout << "{\"from\":\"" << campus.nodes[edge.from].id
             << "\",\"to\":\"" << campus.nodes[edge.to].id
             << "\",\"name\":\"" << json_escape(edge.name)
             << "\",\"mode\":\"" << (route[i].mode == Mode::CAR ? "drive" : "walk")
             << "\",\"length_m\":" << edge.length
             << ",\"time_s\":" << route[i].time
             << ",\"free_flow_time_s\":" << route[i].free_time
             << "}";
    }

    cout << "]}\n";
    return 0;
}
