export type Language = 'ar' | 'en';

export type Continent = 'Asia' | 'Africa' | 'Europe' | 'NorthAmerica' | 'SouthAmerica' | 'Oceania';

export type SubRegion =
  | 'MENA'
  | 'GCC'
  | 'Levant'
  | 'NorthAfrica'
  | 'EastAfrica'
  | 'WestAfrica'
  | 'CentralAfrica'
  | 'SouthernAfrica'
  | 'SouthAsia'
  | 'EastAsia'
  | 'SoutheastAsia'
  | 'CentralAsia'
  | 'WestAsia';

export type NavSection =
  | 'map'
  | 'presidency'
  | 'government'
  | 'economy'
  | 'population'
  | 'industry'
  | 'resources'
  | 'military'
  | 'diplomacy'
  | 'arab_league'
  | 'aid_requests'
  | 'research'
  | 'trade'
  | 'intelligence'
  | 'global_decisions'
  | 'news'
  | 'arms_magazine'
  | 'stats'
  | 'settings';

export type MapLayer =
  | 'political'
  | 'economy'
  | 'military'
  | 'resources'
  | 'diplomacy'
  | 'trade';

export type ResourceKey =
  | 'oil'
  | 'gas'
  | 'coal'
  | 'iron'
  | 'copper'
  | 'gold'
  | 'phosphate'
  | 'lithium'
  | 'uranium'
  | 'water'
  | 'agriculture'
  | 'forest';

export type MinistryKey =
  | 'defense'
  | 'finance'
  | 'interior'
  | 'foreign'
  | 'economy'
  | 'industry'
  | 'energy'
  | 'agriculture'
  | 'health'
  | 'education'
  | 'transport'
  | 'water'
  | 'technology'
  | 'environment'
  | 'housing'
  | 'tourism'
  | 'labor';

export type TechBranchKey =
  | 'medicine'
  | 'agriculture'
  | 'energy'
  | 'manufacturing'
  | 'electronics'
  | 'communications'
  | 'ai'
  | 'transportation'
  | 'space'
  | 'defense'
  | 'environment';

export type LeaderRole =
  | 'head_of_state'
  | 'prime_minister'
  | 'foreign_minister'
  | 'defense_minister'
  | 'finance_minister'
  | 'economy_minister'
  | 'ambassador'
  | 'un_rep';

export type TreatyType =
  | 'trade'
  | 'defense_coop'
  | 'mutual_defense'
  | 'non_aggression'
  | 'investment'
  | 'energy'
  | 'water'
  | 'resource_supply'
  | 'cyber_security'
  | 'maritime_strait'
  | 'reconstruction'
  | 'migration'
  | 'tech_exchange'
  | 'science'
  | 'humanitarian'
  | 'peace'
  | 'strategic_partnership'
  | 'nuclear_peaceful'
  | 'nuclear_military';

export type ChatChannel =
  | 'private'
  | 'official'
  | 'secret'
  | 'summit'
  | 'economic_forum'
  | 'military_hotline'
  | 'mediation'
  | 'press_conference';

export type OrgId = 'un' | 'arab_league' | 'african_union' | 'gcc' | 'eu' | 'nato';

export interface MinistryState {
  key: MinistryKey;
  ministerNameAr: string;
  ministerNameEn: string;
  budgetPct: number; // % of annual government spending
  annualBudgetB: number; // USD billions
  performance: number; // 0-100
  reportAr: string;
  reportEn: string;
}

export interface PoliticalParty {
  id: string;
  nameAr: string;
  nameEn: string;
  ideologyAr: string;
  ideologyEn: string;
  seatsPct: number;
  inCoalition: boolean;
  support: number; // 0-100
}

export interface LawItem {
  id: string;
  titleAr: string;
  titleEn: string;
  category: 'economic' | 'social' | 'security' | 'environment' | 'governance';
  active: boolean;
  descAr: string;
  descEn: string;
  effects: {
    gdpGrowth?: number;
    stability?: number;
    corruption?: number;
    taxEfficiency?: number;
    approval?: number;
    livingStandard?: number;
    militaryReadiness?: number;
    inflation?: number;
  };
}

