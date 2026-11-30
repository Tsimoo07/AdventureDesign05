#include "ExhibitFeatures.h"
#include <cassert>
int main() {
  std::array<uint32_t,4> h{1,0,1,0};
  auto f=exhibitFeatures(h,-72,2,60,-70);
  assert(f.median==-71 && f.strongRatio==.5 && f.rate==2.0/60);
  h[2]++;
  assert(exhibitFeatures(h,-72,3,60,-70).median==-70);
}
