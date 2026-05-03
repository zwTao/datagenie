import express from 'express';
import { calculateStatistics } from '../../utils/dataUtils';
import { DataRow } from '../../types';

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const { data, targetColumn } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ error: 'Invalid data format' });
    }

    const statistics = calculateStatistics(data);
    
    res.json({
      statistics,
      rowCount: data.length,
      columnCount: data.length > 0 ? Object.keys(data[0]).length : 0
    });
  } catch (error) {
    console.error('Error in analyze route:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