export interface ResourceEntry {
  key: ResourceKey;
  reserves: number; // index 0-1000
  production: number; // units/month
  consumption: number; // units/month
  exportPrice: number; // USD millions per unit
  investmentLevel: number; // 1-10
}

export interface FactorySector {
  id: string;
  nameAr: string;
  nameEn: string;
  category: 'heavy' | 'consumer' | 'energy' | 'petrochem' | 'tech' | 'agro' | 'defense';
  requiredResource?: ResourceKey;
  facilities: number;
  capacityPct: number; // utilization 0-100
  workersK: number;
  monthlyOutputM: number;
  operatingCostM: number;
  maintenancePct: number; // 0-100
  buildCostB: number;
}

export interface EquipmentUnit {
  id: string;
  branch: 'land' | 'air' | 'naval';
  category: string;
  name: string;
  manufacturerCountry: string;
  introYear: number;
  status: 'active' | 'reserve' | 'modernizing';
  quantity: number;
  maintenancePct: number; // 0-100
  unitCostM: number; // USD millions
  monthlyOpCostM: number;
  combatPower: number;
}

export interface MilitaryBase {
  id: string;
  nameAr: string;
  nameEn: string;
  hostCountryId: string;
  type: 'land' | 'air' | 'naval' | 'joint';
  troopsK: number;
  coords: [number, number]; // [lon, lat]
  monthlyCostM: number;
  readiness: number; // 0-100
  isOverseas: boolean;
  tier?: 1 | 2 | 3; // 1 = Forward Outpost, 2 = Regional Base, 3 = Strategic Hub
  annualRentB?: number; // paid to host nation if overseas
  supplyLinesPct?: number; // 0-100 logistical efficiency
  reachKm?: number; // operational projection radius
  hostApprovalPct?: number; // 0-100 host government approval
  infraNoteAr?: string;
  infraNoteEn?: string;
}

export interface JointExercise {
  id: string;
  nameAr?: string;
  nameEn?: string;
  partnerId: string;
  branch: 'land' | 'air' | 'naval' | 'combined';
  turn: number;
  dateLabel: string;
  costB: number;
  durationDays?: number;
  readinessGain: number;
  trainingGain: number;
  relationGain: number;
  interoperabilityGain?: number;
  fuelCostM?: number;
  ammoCostM?: number;
  logisticsCostM?: number;
}

export type SeaZoneId =
  | 'red_sea'
  | 'bab_el_mandeb'
  | 'persian_gulf'
  | 'strait_hormuz'
  | 'mediterranean'
  | 'arabian_sea'
  | 'south_china_sea'
  | 'gulf_guinea';

export interface FleetDeployment {
  id: string;
  nameAr: string;
  nameEn: string;
  seaZoneId: SeaZoneId;
  shipsCount: number;
  flagshipName: string;
  mission: 'patrol' | 'escort' | 'deterrence' | 'blockade';
  monthlyCostM: number;
  combatPower: number;
  deployedTurn: number;
}

export interface AutoTradeRecord {
  id: string;
  turn: number;
  dateLabel: string;
  resourceKey: ResourceKey;
  action: 'buy' | 'sell';
  units: number;
  valueM: number;
  counterpartId?: string;
  relationScore?: number;
  priceMultiplier?: number;
  noteAr?: string;
  noteEn?: string;
}

export interface WeaponDeployment {
  id: string;
  equipmentId: string;
  equipmentName: string;
  branch: 'land' | 'air' | 'naval';
  quantity: number;
  regionNameAr: string;
  regionNameEn: string;
  coords: [number, number]; // [lon, lat] inside the country
  role: 'border_defense' | 'air_defense' | 'strike_reserve' | 'coastal_guard' | 'hq_garrison';
  deployedTurn: number;
}

export interface SponsoredArmsDeal {
  id: string;
  funderId: string;
  supplierId: string;
  supplierNameAr: string;
  supplierNameEn: string;
  recipientId: string;
  weaponName: string;
  quantity: number;
  purchaseCostB: number;
  monthlyMaintenanceB: number;
  monthlyAidB: number;
  startTurn: number;
  durationMonths: number;
  elapsedMonths: number;
  active: boolean;
}

