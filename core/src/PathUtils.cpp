#include "pyknow/PathUtils.hpp"

#include <algorithm>
#include <cctype>
#include <sstream>

namespace pyknow {

std::string normalizePath(const std::filesystem::path& path) {
    return path.generic_string();
}

std::string moduleNameFromPath(const std::filesystem::path& root, const std::filesystem::path& file) {
    auto relative = std::filesystem::relative(file, root);
    relative.replace_extension();

    std::vector<std::string> parts;
    for (const auto& part : relative) {
        auto value = part.string();
        if (value == "__init__") {
            continue;
        }
        parts.push_back(value);
    }

    std::ostringstream out;
    for (std::size_t i = 0; i < parts.size(); ++i) {
        if (i > 0) {
            out << ".";
        }
        out << parts[i];
    }
    return out.str();
}

std::string trim(std::string text) {
    auto begin = std::find_if_not(text.begin(), text.end(), [](unsigned char c) {
        return std::isspace(c);
    });
    auto end = std::find_if_not(text.rbegin(), text.rend(), [](unsigned char c) {
        return std::isspace(c);
    }).base();

    if (begin >= end) {
        return "";
    }
    return std::string(begin, end);
}

int leadingSpaces(const std::string& line) {
    int count = 0;
    for (char c : line) {
        if (c == ' ') {
            ++count;
        } else if (c == '\t') {
            count += 4;
        } else {
            break;
        }
    }
    return count;
}

bool startsWith(const std::string& text, const std::string& prefix) {
    return text.rfind(prefix, 0) == 0;
}

std::string sanitizeId(std::string text) {
    for (char& c : text) {
        if (!(std::isalnum(static_cast<unsigned char>(c)) || c == '_' || c == '-' || c == ':' || c == '.')) {
            c = '_';
        }
    }
    return text;
}

} // namespace pyknow
