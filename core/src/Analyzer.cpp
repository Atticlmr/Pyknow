#include "pyknow/Analyzer.hpp"

#include "pyknow/PathUtils.hpp"

#include <algorithm>
#include <fstream>
#include <regex>
#include <set>
#include <sstream>

namespace pyknow {
namespace {

bool shouldSkipDirectory(const std::filesystem::path& path) {
    const auto name = path.filename().string();
    return name == ".git" || name == ".venv" || name == "venv" || name == "__pycache__" ||
           name == ".mypy_cache" || name == ".pytest_cache" || name == "node_modules";
}

std::vector<std::string> readLines(const std::filesystem::path& path) {
    std::ifstream in(path);
    std::vector<std::string> lines;
    std::string line;

    while (std::getline(in, line)) {
        lines.push_back(line);
    }

    return lines;
}

std::vector<std::string> splitCommaList(const std::string& text) {
    std::vector<std::string> parts;
    std::stringstream stream(text);
    std::string part;

    while (std::getline(stream, part, ',')) {
        auto cleaned = trim(part);
        auto asPos = cleaned.find(" as ");
        if (asPos != std::string::npos) {
            cleaned = trim(cleaned.substr(0, asPos));
        }
        if (!cleaned.empty() && cleaned != "*") {
            parts.push_back(cleaned);
        }
    }

    return parts;
}

std::string stripInlineComment(const std::string& line) {
    bool inSingle = false;
    bool inDouble = false;
    bool escaped = false;

    for (std::size_t i = 0; i < line.size(); ++i) {
        char c = line[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (c == '\\') {
            escaped = true;
            continue;
        }
        if (c == '\'' && !inDouble) {
            inSingle = !inSingle;
            continue;
        }
        if (c == '"' && !inSingle) {
            inDouble = !inDouble;
            continue;
        }
        if (c == '#' && !inSingle && !inDouble) {
            return line.substr(0, i);
        }
    }

    return line;
}

std::string importedAlias(const std::string& importItem) {
    auto cleaned = trim(importItem);
    auto asPos = cleaned.find(" as ");
    if (asPos != std::string::npos) {
        return trim(cleaned.substr(asPos + 4));
    }
    auto dotPos = cleaned.find('.');
    if (dotPos != std::string::npos) {
        return cleaned.substr(0, dotPos);
    }
    return cleaned;
}

std::string importedModule(const std::string& importItem) {
    auto cleaned = trim(importItem);
    auto asPos = cleaned.find(" as ");
    if (asPos != std::string::npos) {
        cleaned = trim(cleaned.substr(0, asPos));
    }
    return cleaned;
}

std::string relativeModuleBase(std::string currentModule, int dots) {
    if (dots <= 0) {
        return currentModule;
    }

    for (int i = 1; i < dots; ++i) {
        auto pos = currentModule.rfind('.');
        if (pos == std::string::npos) {
            return "";
        }
        currentModule = currentModule.substr(0, pos);
    }

    auto pos = currentModule.rfind('.');
    if (pos == std::string::npos) {
        return "";
    }
    return currentModule.substr(0, pos);
}

std::string joinModule(const std::string& left, const std::string& right) {
    if (left.empty()) {
        return right;
    }
    if (right.empty()) {
        return left;
    }
    return left + "." + right;
}

std::string firstCallSegment(const std::string& call) {
    auto dot = call.find('.');
    if (dot == std::string::npos) {
        return call;
    }
    return call.substr(0, dot);
}

} // namespace

Analyzer::Analyzer(Options options) : options_(std::move(options)) {}

Graph Analyzer::analyze() {
    collectFiles();

    for (auto& file : files_) {
        indexFile(file);
    }

    for (const auto& file : files_) {
        addImportEdges(file);
    }

    for (auto& file : files_) {
        parseCalls(file);
    }

    return graph_;
}

void Analyzer::collectFiles() {
    files_.clear();

    std::filesystem::recursive_directory_iterator it(options_.root);
    const std::filesystem::recursive_directory_iterator end;

    while (it != end) {
        const auto& path = it->path();
        if (it->is_directory() && shouldSkipDirectory(path)) {
            it.disable_recursion_pending();
            ++it;
            continue;
        }

        if (it->is_regular_file() && path.extension() == ".py") {
            FileInfo file;
            file.path = std::filesystem::absolute(path);
            file.moduleName = moduleNameFromPath(options_.root, file.path);
            file.fileId = "file:" + normalizePath(std::filesystem::relative(file.path, options_.root));
            moduleToFileId_[file.moduleName] = file.fileId;

            addNode({file.fileId, "file", file.path.filename().string(), normalizePath(std::filesystem::relative(file.path, options_.root)), "", 1});
            files_.push_back(std::move(file));
        }

        ++it;
    }

    std::sort(files_.begin(), files_.end(), [](const FileInfo& a, const FileInfo& b) {
        return a.path < b.path;
    });
}

void Analyzer::indexFile(FileInfo& file) {
    static const std::regex importRe(R"(^\s*import\s+(.+)$)");
    static const std::regex fromImportRe(R"(^\s*from\s+([.\w]+)\s+import\s+(.+)$)");
    static const std::regex classRe(R"(^(\s*)class\s+([A-Za-z_]\w*)\b)");
    static const std::regex defRe(R"(^(\s*)(?:async\s+def|def)\s+([A-Za-z_]\w*)\s*\()");

    std::vector<std::pair<int, std::string>> classStack;
    auto lines = readLines(file.path);

    for (std::size_t i = 0; i < lines.size(); ++i) {
        const auto raw = stripInlineComment(lines[i]);
        const auto stripped = trim(raw);
        std::smatch match;

        if (std::regex_match(raw, match, importRe)) {
            for (const auto& item : splitCommaList(match[1].str())) {
                const auto moduleName = importedModule(item);
                const auto alias = importedAlias(item);
                file.imports[alias] = moduleName;
                file.importModules.push_back({moduleName, moduleName});
            }
            continue;
        }

        if (std::regex_match(raw, match, fromImportRe)) {
            auto module = match[1].str();
            const auto names = splitCommaList(match[2].str());
            int dots = 0;
            while (dots < static_cast<int>(module.size()) && module[dots] == '.') {
                ++dots;
            }
            module = module.substr(dots);
            const auto base = dots > 0 ? joinModule(relativeModuleBase(file.moduleName, dots), module) : module;

            for (const auto& name : names) {
                auto importedName = name;
                auto asPos = importedName.find(" as ");
                auto alias = importedName;
                if (asPos != std::string::npos) {
                    alias = trim(importedName.substr(asPos + 4));
                    importedName = trim(importedName.substr(0, asPos));
                }
                file.imports[alias] = joinModule(base, importedName);
            }
            file.importModules.push_back({base, match[1].str()});
            continue;
        }

        if (std::regex_search(raw, match, classRe)) {
            const int indent = static_cast<int>(match[1].str().size());
            while (!classStack.empty() && classStack.back().first >= indent) {
                classStack.pop_back();
            }

            const auto name = match[2].str();
            auto qualified = joinModule(file.moduleName, name);
            auto id = "class:" + qualified;
            addNode({id, "class", name, normalizePath(std::filesystem::relative(file.path, options_.root)), file.fileId, static_cast<int>(i + 1)});
            qualifiedToNodeId_[qualified] = id;
            file.definitions[name] = id;
            classStack.push_back({indent, qualified});
            continue;
        }

        if (std::regex_search(raw, match, defRe)) {
            const int indent = static_cast<int>(match[1].str().size());
            while (!classStack.empty() && classStack.back().first >= indent) {
                classStack.pop_back();
            }

            const auto name = match[2].str();
            const auto parentQualified = classStack.empty() ? file.moduleName : classStack.back().second;
            const auto qualified = joinModule(parentQualified, name);
            const auto id = "func:" + qualified;
            const auto parent = classStack.empty() ? file.fileId : "class:" + classStack.back().second;

            addNode({id, "function", name + "()", normalizePath(std::filesystem::relative(file.path, options_.root)), parent, static_cast<int>(i + 1)});
            qualifiedToNodeId_[qualified] = id;
            file.definitions[name] = id;
        }

        (void)stripped;
    }
}

void Analyzer::parseCalls(FileInfo& file) {
    static const std::regex defRe(R"(^(\s*)(?:async\s+def|def)\s+([A-Za-z_]\w*)\s*\()");
    static const std::regex classRe(R"(^(\s*)class\s+([A-Za-z_]\w*)\b)");
    static const std::regex callRe(R"(([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\()");

    const std::set<std::string> ignored = {
        "if", "for", "while", "with", "return", "print", "len", "range", "str", "int",
        "float", "dict", "list", "set", "tuple", "super", "isinstance", "hasattr"
    };

    std::vector<std::pair<int, std::string>> classStack;
    FunctionInfo current;
    bool inFunction = false;
    std::set<std::string> seenEdges;
    auto lines = readLines(file.path);

    for (std::size_t i = 0; i < lines.size(); ++i) {
        const auto raw = stripInlineComment(lines[i]);
        const auto stripped = trim(raw);
        const int indent = leadingSpaces(raw);
        std::smatch match;

        if (std::regex_search(raw, match, classRe)) {
            while (!classStack.empty() && classStack.back().first >= indent) {
                classStack.pop_back();
            }
            classStack.push_back({indent, joinModule(file.moduleName, match[2].str())});
        }

        if (std::regex_search(raw, match, defRe)) {
            while (!classStack.empty() && classStack.back().first >= indent) {
                classStack.pop_back();
            }

            const auto name = match[2].str();
            const auto parentQualified = classStack.empty() ? file.moduleName : classStack.back().second;
            current = {"func:" + joinModule(parentQualified, name), joinModule(parentQualified, name), file.fileId, indent};
            inFunction = true;
            continue;
        }

        if (inFunction && !stripped.empty() && indent <= current.indent) {
            inFunction = false;
        }

        if (!inFunction || stripped.empty()) {
            continue;
        }

        auto begin = std::sregex_iterator(raw.begin(), raw.end(), callRe);
        auto end = std::sregex_iterator();

        for (auto it = begin; it != end; ++it) {
            const auto callName = (*it)[1].str();
            const auto first = firstCallSegment(callName);
            if (ignored.count(first) > 0 || callName == current.qualifiedName) {
                continue;
            }

            const auto target = resolveCallTarget(file, current, callName);
            const bool unresolved = target.empty();
            const auto actualTarget = unresolved ? "unresolved:" + callName : target;
            const auto key = current.id + "->" + actualTarget;

            if (seenEdges.insert(key).second) {
                addEdge("call", current.id, actualTarget, callName, unresolved);
            }
        }
    }
}

void Analyzer::addImportEdges(const FileInfo& file) {
    std::set<std::string> seen;

    for (const auto& [moduleName, label] : file.importModules) {
        auto target = resolveImportTarget(file, moduleName);
        if (target.empty()) {
            target = "unresolved:" + moduleName;
        }

        if (seen.insert(target).second) {
            addEdge("import", file.fileId, target, label, startsWith(target, "unresolved:"));
        }
    }
}

std::string Analyzer::addNode(Node node) {
    auto found = nodeIds_.find(node.id);
    if (found != nodeIds_.end()) {
        return node.id;
    }

    nodeIds_[node.id] = graph_.nodes.size();
    graph_.nodes.push_back(std::move(node));
    return graph_.nodes.back().id;
}

void Analyzer::addEdge(std::string kind, std::string source, std::string target, std::string label, bool unresolved) {
    if (source.empty() || target.empty() || source == target) {
        return;
    }

    if (unresolved && nodeIds_.count(target) == 0) {
        addNode({target, "unresolved", target.substr(std::string("unresolved:").size()), "", "", 0});
    }

    Edge edge;
    edge.id = "edge:" + std::to_string(++edgeCounter_);
    edge.kind = std::move(kind);
    edge.source = std::move(source);
    edge.target = std::move(target);
    edge.label = std::move(label);
    edge.unresolved = unresolved;
    graph_.edges.push_back(std::move(edge));
}

std::string Analyzer::resolveImportTarget(const FileInfo&, const std::string& moduleName) const {
    auto current = moduleName;

    while (!current.empty()) {
        auto found = moduleToFileId_.find(current);
        if (found != moduleToFileId_.end()) {
            return found->second;
        }

        auto dot = current.rfind('.');
        if (dot == std::string::npos) {
            break;
        }
        current = current.substr(0, dot);
    }

    return "";
}

std::string Analyzer::resolveCallTarget(const FileInfo& file, const FunctionInfo&, const std::string& callName) const {
    auto direct = file.definitions.find(callName);
    if (direct != file.definitions.end()) {
        return direct->second;
    }

    const auto first = firstCallSegment(callName);
    auto local = file.definitions.find(first);
    if (local != file.definitions.end()) {
        return local->second;
    }

    auto imported = file.imports.find(first);
    if (imported != file.imports.end()) {
        const auto rest = callName.size() > first.size() ? callName.substr(first.size() + 1) : "";
        auto qualified = joinModule(imported->second, rest);
        auto found = qualifiedToNodeId_.find(qualified);
        if (found != qualifiedToNodeId_.end()) {
            return found->second;
        }

        auto moduleFile = resolveImportTarget(file, imported->second);
        if (!moduleFile.empty() && rest.empty()) {
            return moduleFile;
        }
    }

    auto found = qualifiedToNodeId_.find(joinModule(file.moduleName, callName));
    if (found != qualifiedToNodeId_.end()) {
        return found->second;
    }

    return "";
}

} // namespace pyknow