export interface MilitaryState {
  activePersonnelK: number;
  reservePersonnelK: number;
  readiness: number; // 0-100
  trainingLevel: number; // 0-100
  doctrineAr: string;
  doctrineEn: string;
  equipment: EquipmentUnit[];
  procurementQueue: {
    id: string;
    equipmentId: string;
    name: string;
    quantity: number;
    monthsRemaining: number;
    leadMonthsTotal?: number;
    costM: number;
    unitCostM?: number;
    sparesCostM?: number;
    trainingCostM?: number;
    supplier?: string;
    deliveryDateLabel?: string;
    recipientCountryId?: string;
  }[];
  mobilized: boolean;
  domesticDefenseCapacity: number; // 0-100
  ammoStock?: number; // exact ammunition units (shells/missiles/rounds)
  ammoCapacity?: number;
  maintenanceCreditsM?: number; // prepaid supplier maintenance & upgrade credits
  autoExportEnabled?: boolean;
  exportBlacklist?: string[]; // country IDs banned from purchasing player-made weapons
  sponsoredDeals?: SponsoredArmsDeal[];
  bases?: MilitaryBase[];
  exercises?: JointExercise[];
  fleets?: FleetDeployment[];
  weaponDeployments?: WeaponDeployment[];
}

export interface TechNode {
  key: TechBranchKey;
  level: number; // 1-10
  progress: number; // 0-100
  monthlyFundingM: number;
  institutions: number;
  researching: boolean;
}

export interface RegionalDivision {
  nameAr: string;
  nameEn: string;
  populationM: number;
  economicSharePct: number;
  infrastructurePct: number;
}

export interface EconomyState {
  gdpB: number; // USD billions
  gdpGrowthPct: number; // annual %
  gdpPerCapita: number; // USD
  treasuryB: number; // liquid reserves/cash USD billions
  debtB: number; // USD billions
  interestRatePct: number; // annual debt interest %
  inflationPct: number;
  unemploymentPct: number;
  exchangeRateToUSD: number;
  currencyReservesB: number;
  industrialOutputIndex: number; // 0-200
  consumerDemandIndex: number; // 0-200
  investmentIndex: number; // 0-200
  productivityIndex: number; // 0-200
  annualRevenueB: number;
  annualExpenseB: number;
  monthlyBalanceB: number;
  incomeTaxPct: number;
  corporateTaxPct: number;
  tariffPct: number;
  vatPct: number;
  exportsB: number;
  importsB: number;
  energyIndex: number; // 0-100
  agricultureIndex: number; // 0-100
  infrastructureIndex: number; // 0-100
  autoTradeEnabled?: boolean;
  autoTradeLedger?: AutoTradeRecord[];
  sovereignFundB?: number;
  activePrograms?: string[];
  lastMinistryRefundB?: number;
  lastInvestmentRefundB?: number;
  // History arrays (last 24 months)
  history: {
    turn: number;
    label: string;
    gdpB: number;
    treasuryB: number;
    debtB: number;
    inflationPct: number;
    stability: number;
    populationM: number;
  }[];
}

export interface PopulationState {
  totalM: number;
  birthRatePer1000: number;
  deathRatePer1000: number;
  netMigrationK: number; // annual thousands
  employmentPct: number;
  povertyPct: number;
  educationIndex: number; // 0-100
  healthcareIndex: number; // 0-100
  housingIndex: number; // 0-100
  livingStandard: number; // 0-100
  satisfaction: number; // 0-100
  protestRisk: number; // 0-100
  strikeActive: boolean;
}

export interface GovernmentState {
  systemAr: string;
  systemEn: string;
  stability: number; // 0-100
  approval: number; // 0-100
  corruption: number; // 0-100 (lower better)
  securityIndex: number; // 0-100
  nextElectionMonths: number;
  parliamentSeats: number;
  parties: PoliticalParty[];
  ministries: MinistryState[];
  laws: LawItem[];
}

