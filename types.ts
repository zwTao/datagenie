
export enum ProcessingStep {
  UPLOAD = 'UPLOAD',
  ANALYSIS = 'ANALYSIS',
  IMPUTATION = 'IMPUTATION',
  BALANCING = 'BALANCING',
  EXPORT = 'EXPORT'
}

export interface DataRow {
  [key: string]: string | number | null | undefined;
}

export interface ColumnStat {
  name: string;
  type: 'number' | 'string' | 'boolean';
  missingCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  mode?: string | number;
  sampleValues: any[];
}

export interface ImputationStrategy {
  column: string;
  method: 'mean' | 'median' | 'mode' | 'drop' | 'fill_zero' | 'none';
  reason?: string; // Added detailed reason
}

export interface BalancingConfig {
  targetColumn: string;
  method: 'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote' | 'none';
  targetClass?: string;
  ratio: number; 
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface AnalysisConfig {
    targetCol: string;
    topFeatures: string[];
}

export interface SessionMetadata {
  fileName: string;
  currentStep: ProcessingStep;
  availableSteps: ProcessingStep[];
  analysisConfig: AnalysisConfig;
  timestamp: number;
  rowCount: number;
  columns: string[];
}
