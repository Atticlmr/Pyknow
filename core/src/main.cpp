#include "pyknow/Analyzer.hpp"
#include "pyknow/JsonWriter.hpp"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>

namespace {

void printUsage() {
    std::cerr << "Usage: pyknow scan <python_project_dir> --out <graph.json>\n";
}

} // namespace

int main(int argc, char** argv) {
    if (argc < 3 || std::string(argv[1]) != "scan") {
        printUsage();
        return 1;
    }

    std::filesystem::path root = argv[2];
    std::filesystem::path outPath;

    for (int i = 3; i < argc; ++i) {
        std::string arg = argv[i];
        if ((arg == "--out" || arg == "-o") && i + 1 < argc) {
            outPath = argv[++i];
        } else {
            std::cerr << "Unknown argument: " << arg << "\n";
            printUsage();
            return 1;
        }
    }

    if (!std::filesystem::exists(root) || !std::filesystem::is_directory(root)) {
        std::cerr << "Input path is not a directory: " << root << "\n";
        return 1;
    }

    pyknow::Analyzer analyzer({std::filesystem::absolute(root)});
    auto graph = analyzer.analyze();

    if (outPath.empty()) {
        pyknow::writeJson(graph, std::cout);
        return 0;
    }

    std::ofstream out(outPath);
    if (!out) {
        std::cerr << "Unable to open output file: " << outPath << "\n";
        return 1;
    }

    pyknow::writeJson(graph, out);
    std::cout << "Wrote " << graph.nodes.size() << " nodes and " << graph.edges.size() << " edges to " << outPath << "\n";
    return 0;
}
