
import { ColumnStat, DataRow, ImputationStrategy } from "../types";

export const parseValue = (val: any): number | string | null => {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return isNaN(num) ? String(val) : num;
};

export const calculateStatistics = (data: DataRow[]): ColumnStat[] => {
  if (data.length === 0) return [];
  
  const columns = Object.keys(data[0]);
  
  return columns.map(col => {
    const values = data.map(row => parseValue(row[col]));
    const nonNullValues = values.filter(v => v !== null);
    const missingCount = values.length - nonNullValues.length;
    const uniqueValues = new Set(nonNullValues);
    
    const isNumber = nonNullValues.every(v => typeof v === 'number');
    
    let stat: ColumnStat = {
      name: col,
      type: isNumber ? 'number' : 'string',
      missingCount,
      uniqueCount: uniqueValues.size,
      sampleValues: values.slice(0, 5)
    };

    if (isNumber && nonNullValues.length > 0) {
      const nums = nonNullValues as number[];
      // Sort copy to avoid mutating original if passing ref
      const sortedNums = [...nums].sort((a, b) => a - b);
      stat.min = sortedNums[0];
      stat.max = sortedNums[sortedNums.length - 1];
      const sum = sortedNums.reduce((a, b) => a + b, 0);
      stat.mean = sum / sortedNums.length;
      stat.median = sortedNums[Math.floor(sortedNums.length / 2)];
    } else if (nonNullValues.length > 0) {
        const counts: Record<string, number> = {};
        nonNullValues.forEach(v => {
            const k = String(v);
            counts[k] = (counts[k] || 0) + 1;
        });
        const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]);
        stat.mode = sorted.length > 0 ? sorted[0][0] : undefined;
    }

    return stat;
  });
};

// Helper to yield control to main thread for UI updates
const yieldToMain = () => new Promise(resolve => setTimeout(resolve, 0));

// Helper to push large arrays without blowing the stack
const pushBatch = (target: any[], source: any[]) => {
    const chunkSize = 5000; 
    for (let i = 0; i < source.length; i += chunkSize) {
        const chunk = source.slice(i, i + chunkSize);
        // Iterate and push to avoid stack spread limits
        for (let j = 0; j < chunk.length; j++) {
            target.push(chunk[j]);
        }
    }
};

// Helper to find Min/Max without spread operator (avoids stack overflow)
const getMinMax = (arr: number[]) => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (v < min) min = v;
        if (v > max) max = v;
    }
    return { min, max };
};

// --- Imputation ---
export const applyImputation = async (
    data: DataRow[], 
    strategies: ImputationStrategy[], 
    stats: ColumnStat[],
    onProgress: (progress: number) => void
): Promise<DataRow[]> => {
  let processed = JSON.parse(JSON.stringify(data));

  // 1. Drop Phase
  const dropCols = strategies.filter(s => s.method === 'drop').map(s => s.column);
  if (dropCols.length > 0) {
     processed = processed.filter((row: DataRow) => {
        return !dropCols.some(col => row[col] === null || row[col] === "" || row[col] === undefined);
     });
  }

  const totalRows = processed.length;
  const chunkSize = 500;

  // 2. Fill Phase
  for (let i = 0; i < totalRows; i++) {
      const row = processed[i];
      strategies.forEach(strat => {
        if (strat.method === 'drop') return;
        
        const val = row[strat.column];
        if (val === null || val === "" || val === undefined) {
           const colStat = stats.find(s => s.name === strat.column);
           if (!colStat) return;

           if (strat.method === 'mean' && colStat.mean !== undefined) {
               row[strat.column] = parseFloat(colStat.mean.toFixed(2));
           } else if (strat.method === 'median' && colStat.median !== undefined) {
               row[strat.column] = colStat.median;
           } else if (strat.method === 'mode' && colStat.mode !== undefined) {
               row[strat.column] = colStat.mode;
           } else if (strat.method === 'fill_zero') {
               row[strat.column] = 0;
           }
        }
      });

      // Update progress every chunk
      if (i % chunkSize === 0) {
          onProgress(Math.round((i / totalRows) * 100));
          await yieldToMain();
      }
  }

  onProgress(100);
  return processed;
};

// --- Analysis Helpers ---

