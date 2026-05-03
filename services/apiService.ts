import { DataRow, ColumnStat, ImputationStrategy, ChatMessage } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3005/api';

const apiService = {
  // 数据分析
  async analyze(data: DataRow[], targetColumn?: string) {
    const response = await fetch(`${API_BASE_URL}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, targetColumn })
    });
    
    if (!response.ok) {
      throw new Error('Analysis failed');
    }
    
    return response.json();
  },

  // 缺失值补全
  async impute(data: DataRow[], strategies: ImputationStrategy[]) {
    const response = await fetch(`${API_BASE_URL}/impute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, strategies })
    });
    
    if (!response.ok) {
      throw new Error('Imputation failed');
    }
    
    return response.json();
  },

  // 数据平衡
  async balance(data: DataRow[], targetColumn: string, method: string) {
    const response = await fetch(`${API_BASE_URL}/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, targetColumn, method })
    });
    
    if (!response.ok) {
      throw new Error('Balancing failed');
    }
    
    return response.json();
  },

  // AI数据摘要
  async generateSummary(statistics: ColumnStat[], rowCount: number) {
    const response = await fetch(`${API_BASE_URL}/ai/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statistics, rowCount })
    });
    
    if (!response.ok) {
      throw new Error('Summary generation failed');
    }
    
    return response.json();
  },

  // 缺失值补全推荐
  async getImputationRecommendations(statistics: ColumnStat[]) {
    const response = await fetch(`${API_BASE_URL}/ai/recommend/imputation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statistics })
    });
    
    if (!response.ok) {
      throw new Error('Recommendation failed');
    }
    
    return response.json();
  },

  // 数据平衡推荐
  async getBalancingRecommendation(
    targetColumn: string, 
    distribution: Record<string, number>, 
    hasNumericFeatures: boolean,
    hasCategoricalFeatures: boolean
  ) {
    const response = await fetch(`${API_BASE_URL}/ai/recommend/balancing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        targetColumn, 
        distribution, 
        hasNumericFeatures, 
        hasCategoricalFeatures 
      })
    });
    
    if (!response.ok) {
      throw new Error('Recommendation failed');
    }
    
    return response.json();
  },

  // AI对话
  async chatWithAgent(
    history: ChatMessage[], 
    userMessage: string, 
    contextStats: ColumnStat[]
  ) {
    const response = await fetch(`${API_BASE_URL}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ history, userMessage, contextStats })
    });
    
    if (!response.ok) {
      throw new Error('Chat failed');
    }
    
    return response.json();
  }
};

export { apiService };