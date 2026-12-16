import type { Study4Skill } from "@/src/declaration/study4";

const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const ALIASES: Record<Study4Skill, Record<string, string>> = {
  reading: {
    matchingfeatures: "Matching Features",
    matchingfeaturesname: "Matching Features",
    matchingname: "Matching Features",
    matchingheadings: "Matching Headings",
    matchinginformationtoparagraphs: "Matching Information to Paragraphs",
    matchingparagraphinformation: "Matching Information to Paragraphs",
    matchinginformation: "Matching Information to Paragraphs",
    matchingsentenceendings: "Matching Sentence Endings",
    multiplechoice: "Multiple Choice",
    sentencecompletion: "Sentence Completion",
    shortanswer: "Short Answer",
    shortanswerquestions: "Short Answer",
    summarycompletion: "Summary Completion",
    notecompletion: "Table/Note/Flow chart Completion",
    tablecompletion: "Table/Note/Flow chart Completion",
    flowchartcompletion: "Table/Note/Flow chart Completion",
    tablenoteflowchartcompletion: "Table/Note/Flow chart Completion",
    truefalsenotgiven: "True/False/Not Given",
    yesnonotgiven: "Yes/No/Not Given",
  },
  listening: {
    mapplandiagramlabelling: "Map/Plan/Diagram Labelling",
    mapplanlabelling: "Map/Plan/Diagram Labelling",
    plandiagramlabelling: "Map/Plan/Diagram Labelling",
    maplabelling: "Map/Plan/Diagram Labelling",
    diagramlabelling: "Map/Plan/Diagram Labelling",
    matching: "Matching",
    matchingfeatures: "Matching",
    matchinginformation: "Matching",
    multiplechoice: "Multiple Choice",
    noteformcompletion: "Note/Form Completion",
    notecompletion: "Note/Form Completion",
    formcompletion: "Note/Form Completion",
    sentencecompletion: "Sentence Completion",
    summarycompletion: "Summary/Flow chart Completion",
    flowchartcompletion: "Summary/Flow chart Completion",
    summaryflowchartcompletion: "Summary/Flow chart Completion",
    tablecompletion: "Table Completion",
  },
};

export const canonicalQtype = (skill: Study4Skill, name: string) => ALIASES[skill][key(name)] ?? name.trim();

export const canonicalQtypes = (skill: Study4Skill) => [...new Set(Object.values(ALIASES[skill]))];
