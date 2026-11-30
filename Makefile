EXECUTABLES = bin bin/osm_convert campus_route
CPP = g++
CFLAGS = -Wall -Wextra -std=c++11

all: $(EXECUTABLES)

bin:
	mkdir bin

clean:
	rm -f bin/* campus_route

bin/osm_convert: src/osm_convert.cpp
	$(CPP) $(CFLAGS) -o bin/osm_convert src/osm_convert.cpp

# The route program the website runs (see server.js). It stays at the
# top of the repo because server.js looks for it there.
campus_route: src/main.cpp src/LoadMap.cpp src/shortest_path.cpp src/calc_weight.cpp src/Map_generator.hpp
	$(CPP) $(CFLAGS) -o campus_route src/main.cpp src/LoadMap.cpp src/shortest_path.cpp src/calc_weight.cpp
