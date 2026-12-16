export type UserRole = 'provider' | 'ngo' | 'admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'suspended';

export type OrganizationType =
  | 'restaurant'
  | 'college_canteen'
  | 'hostel'
  | 'supermarket'
  | 'event_organizer';

export type FoodCategory =
  | 'cooked_meals'
  | 'bakery'
  | 'produce'
  | 'packaged_food'
  | 'dairy'
  | 'beverages';

export type EventType =
  | 'normal'
  | 'weekend'
  | 'exam'
  | 'holiday'
  | 'college_event'
  | 'special_event';

export type DonationWorkflowState =
  | 'DETECTED'
  | 'AWAITING_SAFETY_REVIEW'
  | 'AWAITING_MANAGER_APPROVAL'
  | 'APPROVED'
  | 'PARTNER_MATCHED'
  | 'REQUEST_SENT'
  | 'ACCEPTED'
  | 'PICKUP_SCHEDULED'
  | 'COLLECTED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'FAILED';

export interface UserProfile {
  id: string;
  organizationId: string;
  email: string;
  displayName: string;
  role: UserRole;
  phone?: string;
  verificationStatus: VerificationStatus;
  status: string;
  isDemo?: boolean;
}

export interface OrganizationProfile {
  id: string;
  name: string;
  type?: OrganizationType;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  latitude?: number;
  longitude?: number;
  operatingHours: string;
  averageDailyCustomers?: number;
  maxPreparationCapacity?: number;
  preferredFoodCategories?: FoodCategory[];
  maxCollectionCapacity?: number;
  activeReservedCapacity?: number;
  acceptedFoodCategories?: FoodCategory[];
  availableDays?: string[];
  verificationReference?: string;
  verificationStatus: VerificationStatus;
  isAvailable?: boolean;
  reliabilityScore?: number;
  totalCompletedDonations?: number;
  totalRejectedDonations?: number;
  isDemo?: boolean;
}

export interface AppConfigInfo {
  authMode: 'firebase' | 'local_session';
  storageMode: 'firestore' | 'local_file' | 'memory';
  geminiConfigured: boolean;
  geminiModel: string;
  demoModeEnabled: boolean;
  appsScriptConfigured: boolean;
}

export interface HistoricalSale {
  id: string;
  date: string;
  foodItem: string;
  preparedQuantity: number;
  soldQuantity: number;
  pricePerUnit: number;
  eventType: EventType;
  source: string;
  isDemo?: boolean;
}

export interface DemandForecast {
  id: string;
  forecastDate: string;
  foodItem: string;
  dayOfWeek: string;
  historicalSampleCount: number;
  historicalDayAvg: number;
  recentWeightedAvg: number;
  trendFactor: number;
  eventAdjustmentFactor: number;
  attendanceAdjustmentFactor: number;
  predictedDemand: number;
  safetyBufferPercent: number;
  recommendedQuantity: number;
  previousAveragePreparation: number;
  potentialExcessAvoided: number;
  confidenceLevel: 'high' | 'medium' | 'low';
  confidenceScore: number;
  factors: string[];
  aiExplanation?: string;
  aiExplanationSource?: 'gemini' | 'deterministic_fallback' | 'cache';
  actualSoldQuantity?: number;
  mae?: number;
  wape?: number;
  createdAt: string;
  isDemo?: boolean;
}

export interface PreparationPlan {
  id: string;
  forecastId?: string;
  planDate: string;
  foodItem: string;
  recommendedQuantity: number;
  approvedQuantity: number;
  safetyBufferPercent: number;
  approvedBy: string;
  approvedAt: string;
  notes?: string;
  ingredientShortagesCount?: number;
  estimatedPurchaseCost?: number;
  isDemo?: boolean;
}

export interface InventoryItem {
  id: string;
  ingredientName: string;
  quantity: number;
  unit: string;
  purchaseDate: string;
  expiryDate: string;
  costPerUnit: number;
  minimumStockLevel: number;
  supplierName?: string;
  batchInfo: string;
  isDemo?: boolean;
}