export interface FeatureImportance {
    feature: string;
    score: number; // 0 to 1
}

export interface CorrelationMatrix {
    x: string[];
    y: string[];
    z: number[][];
}

/**
 * Calculates Pearson Correlation Matrix for numeric columns
 */
export const calculateCorrelationMatrix = (data: DataRow[]): CorrelationMatrix => {
    if (data.length === 0) return { x: [], y: [], z: [] };

    // 1. Identify numeric columns
    const columns = Object.keys(data[0]);
    const numericCols = columns.filter(col => {
        // Check first 100 rows to determine type
        const sample = data.slice(0, 100).map(r => r[col]);
        return sample.every(v => v === null || v === "" || typeof v === 'number');
    });

    if (numericCols.length < 2) return { x: [], y: [], z: [] };

    // 2. Prepare data vectors
    const vectors: Record<string, number[]> = {};
    numericCols.forEach(col => {
        vectors[col] = data.map(r => typeof r[col] === 'number' ? r[col] as number : 0);
    });

    const matrix: number[][] = [];

    // 3. Compute Correlation
    for (let i = 0; i < numericCols.length; i++) {
        const row: number[] = [];
        for (let j = 0; j < numericCols.length; j++) {
            if (i === j) {
                row.push(1);
            } else {
                const colA = numericCols[i];
                const colB = numericCols[j];
                const valsA = vectors[colA];
                const valsB = vectors[colB];
                
                // Pearson Calculation
                const n = valsA.length;
                const sumA = valsA.reduce((a, b) => a + b, 0);
                const sumB = valsB.reduce((a, b) => a + b, 0);
                const sumAB = valsA.reduce((a, b, idx) => a + b * valsB[idx], 0);
                const sumA2 = valsA.reduce((a, b) => a + b * b, 0);
                const sumB2 = valsB.reduce((a, b) => a + b * b, 0);

                const numerator = (n * sumAB) - (sumA * sumB);
                const denominator = Math.sqrt((n * sumA2 - sumA ** 2) * (n * sumB2 - sumB ** 2));
                
                const corr = denominator === 0 ? 0 : numerator / denominator;
                row.push(parseFloat(corr.toFixed(2)));
            }
        }
        matrix.push(row);
    }

    return {
        x: numericCols,
        y: numericCols,
        z: matrix
    };
};

/**
 * Calculates feature importance based on the selected method.
 */
export const getTopFeatures = (
    data: DataRow[], 
    targetCol: string, 
    method: 'correlation' | 'anova' = 'anova'
): FeatureImportance[] => {
    if (data.length === 0 || !targetCol) return [];
    
    const columns = Object.keys(data[0]).filter(c => c !== targetCol);
    
    // Filter valid data once
    const validData = data.filter(d => d[targetCol] != null && d[targetCol] !== "");
    if (validData.length < 2) return [];

    const scores: FeatureImportance[] = columns.map(col => {
        const colValues = validData.map(d => parseValue(d[col]));
        const targetValues = validData.map(d => parseValue(d[targetCol]));
        
        const isColNumeric = colValues.every(v => typeof v === 'number');
        const isTargetNumeric = targetValues.every(v => typeof v === 'number');

        // Skip if feature is not numeric
        if (!isColNumeric) return { feature: col, score: 0 };

        const xs = colValues as number[];

        // NORMALIZE FEATURE (Min-Max)
        const { min: minX, max: maxX } = getMinMax(xs);
        const rangeX = maxX - minX;
        const normXs = rangeX === 0 ? xs : xs.map(x => (x - minX) / rangeX);

        if (method === 'correlation') {
             if (!isTargetNumeric) return { feature: col, score: 0 };
             
             const ys = targetValues as number[];
             const { min: minY, max: maxY } = getMinMax(ys);
             const rangeY = maxY - minY;
             const normYs = rangeY === 0 ? ys : ys.map(y => (y - minY) / rangeY);

             const n = normXs.length;
             const sumX = normXs.reduce((a,b)=>a+b,0);
             const sumY = normYs.reduce((a,b)=>a+b,0);
             const sumXY = normXs.reduce((a,b, i)=>a + b*normYs[i],0);
             const sumX2 = normXs.reduce((a,b)=>a + b*b,0);
             const sumY2 = normYs.reduce((a,b)=>a + b*b,0);

             const numerator = (n * sumXY) - (sumX * sumY);
             const denominator = Math.sqrt((n * sumX2 - sumX ** 2) * (n * sumY2 - sumY ** 2));

             const corr = denominator === 0 ? 0 : Math.abs(numerator / denominator);
             return { feature: col, score: corr };

        } else {
             const groups: Record<string, number[]> = {};
             targetValues.forEach((t, i) => {
                 const key = String(t);
                 if (!groups[key]) groups[key] = [];
                 groups[key].push(normXs[i]);
             });

             const allValues = normXs;
             const globalSum = allValues.reduce((a,b)=>a+b,0);
             const globalMean = globalSum / allValues.length;
             
             const sst = allValues.reduce((a, b) => a + (b - globalMean) ** 2, 0);
             
             if (sst === 0) return { feature: col, score: 0 };

             let ssb = 0;
             Object.values(groups).forEach(groupVals => {
                 if (groupVals.length === 0) return;
                 const groupSum = groupVals.reduce((a,b)=>a+b,0);
                 const groupMean = groupSum / groupVals.length;
                 ssb += groupVals.length * ((groupMean - globalMean) ** 2);
             });

             const etaSquared = ssb / sst;
             return { feature: col, score: Math.min(Math.max(etaSquared, 0), 1) };
        }
    });

    return scores.sort((a, b) => b.score - a.score);
};

