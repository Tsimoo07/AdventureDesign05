#pragma once

constexpr int AVERAGE_WINDOW_SECONDS = 5;
#ifdef EXHIBIT_RECEIVER_ID
constexpr int OBSERVATION_SECONDS = 60;
constexpr int AVERAGE_WINDOW_COUNT = 11;
#ifndef EXHIBIT_STRONG_DBM
#define EXHIBIT_STRONG_DBM (-70)
#endif
#else
constexpr int OBSERVATION_SECONDS = 30;
constexpr int AVERAGE_WINDOW_COUNT = 5;
#endif
constexpr int SCAN_SECONDS = AVERAGE_WINDOW_SECONDS * AVERAGE_WINDOW_COUNT;
constexpr int CONFIG_VERSION = 3;
constexpr char NTP_SERVER[] = "pool.ntp.org";
