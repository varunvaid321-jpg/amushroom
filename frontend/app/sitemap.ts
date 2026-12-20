import type { MetadataRoute } from "next";

// lastModified = date each page last really changed (git), not build time:
// Google ignores lastmod when every page claims to change on every deploy.
// Update a date when you materially change that page.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://orangutany.com",
      lastModified: new Date("2026-03-09"),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://orangutany.com/learn",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://orangutany.com/learn/what-is-a-mushroom",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/types-of-mushrooms",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/mushroom-anatomy",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/ecology-of-fungi",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/mycorrhizal-networks",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/foraging-safety",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/deadly-mushrooms",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/edible-mushrooms-beginners",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/learn/seasonal-foraging-guide",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://orangutany.com/resources",
      lastModified: new Date("2026-03-07"),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: "https://orangutany.com/about",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://orangutany.com/contact",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: "https://orangutany.com/privacy",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: "https://orangutany.com/terms",
      lastModified: new Date("2026-03-09"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: "https://orangutany.com/refund",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: "https://orangutany.com/upgrade",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];
}
