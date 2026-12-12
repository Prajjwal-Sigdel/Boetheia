export interface Experience{
    schema_version: "1.0";
    id: string;
    title: string;
    website: {domain: string};
    goal: { intent: string, synonyms: string[] };
    workflow: {step_id: string; description: string}[];
}