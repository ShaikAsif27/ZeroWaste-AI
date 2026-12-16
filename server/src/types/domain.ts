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

export interface BaseRecord {
  id: string;
  organizationId: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  status: string;
  isDemo?: boolean;
}

export interface UserRecord extends BaseRecord {
  email: string;
  displayName: string;
  role: UserRole;
  phone?: string;
  verificationStatus: VerificationStatus;
  passwordHash?: string; // Used only in local fallback auth mode
}

export interface OrganizationRecord extends BaseRecord {
  name: string;
  type: OrganizationType;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  latitude?: number;
  longitude?: number;
  operatingHours: string; // e.g. "07:30-21:30"
  averageDailyCustomers: number;
  maxPreparationCapacity: number;
  preferredFoodCategories: FoodCategory[];
  verificationStatus: VerificationStatus;
}

export interface NgoProfileRecord extends BaseRecord {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  latitude: number;
  longitude: number;
  maxCollectionCapacity: number; // meals or portions per pickup
  activeReservedCapacity: number;
  operatingHours: string; // e.g. "08:00-22:00"
  acceptedFoodCategories: FoodCategory[];
  availableDays: string[]; // ['Mon','Tue',...]
  verificationReference: string;
  verificationStatus: VerificationStatus;
  isAvailable: boolean;
  reliabilityScore: number; // 0 to 1
  totalCompletedDonations: number;
  totalRejectedDonations: number;
}

export interface FoodItemRecord extends BaseRecord {
  name: string;
  category: FoodCategory;
  unit: string; // 'meals', 'portions', 'kg', 'loaves'
  defaultPricePerUnit: number;
  shelfLifeHours: number;
  storageRequirement: string;
  allergens: string[];
  active: boolean;
}

export interface RecipeIngredient {
  inventoryItemId?: string;
  ingredientName: string;
  quantityPerServing: number;
  unit: string;
}

export interface RecipeRecord extends BaseRecord {
  foodItemId: string;
  foodItemName: string;
  yieldServings: number;
  ingredients: RecipeIngredient[];
}

export interface InventoryItemRecord extends BaseRecord {
  ingredientName: string;
  quantity: number;
  unit: string;
  purchaseDate: string;
  expiryDate: string;
  costPerUnit: number;
  minimumStockLevel: number;
  supplierName?: string;
  batchInfo: string;
}

export interface InventoryTransactionRecord extends BaseRecord {
  inventoryItemId: string;
  ingredientName: string;
  type: 'stock_in' | 'stock_out' | 'adjustment';
  quantityChange: number;
  unit: string;
  reason: string;
  referenceId?: string;
}

export interface HistoricalSaleRecord extends BaseRecord {
  date: string; // YYYY-MM-DD
  foodItem: string;
  foodItemId?: string;
  preparedQuantity: number;
  soldQuantity: number;
  pricePerUnit: number;
  eventType: EventType;
  source: 'manual' | 'csv' | 'demo_seed';
}

export interface DemandForecastRecord extends BaseRecord {
  forecastDate: string;
  foodItem: string;
  foodItemId?: string;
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
  confidenceScore: number; // 0-100
  factors: string[];
  aiExplanation?: string;
  aiExplanationSource?: 'gemini' | 'deterministic_fallback' | 'cache';
  actualSoldQuantity?: number;
  mae?: number;
  wape?: number;
}

export interface PreparationPlanRecord extends BaseRecord {
  forecastId?: string;
  planDate: string;
  foodItem: string;
  foodItemId?: string;
  recommendedQuantity: number;
  approvedQuantity: number;
  safetyBufferPercent: number;
  approvedBy: string;
  approvedAt: string;
  notes?: string;
  ingredientShortagesCount?: number;
  estimatedPurchaseCost?: number;
}

export interface DailyOperationRecord extends BaseRecord {
  operationDate: string;
  preparationPlanId?: string;
  foodItem: string;
  foodItemId?: string;
  category: FoodCategory;
  plannedQuantity: number;
  actualPreparedQuantity: number;
  soldQuantity: number;
  remainingQuantity: number;
  reservedDonationQuantity: number;
  collectedDonationQuantity: number;
  discardedQuantity: number;
  openingTime: string; // HH:mm
  closingTime: string; // HH:mm
  currentRatePerHour?: number;
  expectedRemainingDemand?: number;
  detectedSurplusQuantity?: number;
  sessionState: 'open' | 'closed';
  adjustments: Array<{
    delta: number;
    reason: string;
    adjustedBy: string;
    adjustedAt: string;
  }>;
}

