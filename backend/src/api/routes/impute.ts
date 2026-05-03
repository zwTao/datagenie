import express from 'express';
import { applyImputation, calculateStatistics } from '../../utils/dataUtils';
import { DataRow, ImputationStrategy } from '../../types';

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const { data, strategies } = req.body;
    
    if (!data || !Array.isArray(data) || !strategies || !Array.isArray(strategies)) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const stats = calculateStatistics(data);
    
    const result = await applyImputation(data, strategies, stats, (progress) => {
      // 这里可以通过WebSocket发送进度更新
      console.log(`Imputation progress: ${progress}%`);
    });
    
    res.json({
      data: result,
      originalRowCount: data.length,
      processedRowCount: result.length,
      progress: 100
    });
  } catch (error) {
    console.error('Error in impute route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