export interface Recipe {
  id: string;
  foodItemId: string;
  foodItemName: string;
  yieldServings: number;
  ingredients: Array<{
    inventoryItemId?: string;
    ingredientName: string;
    quantityPerServing: number;
    unit: string;
  }>;
  isDemo?: boolean;
}

export interface DailyOperation {
  id: string;
  operationDate: string;
  preparationPlanId?: string;
  foodItem: string;
  category: FoodCategory;
  plannedQuantity: number;
  actualPreparedQuantity: number;
  soldQuantity: number;
  remainingQuantity: number;
  reservedDonationQuantity: number;
  collectedDonationQuantity: number;
  discardedQuantity: number;
  openingTime: string;
  closingTime: string;
  expectedRemainingDemand?: number;
  detectedSurplusQuantity?: number;
  sessionState: 'open' | 'closed';
  adjustments: Array<{
    delta: number;
    reason: string;
    adjustedBy: string;
    adjustedAt: string;
  }>;
  isDemo?: boolean;
}

export interface NgoMatchCandidate {
  ngoId: string;
  ngoName: string;
  score: number;
  distanceKm: number;
  isApproximateDistance: true;
  availableCapacity: number;
  reasons: string[];
  breakdown: {
    distanceScore: number;
    capacityScore: number;
    feasibilityScore: number;
    reliabilityScore: number;
  };
}

export interface SurplusWorkflow {
  id: string;
  dailyOperationId: string;
  foodItem: string;
  category: FoodCategory;
  detectedSurplusQuantity: number;
  confirmedDonationQuantity: number;
  state: DonationWorkflowState;
  safeCollectionDeadline: string;
  safetyDeclarationId?: string;
  safetyApproved: boolean;
  safetyBlockReason?: string;
  managerApproval?: {
    approved: boolean;
    approvedBy: string;
    approvedAt: string;
    notes?: string;
  };
  recommendedNgo?: NgoMatchCandidate;
  alternativeNgos: NgoMatchCandidate[];
  activeDonationRequestId?: string;
  attemptedNgoIds: string[];
  retryCount: number;
  maxRetries: number;
  exceptionReason?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface DonationRequest {
  id: string;
  surplusWorkflowId: string;
  providerOrganizationId: string;
  providerName: string;
  providerAddress: string;
  providerLatitude?: number;
  providerLongitude?: number;
  ngoId: string;
  ngoName: string;
  foodItem: string;
  category: FoodCategory;
  quantity: number;
  safeCollectionDeadline: string;
  responseDeadline: string;
  state: DonationWorkflowState;
  matchScore: number;
  distanceKm: number;
  isApproximateDistance: true;
  matchReasons: string[];
  acceptedAt?: string;
  pickupScheduledFor?: string;
  collectedQuantity?: number;
  collectedAt?: string;
  completedAt?: string;
  distributionNotes?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  attemptNumber: number;
  createdAt: string;
  isDemo?: boolean;
}

export interface AgentWorkflow {
  id: string;
  objective: string;
  triggerType: string;
  executionMode: 'gemini_function_calling' | 'deterministic_fallback';
  fallbackReason?: string;
  modelUsed?: string;
  state: 'running' | 'awaiting_approval' | 'completed' | 'failed';
  summary: string;
  planSteps: string[];
  actionTraces: string[];
  retryCount: number;
  errorMessage?: string;
  relatedSurplusWorkflowId?: string;
  createdAt: string;
  completedAt?: string;
  isDemo?: boolean;
}

export interface AgentAction {
  id: string;
  agentWorkflowId: string;
  toolName: string;
  inputArgs: Record<string, unknown>;
  outputResult: Record<string, unknown>;
  authorized: boolean;
  success: boolean;
  errorMessage?: string;
  executionSource: 'gemini_tool_call' | 'deterministic_orchestrator';
  durationMs: number;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  link?: string;
  externalDeliveryStatus?: 'not_configured' | 'sent' | 'failed';
  createdAt: string;
  isDemo?: boolean;
}