// --- Advanced Balancing Algorithms (Optimized) ---

// Pre-compute normalization metadata for performance
interface Normalizer {
    [col: string]: { min: number, max: number, range: number };
}
const getNormalizer = (data: DataRow[], numericCols: string[]): Normalizer => {
    const meta: Normalizer = {};
    numericCols.forEach(col => {
        const vals = data.map(r => r[col] as number);
        const {min, max} = getMinMax(vals);
        meta[col] = { min, max, range: max - min === 0 ? 1 : max - min };
    });
    return meta;
};

// Robust Mixed Distance: Euclidean for Normalized Numeric + Hamming for Categorical
const getDistanceMixed = (
    rowA: DataRow, 
    rowB: DataRow, 
    numericCols: string[], 
    categoricalCols: string[],
    norm: Normalizer
): number => {
  let distSq = 0;
  
  // Numeric Part (Normalized)
  for (const col of numericCols) {
    const a = (rowA[col] as number);
    const b = (rowB[col] as number);
    const n = norm[col];
    const valA = (a - n.min) / n.range;
    const valB = (b - n.min) / n.range;
    distSq += (valA - valB) ** 2;
  }

  // Categorical Part (Hamming Distance)
  for (const col of categoricalCols) {
      if (rowA[col] !== rowB[col]) {
          distSq += 1; // Penalty for mismatch
      }
  }

  return distSq; // Returned squared distance to avoid Sqrt cost in sort
};

