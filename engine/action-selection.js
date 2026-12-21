// Variety measures overlap between *supported activities*, not separate
// fortune categories or quotas. Each recommendation still needs evidence.
const families={
  enjoyment:"hobby outing travel walk meal fashion shopping major_purchase dining_out leisure",
  discovery:"reading research",
  learning:"study review training instruction investment_learning",
  practice:"skill challenge self_improvement",
  creative:"creation self_expression ideation planning_concept",
  home:"housework cleaning tidying cooking redecorating decluttering",
  personal_care:"beauty bath self_care",
  body:"exercise stretch break sleep",
  relaxation:"relaxation",
  reflection:"self_analysis reflection personal_time",
  planning:"planning preparation goal_setting career_planning",
  starting:"decision application registration",
  romance:"dating_search marriage_search approach confession date affection physical_affection",
  social:"gift phone line socializing consultation discussion reconciliation networking conversation first_meeting",
  cooperation:"meeting coordination individual_meeting collaboration handover",
  presenting:"presentation proposal sales report social_media_posting",
  negotiation:"business_talk negotiation",
  practical:"task administration materials documents process_improvement",
  verification:"checking",
  career:"job_change job_search interview interview_preparation job_listing_search resume_writing",
  savings:"saving regular_saving asset_operation asset_management",
  money_review:"household_finance household_ledger budget cashflow_review fixed_cost_review price_comparison insurance_review financial_planning sale_review cancellation_review payment_review repayment_review",
  transaction:"contract payment repayment cancellation selling listing appraisal sweepstakes"
};
const familyById=new Map(Object.entries(families).flatMap(([family,ids])=>ids.split(" ").map(id=>[id,family])));
export const actionFamily=id=>familyById.get(id)??null;
export function diverseActions(candidates,max=5){
  const remaining=[...candidates],selected=[],familyCounts=new Map(),covered=new Set();
  while(remaining.length&&selected.length<max){
    let best=-1,bestValue=-Infinity;
    for(const [i,a] of remaining.entries()){
      const family=actionFamily(a.id)??a.id;
      // Suitability stays the main signal. When similar options exist,
      // prefer a different way to apply the theme and a broadly usable tag.
      const value=(a.score??0)-(familyCounts.get(family)??0)*0.85+
        (a.categories.includes("overall")?0.15:0)+
        Math.min(2,a.evidenceIds.filter(id=>!covered.has(id)).length)*0.4;
      if(value>bestValue){best=i;bestValue=value;}
    }
    const [chosen]=remaining.splice(best,1),family=actionFamily(chosen.id)??chosen.id;
    familyCounts.set(family,(familyCounts.get(family)??0)+1);
    for(const id of chosen.evidenceIds)covered.add(id);
    const {score,...action}=chosen;selected.push(action);
  }
  return selected;
}