export interface DiplomaticRepresentative {
  id: string;
  countryId: string;
  role: LeaderRole;
  nameAr: string;
  nameEn: string;
  titleAr: string;
  titleEn: string;
  personalityAr: string;
  personalityEn: string;
  interestsAr: string[];
  interestsEn: string[];
  objectivesAr: string[];
  objectivesEn: string[];
  negotiationStyle: 'pragmatic' | 'assertive' | 'cooperative' | 'cautious' | 'ideological' | 'commercial';
}

export interface CountryData {
  id: string; // e.g., 'EGY', 'SAU'
  isoNumeric: string; // matches world-atlas countries-110m.json id
  flag: string;
  continent: Continent;
  subRegion: SubRegion;
  nameAr: string;
  nameEn: string;
  capitalAr: string;
  capitalEn: string;
  capitalCoords: [number, number]; // [lon, lat]
  currencyCode: string;
  currencyNameAr: string;
  currencyNameEn: string;
  color: string;
  sourceNoteAr: string;
  sourceNoteEn: string;
  organizations: OrgId[];
  divisions: RegionalDivision[];
  economy: EconomyState;
  population: PopulationState;
  government: GovernmentState;
  resources: Record<ResourceKey, ResourceEntry>;
  industries: FactorySector[];
  military: MilitaryState;
  research: Record<TechBranchKey, TechNode>;
  representatives: DiplomaticRepresentative[];
  tradePartners: { countryId: string; volumeB: number; primaryGoodsAr: string; primaryGoodsEn: string }[];
  // Diplomatic memory of interactions with player
  aiPolicyPriority: 'growth' | 'defense' | 'stability' | 'trade' | 'energy' | 'tech';
  isMajor: boolean;
  // Occupation / control status set by war victor
  overlordId?: string;
  controlMode?: OccupationControlMode;
  controlSinceTurn?: number;
  controlResourceSharePct?: number;
  // United Nations sanctions triggered by unauthorized attack/occupation
  unSanctions?: {
    active: boolean;
    level: 1 | 2 | 3;
    sinceTurn: number;
    reasonAr: string;
    reasonEn: string;
  };
  nuclearProgram?: {
    status: 'none' | 'peaceful' | 'military';
    peacefulLevel: number; // 0..10
    militaryLevel: number; // 0..10
    enrichmentPct: number; // 0..95
    partnerIds: string[];
  };
}

export type OccupationControlMode =
  | 'full_annexation'
  | 'regime_change'
  | 'resource_seizure'
  | 'reparations_withdrawal';

export type RelationCategory =
  | 'hostile'
  | 'tense'
  | 'negative'
  | 'neutral'
  | 'friendly'
  | 'cooperative'
  | 'ally';

export interface ArmsPackageLineItem {
  equipmentId: string;
  name: string;
  categoryAr: string;
  categoryEn: string;
  branch: 'land' | 'air' | 'naval';
  quantity: number;
  unitCostM: number;
  totalCostM: number;
  leadMonths: number;
}

export interface ArmsItemizedBreakdown {
  airDefenseB?: number;
  aviationB?: number;
  navalB?: number;
  armorB?: number;
  artilleryB?: number;
  dronesB?: number;
  ammoB?: number;
  maintenanceB?: number;
}

export interface InvestmentSectorAllocation {
  sector: 'industry' | 'ports' | 'energy' | 'rail' | 'tech' | 'agro';
  amountB: number;
  labelAr: string;
  labelEn: string;
}

