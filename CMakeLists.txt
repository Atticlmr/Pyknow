cmake_minimum_required(VERSION 3.20)

project(Pyknow VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(pyknow
    core/src/main.cpp
    core/src/Analyzer.cpp
    core/src/JsonWriter.cpp
    core/src/PathUtils.cpp
)

target_include_directories(pyknow PRIVATE core/include)

if (MSVC)
    target_compile_options(pyknow PRIVATE /W4)
else()
    target_compile_options(pyknow PRIVATE -Wall -Wextra -pedantic)
endif()
