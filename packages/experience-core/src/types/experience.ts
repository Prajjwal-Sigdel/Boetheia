export interface Experience{
    id: string;
    title: string;
    website: {domain: string};
    goal: { intent: string, synonyms: string[] };
    workflow: {step_id: string; description: string}[];
}