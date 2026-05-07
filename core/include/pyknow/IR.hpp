#pragma once

#include <string>
#include <vector>

namespace pyknow {

struct Node {
    std::string id;
    std::string kind;
    std::string label;
    std::string path;
    std::string parent;
    int line = 0;
};

struct Edge {
    std::string id;
    std::string kind;
    std::string source;
    std::string target;
    std::string label;
    bool unresolved = false;
};

struct Graph {
    std::vector<Node> nodes;
    std::vector<Edge> edges;
};

} // namespace pyknow
