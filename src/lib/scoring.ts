// Opportunity scoring (0–100). Pure functions — the weights come from the `lead_scoring` app setting.
import { INDUSTRY_CONFIG, type IndustryKey, type WebsiteStatusKey } from "./constants";

export interface ScoringWeights {
  noWebsite: number;
  websiteUnavailable: number;
  needsImprovement: number;
  noOnlineBooking: number;
  noMobileApp: number;
  highRating: number;
  highRatingThreshold: number;
  reviewsTier1: number;
  reviewsTier1Threshold: number;
  reviewsTier2: number;
  reviewsTier2Threshold: number;
  premiumCategory: number;
  verifiedContact: number;
  decisionMakerFound: number;
  highPriorityThreshold: number;
  mediumPriorityThreshold: number;
}

export const DEFAULT_SCORING: ScoringWeights = {
  noWebsite: 30,
  websiteUnavailable: 25,
  needsImprovement: 18,
  noOnlineBooking: 10,
  noMobileApp: 8,
  highRating: 10,
  highRatingThreshold: 4.2,
  reviewsTier1: 6,
  reviewsTier1Threshold: 100,
  reviewsTier2: 12,
  reviewsTier2Threshold: 500,
  premiumCategory: 10,
  verifiedContact: 8,
  decisionMakerFound: 6,
  highPriorityThreshold: 65,
  mediumPriorityThreshold: 40,
};

export interface ScoringInput {
  industry: IndustryKey;
  name: string;
  category?: string | null;
  websiteStatus: WebsiteStatusKey;
  hasOnlineBooking: "YES" | "NO" | "UNKNOWN";
  hasMobileApp: "YES" | "NO" | "UNKNOWN";
  rating?: number | null;
  reviewCount?: number | null;
  hasVerifiedContact: boolean;
  hasDecisionMaker: boolean;
}

export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
}

export interface ScoreResult {
  score: number;
  priority: "HIGH" | "MEDIUM" | "LOW";
  factors: ScoreFactor[];
}

export function computeScore(input: ScoringInput, w: ScoringWeights = DEFAULT_SCORING): ScoreResult {
  const factors: ScoreFactor[] = [];
  const add = (key: string, label: string, points: number) => {
    if (points > 0) factors.push({ key, label, points });
  };

  switch (input.websiteStatus) {
    case "NO_WEBSITE":
      add("noWebsite", "No official website found", w.noWebsite);
      break;
    case "WEBSITE_UNAVAILABLE":
      add("websiteUnavailable", "Website exists but is not reachable", w.websiteUnavailable);
      break;
    case "NEEDS_IMPROVEMENT":
      add("needsImprovement", "Website is outdated or has technical issues", w.needsImprovement);
      break;
  }

  // Only award "no booking"/"no app" when we actually checked (NO), never on UNKNOWN.
  if (input.hasOnlineBooking === "NO" || input.websiteStatus === "NO_WEBSITE")
    add("noOnlineBooking", "No online booking / enquiry system detected", w.noOnlineBooking);
  if (input.hasMobileApp === "NO") add("noMobileApp", "No mobile app linked from website", w.noMobileApp);

  if (input.rating != null && input.rating >= w.highRatingThreshold)
    add("highRating", `High Google rating (${input.rating.toFixed(1)})`, w.highRating);

  const reviews = input.reviewCount ?? 0;
  if (reviews >= w.reviewsTier2Threshold)
    add("reviews", `Large review base (${reviews.toLocaleString("en-IN")} reviews)`, w.reviewsTier2);
  else if (reviews >= w.reviewsTier1Threshold)
    add("reviews", `Established review base (${reviews.toLocaleString("en-IN")} reviews)`, w.reviewsTier1);

  const text = `${input.name} ${input.category ?? ""}`.toLowerCase();
  const premium = INDUSTRY_CONFIG[input.industry]?.premiumKeywords.find((k) => text.includes(k));
  if (premium) add("premiumCategory", `Premium category signal ("${premium.trim()}")`, w.premiumCategory);

  if (input.hasVerifiedContact) add("verifiedContact", "Verified business contact available", w.verifiedContact);
  if (input.hasDecisionMaker) add("decisionMaker", "Decision-maker identified", w.decisionMakerFound);

  const raw = factors.reduce((s, f) => s + f.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const priority =
    score >= w.highPriorityThreshold ? "HIGH" : score >= w.mediumPriorityThreshold ? "MEDIUM" : "LOW";
  return { score, priority, factors };
}
