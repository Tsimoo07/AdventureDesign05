#pragma once

constexpr char WIFI_SSID[] = "your-2.4GHz-Wi-Fi";
constexpr char WIFI_PASSWORD[] = "your-Wi-Fi-password";
constexpr char RECEIVER_TOKEN[] = "replace-with-receiver-token";
constexpr char OBSERVATION_URL[] = "https://adventure-design05.vercel.app/api/observations";
constexpr char SERVER_ROOT_CA[] = "";  // Paste the issuing root CA PEM for HTTPS.
constexpr bool ALLOW_LAN_HTTP = false;  // Only enable for a trusted local test network.

// Exhibition protocol (optional). Set OBSERVATION_URL to /api/exhibit/measurements
// and RECEIVER_TOKEN to the server sensor key before enabling one receiver.
// #define EXHIBIT_RECEIVER_ID "1-serving"
// #define EXHIBIT_STRONG_DBM (-70)
