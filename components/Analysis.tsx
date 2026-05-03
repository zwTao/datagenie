
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { ColumnStat, DataRow } from '../types';
import { generateDatasetSummary } from '../services/geminiService';
import { apiService } from '../services/apiService';
import { getTopFeatures, FeatureImportance, calculateCorrelationMatrix } from '../services/dataUtils';
import { Sparkles, FileDigit, AlertCircle, Target, Box, Activity, Play, Grid } from 'lucide-react';

declare global {
    interface Window {
        Plotly: any;
    }
}

interface AnalysisProps {
  stats: ColumnStat[];
  data: DataRow[];
  onAnalysisComplete?: (targetCol: string, topFeatures: string[]) => void;
}

const Analysis: React.FC<AnalysisProps> = ({ stats, data, onAnalysisComplete }) => {
  const [aiSummary, setAiSummary] = useState<string>("");
  const [loadingAi, setLoadingAi] = useState(false);
  
  const [targetCol, setTargetCol] = useState<string>("");
  const [topFeatures, setTopFeatures] = useState<FeatureImportance[]>([]);
  
  // Visualization Controls
  const [viewMode, setViewMode] = useState<'scatter' | 'heatmap'>('scatter');
  const [analysisMode, setAnalysisMode] = useState<'anova' | 'correlation'>('anova');
  const [pointSize, setPointSize] = useState<number>(4);
  const [pointOpacity, setPointOpacity] = useState<number>(0.8);
  const [isCalculating, setIsCalculating] = useState(false);

  const plotContainerRef = useRef<HTMLDivElement>(null);
  const heatmapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchSummary = async () => {
        setLoadingAi(true);
        try {
            // 尝试使用API服务
            const result = await apiService.generateSummary(stats, data.length);
            setAiSummary(result.summary);
        } catch (error) {
            console.error('API summary failed, using local:', error);
            // 失败时使用本地服务作为备用
            const summary = await generateDatasetSummary(stats, data.length);
            setAiSummary(summary);
        } finally {
            setLoadingAi(false);
        }
    };
    fetchSummary();
    
    if (stats.length > 0) {
        // Try to find a categorical target first (low unique count)
        const potentialCat = stats.find(s => s.uniqueCount < 20 && s.uniqueCount > 1);
        if (potentialCat) {
            setTargetCol(potentialCat.name);
            setAnalysisMode('anova');
        } else {
            setTargetCol(stats[stats.length - 1].name);
            setAnalysisMode('correlation');
        }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); 

  const handleCalculateImportance = () => {
      if (!targetCol) return;
      setIsCalculating(true);
      // Use timeout to let UI update before heavy calc
      setTimeout(() => {
          const ranked = getTopFeatures(data, targetCol, analysisMode);
          const top3 = ranked.slice(0, 3);
          setTopFeatures(top3);
          setIsCalculating(false);
          
          // Notify parent for Export View comparison
          if (onAnalysisComplete) {
              onAnalysisComplete(targetCol, top3.map(f => f.feature));
          }
      }, 100);
  };

  // Prepare Plot Data with Strided Sampling to prevent cutting off sorted classes
  const plotData = useMemo(() => {
      const MAX_POINTS = 3000;
      if (data.length <= MAX_POINTS) return data;

      const sampled: DataRow[] = [];
      const step = Math.max(1, Math.floor(data.length / MAX_POINTS));
      
      for (let i = 0; i < data.length; i += step) {
          sampled.push(data[i]);
          if (sampled.length >= MAX_POINTS) break;
      }
      return sampled;
  }, [data]);

  // Render 3D Plot — 只在 viewMode 或 topFeatures 变化时重建
  // targetCol/pointSize/pointOpacity 排除在外，避免下拉框交互卡顿
  useEffect(() => {
      if (viewMode !== 'scatter' || !targetCol || topFeatures.length < 3 || !plotContainerRef.current) return;

      const featureX = topFeatures[0].feature;
      const featureY = topFeatures[1].feature;
      const featureZ = topFeatures[2].feature;

      const uniqueClasses = Array.from(new Set(plotData.map(d => String(d[targetCol]))));
      if (uniqueClasses.length > 50) return;

      const colors = [
          '#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', 
          '#ec4899', '#06b6d4', '#84cc16', '#eab308', '#6366f1'
      ];
      const symbols = ['circle', 'square', 'diamond', 'cross', 'x', 'triangle-up', 'star'];

      let traces: any[];
      if (uniqueClasses.length === 1) {
          const d = plotData;
          traces = [{
              x: d.map(r => r[featureX]),
              y: d.map(r => r[featureY]),
              z: d.map(r => r[featureZ]),
              mode: 'markers',
              type: 'scatter3d',
              marker: { size: pointSize, opacity: pointOpacity },
              hovertemplate: `<b>${featureX}</b>: %{x}<br><b>${featureY}</b>: %{y}<br><b>${featureZ}</b>: %{z}<extra></extra>`
          }];
      } else {
          traces = uniqueClasses.map((cls, idx) => {
              const subset = plotData.filter(d => String(d[targetCol]) === cls);
              return {
                  name: `${cls} (${subset.length})`,
                  x: subset.map(d => d[featureX]),
                  y: subset.map(d => d[featureY]),
                  z: subset.map(d => d[featureZ]),
                  mode: 'markers',
                  type: 'scatter3d',
                  marker: {
                      size: pointSize,
                      opacity: pointOpacity,
                      color: colors[idx % colors.length],
                      symbol: symbols[idx % symbols.length],
                      line: { width: 0 }
                  },
                  hovertemplate: `<b>${featureX}</b>: %{x}<br><b>${featureY}</b>: %{y}<br><b>${featureZ}</b>: %{z}<br>类别: ${cls}<extra></extra>`
              };
          });
      }

      const layout = {
          margin: { l: 0, r: 0, b: 0, t: 0 },
          scene: {
              xaxis: { title: featureX },
              yaxis: { title: featureY },
              zaxis: { title: featureZ },
          },
          legend: {
              x: 0, y: 1,
              bgcolor: 'rgba(255,255,255,0.9)',
              bordercolor: '#e2e8f0',
              borderwidth: 1
          },
          height: 500,
          paper_bgcolor: 'rgba(0,0,0,0)',
          plot_bgcolor: 'rgba(0,0,0,0)'
      };

      if (window.Plotly) {
        window.Plotly.newPlot(
            plotContainerRef.current, 
            traces, 
            layout, 
            { displayModeBar: false } 
        );
      }

      return () => {
          if (plotContainerRef.current && window.Plotly) {
              window.Plotly.purge(plotContainerRef.current);
          }
      };

  }, [viewMode, topFeatures, plotData]);

  // Render Heatmap
  useEffect(() => {
      if (viewMode !== 'heatmap' || !heatmapContainerRef.current) return;
      
      const correlation = calculateCorrelationMatrix(data);
      
      if (correlation.z.length === 0) return;

      const trace = {
          z: correlation.z,
          x: correlation.x,
          y: correlation.y,
          type: 'heatmap',
          colorscale: 'RdBu',
          zmin: -1,
          zmax: 1,
          hoverongaps: false,
          hovertemplate: 'X: %{x}<br>Y: %{y}<br>Correlation: %{z:.2f}<extra></extra>'
      };

      const layout = {
          title: '数值特征相关性热力图',
          height: 500,
          margin: { l: 100, r: 50, b: 100, t: 50 },
          xaxis: { tickangle: -45 },
          yaxis: { automargin: true }
      };

      if (window.Plotly) {
          window.Plotly.newPlot(
              heatmapContainerRef.current,
              [trace],
              layout,
              { displayModeBar: false }
          );
      }
      
      return () => {
          if (heatmapContainerRef.current && window.Plotly) {
              window.Plotly.purge(heatmapContainerRef.current);
          }
      };

  }, [viewMode, data]);

  const rowCount = data.length;

  return (
    <div className="space-y-8 animate-fade-in">
      
      {/* AI Summary */}
      <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl p-6 text-white shadow-lg">
         <div className="flex items-start gap-4">
            <div className="bg-white/20 p-3 rounded-lg backdrop-blur-sm">
                <Sparkles size={24} className="text-yellow-300" />
            </div>
            <div className="flex-1">
                <h3 className="text-lg font-bold mb-2">AI 数据洞察</h3>
                {loadingAi ? (
                    <div className="animate-pulse space-y-2">
                        <div className="h-4 bg-white/20 rounded w-3/4"></div>
                        <div className="h-4 bg-white/20 rounded w-1/2"></div>
                    </div>
                ) : (
                    <p className="text-white/90 leading-relaxed whitespace-pre-line text-sm">
                        {aiSummary}
                    </p>
                )}
            </div>
         </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <div className="flex items-center gap-3 text-slate-500 mb-2">
                <FileDigit size={18} /> 总行数
            </div>
            <div className="text-3xl font-bold text-slate-800">{rowCount.toLocaleString()}</div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <div className="flex items-center gap-3 text-slate-500 mb-2">
                <Box size={18} /> 总列数
            </div>
            <div className="text-3xl font-bold text-slate-800">{stats.length}</div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
            <div className="flex items-center gap-3 text-slate-500 mb-2">
                <AlertCircle className="text-orange-400" size={18} /> 缺失值
            </div>
            <div className="text-3xl font-bold text-slate-800">
                {stats.reduce((acc, curr) => acc + curr.missingCount, 0).toLocaleString()}
            </div>
        </div>
      </div>

      {/* Analysis Section */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between mb-6 gap-6 border-b border-slate-100 pb-4">
              <div>
                  <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                      <Target className="text-red-500" size={20}/> 数据可视化与特征分析
                  </h3>
                  <p className="text-sm text-slate-500 mt-1">识别目标变量的关键驱动因素或查看相关性。</p>
              </div>
              
              {/* Controls */}
              <div className="flex flex-wrap items-center gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  
                  {/* View Mode Toggle */}
                   <div className="flex bg-white rounded-md border border-slate-300 overflow-hidden mr-2">
                      <button 
                         onClick={() => setViewMode('scatter')}
                         className={`px-3 py-1.5 text-xs font-medium transition flex items-center gap-1 ${viewMode === 'scatter' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                         <Box size={14}/> 3D 特征图
                      </button>
                      <div className="w-px bg-slate-300"></div>
                      <button 
                         onClick={() => setViewMode('heatmap')}
                         className={`px-3 py-1.5 text-xs font-medium transition flex items-center gap-1 ${viewMode === 'heatmap' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                         <Grid size={14}/> 相关性热力图
                      </button>
                  </div>

                  {viewMode === 'scatter' && (
                  <>
                      <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-slate-500 uppercase">目标变量</label>
                          <select 
                            value={targetCol}
                            onChange={(e) => setTargetCol(e.target.value)}
                            className="border border-slate-300 rounded-md px-2 py-1 text-sm focus:ring-primary focus:outline-none w-32"
                          >
                              {stats.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
                          </select>
                      </div>
                      
                      <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-slate-500 uppercase">分析方法</label>
                          <div className="flex bg-white rounded-md border border-slate-300 overflow-hidden">
                              <button 
                                 onClick={() => setAnalysisMode('anova')}
                                 className={`px-3 py-1 text-xs font-medium transition ${analysisMode === 'anova' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                                 title="当目标是分类（类别）时使用"
                              >
                                 分类
                              </button>
                              <div className="w-px bg-slate-300"></div>
                              <button 
                                 onClick={() => setAnalysisMode('correlation')}
                                 className={`px-3 py-1 text-xs font-medium transition ${analysisMode === 'correlation' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                                 title="当目标是数值（回归）时使用"
                              >
                                 数值
                              </button>
                          </div>
                      </div>

                      {/* Calculate Button */}
                      <div className="flex flex-col justify-end">
                          <button
                              onClick={handleCalculateImportance}
                              disabled={isCalculating}
                              className="bg-primary hover:bg-indigo-700 text-white px-4 py-1.5 rounded-md text-sm font-medium shadow flex items-center gap-2 disabled:opacity-50 transition-all"
                          >
                              {isCalculating ? '计算中...' : <><Play size={14} /> 分析</>}
                          </button>
                      </div>

                      <div className="w-px h-8 bg-slate-300 mx-2 hidden md:block"></div>

                      <div className="flex flex-col gap-1 min-w-[80px]">
                           <label className="text-xs font-bold text-slate-500 uppercase flex justify-between">
                               大小 <span className="text-primary">{pointSize}</span>
                           </label>
                           <input 
                             type="range" min="1" max="10" step="1" 
                             value={pointSize} 
                             onChange={(e) => setPointSize(Number(e.target.value))}
                             className="h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-primary"
                           />
                      </div>

                      <div className="flex flex-col gap-1 min-w-[80px]">
                           <label className="text-xs font-bold text-slate-500 uppercase flex justify-between">
                               透明度 <span className="text-primary">{Math.round(pointOpacity*10)}</span>
                           </label>
                           <input 
                             type="range" min="0.1" max="1" step="0.1" 
                             value={pointOpacity} 
                             onChange={(e) => setPointOpacity(Number(e.target.value))}
                             className="h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-primary"
                           />
                      </div>
                  </>
                  )}
              </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
               {/* Feature Ranking List (Only visible in Scatter Mode) */}
               {viewMode === 'scatter' && (
               <div className="lg:col-span-1 space-y-4">
                   <div className="flex items-center gap-2 mb-2">
                        <Activity size={16} className="text-primary"/>
                        <h4 className="font-semibold text-slate-700 text-sm">特征重要性排行</h4>
                   </div>
                   
                   {topFeatures.length > 0 ? (
                       <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                           {topFeatures.map((feat, idx) => (
                               <div key={feat.feature} className="bg-white p-3 rounded-lg border border-slate-100 shadow-sm relative overflow-hidden group">
                                   <div className="relative z-10">
                                       <div className="flex justify-between items-center mb-1">
                                           <span className="font-bold text-slate-700 text-sm truncate max-w-[120px]" title={feat.feature}>
                                               #{idx+1} {feat.feature}
                                           </span>
                                           <span className="text-xs font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                                               {feat.score.toFixed(3)}
                                           </span>
                                       </div>
                                       <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                           <div className="bg-primary h-full transition-all duration-1000" style={{ width: `${feat.score * 100}%` }}></div>
                                       </div>
                                   </div>
                               </div>
                           ))}
                       </div>
                   ) : (
                       <div className="text-sm text-slate-400 italic p-4 bg-slate-50 rounded border border-dashed border-slate-200 text-center">
                           点击“分析”以计算特征重要性。
                       </div>
                   )}
               </div>
               )}

               {/* Chart Container */}
               <div className={`border border-slate-200 rounded-xl bg-gradient-to-b from-slate-50 to-white shadow-inner min-h-[500px] flex items-center justify-center relative overflow-hidden ${viewMode === 'scatter' ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
                   
                   {/* 3D 散点图 — 始终保留 DOM 节点，通过 hidden 切换来避免 Plotly.purge 不执行的问题 */}
                   <div ref={plotContainerRef} className={`w-full h-full z-10 ${viewMode === 'scatter' && topFeatures.length >= 3 ? '' : 'hidden'}`} />
                   
                   {/* 无分析提示 — 仅在 scatter 且无特征时显示 */}
                   {viewMode === 'scatter' && topFeatures.length < 3 && (
                       <div className="text-slate-400 flex flex-col items-center z-10 text-center p-6 absolute inset-0 justify-center">
                           <Box size={40} className="mb-2 opacity-50"/>
                           <p className="font-medium">等待分析</p>
                           <p className="text-sm mt-1">选择目标变量和方法，然后点击分析。<br/>需要至少 3 个数值特征才能进行 3D 视图展示。</p>
                       </div>
                   )}
                   
                   {/* 热力图容器 — 始终保留 DOM 节点 */}
                   <div ref={heatmapContainerRef} className={`w-full h-full z-10 ${viewMode === 'heatmap' ? '' : 'hidden'}`} />
                   
                   {/* Grid Background Decoration */}
                   <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#4f46e5 1px, transparent 1px)', backgroundSize: '20px 20px' }}></div>
               </div>
          </div>
      </div>
    </div>
  );
};

export default Analysis;
