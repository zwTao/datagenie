import { ColumnStat, DataRow, ImputationStrategy } from '../types';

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

const yieldToMain = () => new Promise(resolve => setTimeout(resolve, 0));

const pushBatch = (target: any[], source: any[]) => {
    const chunkSize = 5000;
    for (let i = 0; i < source.length; i += chunkSize) {
        const chunk = source.slice(i, i + chunkSize);
        for (let j = 0; j < chunk.length; j++) {
            target.push(chunk[j]);
        }
    }
};

export const applyImputation = async (
    data: DataRow[], 
    strategies: ImputationStrategy[], 
    stats: ColumnStat[],
    onProgress: (progress: number) => void
): Promise<DataRow[]> => {
  let processed = JSON.parse(JSON.stringify(data));

  const dropCols = strategies.filter(s => s.method === 'drop').map(s => s.column);
  if (dropCols.length > 0) {
     processed = processed.filter((row: DataRow) => {
        return !dropCols.some(col => row[col] === null || row[col] === "" || row[col] === undefined);
     });
  }

  const totalRows = processed.length;
  const chunkSize = 500;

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

      if (i % chunkSize === 0) {
          onProgress(Math.round((i / totalRows) * 100));
          await yieldToMain();
      }
  }

  return processed;
};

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

const getNormalizer = (data: DataRow[], numericCols: string[]) => {
    const norms: Record<string, { min: number, max: number }> = {};
    numericCols.forEach(col => {
        const values = data.map(row => parseValue(row[col])).filter(v => v !== null) as number[];
        if (values.length > 0) {
            const { min, max } = getMinMax(values);
            norms[col] = { min, max: max === min ? min + 1 : max };
        }
    });
    return norms;
};

const calculateMixedDistance = (a: DataRow, b: DataRow, numericCols: string[], categoricalCols: string[], norm: Record<string, { min: number, max: number }>) => {
    let dist = 0;
    numericCols.forEach(col => {
        const valA = parseValue(a[col]);
        const valB = parseValue(b[col]);
        if (valA !== null && valB !== null) {
            const nA = (valA as number - norm[col].min) / (norm[col].max - norm[col].min);
            const nB = (valB as number - norm[col].min) / (norm[col].max - norm[col].min);
            dist += Math.pow(nA - nB, 2);
        }
    });
    categoricalCols.forEach(col => {
        const valA = parseValue(a[col]);
        const valB = parseValue(b[col]);
        if (valA !== valB) dist += 1;
    });
    return Math.sqrt(dist);
};

const findKNNMixed = (target: DataRow, candidates: DataRow[], k: number, numericCols: string[], categoricalCols: string[], norm: Record<string, { min: number, max: number }>) => {
    const distances = candidates.map((c, i) => {
        return {
            index: i,
            distance: calculateMixedDistance(target, c, numericCols, categoricalCols, norm)
        };
    });
    distances.sort((a, b) => a.distance - b.distance);
    return distances.slice(0, k).map(d => candidates[d.index]);
};

const generateSyntheticSampleMixed = (root: DataRow, neighbor: DataRow, numericCols: string[], categoricalCols: string[], allCols: string[], neighbors: DataRow[]) => {
    const newRow: DataRow = {};
    allCols.forEach(col => {
        if (numericCols.includes(col)) {
            const rootVal = parseValue(root[col]);
            const neighborVal = parseValue(neighbor[col]);
            if (rootVal !== null && neighborVal !== null) {
                const diff = (neighborVal as number) - (rootVal as number);
                const gap = Math.random();
                newRow[col] = (rootVal as number) + gap * diff;
            } else {
                newRow[col] = rootVal || neighborVal;
            }
        } else if (categoricalCols.includes(col)) {
            const counts: Record<string, number> = {};
            neighbors.forEach(n => {
                const val = parseValue(n[col]);
                if (val !== null) {
                    const k = String(val);
                    counts[k] = (counts[k] || 0) + 1;
                }
            });
            const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
            newRow[col] = sorted.length > 0 ? sorted[0][0] : root[col];
        } else {
            newRow[col] = root[col];
        }
    });
    return newRow;
};

