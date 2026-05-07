#pragma once

#include "pyknow/IR.hpp"

#include <iosfwd>

namespace pyknow {

void writeJson(const Graph& graph, std::ostream& out);

} // namespace pyknow
