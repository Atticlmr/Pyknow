#pragma once

#include <filesystem>
#include <string>

namespace pyknow {

std::string normalizePath(const std::filesystem::path& path);
std::string moduleNameFromPath(const std::filesystem::path& root, const std::filesystem::path& file);
std::string trim(std::string text);
int leadingSpaces(const std::string& line);
bool startsWith(const std::string& text, const std::string& prefix);
std::string sanitizeId(std::string text);

} // namespace pyknow
