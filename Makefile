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

ROUTE_SOURCES = src/route_json.cpp src/LoadMap.cpp src/shortest_path.cpp src/calc_weight.cpp
ROUTE_HEADERS = src/route_json.hpp src/Map_generator.hpp

# Command-line route program, for testing from the terminal and for the
# /route endpoint in server.js.
campus_route: src/main.cpp $(ROUTE_SOURCES) $(ROUTE_HEADERS)
	$(CPP) $(CFLAGS) -o campus_route src/main.cpp $(ROUTE_SOURCES)

# The same route code compiled to WebAssembly, which the website runs in the
# browser (src/app.js). Needs Emscripten (em++). The outputs are committed so
# the site works from a plain checkout; rerun this after changing the C++.
EMXX = em++
web: src/route_engine.js

src/route_engine.js: src/wasm_api.cpp $(ROUTE_SOURCES) $(ROUTE_HEADERS)
	$(EMXX) $(CFLAGS) -O2 -o src/route_engine.js src/wasm_api.cpp $(ROUTE_SOURCES) \
		-sMODULARIZE=1 -sEXPORT_NAME=createRouteEngine \
		-sEXPORTED_FUNCTIONS=_campus_load,_campus_route \
		-sEXPORTED_RUNTIME_METHODS=ccall,FS \
		-sFORCE_FILESYSTEM=1 -sALLOW_MEMORY_GROWTH=1 \
		-sENVIRONMENT=web,node

.PHONY: all clean web