export interface AgreedActionProposal {
  kind: 'treaty' | 'joint_project' | 'arms_deal' | 'joint_exercise' | 'base_agreement';
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  costB: number;
  annualBenefitB: number;
  durationMonths: number;
  treatyType?: TreatyType;
  projectCategory?: 'energy' | 'factory' | 'port' | 'rail' | 'tech' | 'agro' | 'defense';
  equipmentId?: string;
  equipmentQty?: number;
  exerciseBranch?: 'land' | 'air' | 'naval' | 'combined';
  baseType?: 'land' | 'air' | 'naval' | 'joint';
  status?: 'pending_confirm' | 'executed' | 'insufficient_funds';
  autoExecute?: boolean;
  paymentMode?: 'lump_sum' | 'installments';
  downPaymentB?: number;
  monthlyInstallmentB?: number;
  diversifiedItems?: ArmsPackageLineItem[];
  armsBreakdown?: ArmsItemizedBreakdown;
  investmentSectors?: InvestmentSectorAllocation[];
  annualProfitPct?: number;
  ammoAdded?: number;
  maintenanceCreditB?: number;
  deliveryDateLabel?: string;
  executionNoteAr?: string;
  executionNoteEn?: string;
  durationDays?: number;
  exchangeTermsAr?: string;
  exchangeTermsEn?: string;
  itemizedInfra?: { type: string; qty: number; labelAr: string; labelEn: string }[];
  nuclearMode?: 'peaceful' | 'military';
}

export interface BilateralProject {
  id: string;
  titleAr: string;
  titleEn: string;
  category: 'energy' | 'factory' | 'port' | 'rail' | 'tech' | 'agro' | 'defense';
  parties: string[];
  initiatedBy: string;
  source: 'chat' | 'ai' | 'manual';
  totalCostB: number;
  paidSoFarB: number;
  monthlyCostB: number;
  expectedAnnualBenefitB: number;
  annualProfitPct?: number; // ROI % paid to investor annually
  sectorBreakdown?: InvestmentSectorAllocation[];
  durationMonths: number;
  elapsedMonths: number;
  durationDays?: number;
  elapsedDays?: number;
  exchangeTermsAr?: string;
  exchangeTermsEn?: string;
  itemizedInfra?: { type: string; qty: number; labelAr: string; labelEn: string }[];
  status: 'active' | 'completed' | 'paused';
  startedTurn: number;
  completedTurn?: number;
  rewardSummaryAr: string;
  rewardSummaryEn: string;
}

export interface DiplomaticMessage {
  id: string;
  countryId: string;
  representativeId: string;
  channel: ChatChannel;
  sender: 'player' | 'ai' | 'system';
  text: string;
  timestamp: string; // simulated game month/year + clock
  turn: number;
  tone?: 'warm' | 'neutral' | 'cautious' | 'firm' | 'hostile';
  aiSource?: 'gemini' | 'local';
  treatyAttachmentId?: string;
  intent?: string;
  agreedProposal?: AgreedActionProposal;
  createdEntityLabel?: string;
}

export interface DiplomaticMemoryEntry {
  id: string;
  countryId: string;
  turn: number;
  dateLabel: string;
  fact: string;
  impact: number; // -10 to +10
  type: 'conversation' | 'treaty_signed' | 'treaty_rejected' | 'dispute' | 'broken_promise' | 'trade' | 'conflict' | 'aid';
}

export interface Treaty {
  id: string;
  type: TreatyType;
  titleAr: string;
  titleEn: string;
  parties: string[]; // country IDs
  proposedBy: string;
  status: 'draft' | 'pending' | 'counteroffer' | 'active' | 'rejected' | 'expired' | 'terminated';
  termsAr: string;
  termsEn: string;
  financialObligationB: number; // annual USD B from proposer (negative = received)
  durationMonths: number;
  remainingMonths: number;
  effectiveTurn?: number;
  createdTurn?: number;
  progressPct?: number; // 0-100 implementation progress
  phaseAr?: string;
  phaseEn?: string;
  annualBenefitB?: number;
  tradeBoostPct?: number;
  bilateralProjectId?: string;
  approvals: Record<string, boolean>;
  enforcementAr: string;
  enforcementEn: string;
  conditionsAr: string;
  conditionsEn: string;
  counterNote?: string;
}

export interface Summit {
  id: string;
  type: 'presidential' | 'bilateral' | 'regional' | 'conference' | 'emergency' | 'ministerial';
  titleAr: string;
  titleEn: string;
  turn: number;
  dateLabel: string;
  hostCountryId: string;
  participants: string[];
  agendaAr: string[];
  agendaEn: string[];
  minutesAr: string;
  minutesEn: string;
  decisionsAr: string[];
  decisionsEn: string[];
  followUpAr: string;
  followUpEn: string;
  status: 'scheduled' | 'completed';
}

