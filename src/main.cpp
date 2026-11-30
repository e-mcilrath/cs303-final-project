#include "Map_generator.hpp"
#include <limits>
#include <utility>

using namespace std;

// Find the position in campus.nodes of the graph node closest to a building.
int closest_node_index(const data_structure& campus, const Building& building)
{
    int closest_index = 0;
    double closest_distance = numeric_limits<double>::infinity();

    // At Knoxville's latitude, a degree of longitude is about
    // 0.81 times as long as a degree of latitude.
    const double longitude_scale = 0.81;

    int node_count = static_cast<int>(campus.nodes.size());
    for (int i = 0; i < node_count; i++) {
        const Node& node = campus.nodes[i];

        double lat_difference = node.latitude - building.latitude;
        double lon_difference =
            (node.longitude - building.longitude) * longitude_scale;

        // Squared distance is enough to compare which node is closer.
        double distance = lat_difference * lat_difference
                        + lon_difference * lon_difference;

        if (distance < closest_distance) {
            closest_distance = distance;
            closest_index = i;
        }
    }

    return closest_index;
}

int main(int argc, char* argv[])
{
    // The first command-line argument is the path to map.txt.
    string filename = argv[1];

    // Read one building name per line so names can contain spaces.
    string start_name;
    string destination_name;
    getline(cin, start_name);
    getline(cin, destination_name);

    // Set walking mode with traffic disabled and no roads to avoid.
    data_structure campus;
    campus.s = {Mode::WALK, false, 1.0, {}};
    campus.LoadMap(filename);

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

    const Building& start = campus.buildings[start_it->second];
    const Building& destination = campus.buildings[destination_it->second];

    // Connect each selected building to the nearest node in the graph.
    int start_index = closest_node_index(campus, start);
    int destination_index = closest_node_index(campus, destination);

    // shortest_path takes the original node IDs and saves the route in campus.path.
    campus.shortest_path(
        campus.nodes[start_index].id,
        campus.nodes[destination_index].id
    );

    // Print the route in the JSON format expected by the website.
    cout << "{\"edges\":[";

    int edge_count = static_cast<int>(campus.path.size());
    for (int i = 0; i < edge_count; i++) {
        // The path was reconstructed from the destination back to the start.
        // Read the edges backward to print them in travel order.
        const Edge& edge = campus.path[edge_count - 1 - i];

        // Put a comma before each edge after the first.
        if (i > 0) {
            cout << ',';
        }

        // The edge stores vector indices. Print the original node IDs
        // as strings so JavaScript can look them up in nodesById.
        cout << "{\"from\":\"" << campus.nodes[edge.from].id
             << "\",\"to\":\"" << campus.nodes[edge.to].id << "\"}";
    }

    cout << "]}\n";
    return 0;
}