// Find KNN with Mixed distance support
const findKNNMixed = (
    target: DataRow, 
    candidates: DataRow[], 
    k: number, 
    numericCols: string[],
    categoricalCols: string[],
    norm: Normalizer
): DataRow[] => {
    let pool = candidates;
    // Sampling optimization for large datasets
    if (candidates.length > 2000) {
         pool = [];
         const step = Math.floor(candidates.length / 1000);
         for(let i=0; i<candidates.length; i+=step) {
             if (pool.length < 1000) pool.push(candidates[i]);
         }
    }
    
    return pool
      .map(c => ({ row: c, dist: getDistanceMixed(target, c, numericCols, categoricalCols, norm) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(1, k + 1)
      .map(item => item.row);
  };
  
  const generateSyntheticSampleMixed = (
      root: DataRow, 
      neighbor: DataRow, 
      numericCols: string[], 
      categoricalCols: string[],
      allCols: string[],
      neighbors: DataRow[] // Used for categorical mode voting (SMOTE-NC)
  ): DataRow => {
    const newRow: DataRow = { ...root };
    const gap = Math.random();
    
    allCols.forEach(col => {
      if (numericCols.includes(col)) {
        // Numeric Interpolation
        const valA = (root[col] as number);
        const valB = (neighbor[col] as number);
        newRow[col] = valA + (valB - valA) * gap;
      } else if (categoricalCols.includes(col)) {
        // Categorical: Mode of neighbors (standard SMOTE-NC approach)
        const votes: Record<string, number> = {};
        // Include root and neighbor in vote
        [root, neighbor, ...neighbors].forEach(n => {
            const val = String(n[col]);
            votes[val] = (votes[val] || 0) + 1;
        });
        const sortedVotes = Object.entries(votes).sort((a,b) => b[1] - a[1]);
        newRow[col] = sortedVotes[0][0]; 
      } else {
        newRow[col] = root[col];
      }
    });
    return newRow;
  };
  
  export const applyBalancing = async (
    data: DataRow[], 
    targetCol: string, 
    method: 'oversample' | 'undersample' | 'smote' | 'adasyn' | 'smote-nc' | 'borderline-smote' | 'none', 
    targetClass: string,
    onProgress: (progress: number) => void
  ): Promise<DataRow[]> => {
      if (!targetCol || !targetClass || method === 'none') {
          onProgress(100);
          return data;
      }
  
      const groups: Record<string, DataRow[]> = {};
      data.forEach(row => {
          const key = String(row[targetCol]);
          if (!groups[key]) groups[key] = [];
          groups[key].push(row);
      });
  
      const classes = Object.keys(groups);
      const counts = classes.map(c => groups[c].length);
      
      let maxCount = 0;
      for (let c of counts) { if (c > maxCount) maxCount = c; }
      let minCount = Infinity;
      for (let c of counts) { if (c < minCount) minCount = c; }

      const allCols = Object.keys(data[0]);
      const numericCols = allCols.filter(k => typeof data[0][k] === 'number' && k !== targetCol);
      const categoricalCols = allCols.filter(k => typeof data[0][k] !== 'number' && k !== targetCol);
      
      // Pre-calculate normalizer for distance functions
      const norm = getNormalizer(data, numericCols);
  
      let result: DataRow[] = [];
  
      // Add majority classes first
      for (const c of classes) {
           if (c !== targetClass || method === 'undersample') continue;
           pushBatch(result, groups[c]);
      }
      
      if (method === 'undersample') {
          for (let i = 0; i < classes.length; i++) {
              const c = classes[i];
              let rows = groups[c];
              if (rows.length > minCount) {
                  rows = rows.sort(() => 0.5 - Math.random()).slice(0, minCount);
              }
              pushBatch(result, rows);
              onProgress(Math.round(((i+1) / classes.length) * 100));
              await yieldToMain();
          }
          return result;
      }
  
      // For oversampling methods, first add existing minority class rows
      for (const c of classes) {
          if (c !== targetClass) {
             pushBatch(result, groups[c]);
          }
      }
  
      const minorityRows = groups[targetClass];
      const needed = maxCount - minorityRows.length;
      
      // --- Simple Random Oversample ---
      if (method === 'oversample') {
          const chunkSize = 500;
          for (let i = 0; i < needed; i++) {
              result.push({ ...minorityRows[Math.floor(Math.random() * minorityRows.length)] });
              if (i % chunkSize === 0) {
                  onProgress(Math.round((i / needed) * 100));
                  await yieldToMain();
              }
          }
      } 
      // --- SMOTE / SMOTE-NC / Borderline-SMOTE ---
      else if (['smote', 'smote-nc', 'borderline-smote', 'adasyn'].includes(method)) {
          
          // Fallback if no numeric columns allowed for pure SMOTE/ADASYN
          if (method !== 'smote-nc' && numericCols.length === 0) {
               // Just do random oversample
               for (let i = 0; i < needed; i++) {
                   result.push({ ...minorityRows[Math.floor(Math.random() * minorityRows.length)] });
                   if (i % 500 === 0) { onProgress(Math.round((i / needed) * 100)); await yieldToMain(); }
              }
              return result;
          }

          let seedRows = minorityRows;
          
          // ** Borderline-SMOTE Specific Logic **
          if (method === 'borderline-smote') {
              onProgress(5);
              const dangerZone: DataRow[] = [];
              // Check every minority instance
              for (let i=0; i<minorityRows.length; i++) {
                   const row = minorityRows[i];
                   // Find 5 neighbors in WHOLE dataset
                   const neighbors = findKNNMixed(row, data, 5, numericCols, categoricalCols, norm);
                   const majorityNeighbors = neighbors.filter(n => String(n[targetCol]) !== targetClass).length;
                   
                   // If more than half neighbors are majority, but not all (which would be noise), it's borderline
                   if (majorityNeighbors >= 3 && majorityNeighbors < 5) {
                       dangerZone.push(row);
                   }
                   if (i % 100 === 0) await yieldToMain();
              }
              
              // If we found danger zone samples, use them as seeds. Otherwise fallback to all.
              if (dangerZone.length > 0) seedRows = dangerZone;
          }

          // Neighbor Cache
          const neighborCache: Record<number, DataRow[]> = {};
          // Limit analysis set for performance if massive
          const analysisSet = seedRows.length > 2000 ? seedRows.slice(0, 2000) : seedRows; 

          onProgress(10);
          await yieldToMain();

          // Pre-calculate neighbors
          for (let idx = 0; idx < analysisSet.length; idx++) {
              const root = analysisSet[idx];
              // For SMOTE/SMOTE-NC we find neighbors in minority class
              // For Borderline we also find neighbors in minority class to interpolate with
              neighborCache[idx] = findKNNMixed(root, minorityRows, 5, numericCols, categoricalCols, norm);
              
              if (idx % 100 === 0) {
                  onProgress(10 + Math.round((idx / analysisSet.length) * 10)); 
                  await yieldToMain();
              }
          }

          // Weights for ADASYN
          let weights: number[] = [];
          if (method === 'adasyn') {
             const otherRows = data.filter(d => String(d[targetCol]) !== targetClass);
             const backgroundPool = otherRows.length > 1000 ? otherRows.slice(0, 1000) : otherRows;
             
             for (let i = 0; i < analysisSet.length; i++) {
                const row = analysisSet[i];
                const combined = [...minorityRows, ...backgroundPool];
                const neighbors = findKNNMixed(row, combined, 5, numericCols, categoricalCols, norm);
                const foreign = neighbors.filter(n => String(n[targetCol]) !== targetClass).length;
                weights.push(foreign / 5);
             }
             const sumW = weights.reduce((a, b) => a + b, 0) || 1;
             weights = weights.map(w => w / sumW);
          }

          const chunkSize = 500;
          
          // Generation Loop
          if (method === 'adasyn') {
              let generatedCount = 0;
              for (let idx = 0; idx < analysisSet.length; idx++) {
                  if (generatedCount >= needed) break;
                  const countToGen = Math.ceil(weights[idx] * needed);
                  
                  if (countToGen > 0) {
                      const root = analysisSet[idx];
                      const neighbors = neighborCache[idx];
                      for (let k = 0; k < countToGen; k++) {
                          if (generatedCount >= needed) break;
                          if (neighbors && neighbors.length > 0) {
                              const neighbor = neighbors[Math.floor(Math.random() * neighbors.length)];
                              result.push(generateSyntheticSampleMixed(root, neighbor, numericCols, categoricalCols, allCols, neighbors));
                          } else {
                              result.push({ ...root });
                          }
                          generatedCount++;
                      }
                  }
                  if (generatedCount % 200 === 0) {
                      onProgress(25 + Math.round((generatedCount / needed) * 75));
                      await yieldToMain();
                  }
              }
              while(generatedCount < needed) {
                  result.push({ ...minorityRows[Math.floor(Math.random() * minorityRows.length)] });
                  generatedCount++;
              }

          } else {
              // SMOTE, SMOTE-NC, Borderline-SMOTE (Standard Generation from Seeds)
              for (let i = 0; i < needed; i++) {
                  const rootIdx = Math.floor(Math.random() * analysisSet.length);
                  const root = analysisSet[rootIdx];
                  const neighbors = neighborCache[rootIdx];
                  
                  if (neighbors && neighbors.length > 0) {
                      const neighbor = neighbors[Math.floor(Math.random() * neighbors.length)];
                      result.push(generateSyntheticSampleMixed(root, neighbor, numericCols, categoricalCols, allCols, neighbors));
                  } else {
                      result.push({ ...root });
                  }
  
                  if (i % chunkSize === 0) {
                      onProgress(25 + Math.round((i / needed) * 75));
                      await yieldToMain();
                  }
              }
          }
      } 
  
      onProgress(100);
      return result;
  };