export interface ConflictState {
  id: string;
  attackerId: string;
  defenderId: string;
  startTurn: number;
  status: 'crisis' | 'active_war' | 'ceasefire' | 'peace';
  frontControlPct: number; // 0-100 from attacker POV
  terrain: 'desert' | 'urban' | 'mountain' | 'coastal' | 'plains';
  weather: 'clear' | 'storm' | 'heatwave' | 'rain';
  attackerLosses: number;
  defenderLosses: number;
  attackerCostB: number;
  defenderCostB: number;
  supplyLevelAttacker: number; // 0-100
  supplyLevelDefender: number; // 0-100
  tensionLevel: number; // 0-100
  victoryPendingFor?: string;
  controlOutcome?: OccupationControlMode;
  victorId?: string;
  unMandateStatus?: 'none' | 'pending_vote' | 'authorized' | 'rejected' | 'condemned';
  unResolutionId?: string;
  unSanctionsActive?: boolean;
  unEscalationMonths?: number;
  log: { turn: number; textAr: string; textEn: string }[];
}

export interface GlobalEventOption {
  id: string;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
  costB?: number;
  effects: {
    treasuryB?: number;
    stability?: number;
    approval?: number;
    inflation?: number;
    gdpGrowth?: number;
    relationsAll?: number;
    satisfaction?: number;
    oilPricePct?: number;
    foodPricePct?: number;
    researchBoost?: number;
  };
}

export interface GlobalEvent {
  id: string;
  turn: number;
  dateLabel: string;
  category: 'economic' | 'disaster' | 'political' | 'diplomatic' | 'tech' | 'energy' | 'humanitarian' | 'sanctions';
  severity: 'info' | 'warning' | 'critical';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  countryId?: string;
  resolved: boolean;
  chosenOptionId?: string;
  options?: GlobalEventOption[];
}

export interface OrgResolution {
  id: string;
  orgId: OrgId;
  titleAr: string;
  titleEn: string;
  proposedBy: string;
  turn: number;
  votesFor: string[];
  votesAgainst: string[];
  votesAbstain: string[];
  playerVote?: 'for' | 'against' | 'abstain';
  status: 'open' | 'passed' | 'rejected';
  effectSummaryAr: string;
  effectSummaryEn: string;
  category?: 'general' | 'war_auth' | 'sanctions' | 'condemnation' | 'peacekeeping';
  attackerCountryId?: string;
  targetCountryId?: string;
  neededVotes?: number;
}

export interface InternationalOrgState {
  id: OrgId;
  nameAr: string;
  nameEn: string;
  acronym: string;
  headquartersAr: string;
  headquartersEn: string;
  members: string[];
  resolutions: OrgResolution[];
  policySummaryAr: string;
  policySummaryEn: string;
}

export interface GlobalMarkets {
  oilPrice: number; // USD/barrel
  gasIndex: number; // 100 baseline
  foodIndex: number; // 100 baseline
  goldPrice: number; // USD/oz
  lithiumIndex: number; // 100 baseline
  globalInterestRate: number; // %
}

