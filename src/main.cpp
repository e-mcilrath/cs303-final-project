#include "route_json.hpp"

using namespace std;

// Command-line route finder: ./campus_route map.txt
//
// Reads one value per line on stdin so building names can contain spaces:
// start, destination, mode (walk or drive) and traffic (none, light,
// moderate or heavy). Mode and traffic are optional. Prints one JSON object,
// the route or an error, from route_json in route_json.cpp.
int main(int argc, char* argv[])
{
    if (argc < 2) {
        cout << "{\"error\":\"Usage: campus_route map.txt\",\"code\":\"usage\"}\n";
        return 0;
    }

    // The first command-line argument is the path to map.txt.
    string filename = argv[1];

    string start_name;
    string destination_name;
    string mode_name;
    string traffic_name;
    getline(cin, start_name);
    getline(cin, destination_name);
    getline(cin, mode_name);
    getline(cin, traffic_name);

    data_structure campus;
    campus.LoadMap(filename);

    if (campus.nodes.empty()) {
        cout << "{\"error\":\"Could not load the map file.\",\"code\":\"bad_map\"}\n";
        return 0;
    }

    cout << route_json(campus, start_name, destination_name, mode_name, traffic_name) << "\n";
    return 0;
}
