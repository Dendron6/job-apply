export type Profile = {
  fullName: string;
  targetTitle: string;
  location: string;
  email: string;
  phone: string;
  links: string;
  summary: string;
  skills: string[];
  experience: string;
  projects: string;
  education: string;
};

export const emptyProfile: Profile = {
  fullName: "",
  targetTitle: "",
  location: "",
  email: "",
  phone: "",
  links: "",
  summary: "",
  skills: [],
  experience: "",
  projects: "",
  education: "",
};

export const STATUSES = [
  { id: "draft", label: "Draft" },
  { id: "applied", label: "Applied" },
  { id: "replied", label: "Replied" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "rejected", label: "Rejected" },
] as const;

export type Status = (typeof STATUSES)[number]["id"];

export type Application = {
  id: string;
  company: string;
  role: string;
  url: string;
  salary: string;
  status: Status;
  createdAt: string;
  score: number | null;
  tailoredScore: number | null;
  aiScore: number | null;
  notes: string;
  headline: string;
  resumeName: string;
};

export type SkillGroup = {
  label: string;
  skillIds: string[];
  matched: boolean;
  matchedLabel: string | null;
};

export type PreferredSkill = {
  id: string;
  label: string;
  matched: boolean;
};

export type Analysis = {
  score: number | null;
  required: SkillGroup[];
  missing: SkillGroup[];
  preferred: PreferredSkill[];
  yearsMention: string | null;
};