export interface GameState {
  campaignId: string;
  campaignName: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  turn: number; // 1 = Jan 2025
  year: number;
  month: number; // 1-12
  day?: number; // 1-30 simulated day-of-month
  totalDays?: number; // elapsed days since campaign start
  paused: boolean;
  language: Language;
  aiMode: 'hybrid' | 'offline';
  playerCountryId: string;
  countries: Record<string, CountryData>;
  relations: Record<string, Record<string, number>>; // -100 to +100
  chats: DiplomaticMessage[];
  diplomaticMemory: DiplomaticMemoryEntry[];
  treaties: Treaty[];
  summits: Summit[];
  conflicts: ConflictState[];
  events: GlobalEvent[];
  organizations: Record<OrgId, InternationalOrgState>;
  markets: GlobalMarkets;
  unreadDiplomacy: number;
  unreadEvents: number;
  lastMonthlyReportAr: string[];
  lastMonthlyReportEn: string[];
  cheatModeEnabled?: boolean;
  autoTreatiesEnabled?: boolean;
  bilateralProjects?: BilateralProject[];
  armsDeals?: ArmsDealRecord[];
  jointWeaponPrograms?: JointWeaponProgram[];
  investmentArticles?: MegaInvestmentArticle[];
  globalDecisions?: GlobalDecisionRecord[];
  aidRequests?: AidConcessionRequest[];
  arabLeague?: ArabLeagueState;
  tensions?: DiplomaticTension[];
  influenceByCountry?: Record<string, Record<string, number>>; // funder -> target -> 0..100 strategic leverage
  fundingGivenB?: Record<string, Record<string, number>>; // funder -> target -> cumulative $B
  allyCrises?: AllyCrisis[];
  nuclearPacts?: NuclearPactRecord[];
}

export type AllyCrisisKind = 'war' | 'revolution' | 'terrorism';

export interface AllyCrisis {
  id: string;
  turn: number;
  dateLabel: string;
  countryId: string;
  kind: AllyCrisisKind;
  severity: number; // 1..100
  status: 'active' | 'stabilized';
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  resolutionNoteAr?: string;
  resolutionNoteEn?: string;
  aidSentB?: number;
}

export interface NuclearPactRecord {
  id: string;
  parties: [string, string];
  mode: 'peaceful' | 'military';
  investmentB: number;
  durationDays: number;
  elapsedDays: number;
  status: 'active' | 'completed';
  dateLabel: string;
  titleAr: string;
  titleEn: string;
  unScrutinyNoteAr?: string;
  unScrutinyNoteEn?: string;
}

export type TensionCategory = 'political' | 'economic' | 'security';

export interface DiplomaticTension {
  id: string;
  turn: number;
  dateLabel: string;
  category: TensionCategory;
  severity: 'low' | 'elevated' | 'critical';
  parties: [string, string];
  resourceKey?: ResourceKey;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  status: 'open' | 'resolved_peaceful' | 'escalated_military';
  resolutionNoteAr?: string;
  resolutionNoteEn?: string;
}

export interface MegaInvestmentArticle {
  id: string;
  turn: number;
  dateLabel: string;
  investorId: string;
  hostId: string;
  amountB: number;
  annualProfitPct: number;
  annualReturnB: number;
  headlineAr: string;
  headlineEn: string;
  summaryAr: string;
  summaryEn: string;
  sectors: InvestmentSectorAllocation[];
  factoriesBuilt: number;
  jobsCreatedK: number;
  infraGain: number;
  energyGain: number;
  gdpBoostPct: number;
  featured?: boolean;
  source: 'chat' | 'ai' | 'baseline';
}

export type GlobalDecisionCategory =
  | 'economic'
  | 'military'
  | 'diplomatic'
  | 'investment'
  | 'un'
  | 'domestic'
  | 'arab_league';

export interface GlobalDecisionRecord {
  id: string;
  turn: number;
  dateLabel: string;
  countryId: string;
  targetCountryId?: string;
  category: GlobalDecisionCategory;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  impactAr: string;
  impactEn: string;
  valueB?: number;
  isPlayerAction?: boolean;
}

export type ConcessionType =
  | 'military_base'
  | 'resource_discount'
  | 'un_vote_backing'
  | 'port_concession'
  | 'mutual_defense'
  | 'trade_access'
  | 'tech_share';

export interface AidConcessionRequest {
  id: string;
  turn: number;
  dateLabel: string;
  requesterId: string;
  recipientTargetId: string; // usually playerCountryId
  purpose: 'military' | 'economy' | 'project';
  amountB: number;
  counterAmountB?: number;
  durationMonths: number;
  concessionType: ConcessionType;
  concessionTitleAr: string;
  concessionTitleEn: string;
  concessionDetailAr: string;
  concessionDetailEn: string;
  reasonAr: string;
  reasonEn: string;
  status: 'pending' | 'accepted' | 'negotiated' | 'rejected';
  urgency: 'normal' | 'high' | 'critical';
}

