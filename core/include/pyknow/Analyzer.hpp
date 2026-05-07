#pragma once

#include "pyknow/IR.hpp"

#include <filesystem>
#include <string>
#include <unordered_map>
#include <vector>

namespace pyknow {

struct Options {
    std::filesystem::path root;
};

class Analyzer {
public:
    explicit Analyzer(Options options);

    Graph analyze();

private:
    struct FunctionInfo {
        std::string id;
        std::string qualifiedName;
        std::string fileId;
        int indent = 0;
    };

    struct FileInfo {
        std::filesystem::path path;
        std::string fileId;
        std::string moduleName;
        std::unordered_map<std::string, std::string> imports;
        std::unordered_map<std::string, std::string> definitions;
        std::vector<std::pair<std::string, std::string>> importModules;
    };

    Options options_;
    Graph graph_;
    std::vector<FileInfo> files_;
    std::unordered_map<std::string, std::size_t> nodeIds_;
    std::unordered_map<std::string, std::string> moduleToFileId_;
    std::unordered_map<std::string, std::string> qualifiedToNodeId_;
    int edgeCounter_ = 0;

    void collectFiles();
    void indexFile(FileInfo& file);
    void parseCalls(FileInfo& file);
    void addImportEdges(const FileInfo& file);

    std::string addNode(Node node);
    void addEdge(std::string kind, std::string source, std::string target, std::string label, bool unresolved);

    std::string resolveImportTarget(const FileInfo& file, const std::string& moduleName) const;
    std::string resolveCallTarget(const FileInfo& file, const FunctionInfo& current, const std::string& callName) const;
};

} // namespace pyknow
