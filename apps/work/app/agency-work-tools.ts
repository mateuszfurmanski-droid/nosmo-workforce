export type WorkToolId = "drawings" | "camera" | "snags" | "safety" | "diary";

export type AgencyWork = {
  agencyId: string;
  agencyName: string;
  trade: string | null;
  location: string | null;
  job: { id: string; role: string } | null;
};

const generalTools: readonly WorkToolId[] = ["diary", "camera", "safety"];
const tradeTools: ReadonlyArray<{
  matches: RegExp;
  tools: readonly WorkToolId[];
}> = [
  {
    matches: /\b(?:joiner\w*|carpent\w*|shopfit\w*|door\w*|fit[ -]?out|stolar\w*)\b/i,
    tools: ["drawings", "snags", "camera", "diary"],
  },
  {
    matches: /\b(?:electri\w*|sparky|m\s*&\s*e|plumb\w*|pipefit\w*|hvac|elektr\w*|hydraul\w*)\b/i,
    tools: ["drawings", "safety", "diary"],
  },
  {
    matches: /\b(?:paint\w*|decorat\w*|plaster\w*|tiler\w*|mal(ar|ow)\w*)\b/i,
    tools: ["snags", "camera", "diary"],
  },
  {
    matches: /\b(?:forem[ae]n|supervis\w*|site manager\w*|brygadzist\w*)\b/i,
    tools: ["safety", "snags", "diary"],
  },
  {
    matches: /\b(?:driver\w*|deliver\w*|logistic\w*|warehouse\w*|kierow\w*|magazyn\w*)\b/i,
    tools: ["diary", "safety"],
  },
];

function toolsForRole(role: string | null | undefined) {
  return role ? tradeTools.find(({ matches }) => matches.test(role))?.tools : undefined;
}

export function agencyToolIds(trade: string | null, role?: string | null): readonly WorkToolId[] {
  return toolsForRole(role) ?? toolsForRole(trade) ?? generalTools;
}