export interface ArabLeagueMessage {
  id: string;
  turn: number;
  timestamp: string;
  senderType: 'player' | 'leader' | 'protocol';
  countryId?: string;
  speakerNameAr: string;
  speakerNameEn: string;
  speakerTitleAr: string;
  speakerTitleEn: string;
  text: string;
  tone?: 'warm' | 'neutral' | 'cautious' | 'firm';
  aiSource?: 'gemini' | 'local';
}

export interface ArabLeagueInitiative {
  id: string;
  turn: number;
  dateLabel: string;
  proposedBy: string;
  category: 'defense' | 'economy' | 'food_energy' | 'political' | 'infrastructure';
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  costPoolB: number;
  votesFor: string[];
  votesAgainst: string[];
  votesAbstain: string[];
  status: 'passed' | 'rejected' | 'open';
}

export interface ArabLeagueState {
  sessionNumber: number;
  agendaTopicAr: string;
  agendaTopicEn: string;
  messages: ArabLeagueMessage[];
  initiatives: ArabLeagueInitiative[];
  totalAidDisbursedB: number;
  totalAmmoShared: number;
  politicalBackingCount: number;
}

export type WeaponDesignType =
  | 'fighter'
  | 'tank'
  | 'air_defense'
  | 'drone'
  | 'artillery'
  | 'frigate'
  | 'submarine'
  | 'ifv';

export interface ExportOrderRequest {
  id: string;
  programId: string;
  buyerId: string;
  quantity: number;
  unitPriceM: number;
  totalValueM: number;
  playerShareM: number;
  partnerShareM: number;
  relationScore: number;
  requestedTurn: number;
  dateLabel: string;
  status: 'pending' | 'approved' | 'rejected';
  noteAr: string;
  noteEn: string;
}

export interface JointWeaponProgram {
  id: string;
  name: string;
  weaponType: WeaponDesignType;
  branch: 'land' | 'air' | 'naval';
  categoryAr: string;
  categoryEn: string;
  leadCountryId: string;
  partnerCountryId: string;
  costSharePct: number;
  rdCostB: number;
  rdPaidB: number;
  unitProdCostM: number;
  exportPriceM: number;
  combatPower: number;
  devMonthsTotal: number;
  devMonthsElapsed: number;
  status: 'developing' | 'listed' | 'suspended';
  listedOnMarket: boolean;
  startedTurn: number;
  readyTurn?: number;
  unitsSold: number;
  totalExportRevenueM: number;
  playerNetProfitM: number;
  isSoloDomestic?: boolean;
  autoSellEnabled?: boolean;
  exportBlacklist?: string[];
  orders: ExportOrderRequest[];
}

export interface ArmsDealRecord {
  id: string;
  turn: number;
  dateLabel: string;
  deliveryDateLabel?: string;
  funderId?: string;
  buyerId: string;
  sellerId?: string;
  sellerNameAr: string;
  sellerNameEn: string;
  valueB: number;
  paymentMode: 'lump_sum' | 'installments';
  source: 'chat' | 'procurement' | 'ai' | 'baseline';
  category: 'mega_deal' | 'aviation' | 'air_defense' | 'naval' | 'armor' | 'drones' | 'artillery' | 'embargo';
  headlineAr: string;
  headlineEn: string;
  summaryAr: string;
  summaryEn: string;
  items: {
    equipmentId: string;
    name: string;
    branch: 'land' | 'air' | 'naval';
    quantity: number;
    totalCostM: number;
  }[];
  leadMonths: number;
  status: 'active' | 'delivered' | 'blocked';
  featured?: boolean;
}

export interface CampaignSummary {
  campaignId: string;
  campaignName: string;
  playerCountryId: string;
  playerCountryNameAr: string;
  playerCountryNameEn: string;
  flag: string;
  year: number;
  month: number;
  turn: number;
  gdpB: number;
  updatedAt: string;
}
