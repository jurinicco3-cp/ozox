import {compileReviewedSingles} from "./reviewed-single.js";
import {compileSemanticProse} from "./semantic-prose.js";
import {compileSemanticIntegration} from "./semantic-integration-data.js";
import {compileSemanticProfiles} from "./semantic-data.js";
// Version 1 dictionary contract: never substitute an unrelated interpretation.
const nonempty = value => typeof value === "string" && value.trim().length > 0;
const fail = message => { throw Error("解釈設定: " + message); };
export const quietActionIds = new Set("self_analysis planning hobby study break self_care reading review reflection stretch self_expression materials creation preparation skill checking research goal_setting documents process_improvement ideation tidying relaxation budget price_comparison household_ledger household_finance career_planning planning_concept cashflow_review fixed_cost_review financial_planning".split(" "));
// A recommendation is not a signal to commit money, sign a contract or gamble.
export const blockedActionIds = new Set("sweepstakes asset_operation major_purchase contract decision selling listing cancellation appraisal".split(" "));
function list(value, label, allowed) {
  if (!Array.isArray(value) || !value.length || value.some(x => !nonempty(x)) ||
      new Set(value).size !== value.length ||
      (allowed && value.some(x => !allowed.has(x)))) fail(label);
  return new Set(value);
}
function index(items, label) {
  if (!Array.isArray(items) || !items.length) fail(label);
  const map = new Map();
  for (const item of items) {
    if (!item || !nonempty(item.id) || map.has(item.id)) fail(label + " ID: " + item?.id);
    map.set(item.id, item);
  }
  return map;
}
const assertCoverage = (map, expected, label) => {
  for (const id of expected) if (!map.has(id)) fail(label + " 欠損: " + id);
  for (const id of map.keys()) if (!expected.has(id)) fail(label + " 対象外: " + id);
};
function validateEntry(entry, themes, directions, actions) {
  for (const field of ["meaning", "guidance", "hint"]) if (!nonempty(entry[field])) fail(entry.id + " " + field);
  if (entry.quiet_hint!==undefined&&!nonempty(entry.quiet_hint)) fail(entry.id + " quiet_hint");
  if ("quiet_guidance" in entry) fail(entry.id + " 昼夜で異なる運勢と過ごし方は設定できません");
  if (!["星の力を活かすヒント", "星と上手に付き合うヒント"].includes(entry.hint_label)) fail(entry.id + " 見出し");
  list(entry.theme_ids, entry.id + " テーマ", themes);
  list(entry.direction_ids, entry.id + " 方向性", directions);
  const actionIds = list(entry.action_ids, entry.id + " 行動", actions);
  if (entry.action_ids.some(a => blockedActionIds.has(a))) fail(entry.id + " 推奨対象外行動");
  list(entry.quiet_action_ids, entry.id + " 深夜候補", actionIds);
  if (entry.quiet_action_ids.some(a => !quietActionIds.has(a))) fail(entry.id + " 深夜に不適合な行動");
}
export function createInterpretationIndex(configs) {
  const {actions, aspectInterpretations: aspect, stateInterpretations: state, influenceIntegration: integration} = configs;
  for (const data of [actions, aspect, state, integration]) if (data?.schema_version !== 1) fail("未対応の形式");
  if (state.vocabulary_source !== "aspect-interpretations.json" || integration.vocabulary_source !== "aspect-interpretations.json") fail("共通語彙参照");
  const actionMap = index(actions.actions, "行動カタログ");
  const categoryIds = new Set(configs.fortuneCategories.categories.map(x => x.id));
  for (const a of actionMap.values()) {
    if (!nonempty(a.label) || !nonempty(a.definition)) fail(a.id + " 行動名・説明");
    list(a.categories, a.id + " カテゴリー", categoryIds);
  }
  if (new Set([...actionMap.values()].map(a => a.label)).size !== actionMap.size) fail("行動名重複");
  const themes = list(aspect.theme_ids, "テーマ語彙"), directions = list(aspect.direction_ids, "方向性語彙");
  const aspectMap = index(aspect.entries, "アスペクト解釈"), stateMap = index(state.entries, "状態解釈");
  const actionIds = new Set(actionMap.keys());
  for (const entry of [...aspectMap.values(), ...stateMap.values()]) {
    validateEntry(entry, themes, directions, actionIds);
    for(const key of ["action_ids","quiet_action_ids"]){
      if(!entry[key].some(id=>actionMap.get(id).categories.includes("overall")))fail(entry.id+" 総合運の行動候補");
    }
  }
  const planets = index(configs.planets.planets, "天体");
  for(const planet of planets.values()){
    if(!nonempty(planet.display_symbol)||!nonempty(planet.name)||
      /象徴する|を表す|[。！？\n]/.test(planet.display_symbol))
      fail("天体の基本象徴 "+planet.id);
  }
  const signs = index(configs.signs.signs, "星座");
  const aspects = index(configs.aspects.aspects, "アスペクト");
  const pairMap = new Map();
  const expectedAspects = new Set();
  // Conservative upper bounds for geocentric longitude separation. If orbs
  // change enough to include an excluded pair, require new prose at load time.
  const upper = {sun_mercury: 29, sun_venus: 49, mercury_venus: 78};
  for (const [pair, rule] of Object.entries(configs.planetCombinations.combination_rules)) {
    if (!Array.isArray(rule.planets) || rule.planets.length !== 2 ||
        new Set(rule.planets).size !== 2 || rule.planets.some(b => !planets.has(b)) ||
        pair !== rule.planets.join("_")) fail("天体ペア " + pair);
    const key = [...rule.planets].sort().join("_");
    if (pairMap.has(key)) fail("天体ペア重複 " + pair);
    pairMap.set(key, pair);
    for (const a of aspects.values()) {
      if (!Number.isFinite(a.angle) || a.angle < 0 || a.angle > 180 ||
          !Number.isFinite(a.default_orb_degrees) || a.default_orb_degrees <= 0) fail("オーブ " + a.id);
      if (upper[pair] !== undefined && a.angle - a.default_orb_degrees > upper[pair]) continue;
      const id = pair + ":" + a.id;
      expectedAspects.add(id);
      const entry = aspectMap.get(id);
      if (entry && (entry.aspect !== a.id || !Array.isArray(entry.bodies) || entry.bodies.join("_") !== pair)) fail("アスペクト識別子 " + id);
    }
  }
  if (pairMap.size !== planets.size * (planets.size - 1) / 2) fail("天体ペア不足");
  assertCoverage(aspectMap, expectedAspects, "アスペクト");
  const expectedStates = new Set(["voc", "voc_end"]);
  for (const b of planets.keys()) {
    for (const s of signs.keys()) for (const kind of ["residence", "ingress"]) expectedStates.add(kind + ":" + b + ":" + s);
    if (b !== "sun" && b !== "moon") for (const id of ["retrograde:" + b, "station:" + b + ":retrograde", "station:" + b + ":direct"]) expectedStates.add(id);
  }
  for (const e of stateMap.values()) {
    const m = e.match;
    let id;
    if (["residence", "ingress"].includes(m?.kind) && planets.has(m.body) && signs.has(m.sign)) id = m.kind + ":" + m.body + ":" + m.sign;
    else if (m?.kind === "retrograde" && planets.has(m.body) && !["sun", "moon"].includes(m.body)) id = "retrograde:" + m.body;
    else if (m?.kind === "station" && planets.has(m.body) && !["sun", "moon"].includes(m.body) && typeof m.retrograde === "boolean") id = "station:" + m.body + ":" + (m.retrograde ? "retrograde" : "direct");
    else if (["voc", "voc_end"].includes(m?.kind)) id = m.kind;
    if (id !== e.id) fail("状態識別子 " + e.id);
  }
  assertCoverage(stateMap, expectedStates, "状態");
  if (!Array.isArray(integration.rules) || !integration.rules.length ||
      integration.policy?.favorability_used !== false ||
      integration.policy?.require_semantic_and_domain_compatibility !== true ||
      integration.policy?.shared_body_alone_sufficient !== false ||
      integration.policy?.unmatched !== "keep_separate" ||
      integration.policy?.action_candidates !== "conditional_not_automatic") fail("統合方針");
  const seenRules = new Set();
  for (const rule of integration.rules) {
    list(rule.directions, "統合の方向性", directions);
    if (rule.directions.length !== 2 || !["complement", "reinforce", "adjust"].includes(rule.mode)) fail("統合ルール");
    const key = [...rule.directions].sort().join("|");
    if (seenRules.has(key)) fail("統合ルール重複 " + key);
    seenRules.add(key);
    list(rule.result_directions, "統合結果", directions);
    list(rule.action_candidates, "統合行動", actionIds);
    if (rule.action_candidates.some(a => blockedActionIds.has(a))) fail("統合する行動が対象外");
  }
  const semantic=compileSemanticProfiles(configs,{actions:actionMap,states:stateMap,aspects:aspectMap,planets,signs,aspectRules:aspects},blockedActionIds);
  const semanticIntegration=compileSemanticIntegration(configs.semanticIntegration,semantic.profiles,semantic.concepts,configs.fortuneCategories.categories);
  const reviewedSingles=compileReviewedSingles(configs,semantic.profiles,actionMap,blockedActionIds,quietActionIds);
  const semanticProse=compileSemanticProse(configs.semanticProse,semantic.profiles,semanticIntegration,actionMap,blockedActionIds,quietActionIds,planets);
  return {
    actions: actionMap, states: stateMap, aspects: aspectMap, planets, signs, aspectRules: aspects,
    semanticProfiles:semantic.profiles, semanticConcepts:semantic.concepts, semanticIntegration, semanticProse, reviewedSingles,
    integration: integration.rules,
    aspectId(bodies, aspectType) {
      const pair = pairMap.get([...bodies].sort().join("_"));
      if (!pair) fail("未登録天体ペア " + bodies.join(","));
      return pair + ":" + aspectType;
    }
  };
}
