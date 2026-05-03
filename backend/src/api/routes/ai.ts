import express from 'express';
import {
  generateDatasetSummary,
  getImputationRecommendations,
  getBalancingRecommendation,
  chatWithAgent
} from '../../services/aiService';
import { ColumnStat, ChatMessage } from '../../types';

const router = express.Router();

// AI数据摘要
router.post('/summary', async (req, res) => {
  try {
    const { statistics, rowCount } = req.body;
    
    if (!statistics || !Array.isArray(statistics) || typeof rowCount !== 'number') {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const summary = await generateDatasetSummary(statistics, rowCount);
    
    res.json({ summary });
  } catch (error) {
    console.error('Error in AI summary route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 缺失值补全推荐
router.post('/recommend/imputation', async (req, res) => {
  try {
    const { statistics } = req.body;
    
    if (!statistics || !Array.isArray(statistics)) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const recommendations = await getImputationRecommendations(statistics);
    
    res.json({ recommendations });
  } catch (error) {
    console.error('Error in imputation recommendation route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 数据平衡推荐
router.post('/recommend/balancing', async (req, res) => {
  try {
    const { targetColumn, distribution, hasNumericFeatures, hasCategoricalFeatures } = req.body;
    
    if (!targetColumn || !distribution) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const recommendation = await getBalancingRecommendation(
      targetColumn, 
      distribution, 
      hasNumericFeatures || false,
      hasCategoricalFeatures || false
    );
    
    res.json(recommendation);
  } catch (error) {
    console.error('Error in balancing recommendation route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// AI对话
router.post('/chat', async (req, res) => {
  try {
    const { history, userMessage, contextStats } = req.body;
    
    if (!userMessage || !contextStats || !Array.isArray(contextStats)) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const response = await chatWithAgent(
      history || [], 
      userMessage, 
      contextStats
    );
    
    res.json({ response });
  } catch (error) {
    console.error('Error in chat route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
