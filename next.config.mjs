/**
 * Duplicate fighter records merged on 2026-12-10: old slug -> surviving slug.
 * Keeps shared links to the removed duplicates working.
 */
const MERGED_FIGHTER_SLUGS = [
  ["adrian-m-bulado", "adrian-bulado"],
  ["adrian-m-bulado-2", "adrian-bulado"],
  ["alexander-caragay-gaufo", "alexander-gaufo"],
  ["anjune-t-gallanosa", "anjune-gallanosa"],
  ["gallanosa-anjune-toquero", "anjune-gallanosa"],
  ["bacus-juvanie-lood", "juvanie-bacus"],
  ["benjo-obiena-2", "benjo-obiena"],
  ["burabod-giner-arendain", "giner-burabod"],
  ["cadalso-monsod-a", "monsod-cadalso"],
  ["clarence-daniel-gamelo", "clarence-gamelo"],
  ["dennis-quinonero-2", "dennis-quinonero"],
  ["elealynanne-padollon-2", "elealynanne-padollon"],
  ["clarino-gemil-elizur-m", "gemil-elizur-clarino"],
  ["osinar-jay-gonzaga", "jay-osinar"],
  ["jerald-tagapan-galangue", "jerald-t-galangue"],
  ["cabalquinto-jesus-d", "jesus-cabalquinto"],
  ["john-dustin-dela-cruz-2", "john-dustin-dela-cruz"],
  ["john-dustin-dela-cruz-3", "john-dustin-dela-cruz"],
  ["jordan-bradley-c-cruz", "jordan-bradley-cruz"],
  ["jordan-bradley-c-cruz-2", "jordan-bradley-cruz"],
  ["marwin-landong-2", "marwin-landong"],
  ["nagares-troy-andy-o", "troy-andy-o-nagares"],
  ["untal-alec-louise-ortizo", "alec-untal"],
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    return [
      ...MERGED_FIGHTER_SLUGS.map(([from, to]) => ({
        source: `/latayanology/fighters/${from}`,
        destination: `/latayanology/fighters/${to}`,
        permanent: true,
      })),
      // Payment and review are now one checkout page.
      { source: "/checkout/payment", destination: "/checkout", permanent: false },
      { source: "/checkout/review", destination: "/checkout", permanent: false },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.youtube.com",
        pathname: "/vi/**",
      },
    ],
  },
};

export default nextConfig;
