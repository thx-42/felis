const price = (location: string, hourly: string, monthly: string) => ({
  location,
  price_hourly: { net: hourly, gross: hourly },
  price_monthly: { net: monthly, gross: monthly },
  included_traffic: 21_990_232_555_520,
  price_per_tb_traffic: { net: "1.0000", gross: "1.1900" },
});

const place = (name: string, deprecated = false) => ({
  id: name.length,
  name,
  deprecation: deprecated
    ? {
        announced: "2026-01-01T00:00:00Z",
        unavailable_after: "2026-06-01T00:00:00Z",
      }
    : null,
  available: !deprecated,
  recommended: false,
});

/** Two pages of server types, as `GET /server_types` paginates them. */
export const serverTypePages = [
  [
    {
      id: 1,
      name: "cpx22",
      description: "CPX22",
      cores: 2,
      memory: 4,
      disk: 80,
      prices: [
        price("fsn1", "0.0119", "7.4900"),
        price("nbg1", "0.0119", "7.4900"),
      ],
      storage_type: "local",
      cpu_type: "shared",
      category: "regular_purpose",
      architecture: "x86",
      deprecation: null,
      locations: [place("fsn1"), place("nbg1", true)],
    },
  ],
  [
    {
      id: 45,
      name: "cax21",
      description: "CAX21",
      cores: 4,
      memory: 8,
      disk: 80,
      prices: [price("hel1", "0.0104", "6.4900")],
      storage_type: "local",
      cpu_type: "shared",
      category: "cost_optimized",
      architecture: "arm",
      deprecation: null,
      locations: [place("hel1")],
    },
  ],
];
