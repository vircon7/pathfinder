import fs from "node:fs";
import path from "node:path";

export interface BrandConfig {
  name: string;
  shortMark: string;
  tagline: string;
  nonProfit: boolean;
  disclaimer: string;
  theme: {
    accentHex: string;
    surfaceDarkHex: string;
  };
}

export interface ModuleItem {
  id: string;
  title: string;
  provider: string;
  url: string;
  hours: number;
  hourSource: "official" | "estimate";
  lastVerified: string;
  level?: "Beginner" | "Intermediate" | "Advanced";
  summary?: string;
  units?: string[];
  deliverable?: string;
}

export interface StageItem {
  id: string;
  title: string;
  pillar: string;
  summary?: string;
  modules: ModuleItem[];
}

export interface CertificationItem {
  code: string;
  name: string;
  issuer: string;
  status: "active" | "beta" | "retired" | "verify";
  replacedBy?: string;
  prerequisites: string[];
  required: boolean;
  lastVerified: string;
}

export interface TrackData {
  slug: string;
  id: string;
  domain: string;
  ecosystem: string;
  title: string;
  overview?: string;
  level?: string;
  prerequisites?: string[];
  accentColor?: string;
  lastVerified: string;
  totalHours: number;
  moduleCount: number;
  stages: StageItem[];
  certifications: CertificationItem[];
  outcomes: {
    targetRoles: string[];
    capstoneChecklist: string[];
  };
}

export interface NewsItem {
  id: string;
  vendor: string;
  category: string;
  date: string;
  title: string;
  summary: string;
  whyItMattersForLearners: string;
  sourceUrl: string;
}

export interface NewsFeed {
  lastUpdated: string;
  items: NewsItem[];
}

const rootDir = process.cwd();

export function getBrand(): BrandConfig {
  const brandPath = path.join(rootDir, "brand.config.json");
  return JSON.parse(fs.readFileSync(brandPath, "utf8")) as BrandConfig;
}

function loadTracksFromFolder(domainFolder: string): TrackData[] {
  const dir = path.join(rootDir, "content", domainFolder);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();

  return files.map((fileName) => {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, fileName), "utf8"));
    let totalHours = 0;
    let moduleCount = 0;

    for (const stage of raw.stages ?? []) {
      for (const mod of stage.modules ?? []) {
        totalHours += Number(mod.hours || 0);
        moduleCount += 1;
      }
    }

    const baseSlug = fileName.replace(/\.json$/, "");
    const slug = domainFolder === "fde" ? baseSlug : `${domainFolder}-${baseSlug}`;

    return {
      slug,
      ...raw,
      totalHours,
      moduleCount
    } as TrackData;
  });
}

export function getAllFdeTracks(): TrackData[] {
  return loadTracksFromFolder("fde");
}

export function getAllQuantumTracks(): TrackData[] {
  return loadTracksFromFolder("quantum");
}

export function getAllTracks(): TrackData[] {
  return [...getAllFdeTracks(), ...getAllQuantumTracks()];
}

export function getIndustryNews(): NewsFeed {
  const newsPath = path.join(rootDir, "content", "news", "latest.json");
  if (!fs.existsSync(newsPath)) {
    return { lastUpdated: "2026-12-11", items: [] };
  }
  return JSON.parse(fs.readFileSync(newsPath, "utf8")) as NewsFeed;
}