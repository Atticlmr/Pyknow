#include "pyknow/JsonWriter.hpp"

#include <ostream>

namespace pyknow {
namespace {

std::string escapeJson(const std::string& value) {
    std::string escaped;
    escaped.reserve(value.size() + 8);

    for (char c : value) {
        switch (c) {
        case '"':
            escaped += "\\\"";
            break;
        case '\\':
            escaped += "\\\\";
            break;
        case '\b':
            escaped += "\\b";
            break;
        case '\f':
            escaped += "\\f";
            break;
        case '\n':
            escaped += "\\n";
            break;
        case '\r':
            escaped += "\\r";
            break;
        case '\t':
            escaped += "\\t";
            break;
        default:
            escaped += c;
            break;
        }
    }

    return escaped;
}

void field(std::ostream& out, const char* name, const std::string& value, bool comma = true) {
    out << "      \"" << name << "\": \"" << escapeJson(value) << "\"";
    if (comma) {
        out << ",";
    }
    out << "\n";
}

} // namespace

void writeJson(const Graph& graph, std::ostream& out) {
    out << "{\n";
    out << "  \"schema\": \"pyknow.ir.v1\",\n";
    out << "  \"nodes\": [\n";

    for (std::size_t i = 0; i < graph.nodes.size(); ++i) {
        const auto& node = graph.nodes[i];
        out << "    {\n";
        field(out, "id", node.id);
        field(out, "kind", node.kind);
        field(out, "label", node.label);
        field(out, "path", node.path);
        field(out, "parent", node.parent);
        out << "      \"line\": " << node.line << "\n";
        out << "    }";
        if (i + 1 < graph.nodes.size()) {
            out << ",";
        }
        out << "\n";
    }

    out << "  ],\n";
    out << "  \"edges\": [\n";

    for (std::size_t i = 0; i < graph.edges.size(); ++i) {
        const auto& edge = graph.edges[i];
        out << "    {\n";
        field(out, "id", edge.id);
        field(out, "kind", edge.kind);
        field(out, "source", edge.source);
        field(out, "target", edge.target);
        field(out, "label", edge.label);
        out << "      \"unresolved\": " << (edge.unresolved ? "true" : "false") << "\n";
        out << "    }";
        if (i + 1 < graph.edges.size()) {
            out << ",";
        }
        out << "\n";
    }

    out << "  ]\n";
    out << "}\n";
}

} // namespace pyknow