export const applyBalancing = async (
    data: DataRow[],
    targetColumn: string,
    method: string,
    onProgress: (progress: number) => void
): Promise<DataRow[]> => {
    const groups: Record<string, DataRow[]> = {};
    data.forEach(row => {
        const key = String(row[targetColumn]);
        if (!groups[key]) groups[key] = [];
        groups[key].push(row);
    });

    const classes = Object.keys(groups);
    const counts = classes.map(c => groups[c].length);
    const maxCount = Math.max(...counts);
    const targetClass = classes[counts.indexOf(Math.min(...counts))];

    const result: DataRow[] = [];
    
    for (const c of classes) {
        if (c !== targetClass) {
           pushBatch(result, groups[c]);
           onProgress(Math.round(((classes.indexOf(c) + 1) / classes.length) * 100));
           await yieldToMain();
        }
    }

    const minorityRows = groups[targetClass];
    const needed = maxCount - minorityRows.length;
    
    if (method === 'oversample') {
        const chunkSize = 500;
        for (let i = 0; i < needed; i++) {
            result.push({ ...minorityRows[Math.floor(Math.random() * minorityRows.length)] });
            if (i % chunkSize === 0) {
                onProgress(Math.round((i / needed) * 100));
                await yieldToMain();
            }
        }
    } else if (['smote', 'smote-nc', 'borderline-smote', 'adasyn'].includes(method)) {
        const allCols = Object.keys(data[0]);
        const numericCols = allCols.filter(col => col !== targetColumn && typeof parseValue(data[0][col]) === 'number');
        const categoricalCols = allCols.filter(col => col !== targetColumn && typeof parseValue(data[0][col]) === 'string');
        
        const norm = getNormalizer(data, numericCols);
        
        if (method !== 'smote-nc' && numericCols.length === 0) {
            for (let i = 0; i < needed; i++) {
                result.push({ ...minorityRows[Math.floor(Math.random() * minorityRows.length)] });
                if (i % 500 === 0) { onProgress(Math.round((i / needed) * 100)); await yieldToMain(); }
            }
            return result;
        }

        let seedRows = minorityRows;
        
        if (method === 'borderline-smote') {
            onProgress(5);
            const dangerZone: DataRow[] = [];
            for (let i=0; i<minorityRows.length; i++) {
                 const row = minorityRows[i];
                 const neighbors = findKNNMixed(row, data, 5, numericCols, categoricalCols, norm);
                 const majorityNeighbors = neighbors.filter(n => String(n[targetColumn]) !== targetClass).length;
                 
                 if (majorityNeighbors >= 3 && majorityNeighbors < 5) {
                     dangerZone.push(row);
                 }
                 if (i % 100 === 0) await yieldToMain();
            }
            
            if (dangerZone.length > 0) seedRows = dangerZone;
        }

        const neighborCache: Record<number, DataRow[]> = {};
        const analysisSet = seedRows.length > 2000 ? seedRows.slice(0, 2000) : seedRows;

        onProgress(10);
        await yieldToMain();

        for (let idx = 0; idx < analysisSet.length; idx++) {
            const root = analysisSet[idx];
            neighborCache[idx] = findKNNMixed(root, minorityRows, 5, numericCols, categoricalCols, norm);
            
            if (idx % 100 === 0) {
                onProgress(10 + Math.round((idx / analysisSet.length) * 10));
                await yieldToMain();
            }
        }

        let weights: number[] = [];
        if (method === 'adasyn') {
           const otherRows = data.filter(d => String(d[targetColumn]) !== targetClass);
           const backgroundPool = otherRows.length > 1000 ? otherRows.slice(0, 1000) : otherRows;
           
           for (let i = 0; i < analysisSet.length; i++) {
              const row = analysisSet[i];
              const combined = [...minorityRows, ...backgroundPool];
              const neighbors = findKNNMixed(row, combined, 5, numericCols, categoricalCols, norm);
              const foreign = neighbors.filter(n => String(n[targetColumn]) !== targetClass).length;
              weights.push(foreign / 5);
           }
           const sumW = weights.reduce((a, b) => a + b, 0) || 1;
           weights = weights.map(w => w / sumW);
        }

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

                if (i % 500 === 0) {
                    onProgress(Math.round((i / needed) * 100));
                    await yieldToMain();
                }
            }
        }
    } else if (method === 'undersample') {
        const majorityClass = classes[counts.indexOf(maxCount)];
        const majorityRows = groups[majorityClass];
        const keepCount = minorityRows.length;
        const chunkSize = 500;
        
        const shuffled = [...majorityRows].sort(() => 0.5 - Math.random());
        for (let i = 0; i < keepCount; i++) {
            result.push(shuffled[i]);
            if (i % chunkSize === 0) {
                onProgress(Math.round((i / keepCount) * 100));
                await yieldToMain();
            }
        }
        pushBatch(result, minorityRows);
    }

    return result;
};
