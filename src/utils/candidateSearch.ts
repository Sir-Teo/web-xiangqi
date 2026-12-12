export function parseCandidateTag(tag: string | null) {
  return tag?.startsWith('candidate|') && tag.length > 10 ? tag.slice(10) : null;
}

export type CandidateSearch = {
  requestKey: string;
  key: string;
  moves: string[];
  completed: boolean;
  backgroundAllowed: boolean;
  budgetLabel: string;
};