export interface SalesTransactionRecord extends BaseRecord {
  dailyOperationId: string;
  foodItem: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  recordedAt: string;
  note?: string;
}

export interface NgoMatchCandidate {
  ngoId: string;
  ngoName: string;
  score: number; // 0-100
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

export interface SurplusWorkflowRecord extends BaseRecord {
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
  agentWorkflowId?: string;
}

export interface FoodSafetyDeclarationRecord extends BaseRecord {
  surplusWorkflowId: string;
  foodName: string;
  preparationTime: string;
  quantity: number;
  foodCategory: FoodCategory;
  storageConditions: 'hot_holding_above_60c' | 'chilled_below_5c' | 'ambient_sealed' | 'unsafe_uncontrolled';
  temperatureCelsius?: number;
  packagingCondition: 'sealed_food_grade' | 'covered_clean' | 'damaged_or_exposed';
  allergens: string[];
  previouslyServed: boolean;
  safeCollectionDeadline: string;
  responsibleStaffName: string;
  responsibleStaffConfirmed: boolean;
  passed: boolean;
  failureReasons: string[];
}

export interface DonationRequestRecord extends BaseRecord {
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
  idempotencyKey: string;
  managerApprovedBy: string;
  managerApprovedAt: string;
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
}

export interface DonationEventRecord extends BaseRecord {
  surplusWorkflowId: string;
  donationRequestId?: string;
  ngoId?: string;
  eventType: string;
  fromState?: DonationWorkflowState;
  toState: DonationWorkflowState;
  actorId: string;
  actorRole: UserRole | 'agent' | 'system';
  message: string;
}

export interface AgentWorkflowRecord extends BaseRecord {
  objective: string;
  triggerType: 'manual' | 'sales_event' | 'operation_update' | 'scheduled_check' | 'ngo_rejection';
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
  relatedDonationRequestId?: string;
  completedAt?: string;
}

export interface AgentActionRecord extends BaseRecord {
  agentWorkflowId: string;
  toolName: string;
  inputArgs: Record<string, unknown>;
  outputResult: Record<string, unknown>;
  authorized: boolean;
  success: boolean;
  errorMessage?: string;
  executionSource: 'gemini_tool_call' | 'deterministic_orchestrator';
  durationMs: number;
}

export interface NotificationRecord extends BaseRecord {
  recipientUserId?: string;
  recipientRole: UserRole | 'all';
  targetOrganizationId: string;
  type:
    | 'forecast_completed'
    | 'low_stock'
    | 'expiring_ingredient'
    | 'surplus_detected'
    | 'safety_review_required'
    | 'manager_approval_required'
    | 'new_donation_request'
    | 'donation_accepted'
    | 'donation_rejected'
    | 'alternative_ngo_selected'
    | 'pickup_scheduled'
    | 'collection_confirmed'
    | 'donation_expired'
    | 'workflow_failure';
  title: string;
  message: string;
  read: boolean;
  link?: string;
  relatedEntityId?: string;
  externalDeliveryStatus?: 'not_configured' | 'sent' | 'failed';
}

export interface AuditLogRecord extends BaseRecord {
  actorId: string;
  actorRole: UserRole | 'agent' | 'system';
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
}

export interface SystemSettingsRecord {
  id: string;
  demoModeEnabled: boolean;
  defaultSafetyBufferPercent: number;
  defaultDonationResponseTimeoutMinutes: number;
  maxNgoRetries: number;
  ngoScoringWeights: {
    distance: number;
    capacity: number;
    feasibility: number;
    reliability: number;
  };
  foodSafetyRules: {
    maxCookedHoursBeforeDeadline: number;
    disallowPreviouslyServed: boolean;
    requireSealedOrCoveredPackaging: boolean;
    requireStaffConfirmation: boolean;
  };
  updatedAt: string;
  updatedBy: string;
}

export interface AiUsageLogRecord {
  id: string;
  organizationId: string;
  operation: string;
  model: string;
  success: boolean;
  usedCache: boolean;
  usedFallback: boolean;
  quotaExhausted: boolean;
  errorMessage?: string;
  latencyMs: number;
  createdAt: string;
}

export interface AiCacheEntry {
  key: string;
  value: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
}
