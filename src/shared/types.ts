export type AwsResourceType =
  | "s3"
  | "cloudfront"
  | "apigateway"
  | "elasticbeanstalk"
  | "elb"
  | "lambda-url"
  | "aws";

export type S3Style = "virtual-hosted" | "path" | "website";

export interface AwsFinding {
  id: string;
  type: AwsResourceType;
  name: string;
  region: string | null;
  style: S3Style | null;
  url: string;
  source: "markup" | "resource" | "attribute" | "script";
}

export interface TabReport {
  url: string;
  scannedAt: number;
  findings: AwsFinding[];
}

export type Message =
  | { type: "FINDINGS"; report: TabReport }
  | { type: "GET_REPORT"; tabId?: number }
  | { type: "REPORT"; report: TabReport | null }
  | { type: "RESCAN" };

export interface Settings {
  scanResources: boolean;
  includeOtherAws: boolean;
  deepScan: boolean;
}

export interface LibraryEntry {
  id: string;
  type: AwsResourceType;
  name: string;
  region: string | null;
  style: S3Style | null;
  url: string;
  sites: string[];
  firstSeen: number;
  lastSeen: number;
}

export const DEFAULT_SETTINGS: Settings = {
  scanResources: true,
  includeOtherAws: true,
  deepScan: false,
};
