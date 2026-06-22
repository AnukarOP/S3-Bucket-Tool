import type { AwsFinding, AwsResourceType, S3Style } from "./types.js";

const REGION_RE = /[a-z]{2}-[a-z]+-\d+/;

const CANDIDATE_RE =
  /(?:https?:)?\/\/([a-z0-9.\-]+\.(?:amazonaws\.com|cloudfront\.net|elasticbeanstalk\.com|on\.aws))(\/[^\s"'<>)\]}\\]*)?/gi;

const BARE_HOST_RE =
  /\b([a-z0-9][a-z0-9.\-]{1,254}\.(?:amazonaws\.com|cloudfront\.net|elasticbeanstalk\.com|on\.aws))\b/gi;

function isValidBucketName(name: string): boolean {
  if (name.length < 3 || name.length > 63) return false;
  if (!/^[a-z0-9][a-z0-9.\-]*[a-z0-9]$/.test(name)) return false;
  if (name.includes("..")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return false;
  if (name.startsWith("xn--")) return false;
  return true;
}

function regionFromHostParts(host: string): string | null {
  const dotted = host.match(/\.([a-z]{2}-[a-z]+-\d+)\./);
  if (dotted) return dotted[1];
  const loose = host.match(REGION_RE);
  return loose ? loose[0] : null;
}

interface Classified {
  type: AwsResourceType;
  name: string;
  region: string | null;
  style: S3Style | null;
}

export function classifyHost(rawHost: string, firstPathSeg?: string): Classified | null {
  const host = rawHost.toLowerCase().replace(/\.$/, "");

  if (host.endsWith(".cloudfront.net")) {
    return { type: "cloudfront", name: host, region: null, style: null };
  }

  if (host.endsWith(".elasticbeanstalk.com")) {
    return { type: "elasticbeanstalk", name: host, region: regionFromHostParts(host), style: null };
  }

  if (host.endsWith(".on.aws") && host.includes(".lambda-url.")) {
    return { type: "lambda-url", name: host, region: regionFromHostParts(host), style: null };
  }

  if (!host.endsWith(".amazonaws.com")) return null;

  if (host.includes(".execute-api.")) {
    return { type: "apigateway", name: host, region: regionFromHostParts(host), style: null };
  }

  if (host.includes(".elb.")) {
    return { type: "elb", name: host, region: regionFromHostParts(host), style: null };
  }

  const vIdx = host.search(/\.s3[.\-]/);
  if (vIdx > 0) {
    const bucket = host.slice(0, vIdx);
    const tail = host.slice(vIdx + 1);
    if (isValidBucketName(bucket)) {
      const style: S3Style = tail.includes("s3-website") || tail.includes("s3.website")
        ? "website"
        : "virtual-hosted";
      return { type: "s3", name: bucket, region: regionFromHostParts(tail), style };
    }
  }

  if (/^s3[.\-]/.test(host) && firstPathSeg) {
    const bucket = firstPathSeg.replace(/^\/+/, "").split(/[/?#]/)[0];
    if (isValidBucketName(bucket)) {
      return { type: "s3", name: bucket, region: regionFromHostParts(host), style: "path" };
    }
  }

  return { type: "aws", name: host, region: regionFromHostParts(host), style: null };
}

function findingId(c: Classified): string {
  return c.type === "s3"
    ? `s3:${c.name}:${c.region ?? "us-east-1"}`
    : `${c.type}:${c.name}`;
}

function buildUrl(c: Classified): string {
  if (c.type === "s3") {
    const region = c.region ?? "us-east-1";
    const hostRegion = region === "us-east-1" ? "s3" : `s3.${region}`;
    return `https://${c.name}.${hostRegion}.amazonaws.com/`;
  }
  return `https://${c.name}/`;
}

export interface ScanOptions {
  includeOtherAws?: boolean;
}

export function scanText(
  text: string,
  source: AwsFinding["source"],
  opts: ScanOptions = {},
): AwsFinding[] {
  const out = new Map<string, AwsFinding>();
  const includeOther = opts.includeOtherAws ?? true;

  const add = (c: Classified | null) => {
    if (!c) return;
    if (c.type !== "s3" && !includeOther) return;
    const id = findingId(c);
    if (out.has(id)) return;
    out.set(id, {
      id,
      type: c.type,
      name: c.name,
      region: c.region,
      style: c.style,
      url: buildUrl(c),
      source,
    });
  };

  let m: RegExpExecArray | null;

  CANDIDATE_RE.lastIndex = 0;
  while ((m = CANDIDATE_RE.exec(text)) !== null) {
    add(classifyHost(m[1], m[2]));
  }

  BARE_HOST_RE.lastIndex = 0;
  while ((m = BARE_HOST_RE.exec(text)) !== null) {
    add(classifyHost(m[1]));
  }

  return [...out.values()];
}

export function mergeFindings(...lists: AwsFinding[][]): AwsFinding[] {
  const out = new Map<string, AwsFinding>();
  for (const list of lists) {
    for (const f of list) {
      if (!out.has(f.id)) out.set(f.id, f);
    }
  }
  return [...out.values()];
}

export const LABELS: Record<AwsResourceType, string> = {
  s3: "S3 Bucket",
  cloudfront: "CloudFront",
  apigateway: "API Gateway",
  elasticbeanstalk: "Elastic Beanstalk",
  elb: "Load Balancer",
  "lambda-url": "Lambda URL",
  aws: "AWS Endpoint",
};
