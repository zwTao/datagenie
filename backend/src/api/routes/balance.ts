import express from 'express';
import { applyBalancing } from '../../utils/dataUtils';
import { DataRow } from '../../types';

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const { data, targetColumn, method } = req.body;
    
    if (!data || !Array.isArray(data) || !targetColumn || !method) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const result = await applyBalancing(data, targetColumn, method, (progress) => {
      // 这里可以通过WebSocket发送进度更新
      console.log(`Balancing progress: ${progress}%`);
    });
    
    // 计算平衡后的类别分布
    const distribution: Record<string, number> = {};
    result.forEach(row => {
      const key = String(row[targetColumn]);
      distribution[key] = (distribution[key] || 0) + 1;
    });
    
    res.json({
      data: result,
      originalRowCount: data.length,
      processedRowCount: result.length,
      distribution,
      progress: 100
    });
  } catch (error) {
    console.error('Error in balance route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
