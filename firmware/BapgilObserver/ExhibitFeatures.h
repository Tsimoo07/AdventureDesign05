#pragma once
#include <array>
#include <cstdint>
#include <cstddef>

struct ExhibitFeatures { double rate, median, strongRatio; };

// The caller skips empty windows: a median requires at least one observation.
template<std::size_t N>
ExhibitFeatures exhibitFeatures(const std::array<uint32_t,N>& bins, int firstDbm,
                               uint32_t total, int seconds, int threshold) {
  uint32_t cumulative = 0, strong = 0;
  int lower = firstDbm, upper = firstDbm;
  for (std::size_t i=0; i<N; ++i) {
    const uint32_t next = cumulative + bins[i];
    const int value = firstDbm + int(i);
    if (cumulative <= (total-1)/2 && (total-1)/2 < next) lower = value;
    if (cumulative <= total/2 && total/2 < next) upper = value;
    if (value >= threshold) strong += bins[i];
    cumulative = next;
  }
  return {double(total)/seconds, (lower+upper)/2.0, double(strong)/total};
}
