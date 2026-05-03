export type DataRow = Record<string, any>;

export interface ColumnStat {
  name: string;
  type: 'number' | 'string';
  missingCount: number;
  uniqueCount: number;
  sampleValues: (number | string | null)[];
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  mode?: string | number;
}

export interface ImputationStrategy {
  column: string;
  method: 'mean' | 'median' | 'mode' | 'drop' | 'fill_zero';
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
