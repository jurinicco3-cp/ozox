import {compileMoneyEntries} from "./money-fortune.js";
import {compileWorkEntries} from "./work-fortune.js";
import {compileLoveEntries} from "./love-fortune.js";
import {createInterpretationIndex} from "./interpretation-data.js";

const CONFIG_PATHS = {
  signs: "signs.json",
  planets: "planets.json",
  aspects: "aspects.json",
  houses: "houses.json",
  fortuneCategories: "fortune-categories.json",
  scoringRules: "scoring-rules.json",
  interpretationRules: "interpretation-rules.json",
  planetCombinations: "planet-combinations.json",
  actions: "actions.json",
  aspectInterpretations: "aspect-interpretations.json",
  stateInterpretations: "state-interpretations.json",
  influenceIntegration: "influence-integration.json",
  loveInterpretations: "love-interpretations.json",
  workInterpretations: "work-interpretations.json",
  moneyInterpretations: "money-interpretations.json",
  semanticAnnotations: "semantic-annotations.json",
  semanticIntegration: "semantic-integration.json",
  semanticProse: "semantic-prose.json",
  reviewedOverall: "reviewed-single-overall.json",
  reviewedLove: "reviewed-single-love.json",
  reviewedMoney: "reviewed-single-money.json",
  reviewedWork: "reviewed-single-work.json"
};

/**
 * 設定ファイルを読み込む
 *
 * basePath:
 * 設定ファイルが置かれているフォルダのURL
 */
export async function loadConfigs(basePath = "../config/") {
  const normalizedBasePath = basePath.endsWith("/")
    ? basePath
    : basePath + "/";

  const entries = await Promise.all(
    Object.entries(CONFIG_PATHS).map(
      async ([key, fileName]) => {
        const path = normalizedBasePath + fileName;
        const response = await fetch(path);

        if (!response.ok) {
          throw new Error(
            `設定ファイルの読み込みに失敗しました: ${path} (${response.status})`
          );
        }

        const data = await response.json();

        return [key, data];
      }
    )
  );

  const configs = Object.fromEntries(entries);

  validateConfigs(configs);

  return configs;
}

/**
 * 設定ファイルの基本構造を確認する
 */
export function validateConfigs(configs) {
    const requiredKeys = [
    "signs",
    "planets",
    "aspects",
    "houses",
    "fortuneCategories",
    "scoringRules",
    "interpretationRules",
    "planetCombinations",
    "actions", "aspectInterpretations", "stateInterpretations", "influenceIntegration", "loveInterpretations", "workInterpretations", "moneyInterpretations", "semanticAnnotations", "semanticIntegration", "semanticProse"
  ];

  for (const key of requiredKeys) {
    if (!configs[key]) {
      throw new Error(`設定が不足しています: ${key}`);
    }
  }

  if (
    !Array.isArray(configs.signs.signs) ||
    configs.signs.signs.length !== 12
  ) {
    throw new Error("星座設定は12星座必要です");
  }

  // The ephemeris stores tropical sign indices in this exact order. The
  // reviewed traits are symbolic reference data, not additional scores.
  const zodiacOrder=["aries","taurus","gemini","cancer","leo","virgo","libra","scorpio","sagittarius","capricorn","aquarius","pisces"];
  const elements=["fire","earth","air","water"],modalities=["cardinal","fixed","mutable"];
  const categoryIds=["overall","love","money","work"],traitKeys=["constructive","challenging","application"];
  const nonempty=x=>typeof x==="string"&&x.trim().length>0;
  const exactTextFields=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&
    Object.keys(x).length===keys.length&&keys.every(k=>nonempty(x[k]));
  if(configs.signs.zodiac_system!=="tropical"||!nonempty(configs.signs.interpretation_policy)){
    throw new Error("星座設定の方式・解釈方針が不正です");
  }
  for(const [i,sign] of configs.signs.signs.entries()){
    if(!sign||sign.id!==zodiacOrder[i]||sign.element!==elements[i%4]||sign.modality!==modalities[i%3]||
      !nonempty(sign.name)||!nonempty(sign.symbol)||!nonempty(sign.ruling_planet)||!nonempty(sign.principle)||
      !Array.isArray(sign.keywords)||!sign.keywords.length||!sign.keywords.every(nonempty)||
      !exactTextFields(sign.reviewed_traits,traitKeys)||!exactTextFields(sign.category_interpretations,categoryIds)){
      throw new Error("星座設定の分類・解釈が不正です: "+zodiacOrder[i]);
    }
  }
  
  if (
    !Array.isArray(configs.planets.planets) ||
    configs.planets.planets.length !== 10
  ) {
    throw new Error("惑星設定は10天体必要です");
  }

  if (
    !Array.isArray(configs.aspects.aspects) ||
    configs.aspects.aspects.length !== 5
  ) {
    throw new Error("アスペクト設定は5種類必要です");
  }

  if (
    !Array.isArray(configs.houses.houses) ||
    configs.houses.houses.length !== 12
  ) {
    throw new Error("ハウス設定は12個必要です");
  }

  if (
    !Array.isArray(configs.fortuneCategories.categories) ||
    configs.fortuneCategories.categories.length !== 4
  ) {
    throw new Error("運勢カテゴリは4種類必要です");
  }

  if (
    !configs.scoringRules.scoring ||
    !configs.scoringRules.category_weights
  ) {
    throw new Error("スコアリング設定の構造が不正です");
  }

  if (
    !configs.interpretationRules.aspect_meanings ||
    typeof configs.interpretationRules.aspect_meanings !== "object"
  ) {
    throw new Error("アスペクト解釈設定の構造が不正です");
  }

  if (
    !configs.planetCombinations.combination_rules ||
    typeof configs.planetCombinations.combination_rules !== "object"
  ) {
    throw new Error("天体組み合わせ設定の構造が不正です");
  }

  const index=createInterpretationIndex(configs);
  compileLoveEntries(configs,index);
  compileWorkEntries(configs,index);
  compileMoneyEntries(configs,index);
  return true;
}
